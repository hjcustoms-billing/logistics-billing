import JSZip from "jszip";
import { supabase } from "@/integrations/supabase/client";
import { buildBillingStatementHtml } from "@/lib/billing-statement-html";
import { billingItemPurchaseIssueDate, billingItemSupplierName } from "@/lib/billing-item-label";
import { billingItemsInTableOrder } from "@/lib/billing-item-order";
import type { BillingDetail, BillingItemRow } from "@/lib/billing-queries";
import { resolveOcrMimeType } from "@/lib/ocr-upload-files";
import { fetchInvoiceWfFileUrls } from "@/lib/wf-files";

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
  label?: string;
};

/** 작성내역에 보이는 순서의 매입계산서 원본(세금계산서). 운임내역서는 넣지 않는다. */
export function collectTaxInvoiceFilesInDisplayOrder(items: BillingItemRow[]): BillingInvoiceFileRef[] {
  const seen = new Set<string>();
  const files: BillingInvoiceFileRef[] = [];
  for (const item of billingItemsInTableOrder(items)) {
    const taxPath = item.invoice?.source_file_url?.trim().replace(/^\/+/, "") || "";
    if (!taxPath || seen.has(taxPath)) continue;
    seen.add(taxPath);
    files.push({
      path: taxPath,
      supplierName: billingItemSupplierName(item),
      issueDate: billingItemPurchaseIssueDate(item),
      totalAmount: Number(item.invoice?.total_amount ?? item.total_amount ?? 0),
    });
  }
  return files;
}

