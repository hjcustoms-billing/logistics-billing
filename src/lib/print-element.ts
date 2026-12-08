/** 화면의 모달·사이드바를 빼고, 지정한 영역만 가로 A4로 인쇄한다. */

export type PrintElementOptions = {
  extraHtml?: string;
  objectUrls?: string[];
};

export function printElement(element: HTMLElement, title: string, options?: PrintElementOptions) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.setAttribute("title", "인쇄");
  Object.assign(iframe.style, {
    position: "fixed",
    right: "0",
    bottom: "0",
    width: "297mm",
    height: "210mm",
    border: "0",
    opacity: "0",
    pointerEvents: "none",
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
<title>${escapeHtml(title)}</title>
${styles}
<style>
  @page { size: A4 landscape; margin: 8mm; }
  @page portrait { size: A4 portrait; margin: 8mm; }
  html, body {
    margin: 0;
    background: #fff !important;
    color: #111;
  }
  * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .print\\:hidden { display: none !important; }
  .billing-print-heading { display: block !important; }
  .billing-print-root { max-width: none !important; }
  .billing-print-root .rounded-2xl { border-radius: 0; }
  table { width: 100% !important; }
  th, td { min-width: 0 !important; }
  .invoice-print-page {
    break-before: page;
    page-break-before: always;
    break-inside: avoid;
    page-break-inside: avoid;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 180mm;
  }
  .invoice-print-page img {
    max-width: 100%;
    max-height: 190mm;
    width: auto;
    height: auto;
    object-fit: contain;
  }
  .invoice-print-portrait { page: portrait; }
  .invoice-print-page embed,
  .invoice-print-page iframe,
  .invoice-print-page object {
    width: 100%;
    height: 190mm;
    border: 0;
  }
  .invoice-print-portrait embed,
  .invoice-print-portrait iframe,
  .invoice-print-portrait object {
    height: 277mm;
  }
</style>
</head>
<body>${element.outerHTML}${options?.extraHtml ?? ""}</body>
</html>`);
  doc.close();

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    iframe.remove();
    for (const url of options?.objectUrls ?? []) {
      URL.revokeObjectURL(url);
    }
  };
  win.addEventListener("afterprint", cleanup);

  let printed = false;
  const printWhenReady = () => {
    if (printed) return;
    printed = true;
    win.focus();
    win.print();
    window.setTimeout(cleanup, 120000);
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
    const embeds = Array.from(doc.querySelectorAll("embed, iframe, object"));
    await Promise.all(
      embeds.map(
        (el) =>
          new Promise<void>((resolve) => {
            el.addEventListener("load", () => resolve(), { once: true });
            el.addEventListener("error", () => resolve(), { once: true });
            window.setTimeout(() => resolve(), 2500);
          }),
      ),
    );
  };

  void waitForAssets().then(() => window.setTimeout(printWhenReady, embedsDelay(options?.extraHtml)));
  window.setTimeout(printWhenReady, options?.extraHtml ? 25000 : 1500);
}

function embedsDelay(extraHtml?: string) {
  return extraHtml?.includes("invoice-print-embed") ? 400 : 50;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
