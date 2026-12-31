import * as XLSX from "xlsx";
import {
  ERP_DRCR,
  ERP_VOUCHER_CONFIG,
  ERP_VOUCHER_HEADER_ROWS,
  erpVoucherTemplateUrl,
} from "@/lib/erp-voucher-config";

export type ErpAccountingRow = {
  voucher_date: string;
  billing_month: string;
  manager_name: string | null;
  team_name: string | null;
  supplier_name: string;
  supplier_business_no: string | null;
  erp_vendor_code: string | null;
  supply_amount: number;
  vat_amount: number;
  total_amount: number;
  payee_label: string | null;
  description: string | null;
  shipper_name: string | null;
  status_label: string;
  evidence_code?: string | null;
};

type VoucherCell = string | number;

function clip(value: string, max: number) {
  return value.slice(0, max);
}

function toMenuDt(date: string) {
  const digits = date.replace(/\D/g, "");
  if (digits.length >= 8) return digits.slice(0, 8);
  return new Date().toISOString().slice(0, 10).replace(/-/g, "");
}

function vendorCode(row: ErpAccountingRow) {
  return clip((row.erp_vendor_code ?? "").trim(), 10);
}

function buildIsuDoc(row: ErpAccountingRow) {
  return clip(
    [row.billing_month, row.shipper_name, row.manager_name, "물류비 지급"].filter(Boolean).join(" "),
    100,
  );
}

function buildRmk(row: ErpAccountingRow) {
  return clip([row.supplier_name, row.description, row.payee_label].filter(Boolean).join(" / "), 80);
}

function vendorName(row: ErpAccountingRow) {
  return clip((row.supplier_name ?? "").trim(), 60);
}

function evidenceCode(row: ErpAccountingRow) {
  const code = (row.evidence_code ?? "").trim();
  if (code) return clip(code, 4);
  return "";
}

/** 금액이 음수면 차·대를 바꿔 양수로 넣는다 (수정세금계산서). */
function signedAmount(drcr: number, amount: number) {
  if (!Number.isFinite(amount) || amount === 0) return null;
  if (amount > 0) return { drcr, amount };
  return {
    drcr: drcr === ERP_DRCR.debit ? ERP_DRCR.credit : ERP_DRCR.debit,
    amount: Math.abs(amount),
  };
}

function voucherLine(
  menuDt: string,
  menuSq: number,
  lineSq: number,
  acct: string,
  drcr: number,
  rmk: string,
  amount: number,
  trCd: string,
  isuDoc: string,
  attrCd: string,
  trNm: string,
): VoucherCell[] {
  const cfg = ERP_VOUCHER_CONFIG;
  return [
    menuDt,
    cfg.inDivCd,
    menuSq,
    lineSq,
    acct,
    drcr,
    rmk,
    amount,
    trCd,
    isuDoc,
    cfg.docuTy,
    "",
    attrCd,
    "",
    trNm,
  ];
}

/** 청구 항목 1건 → 전표 라인(차변 비용·부가세 + 대변 미지급금) */
export function buildErpVoucherLines(rows: ErpAccountingRow[]): VoucherCell[][] {
  const cfg = ERP_VOUCHER_CONFIG;
  const lines: VoucherCell[][] = [];
  const seqByDate = new Map<string, number>();

  for (const row of rows) {
    const supply = Number(row.supply_amount || 0);
    const vat = Number(row.vat_amount || 0);
    const total = Number(row.total_amount || 0);
    if (supply === 0 && vat === 0 && total === 0) continue;

    const menuDt = toMenuDt(row.voucher_date);
    const menuSq = (seqByDate.get(menuDt) ?? 0) + 1;
    seqByDate.set(menuDt, menuSq);

    const isuDoc = buildIsuDoc(row);
    const rmk = buildRmk(row);
    const trCd = vendorCode(row);
    const trNm = vendorName(row);
    const attrCd = evidenceCode(row);
    let lineSq = 1;

    const expense = signedAmount(ERP_DRCR.debit, supply);
    if (expense) {
      lines.push(
        voucherLine(menuDt, menuSq, lineSq++, cfg.acctExpense, expense.drcr, rmk, expense.amount, trCd, isuDoc, attrCd, trNm),
      );
    }
    const vatLine = signedAmount(ERP_DRCR.debit, vat);
    if (vatLine) {
      lines.push(
        voucherLine(menuDt, menuSq, lineSq++, cfg.acctVat, vatLine.drcr, rmk, vatLine.amount, trCd, isuDoc, attrCd, trNm),
      );
    }
    const payable = signedAmount(ERP_DRCR.credit, total);
    if (payable) {
      lines.push(
        voucherLine(
          menuDt,
          menuSq,
          lineSq++,
          cfg.acctPayable,
          payable.drcr,
          rmk,
          payable.amount,
          trCd,
          isuDoc,
          attrCd,
          trNm,
        ),
      );
    }
  }

  return lines;
}

async function loadTemplateHeaderRows(): Promise<VoucherCell[][]> {
  try {
    const res = await fetch(erpVoucherTemplateUrl());
    if (!res.ok) return ERP_VOUCHER_HEADER_ROWS;
    const buf = await res.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array" });
    const sheetName = wb.SheetNames[0];
    if (!sheetName) return ERP_VOUCHER_HEADER_ROWS;
    const templateRows = XLSX.utils.sheet_to_json<VoucherCell[]>(wb.Sheets[sheetName], {
      header: 1,
      defval: "",
    }) as VoucherCell[][];
    const headerRows = templateRows.slice(0, 3);
    if (headerRows.length < 2) return ERP_VOUCHER_HEADER_ROWS;
    return headerRows;
  } catch {
    return ERP_VOUCHER_HEADER_ROWS;
  }
}

export async function buildErpAccountingWorkbook(rows: ErpAccountingRow[]) {
  const voucherLines = buildErpVoucherLines(rows);
  if (voucherLines.length === 0) throw new Error("전표로 만들 항목이 없습니다");

  const headerRows = await loadTemplateHeaderRows();
  const sheet = XLSX.utils.aoa_to_sheet([...headerRows, ...voucherLines]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "sheet1");
  return wb;
}

export async function downloadErpAccountingExcel(rows: ErpAccountingRow[], filename?: string) {
  const wb = await buildErpAccountingWorkbook(rows);
  const name = filename ?? `자동전표처리_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, name.replace(/[\\/:*?"<>|]/g, "_"));
}

export function erpAccountingSummary(rows: ErpAccountingRow[]) {
  const voucherLines = buildErpVoucherLines(rows);
  const total = rows.reduce((sum, row) => sum + Number(row.total_amount || 0), 0);
  return { itemCount: rows.length, lineCount: voucherLines.length, total };
}
