/** 화면의 모달·사이드바를 빼고, 지정한 영역만 가로 A4로 인쇄한다. */

export type PrintElementOptions = {
  extraHtml?: string;
  objectUrls?: string[];
  onAfterPrint?: () => void;
};

export function printElement(element: HTMLElement, title: string, options?: PrintElementOptions) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.setAttribute("title", "인쇄");
  Object.assign(iframe.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: "1123px",
    height: "794px",
    opacity: "0",
    pointerEvents: "none",
    border: "0",
    zIndex: "-1",
  });
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    for (const url of options?.objectUrls ?? []) URL.revokeObjectURL(url);
    window.print();
    return;
  }

  const styles = Array.from(document.querySelectorAll("link[rel='stylesheet'], style"))
    .map((node) => {
      if (node instanceof HTMLLinkElement) return `<link rel="stylesheet" href="${node.href}">`;
      return node.outerHTML;
    })
    .join("\n");

  doc.open();
  doc.write(`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="color-scheme" content="light" />
<title>${escapeHtml(title)}</title>
${styles}
<style>
  @page { size: A4 landscape; margin: 6mm; }
  @page portrait { size: A4 portrait; margin: 8mm; }
  html, body {
    margin: 0;
    background: #fff !important;
    color: #111 !important;
    color-scheme: light only;
  }
  * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .print\\:hidden { display: none !important; }
  .billing-print-heading { display: block !important; }
  .billing-print-root {
    max-width: none !important;
    overflow: hidden !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  .billing-print-root .rounded-2xl { border-radius: 0; overflow: hidden !important; }
  .billing-print-root table {
    width: 100% !important;
    table-layout: fixed !important;
    font-size: 10px !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  .billing-print-root tr { height: auto !important; min-height: 0 !important; }
  .billing-print-root th,
  .billing-print-root td {
    min-width: 0 !important;
    max-width: 0 !important;
    padding: 2px 4px !important;
    vertical-align: middle !important;
    white-space: nowrap !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    word-break: keep-all !important;
    overflow-wrap: normal !important;
  }
  .billing-print-root th *,
  .billing-print-root td * {
    white-space: nowrap !important;
    overflow: hidden !important;
    max-width: 100% !important;
    text-overflow: ellipsis !important;
    word-break: keep-all !important;
    overflow-wrap: normal !important;
  }
  .invoice-print-page {
    break-before: page;
    page-break-before: always;
    break-inside: avoid;
    page-break-inside: avoid;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 180mm;
    background: #fff !important;
  }
  .invoice-print-page img {
    max-width: 100%;
    max-height: 190mm;
    width: auto;
    height: auto;
    object-fit: contain;
    background: #fff !important;
    mix-blend-mode: normal !important;
    filter: none !important;
  }
  .invoice-print-portrait { page: portrait; }
  .invoice-print-portrait img { max-height: 277mm; }
</style>
</head>
<body>${element.outerHTML}${options?.extraHtml ?? ""}</body>
</html>`);
  doc.close();

  let cleaned = false;
  const cleanup = (continueToInvoices = false) => {
    if (cleaned) return;
    cleaned = true;
    iframe.remove();
    for (const url of options?.objectUrls ?? []) {
      URL.revokeObjectURL(url);
    }
    if (continueToInvoices) options?.onAfterPrint?.();
  };
  win.addEventListener("afterprint", () => cleanup(true));

  let printed = false;
  const printWhenReady = () => {
    if (printed) return;
    printed = true;
    fitBillingStatementToPage(doc);
    win.focus();
    win.print();
    window.setTimeout(() => cleanup(false), 120000);
  };

  const waitForAssets = async () => {
    const links = Array.from(doc.querySelectorAll('link[rel="stylesheet"]'));
    await Promise.all(
      links.map(
        (link) =>
          new Promise<void>((resolve) => {
            if (link instanceof HTMLLinkElement && link.sheet) {
              resolve();
              return;
            }
            link.addEventListener("load", () => resolve(), { once: true });
            link.addEventListener("error", () => resolve(), { once: true });
          }),
      ),
    );
    const images = Array.from(doc.images);
    await Promise.all(
      images.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              img.addEventListener("load", () => resolve(), { once: true });
              img.addEventListener("error", () => resolve(), { once: true });
            }),
      ),
    );
  };

  void waitForAssets().then(() => window.setTimeout(printWhenReady, 250));
  window.setTimeout(printWhenReady, options?.extraHtml ? 20000 : 1500);
}

/** A4 가로에서 여백을 뺀 인쇄 영역(px, 96dpi). */
const PRINT_PAGE_WIDTH_PX = ((297 - 12) * 96) / 25.4;
const PRINT_PAGE_HEIGHT_PX = ((210 - 12) * 96) / 25.4;

function fitBillingStatementToPage(doc: Document) {
  const root = doc.querySelector(".billing-print-root");
  if (!(root instanceof HTMLElement)) return;
  root.style.zoom = "1";
  const table = root.querySelector("table");
  const width = Math.max(root.scrollWidth, table?.scrollWidth ?? 0, 1);
  const height = Math.max(root.scrollHeight, table?.scrollHeight ?? 0, 1);
  const scale = Math.min(1, PRINT_PAGE_WIDTH_PX / width, PRINT_PAGE_HEIGHT_PX / height);
  root.style.zoom = String(Math.max(0.35, scale * 0.98));
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
