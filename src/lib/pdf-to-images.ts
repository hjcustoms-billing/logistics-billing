/**
 * PDF를 페이지별 이미지(JPEG base64)로 바꾼다. (브라우저 전용)
 *
 * 전자세금계산서 PDF 중에는 한글 글자가 ToUnicode 정보 없이 저장된 것이 있어,
 * PDF 그대로 AI에 보내면 글자(상호 등)가 읽히지 않는다. 눈에 보이는 모양 그대로
 * 이미지로 보내면 정상적으로 읽힌다.
 *
 * 다만 케이엘넷 로지스빌(OZ Report)처럼 한글 폰트(바탕·굴림)를 파일에 넣지 않은 PDF는
 * 브라우저에서 이미지로 바꾸면 글자가 사라지고 도장만 남는다. 이런 파일은 빈 배열을 돌려
 * 원본 PDF를 AI에 그대로 보내게 한다.
 */
const MAX_PAGES = 8;
const TARGET_LONG_SIDE = 2000;

function usesUnembeddedCidFonts(data: Uint8Array) {
  const latin = new TextDecoder("latin1").decode(data);
  const hasCid = /\/CIDFontType\d/.test(latin);
  const embedded = (latin.match(/\/FontFile(?:2|3)?\b/g) ?? []).length;
  return hasCid && embedded === 0;
}

async function loadPdf(data: Uint8Array) {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfjs.getDocument({
    data,
    cMapUrl: `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}/cmaps/`,
    cMapPacked: true,
  });
}

/** 폰트가 없는 로지스빌 PDF에서도 CMap으로 한글 글자를 뽑는다 */
export async function extractPdfText(file: File): Promise<string> {
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = await loadPdf(data);
  try {
    const pdf = await loadingTask.promise;
    const parts: string[] = [];
    const count = Math.min(pdf.numPages, MAX_PAGES);
    for (let i = 1; i <= count; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      parts.push(content.items.map((item) => ("str" in item ? item.str : "")).join(""));
      page.cleanup();
    }
    return parts.join("\n").trim();
  } finally {
    await loadingTask.destroy();
  }
}

export async function renderPdfToImages(file: File): Promise<string[]> {
  const data = new Uint8Array(await file.arrayBuffer());
  if (usesUnembeddedCidFonts(data)) return [];
  const loadingTask = await loadPdf(data);
  const pages: string[] = [];
  try {
    const pdf = await loadingTask.promise;
    const count = Math.min(pdf.numPages, MAX_PAGES);
    for (let i = 1; i <= count; i++) {
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(3, TARGET_LONG_SIDE / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("PDF를 이미지로 바꿀 수 없습니다");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      pages.push(canvas.toDataURL("image/jpeg", 0.9).split(",")[1] ?? "");
      page.cleanup();
    }
  } finally {
    await loadingTask.destroy();
  }
  return pages.filter(Boolean);
}
