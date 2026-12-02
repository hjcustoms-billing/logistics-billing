import JSZip from "jszip";
import { supabase } from "@/integrations/supabase/client";
import type { BillingDetail, BillingItemRow } from "@/lib/billing-queries";
import { resolveOcrMimeType } from "@/lib/ocr-upload-files";

export const INVOICE_FILE_BUCKET = "purchase-invoices";

/** Supabase Storage 키는 ASCII만 허용(한글 파일명은 Invalid key)하므로 원래 이름은 쓰지 않는다 */
function safeFileName(name: string) {
  const ext = name.match(/\.([a-zA-Z0-9]{1,8})$/)?.[1]?.toLowerCase() ?? "bin";
  const random = Math.random().toString(36).slice(2, 10);
  // 원래 파일명은 키에 쓸 수 없는 문자가 있으므로 base64url(ASCII)로 인코딩해 경로에 함께 남긴다
  const stem = name.replace(/\.[a-zA-Z0-9]{1,8}$/, "").slice(0, 60);
  const encoded = encodeBase64Url(stem);
  return `${Date.now()}-${random}${encoded ? `--${encoded}` : ""}.${ext}`;
}

function encodeBase64Url(value: string) {
  if (!value) return "";
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64Url(value: string) {
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return "";
  }
}

/** 저장 경로에서 업로드한 원래 파일명을 복원한다 (이전에 올린 파일은 이름이 없어 null) */
export function invoiceFileDisplayName(path: string | null | undefined): string | null {
  if (!path) return null;
  const base = path.split("/").pop() ?? "";
  const ext = base.match(/\.([a-zA-Z0-9]{1,8})$/)?.[0] ?? "";
  const stem = ext ? base.slice(0, -ext.length) : base;
  const marker = stem.indexOf("--");
  if (marker < 0) return null;
  const name = decodeBase64Url(stem.slice(marker + 2));
  return name ? `${name}${ext}` : null;
}

function sanitizeZipPart(value: string) {
  return value.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/\s+/g, " ").trim() || "file";
}

function extensionFromPath(path: string) {
  const base = path.split("/").pop() || "";
  const match = base.match(/\.([a-zA-Z0-9]{1,8})$/);
  return match ? match[1].toLowerCase() : "bin";
}

export type BillingInvoiceFileRef = {
  path: string;
  supplierName: string;
  issueDate: string;
  totalAmount: number;
};

/** 청구서 항목에 연결된 OCR 원본 경로(중복 제거) */
export function collectBillingInvoiceFiles(detail: Pick<BillingDetail, "items">): BillingInvoiceFileRef[] {
  const seen = new Set<string>();
  const files: BillingInvoiceFileRef[] = [];

  for (const item of detail.items) {
    const path = item.invoice?.source_file_url?.trim().replace(/^\/+/, "") || "";
    if (!path || seen.has(path)) continue;
    seen.add(path);
    files.push({
      path,
      supplierName: item.supplier?.name ?? item.invoice?.supplier_name ?? "공급자",
      issueDate: item.invoice?.issue_date ?? "",
      totalAmount: Number(item.invoice?.total_amount ?? item.total_amount ?? 0),
    });
  }

  return files;
}

export function billingInvoiceFileCount(items: BillingItemRow[]) {
  return collectBillingInvoiceFiles({ items }).length;
}

/** 올린 계산서 원본을 사용자 폴더에 저장하고, 매입계산서 행에 경로를 남긴다. */
export async function storeInvoiceFile(userId: string, invoiceIds: string[], file: File) {
  if (!userId || invoiceIds.length === 0) return null;
  const path = `${userId}/${safeFileName(file.name)}`;
  const { error } = await supabase.storage.from(INVOICE_FILE_BUCKET).upload(path, file, {
    contentType: resolveOcrMimeType(file) ?? "application/octet-stream",
    upsert: false,
  });
  if (error) throw error;

  const { error: updateError } = await supabase
    .from("purchase_invoices")
    .update({ source_file_url: path } as never)
    .in("id", invoiceIds);
  if (updateError) throw updateError;
  return path;
}

async function downloadInvoiceBlob(path: string) {
  const cleaned = path.trim().replace(/^\/+/, "");
  if (!cleaned) throw new Error("저장된 원본 경로가 없습니다");

  const { data, error } = await supabase.storage.from(INVOICE_FILE_BUCKET).download(cleaned);
  if (error || !data) {
    const message = error?.message || "파일을 받을 수 없습니다";
    if (/not found|object/i.test(message)) {
      throw new Error("원본 파일이 저장소에 없습니다. OCR로 다시 올려 주세요.");
    }
    if (/policy|permission|authorized|jwt/i.test(message)) {
      throw new Error("원본 파일을 받을 권한이 없습니다. 관리자 계정으로 로그인해 주세요.");
    }
    throw new Error(message);
  }
  return data;
}

/** 저장된 원본을 새 탭에서 연다. 브라우저에서 그대로 저장할 수 있다. */
export async function openInvoiceFile(path: string) {
  const cleaned = path.trim().replace(/^\/+/, "");
  if (!cleaned) throw new Error("저장된 원본 경로가 없습니다");

  const { data, error } = await supabase.storage.from(INVOICE_FILE_BUCKET).createSignedUrl(cleaned, 300);
  if (error || !data?.signedUrl) {
    const message = error?.message || "파일을 열 수 없습니다";
    if (/not found|object/i.test(message)) {
      throw new Error("원본 파일이 저장소에 없습니다. OCR로 다시 올려 주세요.");
    }
    if (/policy|permission|authorized|jwt/i.test(message)) {
      throw new Error("원본 파일을 볼 권한이 없습니다. 관리자 계정으로 로그인해 주세요.");
    }
    throw new Error(message);
  }
  window.open(data.signedUrl, "_blank", "noopener,noreferrer");
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename.replace(/[\\/:*?"<>|]/g, "_");
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** 청구서에 올린 OCR 원본을 ZIP으로 일괄 다운로드 */
export async function downloadBillingInvoiceFilesZip(detail: BillingDetail, filename?: string) {
  const files = collectBillingInvoiceFiles(detail);
  if (files.length === 0) throw new Error("이 청구서에 저장된 OCR 원본이 없습니다");

  const zip = new JSZip();
  const usedNames = new Set<string>();
  const failures: string[] = [];

  for (let index = 0; index < files.length; index++) {
    const file = files[index];
    try {
      const blob = await downloadInvoiceBlob(file.path);
      const ext = extensionFromPath(file.path);
      const base = [
        String(index + 1).padStart(2, "0"),
        sanitizeZipPart(file.supplierName),
        file.issueDate || "날짜없음",
      ].join("_");
      let entryName = `${base}.${ext}`;
      let suffix = 2;
      while (usedNames.has(entryName)) {
        entryName = `${base}_${suffix}.${ext}`;
        suffix += 1;
      }
      usedNames.add(entryName);
      zip.file(entryName, blob);
    } catch (error) {
      failures.push(
        `${file.supplierName}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const entries = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
  if (entries.length === 0) {
    throw new Error(
      failures[0] || "원본 파일을 받지 못했습니다. 권한 또는 저장 경로를 확인해 주세요.",
    );
  }

  const zipBlob = await zip.generateAsync({ type: "blob" });
  const shipper = sanitizeZipPart(detail.shipper?.name || "화주");
  const defaultName = `OCR원본_${detail.billing_month}_${shipper}.zip`;
  triggerBlobDownload(zipBlob, filename ?? defaultName);

  return { downloaded: entries.length, failed: failures.length, failures };
}
