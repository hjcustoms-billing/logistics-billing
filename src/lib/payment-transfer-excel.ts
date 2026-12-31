import * as XLSX from "xlsx";
import { accountMatchesBank, fetchBanks } from "@/lib/bank-queries";

export type PaymentTransferRow = {
  billing_month: string;
  manager_name: string | null;
  team_name: string | null;
  supplier_name: string;
  shipper_name: string | null;
  payment_type: string | null;
  payee_name: string;
  bank_name: string;
  bank_code: string | null;
  account_number: string;
  account_holder: string;
  amount: number;
  credit_amount: number;
  memo: string | null;
};

/** 일괄등록양식(건별이체) 물류비 출금계좌 */
export const BULK_TRANSFER_WITHDRAWAL_ACCOUNT = "1005401086498";

const SUMMARY_SHEET = "청구서별 지급처";
const BULK_TRANSFER_SHEET = "건별이체 등록 양식";
const COMPANY_PASSBOOK_MEMO = "관세법인한주";
const PASSBOOK_MEMO_MAX = 10;

const TRANSFER_HEADERS = [
  "출금계좌",
  "입금은행",
  "입금계좌",
  "이체금액",
  "수취인입력",
  "받는분 통장기재내용",
  "보내는분 통장기재내용",
  "집금(CMS)번호",
  "SMS번호",
];

const SUMMARY_HEADERS = [
  "대상 월",
  "팀",
  "담당자",
  "화주",
  "지급처",
  "입금은행",
  "입금계좌",
  "예금주",
  "지급금액",
  "마이너스 차감",
];

function clipChars(value: string, max: number) {
  const chars = [...value];
  return chars.length <= max ? value : chars.slice(0, max).join("");
}

function shortPartyName(value: string, max: number) {
  const cleaned = value
    .replace(/\(주\)|（주）|주식회사|㈜|\(유\)/g, "")
    .replace(/한국/g, "")
    .replace(/\s/g, "")
    .trim();
  return clipChars(cleaned, max);
}

function accountKey(accountNumber: string) {
  return accountNumber.replace(/[\s-]/g, "");
}

/** 양식의 입금은행. 우리은행 → 우리 */
export function formBankName(bankName: string, banks: { name: string }[]) {
  const match = banks.find((bank) => accountMatchesBank(bankName, bank.name));
  const name = (match?.name || bankName || "").trim();
  return name.replace(/은행|뱅크/gi, "").trim() || name;
}

/**
 * 받는분 통장기재내용.
 * 가상계좌는 담당자+화주, 한 계좌에 화주가 여러 명이면 한주/화주, 그 외 거래처는 관세법인한주.
 */
export function recipientPassbookMemos(rows: PaymentTransferRow[], banks: { name: string }[]): string[] {
  const shippersByAccount = new Map<string, Set<string>>();
  for (const row of rows) {
    const key = `${formBankName(row.bank_name, banks)}|${accountKey(row.account_number)}`;
    const shipper = row.shipper_name?.trim() || "";
    if (!accountKey(row.account_number) || !shipper) continue;
    const set = shippersByAccount.get(key) ?? new Set<string>();
    set.add(shipper);
    shippersByAccount.set(key, set);
  }

  return rows.map((row) => {
    if (row.payment_type === "virtual_account") {
      const manager = (row.manager_name || "").replace(/\s/g, "");
      const shipper = shortPartyName(row.shipper_name || row.supplier_name || "", 4);
      return clipChars([manager, shipper].filter(Boolean).join(" "), PASSBOOK_MEMO_MAX);
    }
    const key = `${formBankName(row.bank_name, banks)}|${accountKey(row.account_number)}`;
    const shippers = shippersByAccount.get(key);
    if (shippers && shippers.size > 1) {
      return clipChars(`한주/ ${shortPartyName(row.shipper_name || "", 4)}`, PASSBOOK_MEMO_MAX);
    }
    return COMPANY_PASSBOOK_MEMO;
  });
}

