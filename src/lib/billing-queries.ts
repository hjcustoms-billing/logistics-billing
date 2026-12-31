import { supabase } from "@/integrations/supabase/client";
import {
  isMissingBillingsTeamNameColumn,
  isMissingBillingItemsSalesColumn,
  isMissingErpVendorCodeColumn,
  isMissingOwnerUserIdColumn,
  isMissingPaidAtColumn,
  isMissingPlannedBillingFieldsColumn,
} from "@/lib/errors";
import {
  fetchErpVendorLookup,
  lookupErpVendorCode,
  lookupErpVendorCodeByName,
  type ErpVendorLookup,
} from "@/lib/company-queries";
import { downloadBillingExcel, formatPayeeLabel } from "@/lib/billing-excel";
import { downloadErpAccountingExcel, type ErpPaymentVoucher } from "@/lib/erp-accounting-excel";
import { payeeBankNameForTransfer } from "@/lib/bank-queries";
import { downloadPaymentTransferExcel, type PaymentTransferRow } from "@/lib/payment-transfer-excel";
import { labelOf, BILLING_STATUSES, isAfterPaymentCompleteMidnight, localToday, paymentCompletesOn } from "@/lib/domain";
import { isFutureMonthSalesDate, isSalesIssueScheduled, SALES_INVOICE_ISSUE_SCHEDULED } from "@/lib/sales-invoice";
import { compareTeamName } from "@/lib/team-order";
import {
  fetchSalesSplitsByItemIds,
  formatSalesSplitDates,
  isMissingSalesSplitsColumn,
  parseSalesSplits,
  splitHasPartial,
  type SalesSplit,
} from "@/lib/sales-splits";
import { groupedSalesAmount, salesAmountByBundleKey, salesBundleKey, withConsecutiveSalesGroups } from "@/lib/sales-groups";
import {
  billingItemPurchaseIssueDate,
  billingItemSupplierName,
  billingItemVoucherPartyName,
} from "@/lib/billing-item-label";
import { foldWfCostItems } from "@/lib/wf-cost";
import { fetchInvoiceWfFileUrls } from "@/lib/wf-files";
import { invoiceRemarksText } from "@/lib/invoice-remarks";

export type BillingListRow = {
  id: string;
  billing_month: string;
  issue_date: string;
  status: string;
  total_amount: number;
  total_supply: number;
  total_vat: number;
  manager_name: string | null;
  team_name: string | null;
  memo: string | null;
  review_comment: string | null;
  created_at: string;
  updated_at?: string | null;
  paid_at?: string | null;
  shipper: { name: string } | null;
  item_count?: number;
  /** 직원 청구 내역: 청구일자 선택·발행예정·관리자 청구 확인을 한 칸으로 표시 */
  sales_claim_label?: SalesClaimLabel;
};

export type SalesClaimLabel = "청구완료" | "미청구" | "청구 확인";

export type BillingItemRow = {
  id: string;
  sort_order: number;
  purchase_invoice_id?: string | null;
  category?: string | null;
  supply_amount: number;
  vat_amount: number;
  total_amount: number;
  wf_amount?: number;
  description: string | null;
  payment_type: string;
  sales_invoice_issue_date: string | null;
  sales_invoice_recipient: string | null;
  sales_invoice_amount: number | null;
  sales_invoice_splits?: SalesSplit[] | null;
  sales_confirmed_at?: string | null;
  sales_confirm_status?: string | null;
  supplier: { name: string; business_no?: string | null; erp_vendor_code?: string | null } | null;
  payee: {
    payee_name: string;
    bank_name: string;
    account_number: string;
    account_holder: string;
  } | null;
  invoice: {
    issue_date: string;
    supplier_name: string;
    supplier_business_no?: string | null;
    total_amount: number;
    source_file_url?: string | null;
    wf_file_url?: string | null;
    remarks?: string | null;
    ocr_raw?: unknown;
  } | null;
};

export type BillingDetail = BillingListRow & {
  items: BillingItemRow[];
};

export type UnbilledPurchaseInvoiceRow = {
  id: string;
  issue_date: string;
  supplier_name: string;
  supplier_business_no: string | null;
  item_name: string | null;
  total_amount: number;
  planned_billing_month: string | null;
  planned_sales_amount: number | null;
  owner_user_id: string | null;
  owner_name: string | null;
  source_file_url: string | null;
};

export type UnbilledEmployeeGroup = {
  ownerKey: string;
  ownerName: string;
  invoices: UnbilledPurchaseInvoiceRow[];
  carryoverCount: number;
};

const LIST_SELECT_BASE_NO_PAID = `
  id,billing_month,issue_date,status,total_amount,total_supply,total_vat,
  manager_name,memo,review_comment,created_at,updated_at,
  shipper:companies!billings_shipper_id_fkey(name)
`;

const LIST_SELECT_BASE = `
  id,billing_month,issue_date,status,total_amount,total_supply,total_vat,
  manager_name,memo,review_comment,created_at,updated_at,paid_at,
  shipper:companies!billings_shipper_id_fkey(name)
`;

const LIST_SELECT_FULL_NO_PAID = `
  id,billing_month,issue_date,status,total_amount,total_supply,total_vat,
  manager_name,team_name,memo,review_comment,created_at,updated_at,
  shipper:companies!billings_shipper_id_fkey(name)
`;

const LIST_SELECT_FULL = `
  id,billing_month,issue_date,status,total_amount,total_supply,total_vat,
  manager_name,team_name,memo,review_comment,created_at,updated_at,paid_at,
  shipper:companies!billings_shipper_id_fkey(name)
`;

const ITEMS_SELECT_FULL = `
  id,sort_order,purchase_invoice_id,category,supply_amount,vat_amount,total_amount,description,payment_type,
  sales_invoice_issue_date,sales_invoice_recipient,sales_invoice_amount,sales_confirmed_at,sales_confirm_status,
  supplier:companies!billing_items_supplier_id_fkey(name,business_no,erp_vendor_code),
  payee:bank_accounts!billing_items_payee_account_id_fkey(payee_name,bank_name,account_number,account_holder),
  invoice:purchase_invoices!billing_items_purchase_invoice_id_fkey(issue_date,supplier_name,supplier_business_no,total_amount,source_file_url,ocr_raw)
`;

