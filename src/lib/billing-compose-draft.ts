import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export type ComposeLineDraft = {
  purchase_invoice_id: string;
  supplier_id: string | null;
  payee_kind: "supplier" | "ops";
  category: string;
  description: string;
  supply_amount: number;
  vat_amount: number;
  payee_account_id: string | null;
  payee_bank_name?: string | null;
  payee_account_number?: string | null;
  payee_account_holder?: string | null;
  payment_type: string;
  sales_issue_date?: string | null;
  sales_amount?: number | null;
  sales_splits?: { issue_date: string; amount: number | null; partial?: boolean }[] | null;
  sales_partial?: boolean;
};

export type InvoiceInputDraft = {
  supplier_name?: string;
  supplier_business_no?: string | null;
  issue_date?: string;
  item_name?: string | null;
  remarks?: string | null;
  supply_amount?: number;
  vat_amount?: number;
  total_amount?: number;
};

export type FireInsuranceItemDraft = {
  id: string;
  insurer_name: string;
  issue_date: string;
  supply_amount: number;
  vat_amount: number;
  memo: string;
};

/** @deprecated 이전 초안 호환용 */
export type WfCostItemDraft = {
  id: string;
  linked_invoice_id: string | null;
  payee_name: string;
  issue_date: string;
  supply_amount: number;
  vat_amount: number;
  memo: string;
};

export type BillingComposeDraft = {
  version: 1;
  savedAt: string;
  step: string;
  step2Tab?: "invoice" | "fire_insurance";
  shipperId: string;
  selectedIds: string[];
  selectedUnbilledIds?: string[];
  lines: Record<string, ComposeLineDraft>;
  fireInsuranceItems: Record<string, FireInsuranceItemDraft>;
  invoiceWfAmounts: Record<string, number>;
  /** Step 3(청구 확인)에서 함께 청구한 항목 묶음 (entryId → groupId) */
  salesBillingGroups?: Record<string, string>;
  salesBillingIds?: string[];
  salesBillingDate?: string;
  salesBillingAmount?: string;
  salesBillingScheduled?: boolean;
  salesBillingPartial?: boolean;
  plannedBillingMonths?: Record<string, string>;
  plannedSalesAmounts?: Record<string, string>;
  /** 미청구 매입에 적용한 매출 청구일 */
  unbilledSalesDates?: Record<string, string>;
  /** @deprecated invoiceWfAmounts 로 이전 */
  wfCostItems?: Record<string, WfCostItemDraft>;
  invoiceDraft: InvoiceInputDraft | null;
  billingMonth: string;
  managerName: string;
  teamName: string;
  memo: string;
  /** 관리자가 대신 작성하는 담당자 계정 */
  actingOwnerId?: string;
};

export type BillingComposeDraftInput = Omit<BillingComposeDraft, "version" | "savedAt">;

const DRAFT_KEY = "flowwise.billingComposeDraft.v1";

function storageKey(userId?: string | null) {
  return userId ? `${DRAFT_KEY}.${userId}` : DRAFT_KEY;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function recordOf<T>(value: unknown): Record<string, T> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, T>;
}

function parseDraft(raw: unknown): BillingComposeDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = raw as Partial<BillingComposeDraft>;
  if (parsed.version !== 1) return null;
  const step2Tab = parsed.step2Tab === "fire_insurance" ? "fire_insurance" : parsed.step2Tab === "invoice" ? "invoice" : undefined;
  return {
    version: 1,
    savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
    step: typeof parsed.step === "string" && parsed.step ? parsed.step : "1",
    step2Tab,
    shipperId: typeof parsed.shipperId === "string" ? parsed.shipperId : "",
    selectedIds: stringList(parsed.selectedIds),
    selectedUnbilledIds: stringList(parsed.selectedUnbilledIds),
    lines: recordOf(parsed.lines),
    fireInsuranceItems: recordOf(parsed.fireInsuranceItems),
    invoiceWfAmounts: recordOf(parsed.invoiceWfAmounts),
    salesBillingGroups: recordOf(parsed.salesBillingGroups),
    salesBillingIds: stringList(parsed.salesBillingIds),
    salesBillingDate: typeof parsed.salesBillingDate === "string" ? parsed.salesBillingDate : "",
    salesBillingAmount: typeof parsed.salesBillingAmount === "string" ? parsed.salesBillingAmount : "",
    salesBillingScheduled: parsed.salesBillingScheduled === true,
    salesBillingPartial: parsed.salesBillingPartial === true,
    plannedBillingMonths: recordOf(parsed.plannedBillingMonths),
    plannedSalesAmounts: recordOf(parsed.plannedSalesAmounts),
    unbilledSalesDates: recordOf(parsed.unbilledSalesDates),
    wfCostItems: parsed.wfCostItems ? recordOf(parsed.wfCostItems) : undefined,
    invoiceDraft: parsed.invoiceDraft ?? null,
    billingMonth: typeof parsed.billingMonth === "string" ? parsed.billingMonth : "",
    managerName: typeof parsed.managerName === "string" ? parsed.managerName : "",
    teamName: typeof parsed.teamName === "string" ? parsed.teamName : "",
    memo: typeof parsed.memo === "string" ? parsed.memo : "",
    actingOwnerId: typeof parsed.actingOwnerId === "string" ? parsed.actingOwnerId : "",
  };
}