/** 청구서 항목에 연결된 OCR 원본 경로(중복 제거) */
export function collectBillingInvoiceFiles(detail: Pick<BillingDetail, "items">): BillingInvoiceFileRef[] {
  const seen = new Set<string>();
  const files: BillingInvoiceFileRef[] = [];

  for (const item of detail.items) {
    const supplierName = item.supplier?.name ?? item.invoice?.supplier_name ?? "공급자";
    const issueDate = billingItemPurchaseIssueDate(item);
    const totalAmount = Number(item.invoice?.total_amount ?? item.total_amount ?? 0);
    const taxPath = item.invoice?.source_file_url?.trim().replace(/^\/+/, "") || "";
    if (taxPath && !seen.has(taxPath)) {
      seen.add(taxPath);
      files.push({ path: taxPath, supplierName, issueDate, totalAmount });
    }
    const wfPath = item.invoice?.wf_file_url?.trim().replace(/^\/+/, "") || "";
    if (wfPath && !seen.has(wfPath)) {
      seen.add(wfPath);
      files.push({
        path: wfPath,
        supplierName,
        issueDate,
        totalAmount,
        label: "운임내역서",
      });
    }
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

export async function downloadInvoiceBlob(path: string) {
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

export type BillingInvoiceZipSource = {
  billingId: string;
  billingMonth: string;
  managerName: string;
  shipperName: string;
  files: BillingInvoiceFileRef[];
};

function oneName(value: { name: string } | { name: string }[] | null | undefined) {
  if (!value) return "";
  return Array.isArray(value) ? value[0]?.name ?? "" : value.name;
}

function oneInvoice(
  value:
    | {
        id?: string | null;
        issue_date?: string | null;
        supplier_name?: string | null;
        total_amount?: number | null;
        source_file_url?: string | null;
      }
    | {
        id?: string | null;
        issue_date?: string | null;
        supplier_name?: string | null;
        total_amount?: number | null;
        source_file_url?: string | null;
      }[]
    | null
    | undefined,
) {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

/** 여러 청구서의 매입계산서 원본 경로를 모은다 */
export async function fetchInvoiceZipSourcesForBillings(
  billings: Array<{
    id: string;
    billing_month: string;
    manager_name?: string | null;
    shipper?: { name: string } | null;
  }>,
): Promise<BillingInvoiceZipSource[]> {
  if (billings.length === 0) return [];
  const { data, error } = await supabase
    .from("billing_items")
    .select(
      "billing_id,total_amount,supplier:companies!billing_items_supplier_id_fkey(name),invoice:purchase_invoices!billing_items_purchase_invoice_id_fkey(id,issue_date,supplier_name,total_amount,source_file_url)",
    )
    .in(
      "billing_id",
      billings.map((row) => row.id),
    );
  if (error) throw error;

  const byBilling = new Map<string, BillingInvoiceFileRef[]>();
  const seenByBilling = new Map<string, Set<string>>();
  for (const row of (data ?? []) as {
    billing_id: string;
    total_amount: number;
    supplier: { name: string } | { name: string }[] | null;
    invoice: {
      id?: string | null;
      issue_date?: string | null;
      supplier_name?: string | null;
      total_amount?: number | null;
      source_file_url?: string | null;
    } | null;
  }[]) {
    const invoice = oneInvoice(row.invoice);
    const path = invoice?.source_file_url?.trim().replace(/^\/+/, "") || "";
    const seen = seenByBilling.get(row.billing_id) ?? new Set<string>();
    seenByBilling.set(row.billing_id, seen);
    const files = byBilling.get(row.billing_id) ?? [];
    byBilling.set(row.billing_id, files);
    if (path && !seen.has(path)) {
      seen.add(path);
      files.push({
        path,
        supplierName: oneName(row.supplier) || invoice?.supplier_name || "공급자",
        issueDate: invoice?.issue_date ?? "",
        totalAmount: Number(invoice?.total_amount ?? row.total_amount ?? 0),
      });
    }
  }

  const invoiceIds = [
    ...new Set(
      ((data ?? []) as { invoice: { id?: string | null } | { id?: string | null }[] | null }[])
        .map((row) => oneInvoice(row.invoice)?.id)
        .filter((id): id is string => !!id),
    ),
  ];
  const wfUrls = await fetchInvoiceWfFileUrls(invoiceIds).catch(() => ({} as Record<string, string>));
  for (const row of (data ?? []) as {
    billing_id: string;
    total_amount: number;
    supplier: { name: string } | { name: string }[] | null;
    invoice: {
      id?: string | null;
      issue_date?: string | null;
      supplier_name?: string | null;
      total_amount?: number | null;
      source_file_url?: string | null;
    } | null;
  }[]) {
    const invoice = oneInvoice(row.invoice);
    const wfPath = (invoice?.id ? wfUrls[invoice.id] : "")?.trim().replace(/^\/+/, "") || "";
    if (!wfPath) continue;
    const seen = seenByBilling.get(row.billing_id) ?? new Set<string>();
    if (seen.has(wfPath)) continue;
    seen.add(wfPath);
    seenByBilling.set(row.billing_id, seen);
    const files = byBilling.get(row.billing_id) ?? [];
    files.push({
      path: wfPath,
      supplierName: oneName(row.supplier) || invoice?.supplier_name || "공급자",
      issueDate: invoice?.issue_date ?? "",
      totalAmount: Number(invoice?.total_amount ?? row.total_amount ?? 0),
      label: "운임내역서",
    });
    byBilling.set(row.billing_id, files);
  }

  return billings.map((billing) => ({
    billingId: billing.id,
    billingMonth: billing.billing_month,
    managerName: billing.manager_name?.trim() || "담당자",
    shipperName: billing.shipper?.name?.trim() || "화주",
    files: byBilling.get(billing.id) ?? [],
  }));
}

function uniqueZipName(usedNames: Set<string>, base: string, ext: string) {
  let entryName = `${base}.${ext}`;
  let suffix = 2;
  while (usedNames.has(entryName)) {
    entryName = `${base}_${suffix}.${ext}`;
    suffix += 1;
  }
  usedNames.add(entryName);
  return entryName;
}

async function addInvoiceFilesToZip(
  zip: JSZip,
  files: BillingInvoiceFileRef[],
  usedNames: Set<string>,
  folder: string,
) {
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
        file.label ? sanitizeZipPart(file.label) : "",
      ]
        .filter(Boolean)
        .join("_");
      const name = uniqueZipName(usedNames, folder ? `${folder}/${base}` : base, ext);
      zip.file(name, blob);
    } catch (error) {
      failures.push(`${file.supplierName}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return failures;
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

/** 여러 청구서의 매입계산서 원본을 ZIP으로 받는다. 청구서가 여러 건이면 담당자_화주 폴더로 나눈다. */
export async function downloadInvoiceZipSources(
  sources: BillingInvoiceZipSource[],
  filename: string,
) {
  const withFiles = sources.filter((source) => source.files.length > 0);
  if (withFiles.length === 0) throw new Error("첨부된 매입계산서가 없습니다");

  const zip = new JSZip();
  const usedNames = new Set<string>();
  const failures: string[] = [];
  const useFolders = withFiles.length > 1;
  const usedFolders = new Set<string>();

  for (const source of withFiles) {
    let folder = "";
    if (useFolders) {
      const baseFolder = sanitizeZipPart(`${source.managerName}_${source.shipperName}`);
      folder = baseFolder;
      let suffix = 2;
      while (usedFolders.has(folder)) {
        folder = `${baseFolder}_${suffix}`;
        suffix += 1;
      }
      usedFolders.add(folder);
    }
    failures.push(...(await addInvoiceFilesToZip(zip, source.files, usedNames, folder)));
  }

  const entries = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
  if (entries.length === 0) {
    throw new Error(failures[0] || "매입계산서 파일을 받지 못했습니다. 권한 또는 저장 경로를 확인해 주세요.");
  }

  const zipBlob = await zip.generateAsync({ type: "blob" });
  triggerBlobDownload(zipBlob, filename);
  return { downloaded: entries.length, failed: failures.length, failures };
}

/** 한 청구서에 올린 매입계산서 원본을 ZIP으로 받는다 */
export async function downloadBillingInvoiceFilesZip(detail: BillingDetail, filename?: string) {
  const files = collectBillingInvoiceFiles(detail);
  const shipper = sanitizeZipPart(detail.shipper?.name || "화주");
  return downloadInvoiceZipSources(
    [
      {
        billingId: detail.id,
        billingMonth: detail.billing_month,
        managerName: detail.manager_name || "담당자",
        shipperName: detail.shipper?.name || "화주",
        files,
      },
    ],
    filename ?? `매입계산서_${detail.billing_month}_${shipper}.zip`,
  );
}

/** 검토 완료 시 작성내역 청구서 HTML + 매입계산서·운임내역서 원본을 한 ZIP으로 받는다 */
export async function downloadReviewCompleteZip(detail: BillingDetail) {
  const shipper = sanitizeZipPart(detail.shipper?.name || "화주");
  const files = collectBillingInvoiceFiles(detail);
  const zip = new JSZip();
  zip.file("청구서.html", buildBillingStatementHtml(detail));
  const usedNames = new Set<string>(["청구서.html"]);
  const failures = await addInvoiceFilesToZip(zip, files, usedNames, "매입계산서");
  const zipBlob = await zip.generateAsync({ type: "blob" });
  triggerBlobDownload(zipBlob, `청구서_${detail.billing_month}_${shipper}.zip`);
  return { downloaded: Object.keys(zip.files).filter((name) => !zip.files[name].dir).length, failed: failures.length, failures };
}
