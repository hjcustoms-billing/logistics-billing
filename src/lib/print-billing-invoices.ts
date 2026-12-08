import {
  collectTaxInvoiceFilesInDisplayOrder,
  downloadInvoiceBlob,
  type BillingInvoiceFileRef,
} from "@/lib/invoice-files";
import type { BillingItemRow } from "@/lib/billing-queries";
import { renderPdfToPrintPages } from "@/lib/pdf-to-images";

export type InvoicePrintAttachments = {
  extraHtml: string;
  objectUrls: string[];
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

function escapeAttr(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

function portraitClass(portrait: boolean) {
  return portrait ? " invoice-print-portrait" : "";
}

function imagePageHtml(url: string, label: string, portrait: boolean) {
  return `<section class="invoice-print-page${portraitClass(portrait)}"><img src="${escapeAttr(url)}" alt="${escapeAttr(label)}" /></section>`;
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("이미지를 읽지 못했습니다"));
    img.src = url;
  });
}

async function whiteJpegFromImageBlob(blob: Blob) {
  const src = URL.createObjectURL(blob);
  try {
    const img = await loadImage(src);
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || 1;
    canvas.height = img.naturalHeight || 1;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("인쇄 이미지를 만들지 못했습니다");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    const jpeg = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((next) => (next ? resolve(next) : reject(new Error("JPEG 변환 실패"))), "image/jpeg", 0.92);
    });
    const portrait = canvas.height > canvas.width;
    canvas.width = 0;
    canvas.height = 0;
    return { url: URL.createObjectURL(jpeg), portrait };
  } finally {
    URL.revokeObjectURL(src);
  }
}

async function pagesForFile(file: BillingInvoiceFileRef) {
  const blob = await downloadInvoiceBlob(file.path);
  const mime = mimeOf(file.path, blob);
  const label = file.supplierName || "매입계산서";
  const typed = blob.type === mime ? blob : new Blob([blob], { type: mime });

  if (mime.startsWith("image/")) {
    const page = await whiteJpegFromImageBlob(typed);
    return { html: imagePageHtml(page.url, label, page.portrait), urls: [page.url] };
  }

  if (mime === "application/pdf" || extensionOf(file.path) === "pdf") {
    const pdfFile = new File([typed], `${label}.pdf`, { type: "application/pdf" });
    const pages = await renderPdfToPrintPages(pdfFile);
    if (pages.length === 0) throw new Error("PDF 페이지를 그리지 못했습니다");
    return {
      html: pages.map((page) => imagePageHtml(page.url, label, page.portrait)).join(""),
      urls: pages.map((page) => page.url),
    };
  }

  const page = await whiteJpegFromImageBlob(typed);
  return { html: imagePageHtml(page.url, label, page.portrait), urls: [page.url] };
}

export async function prepareInvoicePrintAttachments(
  items: BillingItemRow[],
  onProgress?: (done: number, total: number) => void,
): Promise<InvoicePrintAttachments> {
  const files = collectTaxInvoiceFilesInDisplayOrder(items);
  const parts: string[] = [];
  const objectUrls: string[] = [];
  const failed: string[] = [];
  let prepared = 0;

  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      onProgress?.(i + 1, files.length);
      try {
        const page = await pagesForFile(file);
        parts.push(page.html);
        objectUrls.push(...page.urls);
        prepared += 1;
      } catch (error) {
        failed.push(`${file.supplierName}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    return {
      extraHtml: parts.join(""),
      objectUrls,
      prepared,
      failed,
    };
  } catch (error) {
    revokePrintObjectUrls(objectUrls);
    throw error;
  }
}

export function revokePrintObjectUrls(urls: string[]) {
  for (const url of urls) URL.revokeObjectURL(url);
}
