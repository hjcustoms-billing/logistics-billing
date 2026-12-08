import type { BillingItemRow } from "@/lib/billing-queries";
import {
  collectTaxInvoiceFilesInDisplayOrder,
  downloadInvoiceBlob,
  type BillingInvoiceFileRef,
} from "@/lib/invoice-files";
import { PDFDocument, PageSizes, type PDFImage } from "pdf-lib";

export type InvoicePrintPacket = {
  bytes: Uint8Array;
  prepared: number;
  failed: string[];
};

function extensionOf(path: string) {
  const base = path.split("/").pop() || "";
  return base.match(/\.([a-zA-Z0-9]{1,8})$/)?.[1]?.toLowerCase() ?? "";
}

function mimeOf(path: string, blob: Blob) {
  if (blob.type && blob.type !== "application/octet-stream") return blob.type;
  const ext = extensionOf(path);
  if (ext === "pdf") return "application/pdf";
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  if (ext === "bmp") return "image/bmp";
  return blob.type || "application/octet-stream";
}

function addImagePage(pdf: PDFDocument, image: PDFImage) {
  const portrait = image.height >= image.width;
  const [pw, ph] = portrait ? PageSizes.A4 : [PageSizes.A4[1], PageSizes.A4[0]];
  const page = pdf.addPage([pw, ph]);
  const maxW = pw - 20;
  const maxH = ph - 20;
  const scale = Math.min(maxW / image.width, maxH / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  page.drawImage(image, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
}

async function appendOriginalFile(pdf: PDFDocument, file: BillingInvoiceFileRef) {
  const blob = await downloadInvoiceBlob(file.path);
  const mime = mimeOf(file.path, blob);
  const bytes = new Uint8Array(await blob.arrayBuffer());

  if (mime === "application/pdf" || extensionOf(file.path) === "pdf") {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const pages = await pdf.copyPages(src, src.getPageIndices());
    for (const page of pages) pdf.addPage(page);
    return;
  }

  if (mime === "image/png" || extensionOf(file.path) === "png") {
    addImagePage(pdf, await pdf.embedPng(bytes));
    return;
  }

  if (mime === "image/jpeg" || mime === "image/jpg" || extensionOf(file.path) === "jpg" || extensionOf(file.path) === "jpeg") {
    addImagePage(pdf, await pdf.embedJpg(bytes));
    return;
  }

  throw new Error("인쇄할 수 없는 파일 형식입니다");
}

/** 작성내역 순서의 매입계산서 원본만 모은다. 청구서 표는 HTML 인쇄를 쓴다. */
export async function buildOriginalInvoicesPdf(
  items: BillingItemRow[],
  onProgress?: (done: number, total: number) => void,
): Promise<InvoicePrintPacket> {
  const files = collectTaxInvoiceFilesInDisplayOrder(items);
  const pdf = await PDFDocument.create();
  const failed: string[] = [];
  let prepared = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(i + 1, files.length);
    try {
      await appendOriginalFile(pdf, file);
      prepared += 1;
    } catch (error) {
      failed.push(`${file.supplierName}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (pdf.getPageCount() === 0) {
    throw new Error(failed[0] || "인쇄할 매입계산서 원본이 없습니다");
  }

  return {
    bytes: await pdf.save(),
    prepared,
    failed,
  };
}

export function printPdfBytes(bytes: Uint8Array, title: string) {
  const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const iframe = document.createElement("iframe");
  iframe.setAttribute("title", title);
  Object.assign(iframe.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: "100vw",
    height: "100vh",
    border: "0",
    opacity: "0.01",
    zIndex: "-1",
  });
  iframe.src = url;
  document.body.appendChild(iframe);

  let printed = false;
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    iframe.remove();
    URL.revokeObjectURL(url);
  };

  const printWhenReady = () => {
    if (printed) return;
    const win = iframe.contentWindow;
    if (!win) return;
    printed = true;
    win.addEventListener("afterprint", cleanup);
    win.focus();
    win.print();
    window.setTimeout(cleanup, 120000);
  };

  iframe.addEventListener("load", () => window.setTimeout(printWhenReady, 500));
  window.setTimeout(printWhenReady, 3000);
}
