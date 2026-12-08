/**
 * PDF를 페이지별 이미지로 바꾼다. (브라우저 전용)
 *
 * 전자세금계산서 PDF 중에는 한글 글자가 ToUnicode 정보 없이 저장된 것이 있어,
 * PDF 그대로 AI에 보내면 글자(상호 등)가 읽히지 않는다. 눈에 보이는 모양 그대로
 * 이미지로 보내면 정상적으로 읽힌다.
 *
 * 다만 아래 경우는 이미지로 바꾸면 글자가 사라지므로 원본 PDF를 쪽 단위로 보낸다.
 * - 케이엘넷 로지스빌(OZ Report): 한글 폰트(바탕·굴림)를 파일에 넣지 않음
 * - 캐논 등 복합기 스캔의 ImageMask: 글자가 스텐실이라 pdf.js가 빈 양식만 그림
 *
 * 1비트 CCITT·JBIG2 스캔은 pdf.js wasm이 있어야 그림이 나온다.
 * 스캔본은 해상도를 높이고, 렌더가 빈 장이면 원본 PDF를 보낸다.
 */
const TARGET_LONG_SIDE = 3200;

/** 한 번 OCR 요청에 넣는 페이지 수. 여러 장을 한꺼번에 보내면 상호·금액이 섞인다. */
export const OCR_PAGES_PER_REQUEST = 1;

export type OcrPageImage = {
  base64: string;
  mime: "image/jpeg" | "image/png";
};

function latin1(data: Uint8Array) {
  return new TextDecoder("latin1").decode(data);
}

function usesUnembeddedCidFonts(data: Uint8Array) {
  const text = latin1(data);
  const hasCid = /\/CIDFontType\d/.test(text);
  const embedded = (text.match(/\/FontFile(?:2|3)?\b/g) ?? []).length;
  return hasCid && embedded === 0;
}

function shouldSkipRaster(data: Uint8Array) {
  // 로지스빌처럼 폰트가 없으면 그림으로 바꾸면 글자가 사라진다.
  // 캐논 CCITT 스캔은 wasm으로 그리면 작성일자 칸이 보이므로 이미지로 보낸다.
  return usesUnembeddedCidFonts(data);
}

/** 복합기 스캔·이미지 전용 PDF. 글자 레이어가 없거나 팩스/흑백 압축만 있다. */
export function isScanPdf(data: Uint8Array) {
  const text = latin1(data);
  if (/CCITTFaxDecode|JBIG2Decode/.test(text)) return true;
  if (/\/ImageMask\s*true/.test(text)) return true;
  if (/\/BitsPerComponent\s*1/.test(text) && /\/Subtype\s*\/Image/.test(text)) return true;
  if (/Canon|iR-ADV|Brother|Hewlett|Ricoh|Fuji\s*Xerox|Xerox|Konica|Kyocera|Sindoh|MFScan|ScanSnap|EPSON/i.test(text)) {
    return true;
  }
  const hasImage = /\/Subtype\s*\/Image/.test(text);
  const hasFont = /\/FontFile(?:2|3)?\b/.test(text) || /\/CIDFontType/.test(text);
  return hasImage && !hasFont;
}

function isBitonalPdf(data: Uint8Array) {
  const text = latin1(data);
  return /CCITTFaxDecode|JBIG2Decode/.test(text) || /\/BitsPerComponent\s*1/.test(text);
}

function uint8ToBase64(data: Uint8Array) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < data.length; i += chunk) {
    binary += String.fromCharCode(...data.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function isMostlyBlankCanvas(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const step = Math.max(8, Math.floor(Math.min(width, height) / 80));
  const { data } = ctx.getImageData(0, 0, width, height);
  let ink = 0;
  let samples = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      samples += 1;
      if (data[i] + data[i + 1] + data[i + 2] < 720) ink += 1;
    }
  }
  return samples > 0 && ink / samples < 0.006;
}

