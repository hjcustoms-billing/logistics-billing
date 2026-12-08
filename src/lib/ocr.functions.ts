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
  /** 세금계산서 품목 행의 비고 (BL 번호 등) */
  remarks?: string;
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
    /** PDF를 페이지별 이미지(JPEG/PNG base64)로 바꿔 보낸 경우 */
    pages?: string[];
    pageMime?: "image/jpeg" | "image/png";
    /** 복합기 스캔본. 글자 레이어가 없고 그림만 있는 PDF */
    scanned?: boolean;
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