const ITEMS_SELECT_BASE = `
  id,sort_order,purchase_invoice_id,category,supply_amount,vat_amount,total_amount,description,payment_type,
  sales_confirmed_at,sales_confirm_status,
  supplier:companies!billing_items_supplier_id_fkey(name,business_no),
  payee:bank_accounts!billing_items_payee_account_id_fkey(payee_name,bank_name,account_number,account_holder),
  invoice:purchase_invoices!billing_items_purchase_invoice_id_fkey(issue_date,supplier_name,supplier_business_no,total_amount,source_file_url,ocr_raw)
`;

const ITEMS_SELECT_MINIMAL = `
  id,sort_order,purchase_invoice_id,category,supply_amount,vat_amount,total_amount,description,payment_type
`;

const DETAIL_HEADER_FULL = `
  id,billing_month,issue_date,status,total_amount,total_supply,total_vat,
  manager_name,team_name,memo,review_comment,created_at,updated_at,paid_at,
  shipper:companies!billings_shipper_id_fkey(name)
`;

const DETAIL_HEADER_FULL_NO_PAID = LIST_SELECT_FULL_NO_PAID;
const DETAIL_HEADER_BASE = LIST_SELECT_BASE;
const DETAIL_HEADER_BASE_NO_PAID = LIST_SELECT_BASE_NO_PAID;

export function teamNameFromBilling(row: { team_name?: string | null; memo?: string | null }): string {
  if (row.team_name?.trim()) return row.team_name.trim();
  const m = row.memo?.match(/(?:^|\n)팀:\s*(.+)$/m);
  return m?.[1]?.trim() ?? "";
}

function isRealSalesClaimDate(value: string | null | undefined) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value ?? "");
}

export function isSalesClaimBilled(item: {
  sales_confirm_status?: string | null;
  sales_confirmed_at?: string | null;
}) {
  return item.sales_confirm_status === "completed" || (!!item.sales_confirmed_at && !item.sales_confirm_status);
}

function relatedName(value: { name: string } | { name: string }[] | null | undefined) {
  if (!value) return "";
  return Array.isArray(value) ? value[0]?.name ?? "" : value.name;
}

type PurchaseInvoiceRef = {
  id?: string;
  issue_date: string;
  supplier_name: string;
  supplier_business_no?: string | null;
  item_name?: string | null;
  source_file_url?: string | null;
  remarks?: string | null;
  ocr_raw?: unknown;
};

