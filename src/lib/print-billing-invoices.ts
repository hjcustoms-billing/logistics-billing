import {
  collectTaxInvoiceFilesInDisplayOrder,
  downloadInvoiceBlob,
  type BillingInvoiceFileRef,
} from "@/lib/invoice-files";
import type { BillingItemRow } from "@/lib/billing-queries";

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

function embedPageHtml(url: string, portrait: boolean) {
  return `<section class="invoice-print-page invoice-print-embed${portraitClass(portrait)}"><iframe src="${escapeAttr(url)}#toolbar=0&navpanes=0&scrollbar=0" title="매입계산서"></iframe></section>`;
}

function isPortraitImage(url: string) {
  return new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalHeight > img.naturalWidth);
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

async function originalPdfPrintPages(blob: Blob) {
  const { PDFDocument } = await import("pdf-lib");
  const src = await PDFDocument.load(await blob.arrayBuffer(), { ignoreEncryption: true });
  const urls: { url: string; portrait: boolean }[] = [];
  for (let i = 0; i < src.getPageCount(); i++) {
    const out = await PDFDocument.create();
    const [page] = await out.copyPages(src, [i]);
    out.addPage(page);
    const { width, height } = page.getSize();
    const bytes = await out.save();
    urls.push({
      url: URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" })),
      portrait: height > width,
    });
  }
  return urls;
}

async function pagesForFile(file: BillingInvoiceFileRef) {
  const blob = await downloadInvoiceBlob(file.path);
  const mime = mimeOf(file.path, blob);
  const label = file.supplierName || "매입계산서";
  const typed = blob.type === mime ? blob : new Blob([blob], { type: mime });

  if (mime.startsWith("image/")) {
    const url = URL.createObjectURL(typed);
    const portrait = await isPortraitImage(url);
    return { html: imagePageHtml(url, label, portrait), urls: [url] };
  }

  if (mime === "application/pdf" || extensionOf(file.path) === "pdf") {
    try {
      const pages = await originalPdfPrintPages(typed);
      if (pages.length > 0) {
        return {
          html: pages.map((page) => embedPageHtml(page.url, page.portrait)).join(""),
          urls: pages.map((page) => page.url),
        };
      }
    } catch {
      // 원본 PDF를 그대로 넣는다
    }
    const url = URL.createObjectURL(typed);
    return { html: embedPageHtml(url, false), urls: [url] };
  }

  const url = URL.createObjectURL(typed);
  return { html: imagePageHtml(url, label, false), urls: [url] };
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
