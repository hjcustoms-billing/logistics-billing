import {
  billingItemPurchaseIssueDate,
  billingItemSupplierName,
  isFireInsuranceDescription,
} from "@/lib/billing-item-label";
import type { BillingItemRow } from "@/lib/billing-queries";
import { foldWfCostItems } from "@/lib/wf-cost";

export function billingItemPayeeKey(item: BillingItemRow) {
  if (!item.payee) return "";
  return [
    (item.payee.bank_name ?? "").trim(),
    (item.payee.account_number ?? "").replace(/\D/g, ""),
    (item.payee.account_holder ?? "").trim(),
  ].join("|");
}

/** 입금처 칸 병합 키. 같은 계좌라도 공급자·화재보험료는 행을 나눈다. */
export function billingItemPayeeGroupKey(item: BillingItemRow) {
  const payee = billingItemPayeeKey(item);
  if (!payee) return "";
  const kind = isFireInsuranceDescription(item.description) ? "fi" : "inv";
  return `${payee}\0${kind}\0${billingItemSupplierName(item)}`;
}

export function payeeDestinationSpan<T>(
  rows: T[],
  index: number,
  keyOf: (row: T) => string,
  visualRowsOf: (row: T) => number,
) {
  const key = keyOf(rows[index]);
  if (!key) return { isFirst: true, rowSpan: visualRowsOf(rows[index]) };
  if (index > 0 && keyOf(rows[index - 1]) === key) return { isFirst: false, rowSpan: 0 };
  let span = 0;
  for (let i = index; i < rows.length; i++) {
    if (keyOf(rows[i]) !== key) break;
    span += visualRowsOf(rows[i]);
  }
  return { isFirst: true, rowSpan: span };
}

export function sortBillingItems(a: BillingItemRow, b: BillingItemRow) {
  const pa = billingItemPayeeKey(a);
  const pb = billingItemPayeeKey(b);
  const aDone = pa !== "";
  const bDone = pb !== "";
  if (aDone !== bDone) return aDone ? -1 : 1;
  if (pa !== pb) return pa.localeCompare(pb, "ko");
  const nameCmp = billingItemSupplierName(a).localeCompare(billingItemSupplierName(b), "ko");
  if (nameCmp !== 0) return nameCmp;
  return (
    billingItemPurchaseIssueDate(a).localeCompare(billingItemPurchaseIssueDate(b)) ||
    a.sort_order - b.sort_order ||
    a.id.localeCompare(b.id)
  );
}

/** 작성내역·인쇄에 쓰는 청구서 행 순서 (W/F 접기 후 입금처·공급자·작성일) */
export function billingItemsInTableOrder(items: BillingItemRow[]) {
  return foldWfCostItems([...items]).sort(sortBillingItems);
}
