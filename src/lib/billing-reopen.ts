import { supabase } from "@/integrations/supabase/client";
import {
  saveBillingComposeDraft,
  syncRemoteBillingComposeDraft,
  type ComposeLineDraft,
  type FireInsuranceItemDraft,
} from "@/lib/billing-compose-draft";
import { salesDatesKey } from "@/lib/sales-groups";
import { fetchSalesSplitsByItemIds, splitHasPartial, type SalesSplit } from "@/lib/sales-splits";
import { createClientId } from "@/lib/utils";
import {
  FIRE_INSURANCE_SUPPLIER_NAME,
  fireInsuranceIssueDateFromDescription,
  fireInsuranceMemo,
  isFireInsuranceDescription,
} from "@/lib/billing-item-label";
import { WF_COST_LABEL } from "@/lib/wf-cost";

const FIRE_INSURANCE_ID_PREFIX = "fi:";
const WF_COST_ID_PREFIX = "wf:";

/** 관리자가 승인하기 전(작성중·검토중·반려)만 직원이 수정·삭제할 수 있음 */
export function isBillingEditable(status: string) {
  return status === "draft" || status === "review" || status === "rejected";
}

type ReopenItemRow = {
  id: string;
  sort_order: number;
  purchase_invoice_id: string | null;
  supplier_id: string | null;
  category: string;
  description: string | null;
  supply_amount: number;
  vat_amount: number;
  payee_account_id: string | null;
  payment_type: string;
  sales_invoice_issue_date?: string | null;
  sales_invoice_amount?: number | null;
  sales_splits?: SalesSplit[] | null;
  supplier: { name: string } | null;
  payee: { payee_name: string; bank_name: string; account_number: string; account_holder: string } | null;
};

/**
 * 같은 청구일로 저장된 연속 항목은 담당자가 한 번에 반영한 묶음으로 복원한다.
 * 청구금액은 선택한 건의 합계이므로 건별 금액이 달라도 같은 날짜면 묶는다.
 */
function rebuildSalesBillingGroups(items: ReopenItemRow[]) {
  const groups: Record<string, string> = {};
  let index = 0;
  while (index < items.length) {
    const item = items[index];
    const key = salesGroupKey(item);
    const grouped: ReopenItemRow[] = [item];
    let next = index + 1;
    while (next < items.length && key && salesGroupKey(items[next]) === key) {
      grouped.push(items[next]);
      next += 1;
    }
    if (grouped.length > 1) {
      const groupId = `sales:reopen:${index}:${key}`;
      for (const member of grouped) {
        const id = member.purchase_invoice_id;
        if (id && !groups[id]) groups[id] = groupId;
      }
    }
    index = next;
  }
  return groups;
}

function salesGroupKey(item: ReopenItemRow) {
  if (!item.purchase_invoice_id) return "";
  return salesDatesKey(item.sales_splits, item.sales_invoice_issue_date);
}

const ITEM_SELECT = `
  id,sort_order,purchase_invoice_id,supplier_id,category,description,supply_amount,vat_amount,
  payee_account_id,payment_type,sales_invoice_issue_date,sales_invoice_amount,
  supplier:companies!billing_items_supplier_id_fkey(name),
  payee:bank_accounts!billing_items_payee_account_id_fkey(payee_name,bank_name,account_number,account_holder)
`;

/**
 * 검토중 청구서를 청구서 작성 초안으로 되돌리고 청구서는 삭제한다.
 * 기존 작성 중이던 초안은 이 청구서 내용으로 대체된다.
 */
