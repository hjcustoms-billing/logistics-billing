import * as XLSX from "xlsx";
import { formatIssueDate, formatKRW } from "./domain";

export const BILLING_TEMPLATE_URL = "/templates/한주물류비-신청서-양식.xlsx";

type ExportItem = {
  sort_order: number;
  issue_date?: string | null;
  supplier_name?: string | null;
  supply_amount: number;
  vat_amount: number;
  total_amount: number;
  payee_label?: string | null;
  description?: string | null;
  invoice_issue_date?: string | null;
  invoice_recipient?: string | null;
  invoice_amount?: number | null;
};

type ExportBilling = {
  billing_month: string;
  issue_date: string;
  team_name?: string | null;
  manager_name?: string | null;
  shipper_name?: string | null;
  items: ExportItem[];
};

const HEADERS = [
  "연번",
  "작성일자",
  "공급자",
  "공급가액",
  "세 액",
  "총합계",
  "입금처",
  "비    고",
  "발행일자",
  "공급받는자",
  "발행금액",
];

function emptyGrid() {
  const rows: (string | number)[][] = Array.from({ length: 27 }, () => Array(11).fill(""));
  rows[0][0] = "물류비용 청구서";
  rows[2][1] = "부 서";
  rows[2][4] = "작성자";
  rows[2][6] = "(서명)";
  HEADERS.forEach((h, i) => {
    rows[4][i] = h;
  });
  for (let i = 0; i < 20; i++) rows[5 + i][0] = i + 1;
  rows[26][1] = "합  계";
  return rows;
}

export function buildBillingWorkbook(data: ExportBilling) {
  const rows = emptyGrid();
  rows[2][2] = data.team_name ?? "";
  rows[2][5] = data.manager_name ?? "";

  let totalSupply = 0;
  let totalVat = 0;
  let totalAmount = 0;
  let totalInvoice = 0;

  data.items.slice(0, 20).forEach((item, idx) => {
    const r = 5 + idx;
    rows[r][0] = item.sort_order + 1;
    rows[r][1] = formatIssueDate(item.issue_date ?? data.issue_date);
    rows[r][2] = item.supplier_name ?? "";
    rows[r][3] = Number(item.supply_amount || 0);
    rows[r][4] = Number(item.vat_amount || 0);
    rows[r][5] = Number(item.total_amount || 0);
    rows[r][6] = item.payee_label ?? "";
    rows[r][7] = item.description ?? "";
    rows[r][8] = item.invoice_issue_date?.includes(",")
      ? item.invoice_issue_date
      : formatIssueDate(item.invoice_issue_date);
    rows[r][9] = item.invoice_recipient ?? "";
    rows[r][10] = item.invoice_amount ?? "";

    totalSupply += Number(item.supply_amount || 0);
    totalVat += Number(item.vat_amount || 0);
    totalAmount += Number(item.total_amount || 0);
    totalInvoice += Number(item.invoice_amount || 0);
  });

  rows[26][3] = totalSupply;
  rows[26][4] = totalVat;
  rows[26][5] = totalAmount;
  rows[26][10] = totalInvoice;

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  for (let r = 5; r <= 26; r++) {
    for (const c of [3, 4, 5, 10]) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })];
      if (cell && typeof cell.v === "number") cell.z = "#,##0";
    }
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "물류비 청구서");
  return wb;
}

export function downloadBillingExcel(data: ExportBilling, filename?: string) {
  const wb = buildBillingWorkbook(data);
  const name =
    filename ??
    `물류비용청구서_${data.billing_month}_${data.shipper_name ?? "화주"}.xlsx`;
  XLSX.writeFile(wb, name.replace(/[\\/:*?"<>|]/g, "_"));
}

export function formatPayeeLabel(account?: {
  payee_name: string;
  bank_name: string;
  account_number: string;
  account_holder: string;
} | null) {
  if (!account) return "";
  return `${account.payee_name} / ${account.bank_name} ${account.account_number} (${account.account_holder})`;
}

export function billingExportSummary(data: ExportBilling) {
  const supply = data.items.reduce((s, i) => s + Number(i.supply_amount || 0), 0);
  const vat = data.items.reduce((s, i) => s + Number(i.vat_amount || 0), 0);
  return `${formatKRW(supply)}원 + VAT ${formatKRW(vat)}원`;
}
