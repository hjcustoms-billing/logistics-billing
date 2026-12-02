import { supabase } from "@/integrations/supabase/client";
import { isIssueDateInMonth } from "@/lib/domain";

export type BillingMonthCutoffRow = {
  billing_month: string;
  cutoff_date?: string | null;
  cutoff_at?: string | null;
  is_closed?: boolean | null;
};

export async function fetchBillingMonthCutoffs(months: string[]) {
  if (months.length === 0) return {} as Record<string, BillingMonthCutoffRow>;

  const { data, error } = await supabase
    .from("billing_month_cutoffs")
    .select("billing_month,cutoff_at,cutoff_date,is_closed")
    .in("billing_month", months);

  if (error) throw error;

  const map: Record<string, BillingMonthCutoffRow> = {};
  for (const row of data ?? []) {
    if (row?.billing_month) map[row.billing_month] = row as BillingMonthCutoffRow;
  }
  return map;
}

export async function fetchAllBillingMonthCutoffs() {
  const { data, error } = await supabase
    .from("billing_month_cutoffs")
    .select("billing_month,cutoff_date,cutoff_at,is_closed")
    .order("billing_month", { ascending: true });

  if (error) throw error;
  return (data ?? []) as BillingMonthCutoffRow[];
}

export function effectiveBillingMonthCutoffAt(row: BillingMonthCutoffRow): string | null {
  if (row.cutoff_at) return row.cutoff_at;
  if (row.cutoff_date) return cutoffAtFromCutoffDate(row.cutoff_date);
  return null;
}

function normalizeBillingYm(value: string | null | undefined) {
  const ym = (value ?? "").slice(0, 7);
  return /^\d{4}-\d{2}$/.test(ym) ? ym : "";
}

export function isBillingMonthRowClosed(row: BillingMonthCutoffRow) {
  return Boolean(row.is_closed);
}

export function isBillingMonthRowSelectable(
  row: BillingMonthCutoffRow | undefined,
  month: string,
  previousYm: string,
  currentYm: string,
  _nowMs = Date.now(),
) {
  const ym = normalizeBillingYm(month);
  if (!ym) return false;
  if (row && isBillingMonthRowClosed(row)) return false;
  if (row) return true;
  return ym === previousYm || ym === currentYm;
}

/** 마감 여부 YES인 청구월은 제외하고, YYYY-MM만 반환한다. */
export function listOpenBillingMonths(
  rows: BillingMonthCutoffRow[],
  previousYm: string,
  currentYm: string,
  nowMs = Date.now(),
) {
  const byMonth = new Map<string, BillingMonthCutoffRow>();
  for (const row of rows) {
    const ym = normalizeBillingYm(row.billing_month);
    if (ym) byMonth.set(ym, row);
  }
  const closed = closedBillingMonths(rows);
  const months = new Set<string>();

  for (const ym of byMonth.keys()) {
    if (closed.has(ym)) continue;
    if (isBillingMonthRowSelectable(byMonth.get(ym), ym, previousYm, currentYm, nowMs)) {
      months.add(ym);
    }
  }
  for (const ym of [normalizeBillingYm(previousYm), normalizeBillingYm(currentYm)]) {
    if (!ym || closed.has(ym)) continue;
    if (isBillingMonthRowSelectable(byMonth.get(ym), ym, previousYm, currentYm, nowMs)) {
      months.add(ym);
    }
  }

  return [...months].sort((a, b) => a.localeCompare(b));
}

/** 청구서 작성 기본 청구월: 열린 달 중 마감일이 아직 지나지 않은 가장 이른 달 */
export function defaultComposeBillingMonth(
  rows: BillingMonthCutoffRow[],
  previousYm: string,
  currentYm: string,
  nowMs = Date.now(),
) {
  const open = listOpenBillingMonths(rows, previousYm, currentYm, nowMs);
  const byMonth = new Map<string, BillingMonthCutoffRow>();
  for (const row of rows) {
    const ym = normalizeBillingYm(row.billing_month);
    if (ym) byMonth.set(ym, row);
  }
  const beforeCutoff = open.find((ym) => {
    const row = byMonth.get(ym);
    return !row || !isBillingMonthClosed(effectiveBillingMonthCutoffAt(row), nowMs);
  });
  if (beforeCutoff) return beforeCutoff;
  if (open.includes(previousYm)) return previousYm;
  return open[open.length - 1] ?? previousYm;
}

/** 환경설정에서 마감 여부를 YES로 저장한 청구월. 마감일이 지났어도 YES가 아니면 열린 달이다. */
export function closedBillingMonths(rows: BillingMonthCutoffRow[]) {
  return new Set(
    rows
      .map((row) => (row.is_closed ? normalizeBillingYm(row.billing_month) : ""))
      .filter(Boolean),
  );
}

/** 과거 월부터 정렬하고, 환경설정에서 마감 처리한 청구월만 제외한다. */
export function listBillingMonthsFromPast(
  months: Iterable<string>,
  rows: BillingMonthCutoffRow[],
  previousYm: string,
  currentYm: string,
) {
  const closed = closedBillingMonths(rows);
  const visible = new Set<string>();
  for (const row of rows) {
    const ym = row.billing_month?.slice(0, 7) ?? "";
    if (/^\d{4}-\d{2}$/.test(ym) && !closed.has(ym)) visible.add(ym);
  }
  for (const month of months) {
    const ym = month.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym) && !closed.has(ym)) visible.add(ym);
  }
  if (!closed.has(previousYm)) visible.add(previousYm);
  if (!closed.has(currentYm)) visible.add(currentYm);
  return [...visible].sort((a, b) => a.localeCompare(b));
}

/** 비용 항목: 마감되지 않은 청구월과 작성일이 같은 매입. 아니면 당월 외 매입. */
export function isOpenMonthCostInvoice(issueDate: string, billingMonth: string, closedMonths: Set<string>) {
  const issueMonth = issueDate.slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(issueMonth) || closedMonths.has(issueMonth)) return false;
  return isIssueDateInMonth(issueDate, billingMonth);
}

export function isBillingMonthClosed(cutoffAt: string | null | undefined, nowMs = Date.now()) {
  if (!cutoffAt) return false;
  const t = new Date(cutoffAt).getTime();
  if (Number.isNaN(t)) return false;
  return nowMs >= t;
}

export function cutoffAtFromCutoffDate(cutoffDate: string) {
  // cutoffDate: YYYY-MM-DD (local end-of-day)
  const [y, m, d] = cutoffDate.split("-").map((v) => Number(v));
  if (!y || !m || !d) return null;
  const endLocal = new Date(y, m - 1, d, 23, 59, 59, 999);
  const t = endLocal.toISOString();
  return t;
}

