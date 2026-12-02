import { normalizeBusinessNo } from "@/lib/invoice-sort";
import { normalizeCompanyName } from "@/lib/company-queries";

export const OUR_COMPANY_NAME = "관세법인한주";
export const OUR_COMPANY_BUSINESS_NO = "2118759780";

export function isOurCompany(name: string, businessNo: string | null | undefined): boolean {
  const biz = normalizeBusinessNo(businessNo);
  if (biz.length >= 10 && (biz === OUR_COMPANY_BUSINESS_NO || biz.endsWith(OUR_COMPANY_BUSINESS_NO))) {
    return true;
  }
  const normalized = normalizeCompanyName(name);
  const ours = normalizeCompanyName(OUR_COMPANY_NAME);
  return Boolean(normalized && (normalized === ours || normalized.includes(ours) || ours.includes(normalized)));
}

export function formatOurCompanyLabel(): string {
  return `${OUR_COMPANY_NAME} (${OUR_COMPANY_BUSINESS_NO.slice(0, 3)}-${OUR_COMPANY_BUSINESS_NO.slice(3, 5)}-${OUR_COMPANY_BUSINESS_NO.slice(5)})`;
}
