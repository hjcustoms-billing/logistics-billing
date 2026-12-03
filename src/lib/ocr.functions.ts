import { callAppApi } from "@/lib/app-api";

export type OcrDocumentKind = "tax_invoice" | "fire_insurance" | "other";

export type OcrInvoiceItem = {
  document_kind: OcrDocumentKind;
  supplier_name: string;
  supplier_business_no: string;
  recipient_name: string;
  recipient_business_no: string;
  approval_no: string;
  issue_date: string;
  item_name: string;
  supply_amount: number | null;
  vat_amount: number | null;
  /** 합계금액은 필요적 기재사항이 아님. 잘려도 null/0 가능 */
  total_amount: number | null;
};

type OcrResult =
  | { ok: true; data: { invoices: OcrInvoiceItem[] } }
  | { ok: false; error: string; quotaExceeded?: boolean };

export async function parseTaxInvoice({
  data,
}: {
  data: {
    fileName: string;
    mimeType: string;
    base64: string;
    /** PDF를 페이지별 이미지(JPEG base64)로 바꿔 보낸 경우. 있으면 PDF 원본 대신 이 이미지를 읽는다 */
    pages?: string[];
    /** 브라우저에서 뽑은 PDF 글자. 폰트가 없는 로지스빌 PDF의 상호 인식에 쓴다 */
    extractedText?: string;
  };
}): Promise<OcrResult> {
  try {
    return await callAppApi<OcrResult>("ocr", data);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
