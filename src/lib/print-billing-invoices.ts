import { billingItemSupplierName } from "@/lib/billing-item-label";
import { billingItemPayeeKey, billingItemsInTableOrder } from "@/lib/billing-item-order";
import { teamNameFromBilling, type BillingDetail, type BillingItemRow } from "@/lib/billing-queries";
import { formatAccountNumber, formatIssueDate, formatKRW, formatYearMonth } from "@/lib/domain";
import {
  collectTaxInvoiceFilesInDisplayOrder,
  downloadInvoiceBlob,
  type BillingInvoiceFileRef,
} from "@/lib/invoice-files";
import { formatSalesIssueDateDisplay, isSalesIssueScheduled } from "@/lib/sales-invoice";
import { formatWfCostAmount } from "@/lib/wf-cost";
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

function payeeLabel(item: BillingItemRow) {
  const payee = item.payee;
  if (!payee) return "-";
  const number = formatAccountNumber(payee.bank_name, payee.account_number);
  return [payee.bank_name?.trim(), number, payee.account_holder?.trim()].filter(Boolean).join(" ");
}

function salesDateOf(item: BillingItemRow) {
  const date = item.sales_invoice_issue_date ?? "";
  if (!date) return "-";
  if (isSalesIssueScheduled(date)) return "발행예정";
  return formatSalesIssueDateDisplay(date) || date;
}

async function canvasToJpegBytes(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((next) => (next ? resolve(next) : reject(new Error("청구서 페이지를 만들지 못했습니다"))), "image/jpeg", 0.9);
  });
  return new Uint8Array(await blob.arrayBuffer());
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const value = text.trim() || "-";
  if (ctx.measureText(value).width <= maxWidth) return [value];
  const chars = [...value];
  const lines: string[] = [];
  let current = "";
  for (const ch of chars) {
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = ch;
    } else current = next;
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