function relatedInvoice(value: PurchaseInvoiceRef | PurchaseInvoiceRef[] | null | undefined) {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

export type PendingScheduledSalesItem = {
  id: string;
  billingId: string;
  purchaseInvoiceId: string | null;
  issueDate: string;
  supplierName: string;
  supplierBusinessNo: string | null;
  itemName: string | null;
  remarks: string | null;
  sourceFileUrl: string | null;
  supply: number;
  vat: number;
  total: number;
  /** 나눠 발행한 매출 세금계산서 (일부만 발행예정) */
  salesSplits?: SalesSplit[] | null;
};

export type PendingScheduledSalesGroup = {
  shipperId: string;
  shipperName: string;
  count: number;
  total: number;
  items: PendingScheduledSalesItem[];
};

/** 제출한 청구서 중 매출 청구일자를 발행예정(또는 미기재)으로 둔 미청구 건 */
export async function fetchMyPendingScheduledSales(userId: string): Promise<PendingScheduledSalesGroup[]> {
  const { data: billings, error: billingError } = await supabase
    .from("billings")
    .select("id,status,issue_date,shipper_id,shipper:companies!billings_shipper_id_fkey(name)")
    .eq("owner_user_id", userId);
  if (billingError) {
    if (isMissingOwnerUserIdColumn(billingError)) return [];
    throw billingError;
  }
  const billingRows = ((billings ?? []) as {
    id: string;
    status: string | null;
    issue_date: string | null;
    shipper_id: string | null;
    shipper: { name: string } | { name: string }[] | null;
  }[]).filter((row) => row.status && row.status !== "draft");
  if (billingRows.length === 0) return [];

  const billingById = new Map(billingRows.map((row) => [row.id, row]));
  const ids = billingRows.map((row) => row.id);
  const fullSelect =
    "id,billing_id,purchase_invoice_id,supply_amount,vat_amount,total_amount,sales_invoice_issue_date,sales_confirm_status,sales_confirmed_at,supplier:companies!billing_items_supplier_id_fkey(name),invoice:purchase_invoices!billing_items_purchase_invoice_id_fkey(id,issue_date,supplier_name,supplier_business_no,item_name,source_file_url,ocr_raw)";
  const baseSelect =
    "id,billing_id,purchase_invoice_id,supply_amount,vat_amount,total_amount,sales_invoice_issue_date,sales_confirmed_at,supplier:companies!billing_items_supplier_id_fkey(name),invoice:purchase_invoices!billing_items_purchase_invoice_id_fkey(id,issue_date,supplier_name,supplier_business_no,item_name,source_file_url,ocr_raw)";
  let { data, error } = await supabase.from("billing_items").select(fullSelect).in("billing_id", ids);
  if (error && (isMissingBillingItemsSalesColumn(error) || error.message?.includes("sales_confirm_status"))) {
    ({ data, error } = await supabase.from("billing_items").select(baseSelect).in("billing_id", ids));
  }
  if (error) throw error;

  const pendingIds = ((data ?? []) as { id: string; sales_invoice_issue_date: string | null }[])
    .filter((item) => isSalesIssueScheduled(item.sales_invoice_issue_date))
    .map((item) => item.id);
  const splitsById = await fetchSalesSplitsByItemIds(pendingIds);

  const groups = new Map<string, PendingScheduledSalesGroup>();
  for (const raw of data ?? []) {
    const item = raw as {
      id: string;
      billing_id: string;
      purchase_invoice_id: string | null;
      supply_amount: number;
      vat_amount: number;
      total_amount: number;
      sales_invoice_issue_date: string | null;
      sales_confirm_status?: string | null;
      sales_confirmed_at?: string | null;
      supplier: { name: string } | { name: string }[] | null;
      invoice: PurchaseInvoiceRef | PurchaseInvoiceRef[] | null;
    };
    const pendingScheduled =
      (isSalesIssueScheduled(item.sales_invoice_issue_date) || !item.sales_invoice_issue_date) &&
      !isSalesClaimBilled(item);
    if (!pendingScheduled) continue;
    const billing = billingById.get(item.billing_id);
    if (!billing) continue;
    const shipperId = billing.shipper_id || "__none__";
    const invoice = relatedInvoice(item.invoice);
    const issueDate = invoice?.issue_date || billing.issue_date || "";
    const row: PendingScheduledSalesItem = {
      id: item.id,
      billingId: item.billing_id,
      purchaseInvoiceId: item.purchase_invoice_id || invoice?.id || null,
      issueDate,
      supplierName: relatedName(item.supplier) || invoice?.supplier_name || "-",
      supplierBusinessNo: invoice?.supplier_business_no ?? null,
      itemName: invoice?.item_name ?? null,
      remarks: invoiceRemarksText(invoice) || null,
      sourceFileUrl: invoice?.source_file_url ?? null,
      supply: Number(item.supply_amount || 0),
      vat: Number(item.vat_amount || 0),
      total: Number(item.total_amount || 0),
      salesSplits: splitsById.get(item.id) ?? null,
    };
    const existing = groups.get(shipperId);
    if (existing) {
      existing.count += 1;
      existing.total += row.total;
      existing.items.push(row);
    } else {
      groups.set(shipperId, {
        shipperId,
        shipperName: relatedName(billing.shipper) || "화주 미지정",
        count: 1,
        total: row.total,
        items: [row],
      });
    }
  }
  for (const group of groups.values()) {
    group.items.sort(
      (a, b) => a.issueDate.localeCompare(b.issueDate) || a.supplierName.localeCompare(b.supplierName, "ko"),
    );
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.shipperName.localeCompare(b.shipperName, "ko"));
}

export function salesClaimLabelForItems(
  items: {
    sales_invoice_issue_date?: string | null;
    sales_confirm_status?: string | null;
    sales_confirmed_at?: string | null;
  }[],
): SalesClaimLabel {
  if (items.length === 0) return "미청구";
  const scheduled = items.filter((item) => isSalesIssueScheduled(item.sales_invoice_issue_date));
  if (scheduled.length > 0) {
    return scheduled.every(isSalesClaimBilled) ? "청구 확인" : "미청구";
  }
  return items.every((item) => isRealSalesClaimDate(item.sales_invoice_issue_date)) ? "청구완료" : "미청구";
}

async function attachSalesClaimLabels(rows: BillingListRow[]): Promise<BillingListRow[]> {
  if (rows.length === 0) return rows;
  const ids = rows.map((row) => row.id);
  const fullSelect = "billing_id,sales_invoice_issue_date,sales_confirm_status,sales_confirmed_at";
  const baseSelect = "billing_id,sales_invoice_issue_date,sales_confirmed_at";
  let { data, error } = await supabase.from("billing_items").select(fullSelect).in("billing_id", ids);
  if (error && (isMissingBillingItemsSalesColumn(error) || error.message?.includes("sales_confirm_status"))) {
    ({ data, error } = await supabase.from("billing_items").select(baseSelect).in("billing_id", ids));
  }
  if (error) {
    return rows.map((row) => ({ ...row, sales_claim_label: "미청구" as const }));
  }
  const byBilling = new Map<string, { sales_invoice_issue_date?: string | null; sales_confirm_status?: string | null; sales_confirmed_at?: string | null }[]>();
  for (const item of (data ?? []) as {
    billing_id: string;
    sales_invoice_issue_date?: string | null;
    sales_confirm_status?: string | null;
    sales_confirmed_at?: string | null;
  }[]) {
    const list = byBilling.get(item.billing_id) ?? [];
    list.push(item);
    byBilling.set(item.billing_id, list);
  }
  return rows.map((row) => ({
    ...row,
    sales_claim_label: salesClaimLabelForItems(byBilling.get(row.id) ?? []),
  }));
}

function itemCountFromRow(row: { billing_items?: { count: number }[] | null }): number {
  const nested = row.billing_items;
  if (Array.isArray(nested) && nested[0] && typeof nested[0].count === "number") {
    return nested[0].count;
  }
  return 0;
}

function normalizeBillingListRow(
  row: BillingListRow & { billing_items?: { count: number }[] | null; owner_user_id?: string | null },
): BillingListRow {
  const { billing_items: _nested, owner_user_id: _owner, ...rest } = row;
  return {
    ...rest,
    team_name: rest.team_name ?? null,
    paid_at: rest.paid_at ?? null,
    item_count: itemCountFromRow(row),
  };
}

function oneRelation<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

async function fetchBillingItemsForBilling(billingId: string): Promise<BillingItemRow[]> {
  const selects = [ITEMS_SELECT_FULL, ITEMS_SELECT_BASE, ITEMS_SELECT_MINIMAL];

  for (const itemSelect of selects) {
    const { data, error } = await supabase
      .from("billing_items")
      .select(itemSelect)
      .eq("billing_id", billingId)
      .order("sort_order", { ascending: true });

    if (!error) {
      const rows = (data ?? []) as BillingItemRow[];
      const splitsById = await fetchSalesSplitsByItemIds(rows.map((item) => item.id));
      const wfUrls = await fetchInvoiceWfFileUrls(
        rows.map((item) => item.purchase_invoice_id).filter((id): id is string => !!id),
      ).catch(() => ({} as Record<string, string>));
      return rows.map((item) => {
        const invoice = oneRelation(item.invoice as BillingItemRow["invoice"] | BillingItemRow["invoice"][] | null);
        const wfPath = item.purchase_invoice_id ? wfUrls[item.purchase_invoice_id] ?? null : null;
        return {
          ...item,
          sales_invoice_issue_date: item.sales_invoice_issue_date ?? null,
          sales_invoice_recipient: item.sales_invoice_recipient ?? null,
          sales_invoice_amount: item.sales_invoice_amount ?? null,
          sales_invoice_splits: splitsById.get(item.id) ?? null,
          sales_confirmed_at: item.sales_confirmed_at ?? null,
          sales_confirm_status: item.sales_confirm_status ?? null,
          supplier: oneRelation(item.supplier as BillingItemRow["supplier"] | BillingItemRow["supplier"][] | null),
          payee: oneRelation(item.payee as BillingItemRow["payee"] | BillingItemRow["payee"][] | null),
          invoice: invoice
            ? {
                ...invoice,
                source_file_url: invoice.source_file_url ?? null,
                wf_file_url: wfPath,
                remarks: invoiceRemarksText(invoice) || null,
              }
            : null,
        };
      });
    }

    if (
      !isMissingBillingItemsSalesColumn(error) &&
      !isMissingErpVendorCodeColumn(error)
    ) {
      throw error;
    }
  }

  return [];
}

export async function fetchUsedPurchaseInvoiceIds(): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("billing_items")
    .select("purchase_invoice_id")
    .not("purchase_invoice_id", "is", null);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.purchase_invoice_id as string));
}

