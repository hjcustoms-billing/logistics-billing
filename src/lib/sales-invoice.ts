/** DB·엑셀에 저장되는 발행예정 표기 */
export const SALES_INVOICE_ISSUE_SCHEDULED = "발행예정";

export function isSalesIssueScheduled(value: string | null | undefined): boolean {
  return value === SALES_INVOICE_ISSUE_SCHEDULED;
}

export function isSalesIssueDateComplete(value: string | null | undefined): boolean {
  if (!value) return false;
  if (isSalesIssueScheduled(value)) return true;
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function salesIssueDateForStorage(value: string | null | undefined): string | null {
  if (!value) return null;
  return value;
}

export function formatSalesIssueDateDisplay(value: string | null | undefined): string {
  if (!value) return "";
  if (isSalesIssueScheduled(value)) return SALES_INVOICE_ISSUE_SCHEDULED;
  return value;
}
