import * as XLSX from "xlsx";
import { ERP_DRCR, ERP_VOUCHER_CONFIG, ERP_VOUCHER_TEMPLATE_URL } from "@/lib/erp-voucher-config";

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
};

type VoucherCell = string | number;

function toMenuDt(date: string) {
  const digits = date.replace(/\D/g, "");
  if (digits.length >= 8) return digits.slice(0, 8);
  return new Date().toISOString().slice(0, 10).replace(/-/g, "");
}

function vendorCode(row: ErpAccountingRow) {
  const code = row.erp_vendor_code?.trim();
  if (code) return code.slice(0, 10);
  return "";
}

function buildIsuDoc(row: ErpAccountingRow) {
  return [row.billing_month, row.shipper_name, row.manager_name, "물류비 지급"]
    .filter(Boolean)
    .join(" ")
    .slice(0, 100);
}

function buildRmk(row: ErpAccountingRow) {
  return [row.supplier_name, row.description, row.payee_label].filter(Boolean).join(" / ").slice(0, 80);
}

/** 청구 항목 1건 → 전표 라인(차변 비용·부가세 + 대변 지급) */
export function buildErpVoucherLines(rows: ErpAccountingRow[]): VoucherCell[][] {
  const cfg = ERP_VOUCHER_CONFIG;
  const lines: VoucherCell[][] = [];
  let menuSq = 1;

  for (const row of rows) {
    const menuDt = toMenuDt(row.voucher_date);
    const isuDoc = buildIsuDoc(row);
    const rmk = buildRmk(row);
    const trCd = vendorCode(row);
    let lineSq = 1;

    const supply = Number(row.supply_amount || 0);
    const vat = Number(row.vat_amount || 0);
    const total = Number(row.total_amount || 0);

    const base = [menuDt, cfg.inDivCd, cfg.mDivCd, menuSq] as const;

    if (supply > 0) {
      lines.push([
        ...base,
        lineSq++,
        cfg.acctExpense,
        ERP_DRCR.debit,
        rmk,
        supply,
        trCd,
        isuDoc,
        cfg.docuTy,
      ]);
    }
    if (vat > 0) {
      lines.push([...base, lineSq++, cfg.acctVat, ERP_DRCR.debit, rmk, vat, trCd, isuDoc, cfg.docuTy]);
    }
    if (total > 0) {
      lines.push([...base, lineSq++, cfg.acctBank, ERP_DRCR.credit, rmk, total, trCd, isuDoc, cfg.docuTy]);
    }

    menuSq += 1;
  }

  return lines;
}

async function loadTemplateWorkbook() {
  const res = await fetch(ERP_VOUCHER_TEMPLATE_URL);
  if (!res.ok) throw new Error("ERP 전표 양식 파일을 불러오지 못했습니다");
  const buf = await res.arrayBuffer();
  return XLSX.read(buf, { type: "array" });
}

export async function buildErpAccountingWorkbook(rows: ErpAccountingRow[]) {
  const voucherLines = buildErpVoucherLines(rows);
  if (voucherLines.length === 0) throw new Error("전표로 만들 항목이 없습니다");

  const wb = await loadTemplateWorkbook();
  const sheetName = wb.SheetNames[0] ?? "sheet1";
  const templateRows = XLSX.utils.sheet_to_json<VoucherCell[]>(wb.Sheets[sheetName], {
    header: 1,
    defval: "",
  }) as VoucherCell[][];

  const headerRows = templateRows.slice(0, 3);
  const allRows = [...headerRows, ...voucherLines];
  const sheet = XLSX.utils.aoa_to_sheet(allRows);
  wb.Sheets[sheetName] = sheet;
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
