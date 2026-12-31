import {
  billingItemPurchaseIssueDate,
  billingItemSupplierName,
  billingItemSupplierSubLabel,
} from "@/lib/billing-item-label";
import { billingItemsInTableOrder } from "@/lib/billing-item-order";
import { teamNameFromBilling, type BillingDetail, type BillingItemRow } from "@/lib/billing-queries";
import { formatAccountNumber, formatIssueDate, formatKRW, formatYearMonth } from "@/lib/domain";
import { formatSalesIssueDateDisplay, isSalesIssueScheduled } from "@/lib/sales-invoice";
import { invoiceRemarksText } from "@/lib/invoice-remarks";
import { formatWfCostAmount, WF_COST_COLUMN_LABEL } from "@/lib/wf-cost";

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function payeeHtml(item: BillingItemRow) {
  const payee = item.payee;
  if (!payee) return "-";
  const number = formatAccountNumber(payee.bank_name, payee.account_number);
  const bankLine = [payee.bank_name?.trim(), number].filter(Boolean).join(" ");
  const holder = payee.account_holder?.trim() ?? "";
  if (!bankLine && !holder) return "-";
  return `<div class="stack">${escapeHtml(bankLine || "-")}<br /><span class="sub">${escapeHtml(holder || "-")}</span></div>`;
}

function salesParts(item: BillingItemRow) {
  if (item.sales_invoice_splits?.length) return item.sales_invoice_splits;
  if (item.sales_invoice_issue_date) {
    return [{ issue_date: item.sales_invoice_issue_date, amount: item.sales_invoice_amount }];
  }
  return [];
}

function salesDateText(item: BillingItemRow) {
  const parts = salesParts(item);
  if (parts.length === 0) return "미지정";
  return parts
    .map((part) =>
      isSalesIssueScheduled(part.issue_date)
        ? "발행예정"
        : formatSalesIssueDateDisplay(part.issue_date) || part.issue_date || "-",
    )
    .join(", ");
}

function salesAmountText(item: BillingItemRow) {
  const parts = salesParts(item);
  const total = parts.reduce((sum, part) => {
    if (isSalesIssueScheduled(part.issue_date)) return sum;
    return sum + Number(part.amount || 0);
  }, 0);
  return total > 0 ? formatKRW(total) : "-";
}

/** 작성내역과 같은 열 구성의 청구서 HTML (ZIP에 넣기 위한 단독 파일) */
export function buildBillingStatementHtml(detail: BillingDetail) {
  const items = billingItemsInTableOrder(detail.items);
  const showWf = items.some((item) => Number(item.wf_amount || 0) > 0);
  const shipper = detail.shipper?.name || "-";
  const totals = items.reduce(
    (acc, item) => ({
      supply: acc.supply + Number(item.supply_amount || 0),
      wf: acc.wf + Number(item.wf_amount || 0),
      vat: acc.vat + Number(item.vat_amount || 0),
      total: acc.total + Number(item.total_amount || 0),
      sales:
        acc.sales +
        salesParts(item).reduce((sum, part) => {
          if (isSalesIssueScheduled(part.issue_date)) return sum;
          return sum + Number(part.amount || 0);
        }, 0),
    }),
    { supply: 0, wf: 0, vat: 0, total: 0, sales: 0 },
  );

  const body = items
    .map((item, idx) => {
      const supplier = `<div class="stack">${escapeHtml(billingItemSupplierName(item))}<br /><span class="sub">${escapeHtml(
        billingItemSupplierSubLabel(item) || "-",
      )}</span></div>`;
      return `<tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(purchaseDate(item))}</td>
        <td>${supplier}</td>
        <td class="num">${formatKRW(item.supply_amount)}</td>
        ${showWf ? `<td class="num wf">${escapeHtml(formatWfCostAmount(item.wf_amount))}</td>` : ""}
        <td class="num">${formatKRW(item.vat_amount)}</td>
        <td class="num"><b>${formatKRW(item.total_amount)}</b></td>
        <td>${escapeHtml(invoiceRemarksText(item.invoice) || "-")}</td>
        <td>${payeeHtml(item)}</td>
        <td class="sales">${escapeHtml(salesDateText(item))}</td>
        <td class="sales">${escapeHtml(item.sales_invoice_recipient?.trim() || shipper)}</td>
        <td class="sales num">${salesAmountText(item)}</td>
      </tr>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<title>물류비용 청구서 ${escapeHtml(formatYearMonth(detail.billing_month) || detail.billing_month)}</title>
<style>
  body { font-family: "Malgun Gothic", sans-serif; color: #111; margin: 16px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  .meta { font-size: 13px; margin-bottom: 16px; color: #333; }
  @page { size: A4 landscape; margin: 6mm; }
  table { border-collapse: collapse; width: max-content; table-layout: auto; font-size: 11px; }
  th, td {
    border: 1px solid #ccc;
    padding: 4px 6px;
    text-align: center;
    vertical-align: middle;
    overflow: visible;
    white-space: nowrap;
  }
  th:nth-child(2), td:nth-child(2) { min-width: 7.5em; }
  th { background: #f4f4f5; }
  th.sales, td.sales { background: #fef3c7; }
  .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .wf { color: #92400e; }
  .sub { color: #6b7280; font-size: 11px; font-weight: normal; }
  .stack { line-height: 1.25; }
  tfoot td { background: #f4f4f5; font-weight: 600; }
</style>
</head>
<body>
  <h1>물류비용 청구서</h1>
  <p class="meta">
    대상 월 ${escapeHtml(formatYearMonth(detail.billing_month) || detail.billing_month)}
    · 화주 ${escapeHtml(shipper)}
    · 팀 ${escapeHtml(teamNameFromBilling(detail) || "-")}
    · 담당자 ${escapeHtml(detail.manager_name || "-")}
    · 공급가액 ${formatKRW(detail.total_supply)}원
    · 부가세 ${formatKRW(detail.total_vat)}원
    · 매입 합계 ${formatKRW(detail.total_amount)}원
  </p>
  <table>
    <thead>
      <tr>
        <th>연번</th>
        <th>작성일자</th>
        <th>공급자</th>
        <th>공급가액</th>
        ${showWf ? `<th class="wf">${escapeHtml(WF_COST_COLUMN_LABEL)}<br /><span class="sub">세액 없음</span></th>` : ""}
        <th>세액</th>
        <th>매입 총합계</th>
        <th>비고</th>
        <th>입금처</th>
        <th class="sales">작성일자</th>
        <th class="sales">화주명</th>
        <th class="sales">합계 금액</th>
      </tr>
    </thead>
    <tbody>
      ${body}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="3">합계 · ${items.length}건</td>
        <td class="num">${formatKRW(totals.supply)}</td>
        ${showWf ? `<td class="num wf">${formatKRW(totals.wf)}</td>` : ""}
        <td class="num">${formatKRW(totals.vat)}</td>
        <td class="num">${formatKRW(totals.total)}</td>
        <td></td>
        <td></td>
        <td class="sales"></td>
        <td class="sales"></td>
        <td class="sales num">${formatKRW(totals.sales)}</td>
      </tr>
    </tfoot>
  </table>
</body>
</html>`;
}

function purchaseDate(item: BillingItemRow) {
  const date = billingItemPurchaseIssueDate(item);
  return date ? formatIssueDate(date) : "-";
}