export async function fetchProfileNameMap(userIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(userIds.filter(Boolean))];
  const map = new Map<string, string>();
  if (ids.length === 0) return map;

  const { data, error } = await supabase.from("profiles").select("id,display_name,email").in("id", ids);
  if (error) return map;

  for (const row of data ?? []) {
    const r = row as { id: string; display_name: string | null; email: string | null };
    map.set(r.id, r.display_name?.trim() || r.email?.split("@")[0] || "사용자");
  }
  return map;
}

export async function fetchUnbilledPurchaseInvoices(): Promise<UnbilledPurchaseInvoiceRow[]> {
  const usedIds = await fetchUsedPurchaseInvoiceIds();
  const fullSelect =
    "id,issue_date,supplier_name,supplier_business_no,item_name,total_amount,planned_billing_month,planned_sales_amount,owner_user_id,source_file_url";
  const baseSelect = "id,issue_date,supplier_name,supplier_business_no,item_name,total_amount";

  let { data, error } = await supabase
    .from("purchase_invoices")
    .select(fullSelect)
    .order("issue_date", { ascending: false });

  if (error && (isMissingPlannedBillingFieldsColumn(error) || isMissingOwnerUserIdColumn(error))) {
    ({ data, error } = await supabase
      .from("purchase_invoices")
      .select(baseSelect)
      .order("issue_date", { ascending: false }));
  }
  if (error) throw error;

  const rows = ((data ?? []) as UnbilledPurchaseInvoiceRow[])
    .filter((inv) => !usedIds.has(inv.id))
    .map((inv) => ({
      ...inv,
      planned_billing_month: inv.planned_billing_month ?? null,
      planned_sales_amount: inv.planned_sales_amount ?? null,
      owner_user_id: inv.owner_user_id ?? null,
      owner_name: null as string | null,
      source_file_url: inv.source_file_url ?? null,
    }));

  const profileMap = await fetchProfileNameMap(rows.map((r) => r.owner_user_id ?? ""));
  return rows.map((row) => ({
    ...row,
    owner_name: row.owner_user_id ? profileMap.get(row.owner_user_id) ?? "사용자" : null,
  }));
}

export function groupUnbilledByEmployee(invoices: UnbilledPurchaseInvoiceRow[]): UnbilledEmployeeGroup[] {
  const groups = new Map<string, UnbilledEmployeeGroup>();
  for (const inv of invoices) {
    const ownerKey = inv.owner_user_id ?? "unknown";
    const ownerName = inv.owner_name ?? "담당자 미지정";
    const existing = groups.get(ownerKey);
    if (existing) {
      existing.invoices.push(inv);
      if (inv.planned_billing_month) existing.carryoverCount += 1;
    } else {
      groups.set(ownerKey, {
        ownerKey,
        ownerName,
        invoices: [inv],
        carryoverCount: inv.planned_billing_month ? 1 : 0,
      });
    }
  }
  return [...groups.values()].sort((a, b) => a.ownerName.localeCompare(b.ownerName, "ko"));
}

async function fetchBillingDetailsByStatus(status: string): Promise<BillingDetail[]> {
  const list = (await fetchBillingsList()).filter((row) => row.status === status);
  return Promise.all(list.map((row) => fetchBillingDetail(row.id)));
}

/** 지급대기(청구서 검토 완료) 항목을 청구서×지급처(계좌)로 합산 */
export async function fetchPaymentTransferRows(): Promise<PaymentTransferRow[]> {
  const details = await fetchBillingDetailsByStatus("pending_payment");
  const map = new Map<string, PaymentTransferRow>();

  for (const billing of details) {
    const team = teamNameFromBilling(billing);
    for (const item of billing.items) {
      if (!item.payee) continue;
      const bankName = payeeBankNameForTransfer(item.payment_type, item.payee.bank_name);
      const account = (item.payee.account_number ?? "").replace(/[\s-]/g, "");
      if (!account) continue;
      const key = `${billing.id}|${account}|${bankName}`;
      const amount = Number(item.total_amount || 0);
      const existing = map.get(key);
      if (existing) {
        existing.amount += amount;
        if (amount < 0) existing.credit_amount += amount;
        continue;
      }
      map.set(key, {
        billing_month: billing.billing_month,
        manager_name: billing.manager_name,
        team_name: team || null,
        supplier_name: billingItemSupplierName(item),
        shipper_name: billing.shipper?.name ?? null,
        payment_type: item.payment_type,
        payee_name: item.payee.payee_name,
        bank_name: bankName,
        bank_code: null,
        account_number: item.payee.account_number,
        account_holder: item.payee.account_holder,
        amount,
        credit_amount: amount < 0 ? amount : 0,
        memo: item.description,
      });
    }
  }

  return [...map.values()]
    .filter((row) => row.amount > 0)
    .sort(
      (a, b) =>
        a.billing_month.localeCompare(b.billing_month) ||
        compareTeamName(a.team_name, b.team_name) ||
        (a.shipper_name || "").localeCompare(b.shipper_name || "", "ko") ||
        a.payee_name.localeCompare(b.payee_name, "ko"),
    );
}

