import * as XLSX from "xlsx";
import {
  ERP_DRCR,
  ERP_VOUCHER_CONFIG,
  ERP_VOUCHER_HEADER_ROWS,
  erpVoucherTemplateUrl,
} from "@/lib/erp-voucher-config";

export type ErpPayableSupplier = {
  name: string;
  vendor_code: string | null;
  amount: number;
};

/** 지급자료 출금 1건 = 전표 1건 */
export type ErpPaymentVoucher = {
  voucher_date: string;
  shipper_name: string;
  total_amount: number;
  suppliers: ErpPayableSupplier[];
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

function paymentMemo(shipperName: string) {
  const shipper = shipperName.trim();
  return clip(shipper ? `${shipper} 물류비용 지급` : "물류비용 지급", 80);
}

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
    clip(trCd, 10),
    clip(isuDoc, 100),
    cfg.docuTy,
    "",
    "",
    "",
    clip(trNm, 60),
  ];
}

/**
 * 출금 1건 → 전표 1개.
 * 1행 대변 보통예금(우리은행), 이후 행 차변 미지급금(매입처별 합계).
 */
export function buildErpVoucherLines(vouchers: ErpPaymentVoucher[]): VoucherCell[][] {
  const cfg = ERP_VOUCHER_CONFIG;
  const lines: VoucherCell[][] = [];
  const seqByDate = new Map<string, number>();

  for (const voucher of vouchers) {
    const suppliers = voucher.suppliers.filter((row) => Number(row.amount || 0) !== 0);
    const total = suppliers.reduce((sum, row) => sum + Number(row.amount || 0), 0);
    if (suppliers.length === 0 || total === 0) continue;

    const menuDt = toMenuDt(voucher.voucher_date);
    const menuSq = (seqByDate.get(menuDt) ?? 0) + 1;
    seqByDate.set(menuDt, menuSq);

    const rmk = paymentMemo(voucher.shipper_name);
    let lineSq = 1;

    const bank = signedAmount(ERP_DRCR.credit, total);
    if (bank) {
      lines.push(
        voucherLine(
          menuDt,
          menuSq,
          lineSq++,
          cfg.acctBank,
          bank.drcr,
          rmk,
          bank.amount,
          cfg.bankVendorCode,
          rmk,
          cfg.bankVendorName,
        ),
      );
    }

    const sorted = [...suppliers].sort((a, b) => a.name.localeCompare(b.name, "ko"));
    for (const supplier of sorted) {
      const payable = signedAmount(ERP_DRCR.debit, Number(supplier.amount || 0));
      if (!payable) continue;
      lines.push(
        voucherLine(
          menuDt,
          menuSq,
          lineSq++,
          cfg.acctPayable,
          payable.drcr,
          rmk,
          payable.amount,
          supplier.vendor_code ?? "",
          rmk,
          supplier.name,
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

export async function buildErpAccountingWorkbook(vouchers: ErpPaymentVoucher[]) {
  const voucherLines = buildErpVoucherLines(vouchers);
  if (voucherLines.length === 0) throw new Error("전표로 만들 출금내역이 없습니다");

  const headerRows = await loadTemplateHeaderRows();
  const sheet = XLSX.utils.aoa_to_sheet([...headerRows, ...voucherLines]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "sheet1");
  return wb;
}

export async function downloadErpAccountingExcel(vouchers: ErpPaymentVoucher[], filename?: string) {
  const wb = await buildErpAccountingWorkbook(vouchers);
  const name = filename ?? `자동전표처리_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, name.replace(/[\\/:*?"<>|]/g, "_"));
}

export function erpAccountingSummary(vouchers: ErpPaymentVoucher[]) {
  const voucherLines = buildErpVoucherLines(vouchers);
  const total = vouchers.reduce((sum, row) => sum + Number(row.total_amount || 0), 0);
  return { voucherCount: vouchers.length, lineCount: voucherLines.length, total };
}
