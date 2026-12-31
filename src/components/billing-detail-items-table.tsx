import { FitOneLineText } from "@/components/fit-one-line-text";
import { SalesClaimKindBadges } from "@/components/sales-claim-kind-badges";
import { InvoiceFileButton } from "@/components/invoice-file-button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  billingItemPurchaseIssueDate,
  billingItemSupplierName,
  billingItemSupplierSubLabel,
} from "@/lib/billing-item-label";
import { billingItemPayeeKey, billingItemsInTableOrder } from "@/lib/billing-item-order";
import { isSalesClaimBilled, type BillingItemRow } from "@/lib/billing-queries";
import { WfColumn, WfCostAmount, WfCostColumnLabel, WF_COST_TEXT_CLASS } from "@/components/wf-cost-column-label";
import { BILLING_SALES_COLUMNS_SETUP_HINT } from "@/lib/errors";
import { formatAccountNumber, formatIssueDate, formatKRW } from "@/lib/domain";
import { formatSalesIssueDateDisplay, isSalesIssueScheduled } from "@/lib/sales-invoice";
import {
  peersOfBundle,
  representativeSalesParts,
  salesAmountByBundleKey,
  salesBundleKey,
  uniqueBundledSalesTotal,
  withConsecutiveSalesGroups,
} from "@/lib/sales-groups";
import { splitHasPartial, type SalesSplit } from "@/lib/sales-splits";
import { cn } from "@/lib/utils";
import { Fragment, useMemo } from "react";

function supplierNameOf(item: BillingItemRow) {
  return billingItemSupplierName(item);
}

function supplierBizNoOf(item: BillingItemRow) {
  return billingItemSupplierSubLabel(item);
}

function purchaseIssueDateOf(item: BillingItemRow) {
  return billingItemPurchaseIssueDate(item);
}

function payeeKeyOf(item: BillingItemRow) {
  return billingItemPayeeKey(item);
}

function salesPartsOf(item: BillingItemRow): SalesSplit[] {
  if (item.sales_invoice_splits?.length) return item.sales_invoice_splits;
  if (item.sales_invoice_issue_date) {
    return [{ issue_date: item.sales_invoice_issue_date, amount: item.sales_invoice_amount }];
  }
  return [];
}

function visualRowCount(item: BillingItemRow, bundled: boolean) {
  if (bundled) return 1;
  return Math.max(1, salesPartsOf(item).length);
}

function itemSalesAmount(item: BillingItemRow) {
  return salesPartsOf(item).reduce((sum, part) => {
    if (isSalesIssueScheduled(part.issue_date)) return sum;
    return sum + Number(part.amount || 0);
  }, 0);
}

function isPendingScheduledSales(item: BillingItemRow) {
  return (
    (isSalesIssueScheduled(item.sales_invoice_issue_date) || !item.sales_invoice_issue_date) &&
    !isSalesClaimBilled(item)
  );
}

function payeeDestinationSpan(
  rows: { item: BillingItemRow; group: { isFirst: boolean } | null }[],
  index: number,
) {
  const key = payeeKeyOf(rows[index].item);
  const countOf = (row: (typeof rows)[number]) => visualRowCount(row.item, !!row.group);
  if (!key) return { isFirst: true, rowSpan: countOf(rows[index]) };
  if (index > 0 && payeeKeyOf(rows[index - 1].item) === key) return { isFirst: false, rowSpan: 0 };
  let span = 0;
  for (let i = index; i < rows.length; i++) {
    if (payeeKeyOf(rows[i].item) !== key) break;
    span += countOf(rows[i]);
  }
  return { isFirst: true, rowSpan: span };
}

function StackCell({ lines }: { lines: string[] }) {
  const rows = lines.map((line) => line.trim()).filter(Boolean);
  if (rows.length === 0) return <span>-</span>;
  return (
    <div className="stack-cell inline-flex max-w-full flex-col items-center justify-center leading-tight">
      {rows.map((line) => (
        <div key={line} className="stack-line max-w-full overflow-hidden text-ellipsis whitespace-nowrap">
          {line}
        </div>
      ))}
    </div>
  );
}