function supplierVendorCode(item: BillingItemRow, lookup: ErpVendorLookup) {
  const fromItem = item.supplier?.erp_vendor_code?.trim().slice(0, 10);
  if (fromItem) return fromItem;
  return (
    lookupErpVendorCode(item.supplier?.business_no, lookup) ||
    lookupErpVendorCode(item.invoice?.supplier_business_no, lookup) ||
    lookupErpVendorCodeByName(billingItemVoucherPartyName(item), lookup) ||
    lookupErpVendorCodeByName(item.invoice?.supplier_name, lookup) ||
    lookupErpVendorCodeByName(item.payee?.payee_name, lookup) ||
    lookupErpVendorCodeByName(item.payee?.account_holder, lookup) ||
    null
  );
}

function assertVoucherErpVendorCodes(vouchers: ErpPaymentVoucher[]) {
  const missing = [
    ...new Set(
      vouchers.flatMap((voucher) =>
        voucher.suppliers
          .filter((row) => !row.vendor_code?.trim())
          .map((row) => row.name.trim() || "(이름 없음)"),
      ),
    ),
  ];
  if (missing.length === 0) return;
  const shown = missing.slice(0, 8).join(", ");
  const extra = missing.length > 8 ? ` 외 ${missing.length - 8}곳` : "";
  throw new Error(
    `거래처관리 ERP코드가 없는 매입처가 있어 전표를 만들 수 없습니다: ${shown}${extra}`,
  );
}

function withdrawalKey(billingId: string, item: BillingItemRow) {
  if (!item.payee) return "";
  const account = (item.payee.account_number ?? "").replace(/[\s-]/g, "");
  const bank = payeeBankNameForTransfer(item.payment_type, item.payee.bank_name);
  if (!account || !bank) return "";
  return `${billingId}|${account}|${bank}`;
}

function supplierKey(item: BillingItemRow, code: string | null) {
  if (code) return `cd:${code}`;
  const biz = (item.supplier?.business_no ?? item.invoice?.supplier_business_no ?? "").replace(/\D/g, "");
  if (biz) return `biz:${biz}`;
  return `name:${billingItemVoucherPartyName(item)}`;
}

/** 지급자료와 같이 출금(청구서×계좌) 1건 = 전표 1건, 매입처별 합계를 미지급금으로 넣는다 */
export function buildErpPaymentVouchersFromDetails(
  details: BillingDetail[],
  lookup: ErpVendorLookup,
  itemIds?: Set<string>,
): ErpPaymentVoucher[] {
  const groups = new Map<
    string,
    {
      shipper_name: string;
      team_name: string;
      suppliers: Map<string, { name: string; vendor_code: string | null; amount: number }>;
    }
  >();

  for (const billing of details) {
    for (const item of billing.items) {
      if (itemIds && !itemIds.has(item.id)) continue;
      const key = withdrawalKey(billing.id, item);
      if (!key) continue;
      const amount = Number(item.total_amount || 0);
      if (!Number.isFinite(amount) || amount === 0) continue;

      const existing = groups.get(key) ?? {
        shipper_name: billing.shipper?.name ?? "",
        team_name: teamNameFromBilling(billing),
        suppliers: new Map(),
      };
      const code = supplierVendorCode(item, lookup);
      const sKey = supplierKey(item, code);
      const partyName = billingItemVoucherPartyName(item);
      const supplier = existing.suppliers.get(sKey) ?? {
        name: partyName,
        vendor_code: code,
        amount: 0,
      };
      supplier.amount += amount;
      if (!supplier.vendor_code && code) supplier.vendor_code = code;
      if (item.supplier?.name?.trim()) supplier.name = item.supplier.name.trim();
      existing.suppliers.set(sKey, supplier);
      groups.set(key, existing);
    }
  }

  const voucherDate = localToday();
  return [...groups.values()]
    .map((group) => {
      const suppliers = [...group.suppliers.values()].filter((row) => row.amount !== 0);
      const total_amount = suppliers.reduce((sum, row) => sum + row.amount, 0);
      return {
        voucher_date: voucherDate,
        shipper_name: group.shipper_name,
        total_amount,
        suppliers,
        team_name: group.team_name,
      };
    })
    .filter((row) => row.total_amount > 0 && row.suppliers.length > 0)
    .sort(
      (a, b) =>
        compareTeamName(a.team_name, b.team_name) ||
        a.shipper_name.localeCompare(b.shipper_name, "ko"),
    )
    .map(({ team_name: _team, ...voucher }) => voucher);
}

export async function exportPaymentTransferExcel() {
  const rows = await fetchPaymentTransferRows();
  if (rows.length === 0) throw new Error("지급대기 청구서의 지급처가 없습니다");
  await downloadPaymentTransferExcel(rows);
  return rows.length;
}

export async function exportErpAccountingExcel(status: "paid" | "pending_payment" = "paid") {
  const details = await fetchBillingDetailsByStatus(status);
  const lookup = await fetchErpVendorLookup();
  const vouchers = buildErpPaymentVouchersFromDetails(details, lookup);
  if (vouchers.length === 0) throw new Error("내보낼 항목이 없습니다");
  assertVoucherErpVendorCodes(vouchers);
  await downloadErpAccountingExcel(
    vouchers,
    status === "paid"
      ? `자동전표처리_지급완료_${new Date().toISOString().slice(0, 10)}.xlsx`
      : undefined,
  );
  return vouchers.length;
}

/** 지급 취합에서 고른 출금 건으로 자동전표처리(일반) 엑셀을 만든다 */
export async function exportErpAccountingExcelFromBillings(
  details: BillingDetail[],
  filename?: string,
  itemIds?: Set<string>,
) {
  const lookup = await fetchErpVendorLookup();
  const vouchers = buildErpPaymentVouchersFromDetails(details, lookup, itemIds);
  if (vouchers.length === 0) throw new Error("전표로 만들 출금내역이 없습니다");
  assertVoucherErpVendorCodes(vouchers);
  await downloadErpAccountingExcel(vouchers, filename);
  return {
    voucherCount: vouchers.length,
    total: vouchers.reduce((sum, row) => sum + Number(row.total_amount || 0), 0),
  };
}

