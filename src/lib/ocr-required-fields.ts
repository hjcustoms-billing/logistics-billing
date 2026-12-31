import type { OcrInvoiceItem } from "@/lib/ocr.functions";
import { normalizeBusinessNo } from "@/lib/invoice-sort";

/** 전자세금계산서 필요적 기재사항(합계금액 제외) */
export const OCR_REQUIRED_FIELD_LABELS = {
  supplier_business_no: "공급자 사업자등록번호",
  supplier_name: "공급자 상호",
  recipient_business_no: "공급받는자 사업자등록번호",
  recipient_name: "공급받는자 상호",
  supply_amount: "공급가액",
  issue_date: "작성연월일",
} as const;

export const OCR_FIRE_REQUIRED_FIELD_LABELS = {
  supplier_name: "보험사/수취인",
  issue_date: "납부일",
  amount: "보험료",
} as const;

export type OcrRequiredFieldKey = keyof typeof OCR_REQUIRED_FIELD_LABELS;
export type OcrFireRequiredFieldKey = keyof typeof OCR_FIRE_REQUIRED_FIELD_LABELS;

export type OcrRequiredFieldIssue = {
  index: number;
  supplierHint: string;
  kind: "tax_invoice" | "fire_insurance";
  missing: string[];
  /** 같은 서류에서 읽힌 값(무엇이 읽혔고 무엇이 빠졌는지 비교용) */
  recognized: string[];
};

function recognizedSummary(inv: OcrInvoiceItem): string[] {
  const out: string[] = [];
  const biz = (v: string) => (normalizeBusinessNo(v) ? `(${v.trim()})` : "");
  if (inv.supplier_name.trim() || inv.supplier_business_no.trim()) {
    out.push(`공급자 ${inv.supplier_name.trim()}${biz(inv.supplier_business_no)}`.trim());
  }
  if (inv.recipient_name.trim() || inv.recipient_business_no.trim()) {
    out.push(`공급받는자 ${inv.recipient_name.trim()}${biz(inv.recipient_business_no)}`.trim());
  }
  if (inv.issue_date.trim()) out.push(`작성일 ${inv.issue_date.trim()}`);
  if (typeof inv.supply_amount === "number") out.push(`공급가액 ${inv.supply_amount.toLocaleString("ko-KR")}`);
  if (typeof inv.vat_amount === "number") out.push(`부가세 ${inv.vat_amount.toLocaleString("ko-KR")}`);
  if (typeof inv.total_amount === "number") out.push(`합계 ${inv.total_amount.toLocaleString("ko-KR")}`);
  return out;
}

function hasReadableName(value: string | null | undefined) {
  return Boolean(value?.trim());
}

function hasReadableBizNo(value: string | null | undefined) {
  return normalizeBusinessNo(value).length === 10;
}

function hasReadableIssueDate(value: string | null | undefined) {
  return /^\d{4}-\d{2}-\d{2}$/.test((value ?? "").trim());
}

function hasReadableAmount(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) && value !== 0;
}

export function isOcrFireInsurance(inv: OcrInvoiceItem) {
  return inv.document_kind === "fire_insurance";
}

/** 화재보험료 금액. 읽힌 값이 하나도 없으면 null, 0원이면 0. 마이너스는 그대로 둔다. */
function fireInsuranceAmount(inv: OcrInvoiceItem): number | null {
  const candidates = [inv.total_amount, inv.supply_amount].filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v),
  );
  if (candidates.length === 0) return null;
  return candidates.find((v) => v !== 0) ?? 0;
}

/** 보험료가 0원인 화재보험료는 내역에 추가하지 않고 무시한다 */
export function isZeroAmountFireInsurance(inv: OcrInvoiceItem) {
  return isOcrFireInsurance(inv) && fireInsuranceAmount(inv) === 0;
}

