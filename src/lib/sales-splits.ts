import { supabase } from "@/integrations/supabase/client";
import { rawErrorMessage } from "@/lib/errors";
import {
  SALES_INVOICE_ISSUE_SCHEDULED,
  isSalesIssueScheduled,
  normalizeSalesIssueDate,
} from "@/lib/sales-invoice";

/** 매입 1건을 여러 장의 매출 세금계산서로 나눠 발행했을 때의 한 장 */
export type SalesSplit = { issue_date: string; amount: number | null };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseSalesSplits(raw: unknown): SalesSplit[] | null {
  if (!Array.isArray(raw)) return null;
  const splits = raw
    .map((row) => {
      const r = row as { issue_date?: unknown; amount?: unknown };
      const issue_date = typeof r.issue_date === "string" ? r.issue_date : "";
      const amount = r.amount == null || r.amount === "" ? null : Number(r.amount);
      return { issue_date, amount: amount != null && Number.isFinite(amount) ? amount : null };
    })
    .filter((row) => isSalesIssueScheduled(row.issue_date) || ISO_DATE.test(row.issue_date));
  return splits.length >= 2 ? splits : null;
}

/** 저장용: 당월 이후 날짜는 발행예정으로, 발행예정은 금액 없이. 2장 미만이면 분할이 아니다. */
export function normalizeSalesSplits(splits: SalesSplit[] | null | undefined): SalesSplit[] | null {
  if (!splits) return null;
  const normalized = splits.map((row) => {
    const issue_date = normalizeSalesIssueDate(row.issue_date) ?? "";
    const scheduled = isSalesIssueScheduled(issue_date);
    return { issue_date, amount: scheduled ? null : row.amount };
  });
  return normalized.length >= 2 ? normalized : null;
}

/**
 * 분할 매출을 기존 단일 칸(작성일자·합계금액)으로 요약한다.
 * 한 장이라도 발행예정이면 발행예정(미청구), 금액은 이미 발행한 장의 합계.
 */
export function aggregateSalesSplits(splits: SalesSplit[]): { issue_date: string | null; amount: number | null } {
  const real = splits.filter((row) => ISO_DATE.test(row.issue_date));
  const amount = real.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const anyScheduled = splits.some((row) => isSalesIssueScheduled(row.issue_date));
  const latest = real.map((row) => row.issue_date).sort().at(-1) ?? null;
  return {
    issue_date: anyScheduled ? SALES_INVOICE_ISSUE_SCHEDULED : latest,
    amount: amount > 0 ? amount : null,
  };
}

export function issuedSalesSplitTotal(splits: SalesSplit[] | null | undefined) {
  return (splits ?? [])
    .filter((row) => ISO_DATE.test(row.issue_date))
    .reduce((sum, row) => sum + Number(row.amount || 0), 0);
}

/** 발행예정으로 남긴 장에 실제 작성일자를 넣을 때: 남은 발행예정 장을 이 한 장으로 바꾼다 */
export function resolveScheduledSalesSplits(splits: SalesSplit[], issueDate: string, amount: number | null) {
  if (isSalesIssueScheduled(issueDate)) return splits;
  return [...splits.filter((row) => !isSalesIssueScheduled(row.issue_date)), { issue_date: issueDate, amount }];
}

export function isMissingSalesSplitsColumn(err: unknown): boolean {
  return rawErrorMessage(err).toLowerCase().includes("sales_invoice_splits");
}

/** 분할 매출 컬럼이 아직 없으면 빈 결과로 둔다 */
export async function fetchSalesSplitsByItemIds(ids: string[]): Promise<Map<string, SalesSplit[]>> {
  const result = new Map<string, SalesSplit[]>();
  if (ids.length === 0) return result;
  const { data, error } = await supabase
    .from("billing_items")
    .select("id,sales_invoice_splits" as never)
    .in("id", ids);
  if (error) return result;
  for (const row of (data ?? []) as unknown as { id: string; sales_invoice_splits: unknown }[]) {
    const splits = parseSalesSplits(row.sales_invoice_splits);
    if (splits) result.set(row.id, splits);
  }
  return result;
}

export function formatSalesSplitDates(splits: SalesSplit[]) {
  return splits.map((row) => row.issue_date).join(", ");
}