/** 청구서에 포함된 매입계산서 작성월. 기준월 필터에 사용한다. */
export async function fetchBillingPurchaseIssueMonths(): Promise<Record<string, string[]>> {
  const { data, error } = await supabase
    .from("billing_items")
    .select("billing_id, invoice:purchase_invoices!billing_items_purchase_invoice_id_fkey(issue_date)");
  if (error) throw error;
  const months = new Map<string, Set<string>>();
  for (const row of (data ?? []) as unknown as {
    billing_id: string;
    invoice: { issue_date: string } | { issue_date: string }[] | null;
  }[]) {
    const invoice = Array.isArray(row.invoice) ? row.invoice[0] : row.invoice;
    const ym = invoice?.issue_date?.slice(0, 7) ?? "";
    if (!/^\d{4}-\d{2}$/.test(ym)) continue;
    const set = months.get(row.billing_id) ?? new Set<string>();
    set.add(ym);
    months.set(row.billing_id, set);
  }
  return Object.fromEntries([...months].map(([id, set]) => [id, [...set]]));
}

function billingListSelects() {
  return [LIST_SELECT_FULL, LIST_SELECT_FULL_NO_PAID, LIST_SELECT_BASE, LIST_SELECT_BASE_NO_PAID];
}

function isRetryableBillingListError(error: unknown) {
  return isMissingBillingsTeamNameColumn(error) || isMissingPaidAtColumn(error);
}

export async function fetchBillingsList(): Promise<BillingListRow[]> {
  let lastError: unknown = null;
  for (const select of billingListSelects()) {
    const { data, error } = await supabase.from("billings").select(select).order("created_at", { ascending: false });
    if (!error) return ((data ?? []) as BillingListRow[]).map((row) => normalizeBillingListRow(row));
    lastError = error;
    if (!isRetryableBillingListError(error)) throw error;
  }
  throw lastError;
}

/** 본인이 제출한 청구서만 조회 */
export async function fetchBillingsListForUser(userId: string): Promise<BillingListRow[]> {
  let lastError: unknown = null;
  for (const select of billingListSelects()) {
    const { data, error } = await supabase
      .from("billings")
      .select(`${select},owner_user_id,billing_items(count)`)
      .eq("owner_user_id", userId)
      .order("created_at", { ascending: false });
    if (error && isMissingOwnerUserIdColumn(error)) return [];
    if (!error) {
      return attachSalesClaimLabels(((data ?? []) as BillingListRow[]).map((row) => normalizeBillingListRow(row)));
    }
    lastError = error;
    if (!isRetryableBillingListError(error)) throw error;
  }
  throw lastError;
}

export async function fetchBillingDetailOwned(id: string, userId: string): Promise<BillingDetail> {
  const { data: ownerRow, error: ownerError } = await supabase
    .from("billings")
    .select("owner_user_id")
    .eq("id", id)
    .single();

  if (!ownerError && ownerRow?.owner_user_id && ownerRow.owner_user_id !== userId) {
    throw new Error("조회 권한이 없습니다");
  }

  return fetchBillingDetail(id);
}

export async function fetchBillingDetail(id: string): Promise<BillingDetail> {
  const headers = [DETAIL_HEADER_FULL, DETAIL_HEADER_FULL_NO_PAID, DETAIL_HEADER_BASE, DETAIL_HEADER_BASE_NO_PAID];
  let lastError: unknown = null;
  let row: BillingListRow | null = null;
  for (const header of headers) {
    const { data, error } = await supabase.from("billings").select(header).eq("id", id).single();
    if (!error) {
      row = data as unknown as BillingListRow;
      break;
    }
    lastError = error;
    if (!isRetryableBillingListError(error)) throw error;
  }
  if (!row) throw lastError;
  const items = await fetchBillingItemsForBilling(id);
  return {
    ...row,
    team_name: row.team_name ?? null,
    paid_at: row.paid_at ?? null,
    items,
  };
}

/** 직원이 제출한 청구서(검토중·지급대기)와 항목 */
export async function fetchSubmittedBillingDetails(): Promise<BillingDetail[]> {
  const list = (await fetchBillingsList()).filter(
    (row) => row.status === "review" || row.status === "pending_payment",
  );
  return Promise.all(list.map((row) => fetchBillingDetail(row.id)));
}

/** 청구서 검토 완료(지급대기) 청구서. 지급 취합·지급자료는 이 청구서를 사용한다. */
export async function fetchPayableBillingDetails(): Promise<BillingDetail[]> {
  return fetchBillingDetailsByStatus("pending_payment");
}

export function isBillingItemPaymentReady(item: BillingItemRow) {
  return item.sales_confirm_status === "completed" || (!!item.sales_confirmed_at && !item.sales_confirm_status);
}

export async function updateBillingStatus(
  id: string,
  status: string,
  reviewComment?: string | null,
  paidAt?: string | null,
) {
  const patch: { status: string; review_comment?: string | null; paid_at?: string | null } = { status };
  if (status === "rejected") {
    const comment = reviewComment?.trim() ?? "";
    if (!comment) throw new Error("반려 의견을 입력하세요");
    patch.review_comment = comment;
  } else if (status === "review" || status === "pending_payment") {
    patch.review_comment = null;
  }
  if (status === "paid") patch.paid_at = paidAt || localToday();
  else if (status !== "pending_payment") patch.paid_at = null;
  const { error } = await supabase.from("billings").update(patch as never).eq("id", id);
  if (error && isMissingPaidAtColumn(error)) {
    const { paid_at: _paidAt, ...withoutPaidAt } = patch;
    const retry = await supabase.from("billings").update(withoutPaidAt as never).eq("id", id);
    if (retry.error) throw retry.error;
    return;
  }
  if (error) throw error;
}

