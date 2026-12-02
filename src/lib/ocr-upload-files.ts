export const OCR_MAX_FILE_BYTES = 8 * 1024 * 1024;

const EXTENSION_MIME: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
};

function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

/** 폴더 업로드 시 브라우저가 type을 비워 주는 경우가 있어 확장자로 보완 */
export function resolveOcrMimeType(file: File): string | null {
  if (file.type === "application/pdf" || file.type.startsWith("image/")) return file.type;
  return EXTENSION_MIME[extensionOf(file.name)] ?? null;
}

export function isOcrSupportedFile(file: File) {
  if (file.name.startsWith(".")) return false;
  return resolveOcrMimeType(file) !== null;
}

function displayPath(file: File) {
  const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  return rel || file.name;
}

export function ocrFileLabel(file: File) {
  return displayPath(file);
}

export function sortOcrFiles(files: File[]) {
  return [...files].sort((a, b) =>
    displayPath(a).localeCompare(displayPath(b), "ko", { numeric: true }),
  );
}

function readEntryFile(entry: FileSystemFileEntry): Promise<File | null> {
  return new Promise((resolve) => entry.file(resolve, () => resolve(null)));
}

function readDirectoryBatch(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve) => reader.readEntries(resolve, () => resolve([])));
}

async function collectEntry(entry: FileSystemEntry, out: File[]) {
  if (entry.isFile) {
    const file = await readEntryFile(entry as FileSystemFileEntry);
    if (file) {
      const path = entry.fullPath.replace(/^\//, "");
      if (path && path !== file.name) {
        Object.defineProperty(file, "webkitRelativePath", { value: path, configurable: true });
      }
      out.push(file);
    }
    return;
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // readEntries는 한 번에 최대 100개씩만 돌려주므로 빈 배열이 나올 때까지 반복해야 한다
    for (;;) {
      const batch = await readDirectoryBatch(reader);
      if (batch.length === 0) break;
      for (const child of batch) await collectEntry(child, out);
    }
  }
}

/** 드롭된 항목에서 파일을 모은다. 폴더는 하위 폴더까지 펼친다. */
export async function collectDroppedFiles(dataTransfer: DataTransfer): Promise<File[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries = items
    .filter((item) => item.kind === "file")
    .map((item) => item.webkitGetAsEntry?.() ?? null);

  if (entries.length === 0 || entries.some((e) => e === null)) {
    return Array.from(dataTransfer.files ?? []);
  }

  const out: File[] = [];
  for (const entry of entries) await collectEntry(entry as FileSystemEntry, out);
  return out;
}
