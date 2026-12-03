/**
 * PDF를 페이지별 이미지(JPEG base64)로 바꾼다. (브라우저 전용)
 *
 * 전자세금계산서 PDF 중에는 한글 글자가 ToUnicode 정보 없이 저장된 것이 있어,
 * PDF 그대로 AI에 보내면 글자(상호 등)가 읽히지 않는다. 눈에 보이는 모양 그대로
 * 이미지로 보내면 정상적으로 읽힌다.
 *
 * 다만 케이엘넷 로지스빌(OZ Report)처럼 한글 폰트(바탕·굴림)를 파일에 넣지 않은 PDF는
 * 브라우저에서 이미지로 바꾸면 글자가 사라지고 도장만 남는다. 이런 파일은 이미지 없이
 * 글자만 뽑아 보낸다.
 *
 * 한 파일에 계산서가 여러 장인 경우(복합기 스캔 등)는 페이지를 나눠 OCR한다.
 */
const TARGET_LONG_SIDE = 2000;

/** 한 번 OCR 요청에 넣는 페이지 수. 여러 장을 한꺼번에 보내면 상호·금액이 섞인다. */
export const OCR_PAGES_PER_REQUEST = 1;

function usesUnembeddedCidFonts(data: Uint8Array) {
  const latin = new TextDecoder("latin1").decode(data);
  const hasCid = /\/CIDFontType\d/.test(latin);
  const embedded = (latin.match(/\/FontFile(?:2|3)?\b/g) ?? []).length;
  return hasCid && embedded === 0;
}

function uint8ToBase64(data: Uint8Array) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < data.length; i += chunk) {
    binary += String.fromCharCode(...data.subarray(i, i + chunk));
  }
  return btoa(binary);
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

export type PdfOcrDocument = {
  pageCount: number;
  skipRaster: boolean;
  nativeBase64: string;
  pageText: (pageNumber: number) => Promise<string>;
  renderPage: (pageNumber: number) => Promise<string | null>;
  destroy: () => Promise<void>;
};

export async function openPdfForOcr(file: File): Promise<PdfOcrDocument> {
  const data = new Uint8Array(await file.arrayBuffer());
  const skipRaster = usesUnembeddedCidFonts(data);
  const loadingTask = await loadPdf(data);
  const pdf = await loadingTask.promise;
  return {
    pageCount: pdf.numPages,
    skipRaster,
    nativeBase64: skipRaster ? uint8ToBase64(data) : "",
    async pageText(pageNumber) {
      const page = await pdf.getPage(pageNumber);
      try {
        const content = await page.getTextContent();
        return content.items.map((item) => ("str" in item ? item.str : "")).join("").trim();
      } finally {
        page.cleanup();
      }
    },
    async renderPage(pageNumber) {
      if (skipRaster) return null;
      const page = await pdf.getPage(pageNumber);
      try {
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
        const jpeg = canvas.toDataURL("image/jpeg", 0.9).split(",")[1] ?? "";
        canvas.width = 0;
        canvas.height = 0;
        return jpeg || null;
      } finally {
        page.cleanup();
      }
    },
    async destroy() {
      await loadingTask.destroy();
    },
  };
}

/** 폰트가 없는 로지스빌 PDF에서도 CMap으로 한글 글자를 뽑는다 */
export async function extractPdfText(file: File): Promise<string> {
  const doc = await openPdfForOcr(file);
  try {
    const parts: string[] = [];
    for (let i = 1; i <= doc.pageCount; i++) parts.push(await doc.pageText(i));
    return parts.join("\n").trim();
  } finally {
    await doc.destroy();
  }
}

export async function renderPdfToImages(file: File): Promise<string[]> {
  const doc = await openPdfForOcr(file);
  try {
    if (doc.skipRaster) return [];
    const pages: string[] = [];
    for (let i = 1; i <= doc.pageCount; i++) {
      const jpeg = await doc.renderPage(i);
      if (jpeg) pages.push(jpeg);
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}