export function buildBillingPayeeSummarySheet(rows: PaymentTransferRow[], banks: { name: string }[]) {
  const sheetRows: (string | number)[][] = [SUMMARY_HEADERS];
  for (const row of rows) {
    sheetRows.push([
      row.billing_month,
      row.team_name || "",
      row.manager_name || "",
      row.shipper_name || "",
      row.payee_name,
      formBankName(row.bank_name, banks),
      accountKey(row.account_number),
      row.account_holder || "",
      Math.round(Number(row.amount || 0)),
      Math.round(Number(row.credit_amount || 0)),
    ]);
  }
  const sheet = XLSX.utils.aoa_to_sheet(sheetRows);
  const range = XLSX.utils.decode_range(sheet["!ref"] || "A1:J1");
  for (let rowIndex = 1; rowIndex <= range.e.r; rowIndex++) {
    const accountAddress = XLSX.utils.encode_cell({ r: rowIndex, c: 6 });
    const accountCell = sheet[accountAddress];
    if (accountCell) {
      accountCell.t = "s";
      accountCell.v = String(accountCell.v ?? "");
      accountCell.z = "@";
    }
    for (const column of [8, 9]) {
      const amountAddress = XLSX.utils.encode_cell({ r: rowIndex, c: column });
      const amountCell = sheet[amountAddress];
      if (amountCell) amountCell.z = "#,##0";
    }
  }
  sheet["!cols"] = [
    { wch: 10 },
    { wch: 12 },
    { wch: 10 },
    { wch: 16 },
    { wch: 16 },
    { wch: 12 },
    { wch: 20 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
  ];
  return sheet;
}

export function buildBulkTransferSheet(rows: PaymentTransferRow[], banks: { name: string }[]) {
  const memos = recipientPassbookMemos(rows, banks);
  const sheetRows: (string | number)[][] = [TRANSFER_HEADERS];

  rows.forEach((row, index) => {
    sheetRows.push([
      BULK_TRANSFER_WITHDRAWAL_ACCOUNT,
      formBankName(row.bank_name, banks),
      accountKey(row.account_number),
      Math.round(Number(row.amount || 0)),
      "",
      memos[index] ?? "",
      "",
      "",
      "",
    ]);
  });

  const sheet = XLSX.utils.aoa_to_sheet(sheetRows);
  const range = XLSX.utils.decode_range(sheet["!ref"] || "A1:I1");
  for (let rowIndex = 1; rowIndex <= range.e.r; rowIndex++) {
    for (const column of [0, 2]) {
      const address = XLSX.utils.encode_cell({ r: rowIndex, c: column });
      const cell = sheet[address];
      if (!cell) continue;
      cell.t = "s";
      cell.v = String(cell.v ?? "");
      cell.z = "@";
    }
    const amountAddress = XLSX.utils.encode_cell({ r: rowIndex, c: 3 });
    const amountCell = sheet[amountAddress];
    if (amountCell) amountCell.z = "#,##0";
  }
  sheet["!cols"] = [
    { wch: 16 },
    { wch: 12 },
    { wch: 20 },
    { wch: 14 },
    { wch: 12 },
    { wch: 22 },
    { wch: 22 },
    { wch: 16 },
    { wch: 12 },
  ];
  return sheet;
}

/** 청구서별 지급처 요약 + 건별이체 등록 양식 */
export async function buildPaymentTransferWorkbook(rows: PaymentTransferRow[]) {
  const banks = await fetchBanks(true);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildBillingPayeeSummarySheet(rows, banks), SUMMARY_SHEET);
  XLSX.utils.book_append_sheet(wb, buildBulkTransferSheet(rows, banks), BULK_TRANSFER_SHEET);
  return wb;
}

export async function downloadPaymentTransferExcel(rows: PaymentTransferRow[], filename?: string) {
  const wb = await buildPaymentTransferWorkbook(rows);
  const name = filename ?? `지급자료_${new Date().toISOString().slice(0, 10)}.xls`;
  XLSX.writeFile(wb, name.replace(/[\\/:*?"<>|]/g, "_"));
}

export function paymentTransferSummary(rows: PaymentTransferRow[]) {
  const total = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  return { count: rows.length, total };
}
