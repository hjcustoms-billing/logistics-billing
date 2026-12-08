import { storeWfSupportingFile } from "@/lib/wf-files";

/**
 * 대납비용(W/F) 3만원 초과 시 첨부하는 인보이스·운임내역서.
 * 청구서 제출 전까지 브라우저에 보관한다.
 */

const DB_NAME = "billing-compose-pending-wf-files";
const STORE = "files";

type PendingWfRecord = {
  invoiceId: string;
  userId: string;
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
      request.result.createObjectStore(STORE, { keyPath: "invoiceId" });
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

async function readAll(db: IDBDatabase, userId: string): Promise<PendingWfRecord[]> {
  const rows = (await requestToPromise(db.transaction(STORE, "readonly").objectStore(STORE).getAll())) as PendingWfRecord[];
  return rows.filter((row) => row.userId === userId);
}

export async function stashWfSupportingFile(userId: string, invoiceId: string, file: File) {
  if (!userId || !invoiceId) return;
  const db = await openDb();
  try {
    const record: PendingWfRecord = { invoiceId, userId, file };
    await requestToPromise(db.transaction(STORE, "readwrite").objectStore(STORE).put(record));
  } finally {
    db.close();
  }
}

export async function discardStashedWfFiles(userId: string, invoiceIds: string[]) {
  if (!userId || invoiceIds.length === 0) return;
  const removed = new Set(invoiceIds);
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    for (const id of removed) store.delete(id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function flushStashedWfFiles(userId: string, billedInvoiceIds: string[]) {
  if (!userId || billedInvoiceIds.length === 0) return { uploaded: 0, failed: 0 };
  const billed = new Set(billedInvoiceIds);
  const db = await openDb();
  let uploaded = 0;
  let failed = 0;
  try {
    const records = (await readAll(db, userId)).filter((record) => billed.has(record.invoiceId));
    for (const record of records) {
      try {
        await storeWfSupportingFile(userId, record.invoiceId, record.file);
        await requestToPromise(db.transaction(STORE, "readwrite").objectStore(STORE).delete(record.invoiceId));
        uploaded += 1;
      } catch (error) {
        console.warn("[pending-wf-files] upload failed", error);
        failed += 1;
      }
    }
  } finally {
    db.close();
  }
  return { uploaded, failed };
}

export async function listStashedWfFileNames(userId: string): Promise<Record<string, string>> {
  if (!userId) return {};
  const db = await openDb();
  try {
    const names: Record<string, string> = {};
    for (const record of await readAll(db, userId)) names[record.invoiceId] = record.file.name;
    return names;
  } finally {
    db.close();
  }
}
