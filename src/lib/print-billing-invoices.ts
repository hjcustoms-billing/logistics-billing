import {
  collectTaxInvoiceFilesInDisplayOrder,
  downloadInvoiceBlob,
  type BillingInvoiceFileRef,
} from "@/lib/invoice-files";
import type { BillingItemRow } from "@/lib/billing-queries";
import { renderPdfToPrintUrls } from "@/lib/pdf-to-images";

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

function imagePageHtml(url: string, label: string) {
  return `<section class="invoice-print-page"><img src="${escapeAttr(url)}" alt="${escapeAttr(label)}" /></section>`;
}

function embedPageHtml(url: string) {
  return `<section class="invoice-print-page invoice-print-embed"><embed src="${escapeAttr(url)}" type="application/pdf" /></section>`;
}

async function pagesForFile(file: BillingInvoiceFileRef) {
  const blob = await downloadInvoiceBlob(file.path);
  const mime = mimeOf(file.path, blob);
  const label = file.supplierName || "매입계산서";
  const typed = blob.type === mime ? blob : new Blob([blob], { type: mime });

  if (mime.startsWith("image/")) {
    const url = URL.createObjectURL(typed);
    return { html: imagePageHtml(url, label), urls: [url] };
  }

  if (mime === "application/pdf" || extensionOf(file.path) === "pdf") {
    const pdfFile = new File([typed], `${label}.pdf`, { type: "application/pdf" });
    const rendered = await renderPdfToPrintUrls(pdfFile);
    if (rendered.length > 0) {
      return {
        html: rendered.map((url) => imagePageHtml(url, label)).join(""),
        urls: rendered,
      };
    }
    const url = URL.createObjectURL(typed);
    return { html: embedPageHtml(url), urls: [url] };
  }

  const url = URL.createObjectURL(typed);
  return { html: imagePageHtml(url, label), urls: [url] };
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
