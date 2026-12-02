import type { SupabaseClient } from "@supabase/supabase-js";
import { isDuplicateApprovalNoError, isMissingApprovalNoColumn, isMissingOwnerUserIdColumn } from "@/lib/errors";

type InsertRow = Record<string, unknown> & { approval_no?: string | null; owner_user_id?: string | null };

function stripOptionalColumns(row: InsertRow, strip: { approvalNo?: boolean; ownerUserId?: boolean }) {
  const next = { ...row };
  if (strip.approvalNo) delete next.approval_no;
  if (strip.ownerUserId) delete next.owner_user_id;
  return next;
}

export async function probeApprovalNoColumn(supabase: SupabaseClient): Promise<boolean> {
  const { error } = await supabase.from("purchase_invoices").select("approval_no").limit(0);
  if (!error) return true;
  return !isMissingApprovalNoColumn(error);
}

export async function insertPurchaseInvoices(
  supabase: SupabaseClient,
  rows: InsertRow[],
  includeApprovalNo: boolean,
): Promise<{
  data: { id: string }[] | null;
  error: unknown;
  approvalNoStripped: boolean;
  ownerUserIdStripped: boolean;
  duplicateApprovalStripped?: number;
}> {
  let payload = rows.map((row) =>
    includeApprovalNo ? row : stripOptionalColumns(row, { approvalNo: true }),
  );

  let { data, error } = await supabase.from("purchase_invoices").insert(payload as never).select("id");
  if (!error) {
    return { data: (data ?? []) as { id: string }[], error: null, approvalNoStripped: false, ownerUserIdStripped: false };
  }

  let approvalNoStripped = false;
  let ownerUserIdStripped = false;

  if (includeApprovalNo && isMissingApprovalNoColumn(error)) {
    payload = rows.map((row) => stripOptionalColumns(row, { approvalNo: true }));
    approvalNoStripped = true;
    ({ data, error } = await supabase.from("purchase_invoices").insert(payload as never).select("id"));
  }

  if (error && isMissingOwnerUserIdColumn(error)) {
    payload = payload.map((row) => stripOptionalColumns(row, { ownerUserId: true }));
    ownerUserIdStripped = true;
    ({ data, error } = await supabase.from("purchase_invoices").insert(payload as never).select("id"));
  }

  if (!error) {
    return {
      data: (data ?? []) as { id: string }[],
      error: null,
      approvalNoStripped,
      ownerUserIdStripped,
    };
  }

  if (isDuplicateApprovalNoError(error)) {
    // DB에 승인번호 유니크 인덱스가 남아 있는 경우: 중복 건도 빠지지 않도록 한 건씩 넣고,
    // 승인번호가 겹치는 건은 승인번호만 비운 채 등록한다.
    const inserted: { id: string }[] = [];
    let duplicateApprovalStripped = 0;
    for (const row of payload) {
      let res = await supabase.from("purchase_invoices").insert(row as never).select("id");
      if (res.error && isDuplicateApprovalNoError(res.error)) {
        duplicateApprovalStripped++;
        res = await supabase
          .from("purchase_invoices")
          .insert(stripOptionalColumns(row, { approvalNo: true }) as never)
          .select("id");
      }
      if (res.error) return { data: null, error: res.error, approvalNoStripped, ownerUserIdStripped };
      inserted.push(...((res.data ?? []) as { id: string }[]));
    }
    return {
      data: inserted,
      error: null,
      approvalNoStripped,
      ownerUserIdStripped,
      duplicateApprovalStripped,
    };
  }

  return { data: null, error, approvalNoStripped, ownerUserIdStripped };
}

export const DROP_APPROVAL_NO_UNIQUE_SQL =
  "DROP INDEX IF EXISTS public.purchase_invoices_approval_no_unique;";

export async function updatePurchaseInvoice(
  supabase: SupabaseClient,
  id: string,
  row: InsertRow,
  includeApprovalNo: boolean,
): Promise<{ error: unknown; approvalNoStripped: boolean }> {
  const payload = includeApprovalNo ? row : (({ approval_no: _a, ...rest }) => rest)(row);

  let { error } = await supabase.from("purchase_invoices").update(payload as never).eq("id", id);
  if (!error) return { error: null, approvalNoStripped: false };

  if (includeApprovalNo && isMissingApprovalNoColumn(error)) {
    const fallback = (({ approval_no: _a, ...rest }) => rest)(row);
    ({ error } = await supabase.from("purchase_invoices").update(fallback as never).eq("id", id));
    if (!error) return { error: null, approvalNoStripped: true };
  }

  return { error, approvalNoStripped: false };
}

export const APPROVAL_NO_SETUP_SQL_PATH = "supabase/setup_purchase_invoice_approval_no.sql";

export function approvalNoSetupHint(): string {
  return "Supabase SQL Editor에서 supabase/setup_purchase_invoice_approval_no.sql 을 실행하면 승인번호 저장·중복 검사가 활성화됩니다.";
}
