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

/** 발행예정은 금액을 비워 두고, 실제 청구일자를 넣을 때만 계산서 합계금액이 필요하다 */
export function isSalesAmountRequired(value: string | null | undefined): boolean {
  return !!value && !isSalesIssueScheduled(value) && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function localYearMonth(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** 청구일자로 고를 수 있는 마지막 날 (당월 말일) */
export function maxSalesIssueDate(now = new Date()): string {
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return `${localYearMonth(now)}-${String(last.getDate()).padStart(2, "0")}`;
}

/** 당월보다 뒤 달의 청구일자는 아직 발행 전이므로 발행예정으로 본다 */
export function isFutureMonthSalesDate(value: string | null | undefined, now = new Date()): boolean {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return value.slice(0, 7) > localYearMonth(now);
}

export function normalizeSalesIssueDate(value: string | null | undefined, now = new Date()): string | null {
  if (!value) return null;
  return isFutureMonthSalesDate(value, now) ? SALES_INVOICE_ISSUE_SCHEDULED : value;
}

export function salesIssueDateForStorage(value: string | null | undefined): string | null {
  return normalizeSalesIssueDate(value);
}

export function formatSalesIssueDateDisplay(value: string | null | undefined): string {
  if (!value) return "";
  if (isSalesIssueScheduled(value)) return SALES_INVOICE_ISSUE_SCHEDULED;
  return value;
}
