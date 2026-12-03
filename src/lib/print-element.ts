/** 화면의 모달·사이드바를 빼고, 지정한 영역만 가로 A4로 인쇄한다. */
export function printElement(element: HTMLElement, title: string) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.setAttribute("title", "인쇄");
  Object.assign(iframe.style, {
    position: "fixed",
    right: "0",
    bottom: "0",
    width: "0",
    height: "0",
    border: "0",
  });
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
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
</style>
</head>
<body>${element.outerHTML}</body>
</html>`);
  doc.close();

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    iframe.remove();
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

  const links = Array.from(doc.querySelectorAll("link[rel='stylesheet']"));
  if (links.length === 0) {
    printWhenReady();
    return;
  }
  let pending = links.length;
  const done = () => {
    pending -= 1;
    if (pending <= 0) window.setTimeout(printWhenReady, 50);
  };
  for (const link of links) {
    link.addEventListener("load", done);
    link.addEventListener("error", done);
  }
  window.setTimeout(printWhenReady, 1500);
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
