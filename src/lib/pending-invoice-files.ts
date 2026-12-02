import { storeInvoiceFile } from "@/lib/invoice-files";

/**
 * OCR로 등록한 계산서의 원본 파일은 청구서를 제출할 때에만 저장소에 올린다.
 * 그 전까지는 브라우저(IndexedDB)에 보관해 새로고침해도 사라지지 않게 한다.
 */

const DB_NAME = "billing-compose-pending-files";
const STORE = "files";

type PendingRecord = {
  fileId: string;
  userId: string;
  invoiceIds: string[];
  file: File;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("이 브라우저에서는 임시 파일 보관을 사용할 수 없습니다"));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: "fileId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("임시 파일 보관소를 열 수 없습니다"));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readAll(db: IDBDatabase, userId: string): Promise<PendingRecord[]> {
  const rows = (await requestToPromise(db.transaction(STORE, "readonly").objectStore(STORE).getAll())) as PendingRecord[];
  return rows.filter((row) => row.userId === userId);
}

function newFileId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 등록된 계산서와 원본 파일을 청구서 제출 때까지 보관 */
export async function stashInvoiceFile(userId: string, invoiceIds: string[], file: File) {
  if (!userId || invoiceIds.length === 0) return;
  const db = await openDb();
  try {
    const record: PendingRecord = { fileId: newFileId(), userId, invoiceIds, file };
    await requestToPromise(db.transaction(STORE, "readwrite").objectStore(STORE).put(record));
  } finally {
    db.close();
  }
}

/** 삭제된 계산서는 보관 중인 원본에서도 뺀다 (남은 계산서가 없으면 파일도 지운다) */
export async function discardStashedInvoices(userId: string, invoiceIds: string[]) {
  if (!userId || invoiceIds.length === 0) return;
  const removed = new Set(invoiceIds);
  const db = await openDb();
  try {
    const records = await readAll(db, userId);
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    for (const record of records) {
      if (!record.invoiceIds.some((id) => removed.has(id))) continue;
      const rest = record.invoiceIds.filter((id) => !removed.has(id));
      if (rest.length === 0) store.delete(record.fileId);
      else store.put({ ...record, invoiceIds: rest });
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** 제출된 청구서에 포함된 계산서의 원본을 저장소에 올리고 연결한다. 실패한 파일 수를 돌려준다. */
export async function flushStashedInvoiceFiles(userId: string, billedInvoiceIds: string[]) {
  if (!userId || billedInvoiceIds.length === 0) return { uploaded: 0, failed: 0 };
  const billed = new Set(billedInvoiceIds);
  const db = await openDb();
  let uploaded = 0;
  let failed = 0;
  try {
    const records = (await readAll(db, userId)).filter((record) =>
      record.invoiceIds.some((id) => billed.has(id)),
    );
    for (const record of records) {
      try {
        await storeInvoiceFile(userId, record.invoiceIds, record.file);
        await requestToPromise(db.transaction(STORE, "readwrite").objectStore(STORE).delete(record.fileId));
        uploaded += 1;
      } catch (error) {
        console.warn("[pending-invoice-files] upload failed", error);
        failed += 1;
      }
    }
  } finally {
    db.close();
  }
  return { uploaded, failed };
}

/** 임시 보관 중인 원본의 파일명 (계산서 id → 파일명) */
export async function listStashedFileNames(userId: string): Promise<Record<string, string>> {
  if (!userId) return {};
  const db = await openDb();
  try {
    const names: Record<string, string> = {};
    for (const record of await readAll(db, userId)) {
      for (const id of record.invoiceIds) names[id] = record.file.name;
    }
    return names;
  } finally {
    db.close();
  }
}
