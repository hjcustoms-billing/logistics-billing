/**
 * PDF를 페이지별 이미지(JPEG base64)로 바꾼다. (브라우저 전용)
 *
 * 전자세금계산서 PDF 중에는 한글 글자가 ToUnicode 정보 없이 저장된 것이 있어,
 * PDF 그대로 AI에 보내면 글자(상호 등)가 읽히지 않는다. 눈에 보이는 모양 그대로
 * 이미지로 보내면 정상적으로 읽힌다.
 */
const MAX_PAGES = 8;
const TARGET_LONG_SIDE = 2000;

export async function renderPdfToImages(file: File): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const pdf = await loadingTask.promise;
  const pages: string[] = [];
  try {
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