/** 지급대기는 매입 익월 말일(휴일이면 전날)이 지나 한국 시간 0시가 되면 지급완료로 바꾼다. */
export async function promoteDueBillingsToPaid(rows: BillingListRow[]): Promise<number> {
  const pending = rows.filter((row) => row.status === "pending_payment" && !row.paid_at);
  if (pending.length === 0) return 0;
  const ids = pending.map((row) => row.id);
  const { data, error } = await supabase
    .from("billing_items")
    .select("billing_id, invoice:purchase_invoices!billing_items_purchase_invoice_id_fkey(issue_date)")
    .in("billing_id", ids);
  if (error) throw error;
  const datesByBilling = new Map<string, string[]>();
  for (const row of (data ?? []) as unknown as {
    billing_id: string;
    invoice: { issue_date: string } | { issue_date: string }[] | null;
  }[]) {
    const invoice = Array.isArray(row.invoice) ? row.invoice[0] : row.invoice;
    const list = datesByBilling.get(row.billing_id) ?? [];
    if (invoice?.issue_date) list.push(invoice.issue_date);
    datesByBilling.set(row.billing_id, list);
  }
  const today = localToday();
  const due = pending.filter((row) => {
    const dates = datesByBilling.get(row.id) ?? [];
    const completesOn = paymentCompletesOn(dates.length > 0 ? dates : [row.issue_date]);
    return isAfterPaymentCompleteMidnight(today, completesOn);
  });
  if (due.length === 0) return 0;
  await Promise.all(
    due.map((row) => {
      const dates = datesByBilling.get(row.id) ?? [];
      const paidAt = paymentCompletesOn(dates.length > 0 ? dates : [row.issue_date]) ?? localToday();
      return updateBillingStatus(row.id, "paid", null, paidAt);
    }),
  );
  return due.length;
}

export async function exportBillingExcelById(id: string) {
  const row = await fetchBillingDetail(id);
  const ordered = foldWfCostItems([...row.items]).sort((a, b) => a.sort_order - b.sort_order);
  const amountByKey = salesAmountByBundleKey(ordered, salesBundleKey, (item) =>
    Number(item.sales_invoice_amount || 0),
  );
  downloadBillingExcel({
    billing_month: row.billing_month,
    issue_date: row.issue_date,
    manager_name: row.manager_name,
    team_name: teamNameFromBilling(row),
    shipper_name: row.shipper?.name,
    items: withConsecutiveSalesGroups(ordered, salesBundleKey).map(({ item, group }, idx) => {
      const key = salesBundleKey(item);
      const bundleAmount = key ? amountByKey.get(key) || 0 : 0;
      return {
        sort_order: idx,
        issue_date: billingItemPurchaseIssueDate(item) || row.issue_date,
        supplier_name: billingItemSupplierName(item),
        supply_amount: item.supply_amount,
        vat_amount: item.vat_amount,
        total_amount: item.total_amount,
        payee_label: formatPayeeLabel(item.payee),
        description: item.description,
        invoice_issue_date: item.sales_invoice_splits?.length
          ? formatSalesSplitDates(item.sales_invoice_splits)
          : (item.sales_invoice_issue_date ?? null),
        invoice_recipient: item.sales_invoice_recipient ?? row.shipper?.name ?? null,
        invoice_amount:
          group && !group.isFirst
            ? ""
            : bundleAmount > 0
              ? bundleAmount
              : group
                ? groupedSalesAmount(group.members, (member) => Number(member.sales_invoice_amount || 0))
                : (item.sales_invoice_amount ?? item.total_amount),
      };
    }),
  });
}

export const SALES_CONFIRM_STATUSES = {
  completed: "청구 완료",
  carried_over: "청구 예정",
  not_applicable: "청구대상아님",
} as const;

export type SalesConfirmStatus = keyof typeof SALES_CONFIRM_STATUSES;

export type SalesConfirmLine = {
  id: string;
  billingId: string;
  billingMonth: string;
  teamName: string;
  managerName: string;
  shipperName: string;
  supplierName: string;
  purchaseIssueDate: string;
  purchaseTotal: number;
  purchaseSupply: number;
  salesDate: string;
  salesAmount: number;
  salesSplits: SalesSplit[] | null;
  salesPartial: boolean;
  confirmedAt: string | null;
  confirmStatus: SalesConfirmStatus | null;
};

export type PlannedSalesLine = {
  id: string;
  teamName: string;
  managerName: string;
  shipperName: string;
  supplierName: string;
  issueDate: string;
  purchaseTotal: number;
  purchaseSupply: number;
  salesAmount: number;
  note: string;
};

const SALES_CONFIRM_SELECT = `
  id,billing_id,description,supply_amount,total_amount,sales_invoice_issue_date,sales_invoice_recipient,sales_invoice_amount,sales_confirmed_at,sales_confirm_status,
  supplier:companies!billing_items_supplier_id_fkey(name),
  invoice:purchase_invoices!billing_items_purchase_invoice_id_fkey(issue_date,supplier_name,supply_amount,total_amount),
  billing:billings!billing_items_billing_id_fkey(billing_month,status,manager_name,team_name,shipper:companies!billings_shipper_id_fkey(name))
`;

function normalizeSalesConfirmStatus(value: string | null | undefined, confirmedAt: string | null): SalesConfirmStatus | null {
  if (value === "completed" || value === "carried_over" || value === "not_applicable") return value;
  if (confirmedAt) return "completed";
  return null;
}

