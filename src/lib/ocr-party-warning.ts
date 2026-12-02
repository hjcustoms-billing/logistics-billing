import type { OcrInvoiceItem } from "@/lib/ocr.functions";
import { normalizeBusinessNo } from "@/lib/invoice-sort";
import { formatOurCompanyLabel, isOurCompany } from "@/lib/our-company";

export type OcrRecipientWarning = {
  index: number;
  supplier_name: string;
  supplier_business_no: string;
  recipient_name: string;
  recipient_business_no: string;
  reason: "recipient_not_our_company" | "supplier_is_our_company";
};

/** 매입계산서: 공급받는자가 관세법인한주(211-87-59780)가 아니면 경고 */
export function collectOcrRecipientWarnings(invoices: OcrInvoiceItem[]): OcrRecipientWarning[] {
  const warnings: OcrRecipientWarning[] = [];

  invoices.forEach((inv, index) => {
    const supplier_name = inv.supplier_name.trim() || "미확인";
    const supplier_business_no = inv.supplier_business_no.trim();
    const recipient_name = inv.recipient_name.trim();
    const recipient_business_no = inv.recipient_business_no.trim();
    const hasRecipient = Boolean(recipient_name || normalizeBusinessNo(recipient_business_no));

    if (isOurCompany(supplier_name, supplier_business_no)) {
      warnings.push({
        index,
        supplier_name,
        supplier_business_no,
        recipient_name,
        recipient_business_no,
        reason: "supplier_is_our_company",
      });
      return;
    }

    if (hasRecipient && !isOurCompany(recipient_name, recipient_business_no)) {
      warnings.push({
        index,
        supplier_name,
        supplier_business_no,
        recipient_name,
        recipient_business_no,
        reason: "recipient_not_our_company",
      });
    }
  });

  return warnings;
}

/** @deprecated use collectOcrRecipientWarnings */
export const collectOcrSupplierWarnings = collectOcrRecipientWarnings;

export type OcrSupplierWarning = OcrRecipientWarning;

export function hasOcrSupplierSwappedWarning(warnings: OcrRecipientWarning[]): boolean {
  return warnings.some((w) => w.reason === "supplier_is_our_company");
}

export function formatBizNo(biz: string): string {
  const digits = normalizeBusinessNo(biz);
  if (digits.length !== 10) return biz || "-";
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
}

export function ocrRecipientWarningTitle(warnings: OcrRecipientWarning[]): string {
  return hasOcrSupplierSwappedWarning(warnings) ? "공급자·공급받는자 확인" : "공급받는자 확인";
}

export const ocrSupplierWarningTitle = ocrRecipientWarningTitle;

export function ocrRecipientWarningDescription(warnings: OcrRecipientWarning[]): string {
  if (hasOcrSupplierSwappedWarning(warnings)) {
    return `공급자로 ${formatOurCompanyLabel()}이(가) 인식되었습니다. 공급자·공급받는자가 바뀌었을 수 있습니다.`;
  }
  return `매입계산서의 공급받는자가 ${formatOurCompanyLabel()}이(가) 아닙니다. 계산서를 확인해 주세요.`;
}

export const ocrSupplierWarningDescription = ocrRecipientWarningDescription;

export function describeOcrRecipientWarning(w: OcrRecipientWarning): string {
  if (w.reason === "supplier_is_our_company") {
    return `${w.index + 1}번: 공급자가 ${formatOurCompanyLabel()}로 인식됨 (매입처가 아닐 수 있음)`;
  }
  const recipient = w.recipient_name || formatBizNo(w.recipient_business_no) || "미확인";
  const recipientBiz = w.recipient_business_no ? ` (${formatBizNo(w.recipient_business_no)})` : "";
  return `${w.index + 1}번: 공급받는자 ${recipient}${recipientBiz} · 매입처 ${w.supplier_name}`;
}

export const describeOcrSupplierWarning = describeOcrRecipientWarning;