export async function reopenBillingAsDraft(billingId: string, userId: string) {
  const { data: billing, error: billingError } = await supabase
    .from("billings")
    .select("id,status,owner_user_id,shipper_id,billing_month,issue_date,manager_name,team_name,memo")
    .eq("id", billingId)
    .single();
  if (billingError) throw billingError;
  const header = billing as {
    status: string;
    owner_user_id: string | null;
    shipper_id: string;
    billing_month: string;
    issue_date: string;
    manager_name: string | null;
    team_name: string | null;
    memo: string | null;
  };
  if (header.owner_user_id && header.owner_user_id !== userId) throw new Error("본인이 제출한 청구서만 수정할 수 있습니다");
  if (!isBillingEditable(header.status)) throw new Error("관리자가 승인한 청구서는 수정할 수 없습니다");

  const { data: itemData, error: itemsError } = await supabase
    .from("billing_items")
    .select(ITEM_SELECT)
    .eq("billing_id", billingId)
    .order("sort_order", { ascending: true });
  if (itemsError) throw itemsError;
  const splitsById = await fetchSalesSplitsByItemIds(
    ((itemData ?? []) as unknown as ReopenItemRow[]).map((item) => item.id),
  );
  const items = ((itemData ?? []) as unknown as ReopenItemRow[]).map((item) => ({
    ...item,
    sales_splits: splitsById.get(item.id) ?? null,
  }));

  const selectedIds: string[] = [];
  const lines: Record<string, ComposeLineDraft> = {};
  const fireInsuranceItems: Record<string, FireInsuranceItemDraft> = {};
  const invoiceWfAmounts: Record<string, number> = {};
  const seenInvoices = new Set<string>();

  for (const item of items) {
    const description = item.description ?? "";
    const isOps = item.payment_type === "virtual_account";
    const payeeFields = {
      payee_kind: (isOps ? "ops" : "supplier") as "ops" | "supplier",
      payee_account_id: isOps ? item.payee_account_id : null,
      payee_bank_name: isOps ? null : item.payee?.bank_name ?? null,
      payee_account_number: isOps ? null : item.payee?.account_number ?? null,
      payee_account_holder: isOps ? null : item.payee?.account_holder ?? null,
      payment_type: isOps ? "virtual_account" : "direct",
      sales_issue_date: item.sales_invoice_issue_date ?? null,
      sales_amount: item.sales_invoice_amount != null ? Number(item.sales_invoice_amount) : null,
      sales_splits: item.sales_splits ?? null,
      sales_partial: splitHasPartial(item.sales_splits),
    };
    const base = {
      supplier_id: item.supplier_id,
      category: item.category,
      description,
      supply_amount: Number(item.supply_amount || 0),
      vat_amount: Number(item.vat_amount || 0),
      ...payeeFields,
    };

    if (!item.purchase_invoice_id) {
      if (!isFireInsuranceDescription(description)) continue;
      const id = `${FIRE_INSURANCE_ID_PREFIX}${createClientId()}`;
      fireInsuranceItems[id] = {
        id,
        insurer_name: item.supplier?.name || FIRE_INSURANCE_SUPPLIER_NAME,
        issue_date: fireInsuranceIssueDateFromDescription(description) || header.issue_date,
        supply_amount: base.supply_amount,
        vat_amount: base.vat_amount,
        memo: fireInsuranceMemo(description),
      };
      selectedIds.push(id);
      lines[id] = { ...base, purchase_invoice_id: id };
      continue;
    }

    const invoiceId = item.purchase_invoice_id;
    const isWfLine = seenInvoices.has(invoiceId) || (item.category === "other" && description === WF_COST_LABEL);
    if (isWfLine) {
      const wfId = `${WF_COST_ID_PREFIX}${invoiceId}`;
      invoiceWfAmounts[invoiceId] = base.supply_amount;
      lines[wfId] = { ...base, purchase_invoice_id: wfId };
      continue;
    }
    seenInvoices.add(invoiceId);
    selectedIds.push(invoiceId);
    lines[invoiceId] = { ...base, purchase_invoice_id: invoiceId };
  }

  const draft = saveBillingComposeDraft(userId, {
    step: "3",
    shipperId: header.shipper_id,
    selectedIds,
    selectedUnbilledIds: [],
    lines,
    fireInsuranceItems,
    invoiceWfAmounts,
    salesBillingGroups: rebuildSalesBillingGroups(items),
    salesBillingIds: [],
    salesBillingDate: "",
    salesBillingAmount: "",
    salesBillingScheduled: false,
    unbilledSalesDates: {},
    invoiceDraft: null,
    billingMonth: header.billing_month,
    managerName: header.manager_name ?? "",
    teamName: header.team_name ?? "",
    memo: header.memo ?? "",
  });
  await syncRemoteBillingComposeDraft(userId, draft);

  const { error: deleteError } = await supabase.from("billings").delete().eq("id", billingId);
  if (deleteError) throw deleteError;
}
