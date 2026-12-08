import { supabase } from "@/integrations/supabase/client";
import { isMissingWfFileUrlColumn } from "@/lib/errors";
import { resolveOcrMimeType } from "@/lib/ocr-upload-files";
import { wfFileUrlFromOcrRaw, withWfFileUrlInOcrRaw } from "@/lib/wf-cost";

const WF_FILE_BUCKET = "purchase-invoices";

function safeWfFileName(name: string) {
  const ext = name.match(/\.([a-zA-Z0-9]{1,8})$/)?.[1]?.toLowerCase() ?? "bin";
  const random = Math.random().toString(36).slice(2, 10);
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

export async function saveInvoiceWfFileUrl(invoiceId: string, path: string) {
  const { error } = await supabase
    .from("purchase_invoices")
    .update({ wf_file_url: path } as never)
    .eq("id", invoiceId);
  if (!error) return;
  if (!isMissingWfFileUrlColumn(error)) throw error;
  const { data, error: readError } = await supabase
    .from("purchase_invoices")
    .select("ocr_raw")
    .eq("id", invoiceId)
    .maybeSingle();
  if (readError) throw readError;
  const { error: writeError } = await supabase
    .from("purchase_invoices")
    .update({ ocr_raw: withWfFileUrlInOcrRaw(data?.ocr_raw, path) } as never)
    .eq("id", invoiceId);
  if (writeError) throw writeError;
}

export async function storeWfSupportingFile(userId: string, invoiceId: string, file: File) {
  if (!userId || !invoiceId) return null;
  const path = `${userId}/wf/${safeWfFileName(file.name)}`;
  const { error } = await supabase.storage.from(WF_FILE_BUCKET).upload(path, file, {
    contentType: resolveOcrMimeType(file) ?? "application/octet-stream",
    upsert: false,
  });
  if (error) throw error;
  await saveInvoiceWfFileUrl(invoiceId, path);
  return path;
}

export async function fetchInvoiceWfFileUrls(invoiceIds: string[]): Promise<Record<string, string>> {
  const ids = [...new Set(invoiceIds.filter(Boolean))];
  if (ids.length === 0) return {};
  const { data, error } = await supabase.from("purchase_invoices").select("id,wf_file_url,ocr_raw").in("id", ids);
  if (!error) {
    const map: Record<string, string> = {};
    for (const row of (data ?? []) as { id: string; wf_file_url?: string | null; ocr_raw?: unknown }[]) {
      const path = row.wf_file_url?.trim() || wfFileUrlFromOcrRaw(row.ocr_raw);
      if (path) map[row.id] = path;
    }
    return map;
  }
  if (!isMissingWfFileUrlColumn(error)) throw error;
  const { data: raws, error: rawError } = await supabase
    .from("purchase_invoices")
    .select("id,ocr_raw")
    .in("id", ids);
  if (rawError) throw rawError;
  const map: Record<string, string> = {};
  for (const row of (raws ?? []) as { id: string; ocr_raw?: unknown }[]) {
    const path = wfFileUrlFromOcrRaw(row.ocr_raw);
    if (path) map[row.id] = path;
  }
  return map;
}
