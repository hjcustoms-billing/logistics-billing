import type { SalesSplit } from "@/lib/sales-splits";

/** 같은 매출 작성일자(또는 같은 분할 일자 목록)면 한 번에 반영한 묶음으로 본다 */
export function salesDatesKey(splits: SalesSplit[] | null | undefined, issueDate?: string | null) {
  if (splits && splits.length >= 2) return splits.map((row) => row.issue_date).join("|");
  return issueDate?.trim() || "";
}

export function salesBundleKey(item: {
  sales_invoice_issue_date?: string | null;
  sales_invoice_splits?: SalesSplit[] | null;
}): string {
  return salesDatesKey(item.sales_invoice_splits, item.sales_invoice_issue_date);
}

/** 묶음 안에서는 금액이 들어 있는 행의 분할 목록을 대표값으로 쓴다 */
export function representativeSalesParts<T>(members: T[], partsOf: (item: T) => SalesSplit[]) {
  let best: SalesSplit[] = [];
  let bestAmount = -1;
  for (const member of members) {
    const parts = partsOf(member);
    const amount = parts.reduce((sum, part) => sum + Number(part.amount || 0), 0);
    if (parts.length > best.length || (parts.length === best.length && amount > bestAmount)) {
      best = parts;
      bestAmount = amount;
    }
  }
  return best;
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
