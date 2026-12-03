import type { SalesSplit } from "@/lib/sales-splits";

/** 분할 매출이 아닌 같은 작성일자면 한 번에 반영한 묶음으로 본다 */
export function salesBundleKey(item: {
  sales_invoice_issue_date?: string | null;
  sales_invoice_splits?: SalesSplit[] | null;
}): string {
  if (item.sales_invoice_splits && item.sales_invoice_splits.length >= 2) return "";
  return item.sales_invoice_issue_date?.trim() || "";
}

export type ConsecutiveSalesGroup<T> = {
  members: T[];
  rowSpan: number;
  isFirst: boolean;
};

export function withConsecutiveSalesGroups<T>(
  items: T[],
  keyOf: (item: T) => string,
): { item: T; group: ConsecutiveSalesGroup<T> | null }[] {
  const result: { item: T; group: ConsecutiveSalesGroup<T> | null }[] = [];
  let index = 0;
  while (index < items.length) {
    const key = keyOf(items[index]);
    if (!key) {
      result.push({ item: items[index], group: null });
      index += 1;
      continue;
    }
    let next = index + 1;
    while (next < items.length && keyOf(items[next]) === key) next += 1;
    const members = items.slice(index, next);
    if (members.length === 1) {
      result.push({ item: items[index], group: null });
    } else {
      for (let i = 0; i < members.length; i++) {
        result.push({
          item: members[i],
          group: { members, rowSpan: members.length, isFirst: i === 0 },
        });
      }
    }
    index = next;
  }
  return result;
}

export function groupedSalesAmount<T>(
  members: T[],
  amountOf: (item: T) => number,
) {
  return members.reduce((sum, item) => sum + amountOf(item), 0);
}
