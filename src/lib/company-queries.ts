import { supabase } from "@/integrations/supabase/client";
import { FIRE_INSURANCE_SUPPLIER_NAME } from "@/lib/billing-item-label";
import { isMissingErpVendorCodeColumn } from "@/lib/errors";
import { sortCompaniesByBusinessNo, normalizeBusinessNo } from "@/lib/invoice-sort";

export type CompanyRow = {
  id: string;
  name: string;
  business_no: string | null;
  erp_vendor_code?: string | null;
  type: string;
  contact_person?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  is_active?: boolean;
  created_at?: string | null;
  created_by?: string | null;
  reviewed_at?: string | null;
};

const COMPANY_REVIEW_COLUMNS = "created_at,created_by,reviewed_at";

function escapeIlike(value: string) {
  return value.replace(/[%_\\]/g, "\\$&");
}

/** 거래처명 비교용 정규화 (주식회사·(주)·공백 제거) */
export function normalizeCompanyName(name: string): string {
  return name
    .trim()
    .replace(/\(주\)|\(유\)|\(사\)/gi, "")
    .replace(/주식회사|유한회사/gi, "")
    .replace(/\s+/g, "")
    .replace(/[()]/g, "")
    .toLowerCase();
}

function pickBestCompanyMatch(
  candidates: CompanyRow[],
  inv: { supplier_name: string; supplier_business_no: string | null },
): CompanyRow | null {
  if (candidates.length === 0) return null;

  const biz = normalizeBusinessNo(inv.supplier_business_no);
  if (biz.length >= 10) {
    const exactBiz = candidates.find((c) => normalizeBusinessNo(c.business_no) === biz);
    if (exactBiz) return exactBiz;
  }
  if (biz.length >= 3) {
    const partialBiz = candidates.find((c) => {
      const cb = normalizeBusinessNo(c.business_no);
      return cb.length >= 3 && (cb === biz || cb.endsWith(biz.slice(-10)) || biz.endsWith(cb));
    });
    if (partialBiz) return partialBiz;
  }

  const ocrName = normalizeCompanyName(inv.supplier_name);
  if (!ocrName || ocrName === normalizeCompanyName("미확인")) return null;

  const exactName = candidates.find((c) => normalizeCompanyName(c.name) === ocrName);
  if (exactName) return exactName;

  return (
    candidates.find((c) => {
      const n = normalizeCompanyName(c.name);
      return n.includes(ocrName) || ocrName.includes(n);
    }) ?? null
  );
}

async function fetchCompanyCandidates(inv: {
  supplier_name: string;
  supplier_business_no: string | null;
}): Promise<CompanyRow[]> {
  const candidates: CompanyRow[] = [];
  const seen = new Set<string>();
  const push = (rows: CompanyRow[]) => {
    for (const row of rows) {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        candidates.push(row);
      }
    }
  };

  const biz = normalizeBusinessNo(inv.supplier_business_no);
  if (biz.length >= 3) {
    const needle = biz.length >= 10 ? biz.slice(-10) : biz;
    const { data, error } = await supabase
      .from("companies")
      .select("id,name,business_no,type,is_active")
      .eq("is_active", true)
      .ilike("business_no", `%${escapeIlike(needle)}%`)
      .limit(20);
    if (error) throw error;
    push((data ?? []) as CompanyRow[]);
  }

  const rawName = inv.supplier_name.trim();
  const coreName = rawName
    .replace(/^\(주\)\s*/i, "")
    .replace(/^주식회사\s*/i, "")
    .trim();
  if (coreName && coreName !== "미확인") {
    const { data, error } = await supabase
      .from("companies")
      .select("id,name,business_no,type,is_active")
      .eq("is_active", true)
      .ilike("name", `%${escapeIlike(coreName)}%`)
      .limit(20);
    if (error) throw error;
    push((data ?? []) as CompanyRow[]);
  }

  return candidates;
}

export async function findCompanyForInvoice(inv: {
  supplier_name: string;
  supplier_business_no: string | null;
}): Promise<CompanyRow | null> {
  const candidates = await fetchCompanyCandidates(inv);
  return pickBestCompanyMatch(candidates, inv);
}

/** OCR·수기 입력 공급자를 거래처 DB와 대조해 정식 명칭·사업자번호·매칭 id 반환 */
export async function resolveSupplierForInvoice(inv: {
  supplier_name: string;
  supplier_business_no: string | null;
}): Promise<{
  supplier_name: string;
  supplier_business_no: string | null;
  matched_company_id: string | null;
}> {
  const matched = await findCompanyForInvoice(inv);
  const ocrName = inv.supplier_name.trim() || "미확인";
  const ocrBiz = normalizeBusinessNo(inv.supplier_business_no) || null;

  if (!matched) {
    return {
      supplier_name: ocrName,
      supplier_business_no: ocrBiz,
      matched_company_id: null,
    };
  }

  return {
    supplier_name: matched.name,
    supplier_business_no: normalizeBusinessNo(matched.business_no) || ocrBiz,
    matched_company_id: matched.id,
  };
}

const COMPANY_LOOKUP_COLUMNS = "id,name,business_no,type,is_active";

export async function findCompanyByNormalizedName(name: string): Promise<CompanyRow | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const core = trimmed
    .replace(/^\(주\)\s*/i, "")
    .replace(/^주식회사\s*/i, "")
    .replace(/^사단법인\s*/i, "")
    .trim();
  const { data, error } = await supabase
    .from("companies")
    .select(COMPANY_LOOKUP_COLUMNS)
    .eq("is_active", true)
    .ilike("name", `%${escapeIlike(core || trimmed)}%`)
    .limit(20);
  if (error) throw error;
  const rows = (data ?? []) as CompanyRow[];
  const target = normalizeCompanyName(trimmed);
  return rows.find((row) => normalizeCompanyName(row.name) === target) ?? rows[0] ?? null;
}

