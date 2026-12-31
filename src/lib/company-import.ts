import { supabase } from "@/integrations/supabase/client";
import { erpVendorCodeColumnError, isMissingErpVendorCodeColumn } from "@/lib/errors";
import { type CompanyImportRow } from "@/lib/company-excel";
import { normalizeCompanyName } from "@/lib/company-queries";
import { normalizeBusinessNo } from "@/lib/invoice-sort";

export type UpsertCompaniesResult = {
  inserted: number;
  updated: number;
};

/** DB에 erp_vendor_code 컬럼이 있는지 확인 */
export async function isErpVendorCodeColumnAvailable(): Promise<boolean> {
  const { error } = await supabase.from("companies").select("erp_vendor_code").limit(1);
  if (!error) return true;
  return !isMissingErpVendorCodeColumn(error);
}

async function assertErpVendorCodeColumn(rows: CompanyImportRow[]) {
  const hasCodes = rows.some((row) => !!row.erp_vendor_code?.trim());
  if (!hasCodes) return;
  const available = await isErpVendorCodeColumnAvailable();
  if (!available) throw erpVendorCodeColumnError();
}

const BATCH = 200;
const UPDATE_CONCURRENCY = 25;

type ExistingCompany = { id: string; name: string; business_no: string | null; erp_vendor_code?: string | null };

const EXISTING_PAGE = 1000;
const EXISTING_SELECT = "id,name,business_no,erp_vendor_code";

async function fetchAllExistingCompanies(): Promise<ExistingCompany[]> {
  const rows: ExistingCompany[] = [];
  for (let from = 0; ; from += EXISTING_PAGE) {
    let { data, error } = await supabase
      .from("companies")
      .select(EXISTING_SELECT)
      .order("id", { ascending: true })
      .range(from, from + EXISTING_PAGE - 1);
    if (error && isMissingErpVendorCodeColumn(error)) {
      ({ data, error } = await supabase
        .from("companies")
        .select("id,name,business_no")
        .order("id", { ascending: true })
        .range(from, from + EXISTING_PAGE - 1));
    }
    if (error) throw error;
    const chunk = (data ?? []) as ExistingCompany[];
    rows.push(...chunk);
    if (chunk.length < EXISTING_PAGE) break;
  }
  return rows;
}

function buildExistingIndex(existing: ExistingCompany[]) {
  const byBiz = new Map<string, string>();
  const byName = new Map<string, string>();
  const byNorm = new Map<string, string>();
  for (const row of existing) {
    const biz = normalizeBusinessNo(row.business_no);
    if (biz && !byBiz.has(biz)) byBiz.set(biz, row.id);
    const name = row.name.trim();
    if (name && !byName.has(name)) byName.set(name, row.id);
    const norm = normalizeCompanyName(row.name);
    if (norm && !byNorm.has(norm)) byNorm.set(norm, row.id);
  }
  return { byBiz, byName, byNorm };
}

function findExistingId(
  row: CompanyImportRow,
  index: ReturnType<typeof buildExistingIndex>,
): string | null {
  const biz = normalizeBusinessNo(row.business_no);
  if (biz && index.byBiz.has(biz)) return index.byBiz.get(biz) ?? null;
  if (index.byName.has(row.name)) return index.byName.get(row.name) ?? null;
  const norm = normalizeCompanyName(row.name);
  if (norm && index.byNorm.has(norm)) return index.byNorm.get(norm) ?? null;
  return null;
}

function toDbRow(row: CompanyImportRow) {
  return {
    name: row.name,
    business_no: row.business_no,
    erp_vendor_code: row.erp_vendor_code,
    type: row.type,
    is_active: row.is_active,
  };
}

async function insertCompanies(rows: CompanyImportRow[]) {
  const payload = rows.map(toDbRow);
  const { error } = await supabase.from("companies").insert(payload as never);
  if (!error) return;
  if (isMissingErpVendorCodeColumn(error)) throw erpVendorCodeColumnError();
  throw error;
}

async function updateCompany(id: string, row: CompanyImportRow) {
  const payload = toDbRow(row);
  const { error } = await supabase.from("companies").update(payload as never).eq("id", id);
  if (!error) return;
  if (isMissingErpVendorCodeColumn(error)) throw erpVendorCodeColumnError();
  throw error;
}

/** 엑셀 행을 DB에 등록·갱신 (사업자번호·거래처명으로 맞춰 ERP코드를 넣는다) */
export async function upsertCompaniesFromRows(rows: CompanyImportRow[]): Promise<UpsertCompaniesResult> {
  await assertErpVendorCodeColumn(rows);
  const index = buildExistingIndex(await fetchAllExistingCompanies());
  const seenThisRun = new Set<string>();
  let inserted = 0;
  let updated = 0;

  const markSeen = (row: CompanyImportRow) => {
    const biz = normalizeBusinessNo(row.business_no);
    if (biz) seenThisRun.add(`b:${biz}`);
    seenThisRun.add(`n:${row.name}`);
    const norm = normalizeCompanyName(row.name);
    if (norm) seenThisRun.add(`k:${norm}`);
  };
  const alreadySeen = (row: CompanyImportRow) => {
    const biz = normalizeBusinessNo(row.business_no);
    const norm = normalizeCompanyName(row.name);
    return (biz && seenThisRun.has(`b:${biz}`)) || seenThisRun.has(`n:${row.name}`) || (norm && seenThisRun.has(`k:${norm}`));
  };

  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    const toInsert: CompanyImportRow[] = [];
    const toUpdate: { id: string; row: CompanyImportRow }[] = [];

    for (const row of chunk) {
      if (alreadySeen(row)) continue;
      const id = findExistingId(row, index);
      if (id) toUpdate.push({ id, row });
      else toInsert.push(row);
      markSeen(row);
    }

    if (toInsert.length > 0) {
      await insertCompanies(toInsert);
      inserted += toInsert.length;
    }

    for (let j = 0; j < toUpdate.length; j += UPDATE_CONCURRENCY) {
      const slice = toUpdate.slice(j, j + UPDATE_CONCURRENCY);
      await Promise.all(slice.map(({ id, row }) => updateCompany(id, row)));
      updated += slice.length;
    }
  }

  return { inserted, updated };
}