async function loadPdf(data: Uint8Array) {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const cdn = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}`;
  const wasmUrl =
    typeof document !== "undefined" ? new URL("pdfjs-wasm/", document.baseURI).href : `${cdn}/wasm/`;
  return pdfjs.getDocument({
    data,
    cMapUrl: `${cdn}/cmaps/`,
    cMapPacked: true,
    // CCITT·JBIG2 스캔 디코드에 필요. 없으면 빈 장만 그려져 OCR이 실패한다
    wasmUrl,
  });
}

export type PdfOcrDocument = {
  pageCount: number;
  skipRaster: boolean;
  isScan: boolean;
  nativeBase64: string;
  pageText: (pageNumber: number) => Promise<string>;
  renderPage: (
    pageNumber: number,
    opts?: { force?: boolean; longSide?: number },
  ) => Promise<OcrPageImage | null>;
  pagePdfBase64: (fromPage: number, toPage: number) => Promise<string>;
  destroy: () => Promise<void>;
};

export async function openPdfForOcr(file: File): Promise<PdfOcrDocument> {
  const data = new Uint8Array(await file.arrayBuffer());
  const skipRaster = shouldSkipRaster(data);
  const scan = isScanPdf(data);
  const bitonal = isBitonalPdf(data);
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
    isScan: scan,
    nativeBase64: skipRaster || scan ? uint8ToBase64(data) : "",
    async pageText(pageNumber) {
      const page = await pdf.getPage(pageNumber);
      try {
        const content = await page.getTextContent();
        return content.items.map((item) => ("str" in item ? item.str : "")).join("").trim();
      } finally {
        page.cleanup();
      }
    },
    async renderPage(pageNumber, opts) {
      if (skipRaster && !opts?.force) return null;
      const page = await pdf.getPage(pageNumber);
      try {
        const base = page.getViewport({ scale: 1 });
        const longSide = opts?.longSide ?? (scan ? TARGET_LONG_SIDE : 2400);
        const scale = Math.min(4, longSide / Math.max(base.width, base.height));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("PDF를 이미지로 바꿀 수 없습니다");
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({
          canvas,
          canvasContext: ctx,
          viewport,
          ...(opts?.force ? { intent: "print" as const } : {}),
        }).promise;
        if (!opts?.force && isMostlyBlankCanvas(ctx, canvas.width, canvas.height)) {
          canvas.width = 0;
          canvas.height = 0;
          return null;
        }
        let mime: OcrPageImage["mime"] = bitonal || scan ? "image/png" : "image/jpeg";
        let dataUrl =
          mime === "image/png" ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.92);
        if (mime === "image/png" && dataUrl.length > 3_500_000) {
          mime = "image/jpeg";
          dataUrl = canvas.toDataURL("image/jpeg", 0.92);
        }
        const base64 = dataUrl.split(",")[1] ?? "";
        canvas.width = 0;
        canvas.height = 0;
        return base64 ? { base64, mime } : null;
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
      const image = await doc.renderPage(i);
      if (image) pages.push(image.base64);
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}

const PRINT_LONG_SIDE = 2000;

function base64ToBytes(base64: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** 인쇄 미리보기용. PDF를 흰 배경 JPEG로 그려 검게 나오는 iframe 인쇄를 피한다. */
export async function renderPdfToPrintPages(file: File): Promise<{ url: string; portrait: boolean }[]> {
  const doc = await openPdfForOcr(file);
  try {
    const pages: { url: string; portrait: boolean }[] = [];
    for (let i = 1; i <= doc.pageCount; i++) {
      const image = await doc.renderPage(i, { force: true, longSide: PRINT_LONG_SIDE });
      if (!image) continue;
      const src = URL.createObjectURL(new Blob([base64ToBytes(image.base64)], { type: image.mime }));
      const printed = await rasterToWhiteJpeg(src);
      URL.revokeObjectURL(src);
      pages.push(printed);
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("이미지를 읽지 못했습니다"));
    img.src = url;
  });
}

async function rasterToWhiteJpeg(url: string) {
  const img = await loadImage(url);
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || 1;
  canvas.height = img.naturalHeight || 1;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("인쇄 이미지를 만들지 못했습니다");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((next) => (next ? resolve(next) : reject(new Error("JPEG 변환 실패"))), "image/jpeg", 0.92);
  });
  const portrait = canvas.height > canvas.width;
  canvas.width = 0;
  canvas.height = 0;
  return { url: URL.createObjectURL(blob), portrait };
}