async function billingPagesJpeg(detail: BillingDetail) {
  const items = billingItemsInTableOrder(detail.items);
  const showWf = items.some((item) => Number(item.wf_amount || 0) > 0);
  const pageW = 1754;
  const pageH = 1240;
  const margin = 28;
  const heads = showWf
    ? ["연번", "작성일자", "공급자", "공급가액", "대납비용", "세액", "매입 총합계", "입금처", "작성일자", "화주명", "합계 금액"]
    : ["연번", "작성일자", "공급자", "공급가액", "세액", "매입 총합계", "입금처", "작성일자", "화주명", "합계 금액"];
  const weights = showWf ? [0.05, 0.08, 0.16, 0.09, 0.08, 0.08, 0.1, 0.14, 0.08, 0.07, 0.07] : [0.05, 0.09, 0.18, 0.1, 0.09, 0.11, 0.15, 0.08, 0.08, 0.07];
  const tableW = pageW - margin * 2;
  const colW = weights.map((w) => tableW * w);
  const jpegs: Uint8Array[] = [];

  const canvas = document.createElement("canvas");
  canvas.width = pageW;
  canvas.height = pageH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("청구서 페이지를 만들지 못했습니다");
  ctx.textBaseline = "middle";
  const font = `"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif`;

  let y = 0;
  const newPage = () => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, pageW, pageH);
    ctx.fillStyle = "#111111";
    ctx.font = `bold 22px ${font}`;
    ctx.textAlign = "left";
    ctx.fillText("물류비용 청구서", margin, margin + 16);
    ctx.font = `13px ${font}`;
    ctx.fillText(
      `대상 월 ${formatYearMonth(detail.billing_month) || detail.billing_month} · 화주 ${detail.shipper?.name ?? "-"} · 팀 ${teamNameFromBilling(detail) || "-"} · 담당자 ${detail.manager_name || "-"}`,
      margin,
      margin + 42,
    );
    y = margin + 64;
    ctx.font = `bold 11px ${font}`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#f4f4f5";
    ctx.fillRect(margin, y, tableW, 28);
    ctx.strokeStyle = "#d4d4d8";
    ctx.strokeRect(margin, y, tableW, 28);
    ctx.fillStyle = "#111111";
    let x = margin;
    for (let i = 0; i < heads.length; i++) {
      ctx.fillText(heads[i], x + colW[i] / 2, y + 14);
      x += colW[i];
    }
    y += 28;
  };

  const flush = async () => {
    jpegs.push(await canvasToJpegBytes(canvas));
  };

  newPage();
  let lastPayee = "";
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    const payee = payeeLabel(item);
    const payeeKey = billingItemPayeeKey(item);
    const supplier = billingItemSupplierName(item);
    const cells = showWf
      ? [
          String(idx + 1),
          item.invoice?.issue_date ? formatIssueDate(item.invoice.issue_date) : "-",
          supplier,
          formatKRW(item.supply_amount),
          formatWfCostAmount(item.wf_amount),
          formatKRW(item.vat_amount),
          formatKRW(item.total_amount),
          payeeKey && payeeKey === lastPayee ? "" : payee,
          salesDateOf(item),
          item.sales_invoice_recipient?.trim() || detail.shipper?.name || "-",
          item.sales_invoice_amount != null ? formatKRW(item.sales_invoice_amount) : "-",
        ]
      : [
          String(idx + 1),
          item.invoice?.issue_date ? formatIssueDate(item.invoice.issue_date) : "-",
          supplier,
          formatKRW(item.supply_amount),
          formatKRW(item.vat_amount),
          formatKRW(item.total_amount),
          payeeKey && payeeKey === lastPayee ? "" : payee,
          salesDateOf(item),
          item.sales_invoice_recipient?.trim() || detail.shipper?.name || "-",
          item.sales_invoice_amount != null ? formatKRW(item.sales_invoice_amount) : "-",
        ];
    ctx.font = `11px ${font}`;
    const wrapped = cells.map((cell, i) => wrapText(ctx, cell, colW[i] - 8));
    const rowH = Math.max(24, ...wrapped.map((lines) => lines.length * 14 + 8));
    if (y + rowH > pageH - margin) {
      await flush();
      newPage();
    }
    ctx.strokeStyle = "#e4e4e7";
    ctx.strokeRect(margin, y, tableW, rowH);
    ctx.fillStyle = "#111111";
    ctx.textAlign = "center";
    let x = margin;
    for (let i = 0; i < cells.length; i++) {
      const lines = wrapped[i];
      const start = y + (rowH - lines.length * 14) / 2 + 7;
      lines.forEach((line, lineIdx) => ctx.fillText(line, x + colW[i] / 2, start + lineIdx * 14));
      x += colW[i];
    }
    y += rowH;
    lastPayee = payeeKey;
  }

  const totals = items.reduce(
    (acc, item) => ({
      supply: acc.supply + Number(item.supply_amount || 0),
      wf: acc.wf + Number(item.wf_amount || 0),
      vat: acc.vat + Number(item.vat_amount || 0),
      total: acc.total + Number(item.total_amount || 0),
      sales: acc.sales + Number(item.sales_invoice_amount || 0),
    }),
    { supply: 0, wf: 0, vat: 0, total: 0, sales: 0 },
  );
  if (y + 28 > pageH - margin) {
    await flush();
    newPage();
  }
  ctx.fillStyle = "#f4f4f5";
  ctx.fillRect(margin, y, tableW, 28);
  ctx.strokeStyle = "#d4d4d8";
  ctx.strokeRect(margin, y, tableW, 28);
  ctx.fillStyle = "#111111";
  ctx.font = `bold 11px ${font}`;
  const footer = showWf
    ? [`합계 · ${items.length}건`, "", "", formatKRW(totals.supply), formatKRW(totals.wf), formatKRW(totals.vat), formatKRW(totals.total), "", "", "", formatKRW(totals.sales)]
    : [`합계 · ${items.length}건`, "", "", formatKRW(totals.supply), formatKRW(totals.vat), formatKRW(totals.total), "", "", "", formatKRW(totals.sales)];
  let x = margin;
  for (let i = 0; i < footer.length; i++) {
    ctx.fillText(footer[i], x + colW[i] / 2, y + 14);
    x += colW[i];
  }
  await flush();
  canvas.width = 0;
  canvas.height = 0;
  return jpegs;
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

export async function buildBillingPrintPdf(
  detail: BillingDetail,
  onProgress?: (done: number, total: number) => void,
): Promise<InvoicePrintPacket> {
  const pdf = await PDFDocument.create();
  const billingJpegs = await billingPagesJpeg(detail);
  for (const jpeg of billingJpegs) {
    const image = await pdf.embedJpg(jpeg);
    const page = pdf.addPage([PageSizes.A4[1], PageSizes.A4[0]]);
    page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
  }

  const files = collectTaxInvoiceFilesInDisplayOrder(detail.items);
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

export function revokePrintObjectUrls(_urls: string[]) {
  // 이전 HTML 인쇄 호환용
}