function hasContent(d: BillingComposeDraftInput): boolean {
  const hasWf = Object.values(d.invoiceWfAmounts ?? {}).some((n) => Number(n) > 0);
  return (
    !!d.shipperId ||
    d.selectedIds.length > 0 ||
    (d.selectedUnbilledIds?.length ?? 0) > 0 ||
    (d.salesBillingIds?.length ?? 0) > 0 ||
    Object.keys(d.lines).length > 0 ||
    Object.keys(d.fireInsuranceItems ?? {}).length > 0 ||
    hasWf ||
    !!d.memo ||
    !!d.invoiceDraft ||
    !!d.salesBillingDate ||
    !!d.salesBillingAmount ||
    !!d.salesBillingScheduled ||
    d.step !== "1"
  );
}

function readStoredDraft(key: string): BillingComposeDraft | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  return parseDraft(JSON.parse(raw));
}

export function loadBillingComposeDraft(userId?: string | null): BillingComposeDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const keys = userId ? [storageKey(userId), DRAFT_KEY] : [DRAFT_KEY];
    for (const key of keys) {
      const parsed = readStoredDraft(key);
      if (parsed) return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveBillingComposeDraft(
  userId: string | null | undefined,
  input: BillingComposeDraftInput,
): BillingComposeDraft | null {
  if (typeof window === "undefined") return null;
  const key = storageKey(userId);
  if (!hasContent(input)) {
    localStorage.removeItem(key);
    if (userId) localStorage.removeItem(DRAFT_KEY);
    return null;
  }
  const payload: BillingComposeDraft = {
    ...input,
    version: 1,
    savedAt: new Date().toISOString(),
  };
  localStorage.setItem(key, JSON.stringify(payload));
  if (userId) localStorage.removeItem(DRAFT_KEY);
  return payload;
}

export function clearBillingComposeDraft(userId?: string | null) {
  if (typeof window === "undefined") return;
  localStorage.removeItem(storageKey(userId));
  localStorage.removeItem(DRAFT_KEY);
  if (userId) void syncRemoteBillingComposeDraft(userId, null);
}

export function newerBillingComposeDraft(
  local: BillingComposeDraft | null,
  remote: BillingComposeDraft | null,
): BillingComposeDraft | null {
  if (!local) return remote;
  if (!remote) return local;
  return local.savedAt >= remote.savedAt ? local : remote;
}

export function migrateInvoiceWfAmounts(draft: BillingComposeDraft): Record<string, number> {
  if (draft.invoiceWfAmounts && Object.keys(draft.invoiceWfAmounts).length > 0) {
    return draft.invoiceWfAmounts;
  }
  const amounts: Record<string, number> = {};
  for (const item of Object.values(draft.wfCostItems ?? {})) {
    if (item.linked_invoice_id && item.supply_amount > 0) {
      amounts[item.linked_invoice_id] = item.supply_amount;
    }
  }
  return amounts;
}

export async function fetchRemoteBillingComposeDraft(): Promise<BillingComposeDraft | null> {
  const { data, error } = await supabase.from("billing_compose_drafts").select("payload").maybeSingle();
  if (error || !data) return null;
  return parseDraft(data.payload);
}

let remoteQueue: Promise<void> = Promise.resolve();

async function writeRemoteBillingComposeDraft(userId: string, draft: BillingComposeDraft | null) {
  if (!draft) {
    const { error } = await supabase.from("billing_compose_drafts").delete().eq("user_id", userId);
    if (error) console.error("[billing-compose-draft] remote clear failed", error.message);
    return;
  }
  const { error } = await supabase.from("billing_compose_drafts").upsert({
    user_id: userId,
    payload: JSON.parse(JSON.stringify(draft)) as Json,
    updated_at: draft.savedAt,
  });
  if (error) console.error("[billing-compose-draft] remote save failed", error.message);
}

export function syncRemoteBillingComposeDraft(userId: string, draft: BillingComposeDraft | null) {
  const run = remoteQueue.then(() => writeRemoteBillingComposeDraft(userId, draft));
  remoteQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