function PayeeCell({ payee }: { payee: BillingItemRow["payee"] }) {
  if (!payee) return <span>-</span>;
  const number = formatAccountNumber(payee.bank_name, payee.account_number);
  const bankLine = [payee.bank_name?.trim(), number].filter(Boolean).join(" ");
  return <StackCell lines={[bankLine, payee.account_holder?.trim() || ""]} />;
}

function SalesDateLabel({ date, pending }: { date: string; pending: boolean }) {
  if (isSalesIssueScheduled(date)) {
    return (
      <span className={cn("font-medium text-red-700 dark:text-red-300", pending && "text-red-800 dark:text-red-200")}>
        발행예정
      </span>
    );
  }
  return <>{formatSalesIssueDateDisplay(date) || date}</>;
}

export function BillingDetailItemsTable({
  items,
  shipperName = "",
}: {
  items: BillingItemRow[];
  shipperName?: string;
}) {
  const orderedItems = useMemo(() => billingItemsInTableOrder(items), [items]);
  const rows = useMemo(
    () => withConsecutiveSalesGroups(orderedItems, salesBundleKey),
    [orderedItems],
  );
  const amountByKey = useMemo(
    () => salesAmountByBundleKey(orderedItems, salesBundleKey, itemSalesAmount),
    [orderedItems],
  );
  const totals = useMemo(() => {
    const sums = orderedItems.reduce(
      (acc, item) => ({
        supply: acc.supply + Number(item.supply_amount || 0),
        wf: acc.wf + Number(item.wf_amount || 0),
        vat: acc.vat + Number(item.vat_amount || 0),
        total: acc.total + Number(item.total_amount || 0),
      }),
      { supply: 0, wf: 0, vat: 0, total: 0 },
    );
    return {
      ...sums,
      sales: uniqueBundledSalesTotal(orderedItems, salesBundleKey, itemSalesAmount),
    };
  }, [orderedItems]);
  const showWfColumn = totals.wf > 0;
  const detailColSpan = showWfColumn ? 11 : 10;

  return (
    <div className="rounded-2xl border bg-card">
      <Table
        className="w-full table-fixed border-separate border-spacing-0 text-[13px] [&_td]:border-b [&_td]:border-black/[0.08] [&_th]:px-1.5 [&_td]:px-1.5 dark:[&_td]:border-white/15"
        containerClassName="overflow-visible rounded-2xl print:overflow-visible"
      >
        <colgroup>
          <col className="w-[3.5%]" />
          <col className="w-[10%]" />
          <col className={showWfColumn ? "w-[13%]" : "w-[14%]"} />
          <col className="w-[8%]" />
          {showWfColumn ? <col className="w-[7%]" /> : null}
          <col className="w-[7%]" />
          <col className="w-[8.5%]" />
          <col className={showWfColumn ? "w-[15%]" : "w-[16%]"} />
          <col className="w-[10%]" />
          <col className={showWfColumn ? "w-[11%]" : "w-[12%]"} />
          <col className="w-[8.5%]" />
        </colgroup>
        <TableHeader>
          <TableRow className="hover:bg-card">
            <TableHead className="bg-card text-center align-middle border-b border-border">
              연번
            </TableHead>
            <TableHead className="min-w-[7.5rem] bg-card text-center align-middle border-b border-border">
              작성일자
            </TableHead>
            <TableHead className="bg-card text-center align-middle border-b border-border">
              공급자
            </TableHead>
            <TableHead className="bg-card text-center align-middle border-b border-border">
              공급가액
            </TableHead>
            <WfColumn show={showWfColumn}>
              <TableHead className="h-auto py-1.5 bg-card text-center align-middle border-b border-border">
                <WfCostColumnLabel compact />
              </TableHead>
            </WfColumn>
            <TableHead className="bg-card text-center align-middle border-b border-border">
              세액
            </TableHead>
            <TableHead className="bg-card text-center align-middle border-b border-border">
              매입 총합계
            </TableHead>
            <TableHead className="bg-card text-center align-middle border-l border-muted border-b border-border">
              입금처
            </TableHead>
            <TableHead className="min-w-[7.5rem] border-l border-border bg-amber-100 px-1.5 py-2 text-center font-semibold align-middle text-foreground border-b border-border dark:bg-amber-950">
              작성일자
            </TableHead>
            <TableHead className="bg-amber-100 px-1.5 py-2 text-center font-semibold align-middle text-foreground border-b border-border dark:bg-amber-950">
              화주명
            </TableHead>
            <TableHead className="bg-amber-100 px-1.5 py-2 text-center font-semibold align-middle text-foreground border-b border-border dark:bg-amber-950">
              합계 금액
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={detailColSpan} className="py-10 text-center text-sm text-muted-foreground">
                <p>저장된 상세 항목이 없습니다.</p>
                <p className="mt-2 text-xs">
                  이전 제출 오류로 청구 요약만 저장된 경우입니다. 목록에서 삭제한 뒤 다시 제출해 주세요.
                  <br />
                  {BILLING_SALES_COLUMNS_SETUP_HINT}
                </p>
              </TableCell>
            </TableRow>
          ) : (
            rows.map(({ item, group }, idx) => {
              const bundled = !!group;
              const bundleKey = salesBundleKey(item);
              const peers = peersOfBundle(orderedItems, item, salesBundleKey);
              const bundleParts = bundled
                ? representativeSalesParts(peers, salesPartsOf)
                : [];
              const parts = bundled ? [] : salesPartsOf(item);
              const splitCount = Math.max(1, parts.length);
              const pendingScheduled = isPendingScheduledSales(item);
              const payeeSpan = payeeDestinationSpan(rows, idx);
              const groupStart = idx > 0 && payeeKeyOf(item) !== payeeKeyOf(rows[idx - 1].item);
              const recipient =
                peers.find((row) => row.sales_invoice_recipient?.trim())?.sales_invoice_recipient?.trim() ||
                shipperName ||
                "-";
              const bundleAmount = bundleKey ? amountByKey.get(bundleKey) || 0 : itemSalesAmount(item);
              const bundleDate = item.sales_invoice_issue_date ?? "";
              const claimPartial = bundled
                ? (group?.members ?? [item]).some((member) => splitHasPartial(salesPartsOf(member)))
                : splitHasPartial(parts);
              const claimSplitCount = bundled ? Math.max(bundleParts.length, bundleDate ? 1 : 0) : Math.max(parts.length, 1);

              return (
                <Fragment key={item.id}>
                  {Array.from({ length: splitCount }, (_, splitIndex) => {
                    const split = parts[splitIndex];
                    const isFirstSplit = splitIndex === 0;
                    return (
                      <TableRow
                        key={`${item.id}-${splitIndex}`}
                        className={cn(
                          "min-h-[52px] hover:bg-transparent",
                          isFirstSplit && groupStart && "border-t-2 border-muted",
                        )}
                      >
                        {isFirstSplit ? (
                          <>
                            <TableCell
                              rowSpan={splitCount}
                              className="align-middle text-center tabular-nums"
                            >
                              {idx + 1}
                            </TableCell>
                            <TableCell
                              rowSpan={splitCount}
                              className="min-w-[7.5rem] align-middle text-center tabular-nums whitespace-nowrap"
                            >
                              {purchaseIssueDateOf(item) ? formatIssueDate(purchaseIssueDateOf(item)) : "-"}
                            </TableCell>
                            <TableCell
                              rowSpan={splitCount}
                              className="align-middle font-medium text-center"
                            >
                              <div className="stack-cell inline-flex max-w-full flex-col items-center justify-center leading-tight">
                                <div className="flex max-w-full items-center justify-center gap-0.5">
                                  <FitOneLineText text={supplierNameOf(item)} />
                                  {item.invoice?.source_file_url ? (
                                    <span className="inline-flex shrink-0 items-center print:hidden">
                                      <InvoiceFileButton path={item.invoice.source_file_url} iconOnly />
                                    </span>
                                  ) : null}
                                </div>
                                <div className="stack-line max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-xs font-normal text-muted-foreground">
                                  {supplierBizNoOf(item) || "-"}
                                </div>
                              </div>
                            </TableCell>
                            <TableCell
                              rowSpan={splitCount}
                              className="align-middle text-center tabular-nums whitespace-nowrap"
                            >
                              {formatKRW(item.supply_amount)}
                            </TableCell>
                            <WfColumn show={showWfColumn}>
                              <TableCell
                                rowSpan={splitCount}
                                className="align-middle text-center tabular-nums whitespace-nowrap"
                              >
                                <WfCostAmount amount={item.wf_amount} filePath={item.invoice?.wf_file_url} />
                              </TableCell>
                            </WfColumn>
                            <TableCell
                              rowSpan={splitCount}
                              className="align-middle text-center tabular-nums whitespace-nowrap"
                            >
                              {formatKRW(item.vat_amount)}
                            </TableCell>
                            <TableCell
                              rowSpan={splitCount}
                              className="align-middle text-center tabular-nums font-semibold whitespace-nowrap"
                            >
                              {formatKRW(item.total_amount)}
                            </TableCell>
                            {payeeSpan.isFirst ? (
                              <TableCell
                                rowSpan={payeeSpan.rowSpan}
                                className="align-middle px-1.5 text-center text-sm leading-snug border-l border-muted"
                              >
                                <PayeeCell payee={item.payee} />
                              </TableCell>
                            ) : null}
                          </>
                        ) : null}
                        {group && !group.isFirst ? null : bundled && bundleParts.length >= 2 ? (
                          <>
                            <TableCell
                              rowSpan={group?.rowSpan}
                              className="min-w-[7.5rem] align-middle px-1.5 border-l border-border bg-amber-50/80 text-center tabular-nums whitespace-nowrap dark:bg-amber-950/25"
                            >
                              <div className="flex flex-col">
                                {bundleParts.map((part, partIndex) => (
                                  <div
                                    key={`${item.id}-date-${partIndex}`}
                                    className={cn("py-0.5", partIndex > 0 && "border-t border-border")}
                                  >
                                    <SalesDateLabel date={part.issue_date} pending={pendingScheduled} />
                                  </div>
                                ))}
                              </div>
                            </TableCell>
                            <TableCell
                              rowSpan={group?.rowSpan}
                              className="align-middle px-1.5 bg-amber-50/80 text-center break-words leading-tight dark:bg-amber-950/25"
                            >
                              <div className="flex flex-col items-center gap-1">
                                <span>{recipient}</span>
                                <SalesClaimKindBadges splitCount={claimSplitCount} partial={claimPartial} />
                              </div>
                            </TableCell>
                            <TableCell
                              rowSpan={group?.rowSpan}
                              className="align-middle px-1.5 bg-amber-50/80 text-center tabular-nums whitespace-nowrap dark:bg-amber-950/25"
                            >
                              <div className="flex flex-col">
                                {bundleParts.map((part, partIndex) => (
                                  <div
                                    key={`${item.id}-amt-${partIndex}`}
                                    className={cn("py-0.5", partIndex > 0 && "border-t border-border")}
                                  >
                                    {part.amount != null && part.amount > 0
                                      ? formatKRW(part.amount)
                                      : bundleAmount > 0
                                        ? formatKRW(bundleAmount)
                                        : "-"}
                                  </div>
                                ))}
                              </div>
                            </TableCell>
                          </>
                        ) : bundled ? (
                          <>
                            <TableCell
                              rowSpan={group?.rowSpan}
                              className="min-w-[7.5rem] align-middle px-1.5 border-l border-border bg-amber-50/80 text-center tabular-nums whitespace-nowrap dark:bg-amber-950/25"
                            >
                              {bundleDate ? (
                                <SalesDateLabel date={bundleDate} pending={pendingScheduled} />
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="border-amber-500 text-amber-700 dark:text-amber-400"
                                >
                                  미지정
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell
                              rowSpan={group?.rowSpan}
                              className="align-middle px-1.5 bg-amber-50/80 text-center break-words leading-tight dark:bg-amber-950/25"
                            >
                              <div className="flex flex-col items-center gap-1">
                                <span>{recipient}</span>
                                <SalesClaimKindBadges splitCount={claimSplitCount} partial={claimPartial} />
                              </div>
                            </TableCell>
                            <TableCell
                              rowSpan={group?.rowSpan}
                              className="align-middle px-1.5 bg-amber-50/80 text-center tabular-nums whitespace-nowrap dark:bg-amber-950/25"
                            >
                              {bundleAmount > 0 ? formatKRW(bundleAmount) : "-"}
                            </TableCell>
                          </>
                        ) : split ? (
                          <>
                            <TableCell
                              className={cn(
                                "min-w-[7.5rem] align-middle px-1.5 border-l border-border bg-amber-50/80 text-center tabular-nums whitespace-nowrap dark:bg-amber-950/25",
                                splitIndex > 0 && "border-t border-border",
                              )}
                            >
                              <SalesDateLabel date={split.issue_date} pending={pendingScheduled} />
                            </TableCell>
                            <TableCell
                              className={cn(
                                "align-middle px-1.5 bg-amber-50/80 text-center break-words leading-tight dark:bg-amber-950/25",
                                splitIndex > 0 && "border-t border-border",
                              )}
                              >
                              <div className="flex flex-col items-center gap-1">
                                <span>{recipient}</span>
                                {splitIndex === 0 ? (
                                  <SalesClaimKindBadges splitCount={claimSplitCount} partial={claimPartial} />
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell
                              className={cn(
                                "align-middle px-1.5 bg-amber-50/80 text-center tabular-nums whitespace-nowrap dark:bg-amber-950/25",
                                splitIndex > 0 && "border-t border-border",
                              )}
                            >
                              {split.amount != null && split.amount > 0
                                ? formatKRW(split.amount)
                                : bundleAmount > 0
                                  ? formatKRW(bundleAmount)
                                  : "-"}
                            </TableCell>
                          </>
                        ) : (
                          <>
                            <TableCell className="min-w-[7.5rem] align-middle px-1.5 border-l border-border bg-amber-50/80 text-center tabular-nums dark:bg-amber-950/25">
                              <Badge
                                variant="outline"
                                className="border-amber-500 text-amber-700 dark:text-amber-400"
                              >
                                미지정
                              </Badge>
                            </TableCell>
                            <TableCell className="align-middle px-1.5 bg-amber-50/80 text-center break-words leading-tight dark:bg-amber-950/25">
                              {recipient}
                            </TableCell>
                            <TableCell className="align-middle px-1.5 bg-amber-50/80 text-center tabular-nums whitespace-nowrap dark:bg-amber-950/25">
                              -
                            </TableCell>
                          </>
                        )}
                      </TableRow>
                    );
                  })}
                </Fragment>
              );
            })
          )}
        </TableBody>
        {rows.length > 0 && (
          <TableFooter className="bg-muted">
            <TableRow className="h-11 bg-muted hover:bg-muted border-t-2">
              <TableCell colSpan={3} className="text-center whitespace-nowrap">
                합계 · {rows.length}건
              </TableCell>
              <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(totals.supply)}</TableCell>
              <WfColumn show={showWfColumn}>
                <TableCell className={cn("text-center tabular-nums whitespace-nowrap", WF_COST_TEXT_CLASS)}>{formatKRW(totals.wf)}</TableCell>
              </WfColumn>
              <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(totals.vat)}</TableCell>
              <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(totals.total)}</TableCell>
              <TableCell />
              <TableCell />
              <TableCell />
              <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(totals.sales)}</TableCell>
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </div>
  );
}