export function missingOcrRequiredFields(inv: OcrInvoiceItem): OcrRequiredFieldKey[] {
  const missing: OcrRequiredFieldKey[] = [];
  if (!hasReadableBizNo(inv.supplier_business_no)) missing.push("supplier_business_no");
  if (!hasReadableName(inv.supplier_name)) missing.push("supplier_name");
  if (!hasReadableBizNo(inv.recipient_business_no)) missing.push("recipient_business_no");
  if (!hasReadableName(inv.recipient_name)) missing.push("recipient_name");
  if (!hasReadableAmount(inv.supply_amount)) missing.push("supply_amount");
  // 세액(부가세)은 0원이거나 없어도 영세율 세금계산서일 수 있으므로 필수로 보지 않는다
  if (!hasReadableIssueDate(inv.issue_date)) missing.push("issue_date");
  return missing;
}

export function missingOcrFireInsuranceFields(inv: OcrInvoiceItem): OcrFireRequiredFieldKey[] {
  const missing: OcrFireRequiredFieldKey[] = [];
  if (!hasReadableName(inv.supplier_name)) missing.push("supplier_name");
  if (!hasReadableIssueDate(inv.issue_date)) missing.push("issue_date");
  // 0원은 오류가 아니라 무시 대상(isZeroAmountFireInsurance). 금액을 전혀 못 읽은 경우만 오류
  if (fireInsuranceAmount(inv) === null) missing.push("amount");
  return missing;
}

/** 빈 장·잡음. 필수 항목이 거의 없으면 계산서가 아니라 스캔 공백으로 본다. */
export function isSparseOcrInvoice(inv: OcrInvoiceItem): boolean {
  if (isOcrFireInsurance(inv)) {
    return missingOcrFireInsuranceFields(inv).length >= 2 && fireInsuranceAmount(inv) === null;
  }
  return missingOcrRequiredFields(inv).length >= 5;
}

export function collectOcrRequiredFieldIssues(invoices: OcrInvoiceItem[]): OcrRequiredFieldIssue[] {
  const issues: OcrRequiredFieldIssue[] = [];
  invoices.forEach((inv, index) => {
    if (isSparseOcrInvoice(inv)) return;
    if (isOcrFireInsurance(inv)) {
      if (isZeroAmountFireInsurance(inv)) return;
      const missing = missingOcrFireInsuranceFields(inv);
      if (missing.length === 0) return;
      issues.push({
        index,
        kind: "fire_insurance",
        supplierHint: inv.supplier_name.trim() || `${index + 1}번째 화재보험료`,
        missing: missing.map((key) => OCR_FIRE_REQUIRED_FIELD_LABELS[key]),
        recognized: recognizedSummary(inv),
      });
      return;
    }
    const missing = missingOcrRequiredFields(inv);
    if (missing.length === 0) return;
    issues.push({
      index,
      kind: "tax_invoice",
      supplierHint: inv.supplier_name.trim() || inv.supplier_business_no.trim() || `${index + 1}번째 계산서`,
      missing: missing.map((key) => OCR_REQUIRED_FIELD_LABELS[key]),
      recognized: recognizedSummary(inv),
    });
  });
  return issues;
}

export function describeOcrRequiredFieldIssue(issue: OcrRequiredFieldIssue): string {
  const prefix = issue.kind === "fire_insurance" ? "화재보험료" : "계산서";
  return `${issue.index + 1}번 ${prefix}(${issue.supplierHint}): ${issue.missing.join(", ")}`;
}

export function splitOcrDocuments(invoices: OcrInvoiceItem[]) {
  const taxInvoices: OcrInvoiceItem[] = [];
  const fireInvoices: OcrInvoiceItem[] = [];
  let skippedZeroFire = 0;
  for (const inv of invoices) {
    if (isOcrFireInsurance(inv)) {
      if (isZeroAmountFireInsurance(inv)) skippedZeroFire++;
      else fireInvoices.push(inv);
    } else taxInvoices.push(inv);
  }
  return { taxInvoices, fireInvoices, skippedZeroFire };
}
