import { InvoiceFileButton } from "@/components/invoice-file-button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isSalesClaimBilled, type BillingItemRow } from "@/lib/billing-queries";
import { BILLING_SALES_COLUMNS_SETUP_HINT } from "@/lib/errors";
import { formatIssueDate, formatKRW } from "@/lib/domain";
import { formatSalesIssueDateDisplay, isSalesIssueScheduled } from "@/lib/sales-invoice";
import { useMemo } from "react";

function supplierNameOf(item: BillingItemRow) {
  return item.supplier?.name ?? item.invoice?.supplier_name ?? "-";
}

function payeeLabelOf(item: BillingItemRow) {
  if (!item.payee) return "-";
  return `${item.payee.payee_name} / ${item.payee.bank_name} ${item.payee.account_number}`;
}

function purchaseIssueDateOf(item: BillingItemRow) {
  return item.invoice?.issue_date ?? "";
}

function isPendingScheduledSales(item: BillingItemRow) {
  return (
    (isSalesIssueScheduled(item.sales_invoice_issue_date) || !item.sales_invoice_issue_date) &&
    !isSalesClaimBilled(item)
  );
}

function salesClaimDateOf(item: BillingItemRow) {
  if (
    isSalesIssueScheduled(item.sales_invoice_issue_date) &&
    (item.sales_confirm_status === "completed" || item.sales_confirmed_at)
  ) {
    return formatIssueDate(item.sales_confirmed_at) || formatSalesIssueDateDisplay(item.sales_invoice_issue_date);
  }
  return formatSalesIssueDateDisplay(item.sales_invoice_issue_date) || "-";
}

function sortBillingItems(a: BillingItemRow, b: BillingItemRow) {
  return (
    purchaseIssueDateOf(a).localeCompare(purchaseIssueDateOf(b)) ||
    supplierNameOf(a).localeCompare(supplierNameOf(b), "ko") ||
    a.sort_order - b.sort_order ||
    a.id.localeCompare(b.id)
  );
}

export function BillingDetailItemsTable({ items }: { items: BillingItemRow[] }) {
  const rows = useMemo(() => [...items].sort(sortBillingItems), [items]);

  return (
    <div className="rounded-xl border overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">#</TableHead>
            <TableHead>매입일</TableHead>
            <TableHead>공급자</TableHead>
            <TableHead className="text-right">공급가액</TableHead>
            <TableHead className="text-right">세액</TableHead>
            <TableHead className="text-right">합계</TableHead>
            <TableHead>입금처</TableHead>
            <TableHead>청구일</TableHead>
            <TableHead className="text-right">청구금액</TableHead>
            <TableHead>OCR 원본</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={10} className="py-10 text-center text-sm text-muted-foreground">
                <p>저장된 상세 항목이 없습니다.</p>
                <p className="mt-2 text-xs">
                  이전 제출 오류로 청구 요약만 저장된 경우입니다. 목록에서 삭제한 뒤 다시 제출해 주세요.
                  <br />
                  {BILLING_SALES_COLUMNS_SETUP_HINT}
                </p>
              </TableCell>
            </TableRow>
          ) : (
            rows.map((item, idx) => {
              const purchaseDate = purchaseIssueDateOf(item);
              const pendingScheduled = isPendingScheduledSales(item);
              return (
                <TableRow
                  key={item.id}
                  className={pendingScheduled ? "bg-red-50/80 dark:bg-red-950/20" : undefined}
                >
                  <TableCell>{idx + 1}</TableCell>
                  <TableCell className="tabular-nums whitespace-nowrap">
                    {purchaseDate ? formatIssueDate(purchaseDate) : "-"}
                  </TableCell>
                  <TableCell>{supplierNameOf(item)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatKRW(item.supply_amount)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatKRW(item.vat_amount)}</TableCell>
                  <TableCell className="text-right tabular-nums font-medium">
                    {formatKRW(item.total_amount)}
                  </TableCell>
                  <TableCell className="min-w-[240px] text-sm text-muted-foreground whitespace-normal break-keep">
                    {payeeLabelOf(item)}
                  </TableCell>
                  {item.sales_invoice_splits?.length ? (
                    <>
                      <TableCell className="tabular-nums whitespace-nowrap">
                        {item.sales_invoice_splits.map((split, i) => (
                          <div
                            key={i}
                            className={isSalesIssueScheduled(split.issue_date) && pendingScheduled ? "font-medium text-red-800 dark:text-red-200" : undefined}
                          >
                            {formatSalesIssueDateDisplay(split.issue_date)}
                          </div>
                        ))}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {item.sales_invoice_splits.map((split, i) => (
                          <div key={i}>{split.amount != null ? formatKRW(split.amount) : "-"}</div>
                        ))}
                        <div className="border-t text-xs text-muted-foreground">
                          합계 {formatKRW(item.sales_invoice_amount ?? 0)}
                        </div>
                      </TableCell>
                    </>
                  ) : (
                    <>
                      <TableCell className={`tabular-nums whitespace-nowrap ${pendingScheduled ? "font-medium text-red-800 dark:text-red-200" : ""}`}>
                        {pendingScheduled ? "발행예정" : salesClaimDateOf(item)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {item.sales_invoice_amount != null ? formatKRW(item.sales_invoice_amount) : "-"}
                      </TableCell>
                    </>
                  )}
                  <TableCell>
                    <InvoiceFileButton path={item.invoice?.source_file_url} />
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}