export async function fetchSalesConfirmLines(): Promise<SalesConfirmLine[]> {
  let { data, error } = await supabase
    .from("billing_items")
    .select(`${SALES_CONFIRM_SELECT},sales_invoice_splits` as typeof SALES_CONFIRM_SELECT);
  if (error && isMissingSalesSplitsColumn(error)) {
    ({ data, error } = await supabase.from("billing_items").select(SALES_CONFIRM_SELECT));
  }
  if (error) throw error;
  const rows = (data ?? []) as unknown as {
    id: string;
    billing_id: string;
    description: string | null;
    supply_amount: number;
    total_amount: number;
    sales_invoice_issue_date: string | null;
    sales_invoice_recipient: string | null;
    sales_invoice_amount: number | null;
    sales_invoice_splits?: unknown;
    sales_confirmed_at: string | null;
    sales_confirm_status: string | null;
    supplier: { name: string } | null;
    invoice: { issue_date: string; supplier_name: string; supply_amount: number; total_amount: number } | null;
    billing: {
      billing_month: string;
      status: string;
      manager_name: string | null;
      team_name: string | null;
      shipper: { name: string } | null;
    } | null;
  }[];
  return rows
    .filter((row) => {
      const status = row.billing?.status;
      return (
        !!row.sales_invoice_issue_date &&
        (status === "review" || status === "pending_payment" || status === "paid")
      );
    })
    .map((row) => {
      const parsed = parseSalesSplits(row.sales_invoice_splits);
      return {
        id: row.id,
        billingId: row.billing_id,
        billingMonth: row.billing?.billing_month ?? "",
        teamName: row.billing?.team_name?.trim() || "",
        managerName: row.billing?.manager_name?.trim() || "",
        shipperName: row.sales_invoice_recipient?.trim() || row.billing?.shipper?.name || "-",
        supplierName: billingItemSupplierName(row),
        purchaseIssueDate: billingItemPurchaseIssueDate(row),
        purchaseTotal: Number(row.total_amount ?? row.invoice?.total_amount ?? 0),
        purchaseSupply: Number(row.supply_amount ?? 0),
        salesDate: row.sales_invoice_issue_date ?? "",
        salesAmount: Number(row.sales_invoice_amount ?? 0),
        salesSplits: parsed && parsed.length >= 2 ? parsed : null,
        salesPartial: splitHasPartial(parsed),
        confirmedAt: row.sales_confirmed_at,
        confirmStatus: normalizeSalesConfirmStatus(row.sales_confirm_status, row.sales_confirmed_at),
      };
    });
}

export async function fetchPlannedSalesLines(): Promise<PlannedSalesLine[]> {
  const { data: authData } = await supabase.auth.getUser();
  const userId = authData.user?.id;
  if (!userId) return [];
  const usedIds = await fetchUsedPurchaseInvoiceIds();
  const { data, error } = await supabase
    .from("purchase_invoices")
    .select("id,issue_date,supplier_name,supply_amount,total_amount,planned_billing_month,planned_sales_amount,owner_user_id,shipper_id")
    .eq("owner_user_id", userId)
    .not("planned_billing_month", "is", null);
  if (error) throw error;
  const invoices = ((data ?? []) as unknown as {
    id: string;
    issue_date: string;
    supplier_name: string;
    supply_amount: number;
    total_amount: number;
    planned_billing_month: string | null;
    planned_sales_amount: number | null;
    owner_user_id: string | null;
    shipper_id: string | null;
  }[]).filter((row) => !usedIds.has(row.id) && row.planned_billing_month);
  const shipperIds = invoices.map((row) => row.shipper_id ?? "").filter(Boolean);
  const shipperNames = new Map<string, string>();
  if (shipperIds.length > 0) {
    const { data: shippers } = await supabase.from("companies").select("id,name").in("id", [...new Set(shipperIds)]);
    for (const shipper of (shippers ?? []) as { id: string; name: string }[]) shipperNames.set(shipper.id, shipper.name);
  }
  const ownerIds = invoices.map((row) => row.owner_user_id ?? "").filter(Boolean);
  const profileMap = new Map<string, { name: string; team: string }>();
  if (ownerIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id,display_name,email,team_name")
      .in("id", [...new Set(ownerIds)]);
    for (const profile of (profiles ?? []) as {
      id: string;
      display_name: string | null;
      email: string | null;
      team_name: string | null;
    }[]) {
      profileMap.set(profile.id, {
        name: profile.display_name?.trim() || profile.email?.split("@")[0] || "담당자",
        team: profile.team_name?.trim() || "",
      });
    }
  }
  return invoices.map((row) => {
    const owner = row.owner_user_id ? profileMap.get(row.owner_user_id) : undefined;
    return {
      id: row.id,
      teamName: owner?.team || "",
      managerName: owner?.name || "담당자 미지정",
      shipperName: (row.shipper_id && shipperNames.get(row.shipper_id)) || "화주 미지정",
      supplierName: row.supplier_name,
      issueDate: row.issue_date,
      purchaseTotal: Number(row.total_amount || 0),
      purchaseSupply: Number(row.supply_amount || 0),
      salesAmount: Number(row.planned_sales_amount || 0),
      note: row.planned_billing_month ? `${row.planned_billing_month} 예정` : "청구예정",
    };
  });
}

export async function applySalesConfirmStatus(
  ids: string[],
  status: SalesConfirmStatus,
  salesIssueDate?: string | null,
) {
  if (ids.length === 0) return;
  const { error } = await supabase
    .from("billing_items")
    .update({
      sales_confirm_status: status,
      sales_confirmed_at: new Date().toISOString(),
    } as never)
    .in("id", ids);
  if (error) throw error;
  const date = salesIssueDate?.trim() ?? "";
  if (status === "completed" && /^\d{4}-\d{2}-\d{2}$/.test(date) && !isFutureMonthSalesDate(date)) {
    const { error: dateError } = await supabase
      .from("billing_items")
      .update({ sales_invoice_issue_date: date } as never)
      .in("id", ids)
      .eq("sales_invoice_issue_date", SALES_INVOICE_ISSUE_SCHEDULED);
    if (dateError) throw dateError;
  }
}

/** @deprecated use applySalesConfirmStatus(..., "completed") */
export async function confirmSalesInvoiceItems(ids: string[]) {
  return applySalesConfirmStatus(ids, "completed");
}

export async function unconfirmSalesInvoiceItems(ids: string[]) {
  if (ids.length === 0) return;
  const { error } = await supabase
    .from("billing_items")
    .update({ sales_confirmed_at: null, sales_confirm_status: null } as never)
    .in("id", ids);
  if (error) throw error;
}

export function isSalesConfirmResolved(line: Pick<SalesConfirmLine, "confirmStatus" | "confirmedAt">) {
  return !!line.confirmStatus || !!line.confirmedAt;
}

export function isScheduledSalesDate(value: string | null | undefined) {
  return isSalesIssueScheduled(value);
}
