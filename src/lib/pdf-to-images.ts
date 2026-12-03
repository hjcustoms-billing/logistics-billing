/**
 * PDF를 페이지별 이미지(JPEG base64)로 바꾼다. (브라우저 전용)
 *
 * 전자세금계산서 PDF 중에는 한글 글자가 ToUnicode 정보 없이 저장된 것이 있어,
 * PDF 그대로 AI에 보내면 글자(상호 등)가 읽히지 않는다. 눈에 보이는 모양 그대로
 * 이미지로 보내면 정상적으로 읽힌다.
 *
 * 다만 아래 경우는 이미지로 바꾸면 글자가 사라지므로 원본 PDF를 쪽 단위로 보낸다.
 * - 케이엘넷 로지스빌(OZ Report): 한글 폰트(바탕·굴림)를 파일에 넣지 않음
 * - 캐논 복합기 스캔: 글자가 CCITT 이미지 마스크라 pdf.js가 빈 양식만 그림
 *
 * 1비트 CCITT 스캔(캐논 등)은 pdf.js wasm이 있어야 그림이 나온다. wasmUrl을 넘긴다.
 *
 * 한 파일에 계산서가 여러 장인 경우(복합기 스캔 등)는 페이지를 나눠 OCR한다.
 */
const TARGET_LONG_SIDE = 2800;

/** 한 번 OCR 요청에 넣는 페이지 수. 여러 장을 한꺼번에 보내면 상호·금액이 섞인다. */
export const OCR_PAGES_PER_REQUEST = 1;

function latin1(data: Uint8Array) {
  return new TextDecoder("latin1").decode(data);
}

function usesUnembeddedCidFonts(data: Uint8Array) {
  const text = latin1(data);
  const hasCid = /\/CIDFontType\d/.test(text);
  const embedded = (text.match(/\/FontFile(?:2|3)?\b/g) ?? []).length;
  return hasCid && embedded === 0;
}

/** 캐논 복합기 등. 글자가 ImageMask라 브라우저 렌더링하면 빈 표만 남는다. */
function usesCcittImageMasks(data: Uint8Array) {
  const text = latin1(data);
  return /\/ImageMask\s*true/.test(text) && /CCITTFaxDecode/.test(text);
}

function shouldSkipRaster(data: Uint8Array) {
  return usesUnembeddedCidFonts(data) || usesCcittImageMasks(data);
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
  const cdn = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}`;
  return pdfjs.getDocument({
    data,
    cMapUrl: `${cdn}/cmaps/`,
    cMapPacked: true,
    // CCITT·JBIG2 스캔 디코드에 필요. 없으면 빈 장만 그려져 OCR이 실패한다
    wasmUrl: `${cdn}/wasm/`,
  });
}

export type PdfOcrDocument = {
  pageCount: number;
  skipRaster: boolean;
  nativeBase64: string;
  pageText: (pageNumber: number) => Promise<string>;
  renderPage: (pageNumber: number) => Promise<string | null>;
  pagePdfBase64: (fromPage: number, toPage: number) => Promise<string>;
  destroy: () => Promise<void>;
};

export async function openPdfForOcr(file: File): Promise<PdfOcrDocument> {
  const data = new Uint8Array(await file.arrayBuffer());
  const skipRaster = shouldSkipRaster(data);
  // pdf.js는 넘긴 버퍼를 worker로 옮기며 비우므로, 쪽 분리·원본 전송용 원본은 따로 둔다
  const loadingTask = await loadPdf(data.slice());
  const pdf = await loadingTask.promise;
  let sourcePdf: import("pdf-lib").PDFDocument | null = null;

  async function pagePdfBase64(fromPage: number, toPage: number) {
    const { PDFDocument } = await import("pdf-lib");
    if (!sourcePdf) sourcePdf = await PDFDocument.load(data, { ignoreEncryption: true });
    if (fromPage === 1 && toPage === pdf.numPages) return uint8ToBase64(data);
    const out = await PDFDocument.create();
    const indices = [];
    for (let i = fromPage - 1; i < toPage; i++) indices.push(i);
    const copied = await out.copyPages(sourcePdf, indices);
    for (const page of copied) out.addPage(page);
    return uint8ToBase64(await out.save());
  }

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
        const scale = Math.min(4, TARGET_LONG_SIDE / Math.max(base.width, base.height));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("PDF를 이미지로 바꿀 수 없습니다");
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        const jpeg = canvas.toDataURL("image/jpeg", 0.92).split(",")[1] ?? "";
        canvas.width = 0;
        canvas.height = 0;
        return jpeg || null;
      } finally {
        page.cleanup();
      }
    },
    pagePdfBase64,
    async destroy() {
      sourcePdf = null;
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
