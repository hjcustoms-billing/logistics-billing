import type { OcrInvoiceItem } from "@/lib/ocr.functions";
import { findCompanyForInvoice } from "@/lib/company-queries";
import { normalizeBusinessNo } from "@/lib/invoice-sort";
import { OUR_COMPANY_BUSINESS_NO, OUR_COMPANY_NAME } from "@/lib/our-company";

async function nameFromBusinessNo(
  businessNo: string,
  cache: Map<string, string | null>,
): Promise<string | null> {
  const biz = normalizeBusinessNo(businessNo);
  if (biz.length !== 10) return null;
  if (biz === OUR_COMPANY_BUSINESS_NO) return OUR_COMPANY_NAME;
  if (cache.has(biz)) return cache.get(biz) ?? null;

  let name: string | null = null;
  try {
    const matched = await findCompanyForInvoice({ supplier_name: "", supplier_business_no: biz });
    // 일부만 겹치는 번호로 엉뚱한 상호가 들어가지 않도록 10자리가 정확히 같을 때만 쓴다
    if (matched && normalizeBusinessNo(matched.business_no) === biz) name = matched.name.trim() || null;
  } catch {
    name = null;
  }
  cache.set(biz, name);
  return name;
}

/**
 * OCR이 사업자등록번호는 읽었는데 상호를 못 읽은 경우, 번호로 상호를 채운다.
 * (당사 번호면 당사 상호, 그 외에는 거래처 DB에서 10자리가 정확히 일치하는 상호)
 * 채우지 못하면 그대로 두어 필요적 기재사항 오류로 남는다.
 */
export async function fillMissingPartyNames(
  invoices: OcrInvoiceItem[],
  cache: Map<string, string | null> = new Map(),
): Promise<OcrInvoiceItem[]> {
  const out: OcrInvoiceItem[] = [];
  for (const inv of invoices) {
    if (inv.document_kind === "fire_insurance") {
      out.push(inv);
      continue;
    }
    let next = inv;
    if (!inv.supplier_name.trim() && inv.supplier_business_no.trim()) {
      const name = await nameFromBusinessNo(inv.supplier_business_no, cache);
      if (name) next = { ...next, supplier_name: name };
    }
    if (!inv.recipient_name.trim() && inv.recipient_business_no.trim()) {
      const name = await nameFromBusinessNo(inv.recipient_business_no, cache);
      if (name) next = { ...next, recipient_name: name };
    }
    out.push(next);
  }
  return out;
}