export async function findFireInsuranceSupplier(): Promise<CompanyRow | null> {
  return findCompanyByNormalizedName(FIRE_INSURANCE_SUPPLIER_NAME);
}

export async function fetchCompanyTotalCount(): Promise<number> {
  const { count, error } = await supabase
    .from("companies")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return count ?? 0;
}

/** DB에서 거래처 검색 (대량 목록은 서버에서 필터) */
export async function searchCompanies(opts: {
  q?: string;
  limit?: number;
  activeOnly?: boolean;
  pendingReviewOnly?: boolean;
}): Promise<CompanyRow[]> {
  const limit = opts.limit ?? 200;
  const q = opts.q?.trim() ?? "";
  const digits = q.replace(/\D/g, "");

  let query = supabase
    .from("companies")
    .select(
      `id,name,business_no,erp_vendor_code,type,contact_person,contact_phone,contact_email,is_active,${COMPANY_REVIEW_COLUMNS}`,
    );

  if (opts.activeOnly !== false) {
    query = query.eq("is_active", true);
  }
  if (opts.pendingReviewOnly) {
    query = query.is("reviewed_at", null);
  }

  if (q) {
    const safe = escapeIlike(q);
    if (digits.length >= 2) {
      query = query.or(`name.ilike.%${safe}%,business_no.ilike.%${escapeIlike(digits)}%`);
    } else {
      query = query.ilike("name", `%${safe}%`);
    }
  }

  const { data, error } = await query.order("business_no", { ascending: true }).limit(limit);
  if (error && isMissingErpVendorCodeColumn(error)) {
    let fallback = supabase
      .from("companies")
      .select(`id,name,business_no,type,contact_person,contact_phone,contact_email,is_active,${COMPANY_REVIEW_COLUMNS}`);
    if (opts.activeOnly !== false) fallback = fallback.eq("is_active", true);
    if (opts.pendingReviewOnly) fallback = fallback.is("reviewed_at", null);
    if (q) {
      const safe = escapeIlike(q);
      if (digits.length >= 2) {
        fallback = fallback.or(`name.ilike.%${safe}%,business_no.ilike.%${escapeIlike(digits)}%`);
      } else {
        fallback = fallback.ilike("name", `%${safe}%`);
      }
    }
    const res = await fallback.order("business_no", { ascending: true }).limit(limit);
    if (res.error) throw res.error;
    return sortCompaniesByBusinessNo((res.data ?? []) as CompanyRow[]);
  }
  if (error) throw error;
  return sortCompaniesByBusinessNo((data ?? []) as CompanyRow[]);
}

export type ErpVendorLookup = {
  byBusinessNo: Map<string, string>;
  byName: Map<string, string>;
};

const ERP_VENDOR_LOOKUP_PAGE = 1000;

/** 사업자번호·거래처명 → ERP 거래처코드(TR_CD). PostgREST 기본 1000건 제한을 넘겨 전부 읽는다. */
export async function fetchErpVendorLookup(): Promise<ErpVendorLookup> {
  const empty: ErpVendorLookup = { byBusinessNo: new Map(), byName: new Map() };
  const rows: { name: string | null; business_no: string | null; erp_vendor_code: string | null }[] = [];

  for (let from = 0; ; from += ERP_VENDOR_LOOKUP_PAGE) {
    const { data, error } = await supabase
      .from("companies")
      .select("id,name,business_no,erp_vendor_code")
      .not("erp_vendor_code", "is", null)
      .order("id", { ascending: true })
      .range(from, from + ERP_VENDOR_LOOKUP_PAGE - 1);

    if (error && isMissingErpVendorCodeColumn(error)) return empty;
    if (error) throw error;
    const chunk = data ?? [];
    rows.push(...(chunk as typeof rows));
    if (chunk.length < ERP_VENDOR_LOOKUP_PAGE) break;
  }

  const byBusinessNo = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const row of rows) {
    const code = String(row.erp_vendor_code || "").trim().slice(0, 10);
    if (!code) continue;
    const biz = normalizeBusinessNo(row.business_no);
    if (biz) byBusinessNo.set(biz, code);
    const nameKey = normalizeCompanyName(row.name ?? "");
    if (nameKey && !byName.has(nameKey)) byName.set(nameKey, code);
  }
  return { byBusinessNo, byName };
}

export async function fetchErpVendorCodeMap(): Promise<Map<string, string>> {
  const lookup = await fetchErpVendorLookup();
  return lookup.byBusinessNo;
}

export function lookupErpVendorCode(
  businessNo: string | null | undefined,
  vendorCodeMap: Map<string, string> | ErpVendorLookup,
): string | null {
  const biz = normalizeBusinessNo(businessNo ?? "");
  if (!biz) return null;
  const map = vendorCodeMap instanceof Map ? vendorCodeMap : vendorCodeMap.byBusinessNo;
  return map.get(biz) ?? null;
}

export function lookupErpVendorCodeByName(
  name: string | null | undefined,
  lookup: ErpVendorLookup,
): string | null {
  const key = normalizeCompanyName(name ?? "");
  if (!key) return null;
  return lookup.byName.get(key) ?? null;
}

/** 거래처코드가 없으면 사업자번호 뒤 5자리(예: 2208606728 → 06728) */
export function erpVendorCodeFromBusinessNo(businessNo: string | null | undefined) {
  const digits = normalizeBusinessNo(businessNo);
  if (digits.length < 5) return null;
  return digits.slice(-5);
}

