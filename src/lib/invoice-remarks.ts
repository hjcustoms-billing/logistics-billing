/** 매입계산서 비고. 컬럼이 없으면 ocr_raw에 같이 둔다. */
export const OCR_RAW_REMARKS_KEY = "__remarks";

export function remarksFromOcrRaw(raw: unknown): string {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "";
  const value = (raw as Record<string, unknown>)[OCR_RAW_REMARKS_KEY];
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

export function withRemarksInOcrRaw(raw: unknown, remarks: string | null | undefined) {
  const base =
    raw && typeof raw === "object" && !Array.isArray(raw) ? { ...(raw as Record<string, unknown>) } : {};
  const trimmed = remarks?.trim() ?? "";
  if (trimmed) base[OCR_RAW_REMARKS_KEY] = trimmed;
  else delete base[OCR_RAW_REMARKS_KEY];
  return Object.keys(base).length > 0 ? base : null;
}

export function invoiceRemarksText(invoice: {
  remarks?: string | null;
  ocr_raw?: unknown;
} | null | undefined): string {
  const direct = invoice?.remarks?.trim();
  if (direct) return direct;
  return remarksFromOcrRaw(invoice?.ocr_raw);
}
