import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatAccountNumber, formatAmountInput, formatBusinessNo, formatIssueDate, formatKRW, formatYearMonth, isIssueDateInMonth, labelOf, PAYMENT_TYPES, previousMonthYm, vatMismatchClass, VIRTUAL_ACCOUNT_BANK } from "@/lib/domain";
import { closedBillingMonths, defaultComposeBillingMonth, isOpenMonthCostInvoice, listOpenBillingMonths } from "@/lib/billing-month-cutoffs";
import { getBillingMonthCutoffs } from "@/lib/billing-month-cutoffs.functions";
import {
  SALES_INVOICE_ISSUE_SCHEDULED,
  isFutureMonthSalesDate,
  isSalesAmountRequired,
  isSalesIssueDateComplete,
  isSalesIssueScheduled,
  salesIssueDateForStorage,
} from "@/lib/sales-invoice";
import { BankSelect } from "@/components/bank-select";
import { accountMatchesBank, fetchBanks, type Bank } from "@/lib/bank-queries";
import { InvoiceFileNamePopover } from "@/components/invoice-file-name-popover";
import { WfSupportingFileButton } from "@/components/wf-supporting-file-button";
import { WfColumn, WfCostAmount, WfCostColumnLabel, WF_COST_TEXT_CLASS } from "@/components/wf-cost-column-label";
import { SalesDatePicker } from "@/components/sales-date-picker";
import { Upload, FolderUp, Sparkles, ChevronRight, ChevronLeft, CheckCircle2, Check, Trash2, Building2, Landmark, Copy, ChevronsUpDown, PenLine, UserRound, Search, X } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { storeInvoiceFile } from "@/lib/invoice-files";
import { discardStashedInvoices, flushStashedInvoiceFiles, listStashedFileNames, stashInvoiceFile } from "@/lib/pending-invoice-files";
import { discardStashedWfFiles, flushStashedWfFiles, listStashedWfFileNames, stashWfSupportingFile } from "@/lib/pending-wf-files";
import { parseTaxInvoice } from "@/lib/ocr.functions";
import {
  collectOcrSupplierWarnings,
  describeOcrSupplierWarning,
  ocrSupplierWarningDescription,
  ocrSupplierWarningTitle,
  type OcrSupplierWarning,
} from "@/lib/ocr-party-warning";
import {
  collectOcrRequiredFieldIssues,
  describeOcrRequiredFieldIssue,
  isSparseOcrInvoice,
  splitOcrDocuments,
  type OcrRequiredFieldIssue,
} from "@/lib/ocr-required-fields";
import type { OcrInvoiceItem } from "@/lib/ocr.functions";
import { fillMissingPartyNames } from "@/lib/ocr-party-fill";
import { normalizeOcrIssueDate } from "@/lib/ocr-issue-date";
import { OCR_PAGES_PER_REQUEST, openPdfForOcr } from "@/lib/pdf-to-images";
import {
  OCR_MAX_FILE_BYTES,
  collectDroppedFiles,
  isOcrSupportedFile,
  ocrFileLabel,
  resolveOcrMimeType,
  sortOcrFiles,
} from "@/lib/ocr-upload-files";
import { countIncomingDuplicates, findDuplicateIds, normalizeApprovalNo } from "@/lib/invoice-duplicates";
import { sortInvoicesBySupplierAndDate, supplierGroupKey } from "@/lib/invoice-sort";
import {
  fetchCompanyTotalCount,
  findCompanyForInvoice,
  findFireInsuranceSupplier,
  resolveSupplierForInvoice,
  searchCompanies,
} from "@/lib/company-queries";
import { ensureDirectPayeeAccount } from "@/lib/supplier-payee-account";
import {
  fetchBankAccountsForCompose,
  virtualAccountSearchHaystack,
  type ComposeBankAccount,
} from "@/lib/account-import";
import { errorToMessage, BILLING_SALES_COLUMNS_SETUP_HINT } from "@/lib/errors";
import { cn, createClientId } from "@/lib/utils";
import {
  hasWfSupportingFile,
  wfFileUrlFromOcrRaw,
  wfSupportingFileRequired,
} from "@/lib/wf-cost";
import { displayNameFromUser } from "@/lib/auth-user";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import { listUsersAdmin } from "@/lib/user-admin.functions";
import { compareTeamName } from "@/lib/team-order";
import {
  clearBillingComposeDraft,
  fetchRemoteBillingComposeDraft,
  loadBillingComposeDraft,
  migrateInvoiceWfAmounts,
  newerBillingComposeDraft,
  saveBillingComposeDraft,
  syncRemoteBillingComposeDraft,
  type BillingComposeDraft,
  type BillingComposeDraftInput,
  type FireInsuranceItemDraft,
} from "@/lib/billing-compose-draft";
import { isMissingApprovalNoColumn, isMissingBillingsTeamNameColumn, isMissingBillingItemsSalesColumn, isMissingPlannedBillingFieldsColumn } from "@/lib/errors";
import {
  DROP_APPROVAL_NO_UNIQUE_SQL,
  approvalNoSetupHint,
  insertPurchaseInvoices,
  probeApprovalNoColumn,
  updatePurchaseInvoice,
} from "@/lib/purchase-invoice-insert";
import { fetchMyPendingScheduledSales } from "@/lib/billing-queries";
import { invoiceRemarksText, withRemarksInOcrRaw } from "@/lib/invoice-remarks";
import {
  FIRE_INSURANCE_SUPPLIER_NAME,
  fireInsuranceDescription,
  fireInsuranceIssueDateFromDescription,
  fireInsuranceMemo,
} from "@/lib/billing-item-label";
import { SalesClaimKindBadges } from "@/components/sales-claim-kind-badges";
import { representativeSalesParts } from "@/lib/sales-groups";
import {
  aggregateSalesSplits,
  isMissingSalesSplitsColumn,
  issuedSalesSplitTotal,
  normalizeSalesSplits,
  resolveScheduledSalesSplits,
  splitHasPartial,
  withPartialFlag,
  type SalesSplit,
} from "@/lib/sales-splits";

export const Route = createFileRoute("/_authenticated/billing-compose")({
  validateSearch: (search: Record<string, unknown>): { unbilled?: string; shipper?: string } => ({
    unbilled: search.unbilled === "1" || search.unbilled === 1 ? "1" : undefined,
    shipper: typeof search.shipper === "string" && search.shipper.trim() ? search.shipper : undefined,
  }),
  component: BillingComposePage,
});

type Invoice = {
  id: string;
  approval_no?: string | null;
  supplier_name: string;
  supplier_business_no: string | null;
  issue_date: string;
  item_name: string | null;
  remarks?: string | null;
  ocr_raw?: unknown;
  supply_amount: number;
  vat_amount: number;
  total_amount: number;
  planned_billing_month?: string | null;
  planned_sales_amount?: number | null;
  shipper_id?: string | null;
  owner_user_id?: string | null;
  source_file_url?: string | null;
  wf_file_url?: string | null;
};

type InvoiceInput = Omit<Invoice, "id">;
type InvoiceDraft = Partial<InvoiceInput> & { id?: string };

type OcrPendingSupplierWarning = {
  fileLabel: string;
  file: File;
  warnings: OcrSupplierWarning[];
  rows: Partial<InvoiceInput>[];
  successMessage: string;
};
type OcrFileRequiredIssues = { fileLabel: string; issues: OcrRequiredFieldIssue[] };
type OcrDuplicateApprovalWarning = {
  fileLabel: string;
  supplierName: string;
  issueDate: string;
  approvalNo: string;
  /** 같은 번호가 이미 있던 곳(기존 목록 또는 먼저 읽은 파일) */
  firstSeen: string;
};
type OcrBatchContext = {
  zeroFireSkipped: number;
  duplicates: OcrDuplicateApprovalWarning[];
  /** 정규화된 승인번호 → 처음 나온 곳 */
  approvalIndex: Map<string, string>;
};
type OcrFileResult =
  | { status: "registered"; added: number; fireCount: number; issues?: OcrRequiredFieldIssue[]; quotaExceeded?: boolean }
  | { status: "fire_only"; fireCount: number; issues?: OcrRequiredFieldIssue[]; quotaExceeded?: boolean }
  | { status: "empty" }
  | { status: "zero_fire_only"; skipped: number }
  | { status: "failed"; message: string; quotaExceeded: boolean }
  | { status: "required"; issues: OcrRequiredFieldIssue[]; added: number; fireCount: number; quotaExceeded?: boolean }
  | { status: "warning"; pending: OcrPendingSupplierWarning; fireCount: number; issues?: OcrRequiredFieldIssue[]; quotaExceeded?: boolean };

type Company = { id: string; name: string; type: string; business_no: string | null; is_active?: boolean };
type Account = ComposeBankAccount;
type RecentPayee = {
  id?: string;
  payee_name: string;
  bank_name: string;
  account_number: string;
  account_holder: string;
  payment_type: string;
};

const RECENT_PAYEES_KEY_PREFIX = "flowwise.recentPayees.v2";
const RECENT_PAYEES_LEGACY_KEY = "flowwise.recentPayees.v1";
const RECENT_PAYEES_LIMIT = 20;

function recentPayeesStorageKey(userId?: string | null) {
  return userId ? `${RECENT_PAYEES_KEY_PREFIX}.${userId}` : `${RECENT_PAYEES_KEY_PREFIX}.anon`;
}

function normalizeRecentPayee(x: unknown): RecentPayee | null {
  if (!x || typeof x !== "object") return null;
  const row = x as Record<string, unknown>;
  const bank_name = String(row.bank_name || "").trim();
  const account_number = String(row.account_number || "").trim();
  const account_holder = String(row.account_holder || "").trim();
  if (!bank_name || !account_number || !account_holder) return null;
  return {
    id: typeof row.id === "string" ? row.id : undefined,
    payee_name: String(row.payee_name || "").trim(),
    bank_name,
    account_number,
    account_holder,
    payment_type: String(row.payment_type || "direct"),
  };
}

function recentPayeeKey(p: Pick<RecentPayee, "bank_name" | "account_number" | "account_holder">) {
  return `${p.bank_name}|${p.account_number}|${p.account_holder}`.toLowerCase();
}

function loadRecentPayees(userId?: string | null): RecentPayee[] {
  try {
    const keys = [recentPayeesStorageKey(userId), RECENT_PAYEES_LEGACY_KEY];
    const seen = new Set<string>();
    const out: RecentPayee[] = [];
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      for (const item of parsed) {
        const row = normalizeRecentPayee(item);
        if (!row) continue;
        const k = recentPayeeKey(row);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(row);
      }
    }
    return out.slice(0, RECENT_PAYEES_LIMIT);
  } catch {
    return [];
  }
}

function rememberSupplierPayees(userId: string | null | undefined, items: RecentPayee[]) {
  const valid = items
    .map((item) => normalizeRecentPayee(item))
    .filter((item): item is RecentPayee => !!item)
    .map((item) => ({ ...item, payment_type: "direct" }));
  if (valid.length === 0) return loadRecentPayees(userId);

  const seen = new Set<string>();
  const merged: RecentPayee[] = [];
  for (const item of [...valid, ...loadRecentPayees(userId)]) {
    const key = recentPayeeKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  const out = merged.slice(0, RECENT_PAYEES_LIMIT);
  localStorage.setItem(recentPayeesStorageKey(userId), JSON.stringify(out));
  return out;
}

function formatPayeeLine(p: Pick<RecentPayee, "bank_name" | "account_number" | "account_holder">) {
  return `${p.bank_name} / ${formatAccountNumber(p.bank_name, p.account_number)} / ${p.account_holder}`;
}

function parsePayeeLine(line: string) {
  const parts = line.split("/").map((s) => s.trim());
  if (parts.length < 3) return null;
  const bank_name = parts[0];
  const account_number = parts[1].replace(/\D/g, "");
  const account_holder = parts.slice(2).join("/");
  if (!bank_name || !account_number || !account_holder) return null;
  return { bank_name, account_number, account_holder };
}

type FireInsuranceItem = FireInsuranceItemDraft;

type WfCostItem = {
  id: string;
  linked_invoice_id: string;
  payee_name: string;
  issue_date: string;
  supply_amount: number;
};

const FIRE_INSURANCE_ID_PREFIX = "fi:";
const WF_COST_ID_PREFIX = "wf:";

type SelectedEntry =
  | { kind: "invoice"; id: string; invoice: Invoice }
  | { kind: "fire_insurance"; id: string; item: FireInsuranceItem }
  | { kind: "wf_cost"; id: string; item: WfCostItem };

function isFireInsuranceEntryId(id: string) {
  return id.startsWith(FIRE_INSURANCE_ID_PREFIX);
}

function isWfCostEntryId(id: string) {
  return id.startsWith(WF_COST_ID_PREFIX);
}

function isManualCostEntryId(id: string) {
  return isFireInsuranceEntryId(id);
}

function wfEntryIdForInvoice(invoiceId: string) {
  return `${WF_COST_ID_PREFIX}${invoiceId}`;
}

function newFireInsuranceId() {
  return `${FIRE_INSURANCE_ID_PREFIX}${createClientId()}`;
}

function wfItemFromInvoice(inv: Invoice, amount: number): WfCostItem {
  return {
    id: wfEntryIdForInvoice(inv.id),
    linked_invoice_id: inv.id,
    payee_name: inv.supplier_name,
    issue_date: inv.issue_date,
    supply_amount: amount,
  };
}

function entrySupplierName(entry: SelectedEntry) {
  if (entry.kind === "invoice") return entry.invoice.supplier_name;
  if (entry.kind === "fire_insurance") return FIRE_INSURANCE_SUPPLIER_NAME;
  return entry.item.payee_name;
}

function entryIssueDate(entry: SelectedEntry) {
  if (entry.kind === "invoice") return entry.invoice.issue_date;
  return entry.item.issue_date;
}

function entrySupplyAmount(entry: SelectedEntry) {
  if (entry.kind === "invoice") return entry.invoice.supply_amount;
  return entry.item.supply_amount;
}

function entryVatAmount(entry: SelectedEntry) {
  if (entry.kind === "invoice") return entry.invoice.vat_amount;
  return 0;
}

function entryTotalAmount(entry: SelectedEntry) {
  if (entry.kind === "invoice") return entry.invoice.total_amount;
  return entry.item.supply_amount;
}

/** Step 2·3 화면용 합계 (매입계산서 + W/F) */
function entryPayeeGrandTotal(entry: SelectedEntry, wfAmounts: Record<string, number>) {
  if (entry.kind === "invoice") {
    return Number(entry.invoice.total_amount) + Number(wfAmounts[entry.id] || 0);
  }
  if (entry.kind === "fire_insurance") {
    return entry.item.supply_amount + entry.item.vat_amount;
  }
  return entryTotalAmount(entry);
}

function entryWfAmount(entry: SelectedEntry, wfAmounts: Record<string, number>) {
  if (entry.kind === "invoice") return Number(wfAmounts[entry.id] || 0);
  return 0;
}

function entryWfFilePath(entry: SelectedEntry) {
  return entry.kind === "invoice" ? entry.invoice.wf_file_url ?? null : null;
}

function entryRemarks(entry: SelectedEntry) {
  if (entry.kind === "invoice") return invoiceRemarksText(entry.invoice);
  return "";
}

function InvoiceRemarksCell({
  text,
  rowSpan,
  className,
}: {
  text: string;
  rowSpan?: number;
  className?: string;
}) {
  return (
    <TableCell
      rowSpan={rowSpan}
      className={cn("align-middle min-w-[10rem] max-w-[16rem] px-1.5 text-center text-sm leading-snug", className)}
    >
      <div className="line-clamp-3 break-words whitespace-pre-wrap" title={text || undefined}>
        {text || "-"}
      </div>
    </TableCell>
  );
}

function isMergedSalesLineComplete(
  entry: SelectedEntry,
  lineMap: Record<string, ComposeLine>,
  wfAmounts: Record<string, number>,
) {
  const line = lineMap[entry.id];
  if (!line || !isSalesLineComplete(line)) return false;
  if (entry.kind === "invoice" && Number(wfAmounts[entry.id] || 0) > 0) {
    const wfLine = lineMap[wfEntryIdForInvoice(entry.id)];
    // W/F 행은 매입 행의 청구일만 따르고 청구금액은 매입 행에 합산되어 있다
    return !!wfLine && isSalesIssueDateComplete(wfLine.sales_issue_date);
  }
  return true;
}

/** 함께 청구 묶음: 날짜는 모두, 금액은 기재한 한 장만 있으면 된다 */
function isGroupSalesComplete(
  entries: SelectedEntry[],
  lineMap: Record<string, ComposeLine>,
  wfAmounts: Record<string, number>,
) {
  if (entries.length === 0) return false;
  const datesOk = entries.every((entry) => isSalesIssueDateComplete(lineMap[entry.id]?.sales_issue_date));
  if (!datesOk) return false;
  const needsAmount = entries.some((entry) => isSalesAmountRequired(lineMap[entry.id]?.sales_issue_date));
  if (!needsAmount) return true;
  return entries.some((entry) => {
    const line = lineMap[entry.id];
    if (!line) return false;
    if (entry.kind === "invoice" && Number(wfAmounts[entry.id] || 0) > 0) {
      return isMergedSalesLineComplete(entry, lineMap, wfAmounts);
    }
    return line.sales_amount != null && Number(line.sales_amount) > 0;
  });
}

function mergedSalesAmount(
  entry: SelectedEntry,
  lineMap: Record<string, ComposeLine>,
  wfAmounts: Record<string, number>,
) {
  const line = lineMap[entry.id];
  if (!line?.sales_amount) return null;
  if (entry.kind === "invoice" && Number(wfAmounts[entry.id] || 0) > 0) {
    const wfLine = lineMap[wfEntryIdForInvoice(entry.id)];
    return Number(line.sales_amount) + Number(wfLine?.sales_amount || 0);
  }
  return line.sales_amount;
}

type BillingTableRow = {
  entry: SelectedEntry;
  rowNum: number;
  /** 함께 청구 — 첫 행에만 청구 셀(rowSpan) 표시 */
  billingGroup: {
    groupId: string;
    entries: SelectedEntry[];
    rowSpan: number;
    isFirst: boolean;
  } | null;
};

function buildBillingTableRows(
  entries: SelectedEntry[],
  groups: Record<string, string>,
): BillingTableRow[] {
  const rows: BillingTableRow[] = [];
  let rowNum = 1;
  let index = 0;

  while (index < entries.length) {
    const entry = entries[index];
    const groupId = groups[entry.id];
    if (groupId) {
      const grouped = [entry];
      let next = index + 1;
      while (next < entries.length && groups[entries[next].id] === groupId) {
        grouped.push(entries[next]);
        next += 1;
      }
      if (grouped.length > 1) {
        for (let j = 0; j < grouped.length; j++) {
          rows.push({
            entry: grouped[j],
            rowNum: rowNum + j,
            billingGroup: {
              groupId,
              entries: grouped,
              rowSpan: grouped.length,
              isFirst: j === 0,
            },
          });
        }
        rowNum += grouped.length;
        index = next;
        continue;
      }
    }
    rows.push({ entry, rowNum, billingGroup: null });
    rowNum += 1;
    index += 1;
  }

  return rows;
}

function invoicePurchaseGrandTotal(inv: Invoice, wfAmounts: Record<string, number>) {
  return Number(inv.total_amount) + Number(wfAmounts[inv.id] || 0);
}

function entrySubLabel(entry: SelectedEntry, invoices: Invoice[]) {
  if (entry.kind === "invoice") return formatBusinessNo(entry.invoice.supplier_business_no);
  if (entry.kind === "wf_cost" && entry.item.linked_invoice_id) {
    const linked = invoices.find((inv) => inv.id === entry.item.linked_invoice_id);
    if (linked) return `관련 계산서 · ${formatIssueDate(linked.issue_date)}`;
  }
  if (entry.kind === "fire_insurance") return "화재보험료";
  return "W/F비용";
}

function entryGroupKey(entry: SelectedEntry, invoices: Invoice[]) {
  if (entry.kind === "invoice") return supplierGroupKey(entry.invoice);
  if (entry.kind === "wf_cost" && entry.item.linked_invoice_id) {
    const linked = invoices.find((inv) => inv.id === entry.item.linked_invoice_id);
    if (linked) return supplierGroupKey(linked);
  }
  if (entry.kind === "fire_insurance") return `fi:${FIRE_INSURANCE_SUPPLIER_NAME}`;
  return `wf:${entry.item.payee_name}`;
}

function entryKindBadge(entry: SelectedEntry) {
  if (entry.kind === "fire_insurance") return "화재보험료";
  if (entry.kind === "wf_cost") return "W/F비용";
  return null;
}

function storagePurchaseInvoiceId(entryId: string, entries: SelectedEntry[]): string | null {
  if (isFireInsuranceEntryId(entryId)) return null;
  if (isWfCostEntryId(entryId)) {
    const entry = entries.find((e) => e.id === entryId);
    return entry?.kind === "wf_cost" ? entry.item.linked_invoice_id : null;
  }
  return entryId;
}

type ComposeLine = {
  purchase_invoice_id: string;
  supplier_id: string | null;
  payee_kind: "supplier" | "ops";
  category: string;
  description: string;
  supply_amount: number;
  vat_amount: number;
  payee_account_id: string | null;
  payee_bank_name: string | null;
  payee_account_number: string | null;
  payee_account_holder: string | null;
  payment_type: string;
  sales_issue_date: string | null;
  sales_amount: number | null;
  /** 2장 이상 나눠 발행한 매출 세금계산서. 있으면 위 두 칸은 요약값이다. */
  sales_splits?: SalesSplit[] | null;
  /** 이 매입의 나머지 매출을 아직 발행하지 않음. 매출·매입 금액 비교로 판단하지 않는다. */
  sales_partial?: boolean;
};

function lineSalesParts(line: ComposeLine | undefined): SalesSplit[] {
  if (!line) return [];
  if (line.sales_splits?.length) return line.sales_splits;
  if (line.sales_issue_date) return [{ issue_date: line.sales_issue_date, amount: line.sales_amount }];
  return [];
}

function salesAmountOnSameDate(lineMap: Record<string, ComposeLine>, date: string) {
  if (!date || isSalesIssueScheduled(date)) return 0;
  return Object.values(lineMap).reduce((sum, line) => {
    if ((line.sales_issue_date ?? "") !== date) return sum;
    return (
      sum +
      lineSalesParts(line).reduce((partSum, part) => {
        if (isSalesIssueScheduled(part.issue_date)) return partSum;
        return partSum + Number(part.amount || 0);
      }, 0)
    );
  }, 0);
}

/** 청구 표 합계 금액 칸에 실제로 보이는 값만 합친다. 미지정·발행예정은 넣지 않는다. */
function displayedSalesAmount(
  entry: SelectedEntry,
  group: BillingTableRow["billingGroup"],
  lineMap: Record<string, ComposeLine>,
  wfAmounts: Record<string, number>,
) {
  const date = lineMap[entry.id]?.sales_issue_date ?? "";
  const parts = group ? [] : lineSalesParts(lineMap[entry.id]);
  if (parts.length > 0) {
    const fromParts = parts.reduce((sum, part) => {
      if (isSalesIssueScheduled(part.issue_date)) return sum;
      return sum + Number(part.amount || 0);
    }, 0);
    if (fromParts > 0) return fromParts;
    return salesAmountOnSameDate(lineMap, date);
  }
  const targets = group ? group.entries : [entry];
  const done = group
    ? isGroupSalesComplete(group.entries, lineMap, wfAmounts)
    : isMergedSalesLineComplete(entry, lineMap, wfAmounts);
  if (!done || isSalesIssueScheduled(date)) return 0;
  const local = targets.reduce((sum, item) => sum + Number(mergedSalesAmount(item, lineMap, wfAmounts) || 0), 0);
  if (local > 0) return local;
  return salesAmountOnSameDate(lineMap, date);
}

function hasBilledSalesDate(parts: SalesSplit[], fallbackDate: string) {
  if (parts.some((part) => /^\d{4}-\d{2}-\d{2}$/.test(part.issue_date) && !isSalesIssueScheduled(part.issue_date))) {
    return true;
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(fallbackDate) && !isSalesIssueScheduled(fallbackDate);
}

/** 매출 작성일자가 들어간 매입 공급가액. 미지정·발행예정은 넣지 않는다. */
function displayedBilledPurchase(
  entry: SelectedEntry,
  group: BillingTableRow["billingGroup"],
  lineMap: Record<string, ComposeLine>,
  wfAmounts: Record<string, number>,
): number | null {
  if (group && !group.isFirst) return null;
  const targets = group ? group.entries : [entry];
  const parts = group
    ? representativeSalesParts(group.entries, (item) => lineSalesParts(lineMap[item.id]))
    : lineSalesParts(lineMap[entry.id]);
  const date = lineMap[entry.id]?.sales_issue_date ?? "";
  const done = group
    ? isGroupSalesComplete(group.entries, lineMap, wfAmounts)
    : isMergedSalesLineComplete(entry, lineMap, wfAmounts);
  if (!done || !hasBilledSalesDate(parts, date)) return null;
  return targets.reduce((sum, item) => sum + Number(entrySupplyAmount(item) || 0), 0);
}

function withSalesParts(base: ComposeLine, parts: SalesSplit[]): ComposeLine {
  if (parts.length === 0) {
    return { ...base, sales_issue_date: null, sales_amount: null, sales_splits: null, sales_partial: false };
  }
  const flagged = withPartialFlag(parts, !!base.sales_partial);
  const splits = normalizeSalesSplits(flagged);
  if (splits) {
    const summary = aggregateSalesSplits(splits);
    return {
      ...base,
      sales_issue_date: summary.issue_date,
      sales_amount: summary.amount,
      sales_splits: splits,
      sales_partial: !!base.sales_partial,
    };
  }
  return {
    ...base,
    sales_issue_date: parts[0].issue_date,
    sales_amount: parts[0].amount,
    sales_splits: null,
    sales_partial: false,
  };
}

/** 엑셀 틀고정처럼 연번 머리글은 표 맨 위에 두고 1번 행부터 스크롤 */
const COMPOSE_TABLE_FREEZE =
  "border-separate border-spacing-0 [&_tbody_td]:border-b [&_tbody_td]:border-black/[0.08] dark:[&_tbody_td]:border-white/15";
const COMPOSE_TABLE_SCROLL = "overflow-visible";
const COMPOSE_TH_STICKY = "sticky top-0 z-20";

const STEPS = [
  { value: "1", label: "Step 1", title: "비용 항목" },
  { value: "2", label: "Step 2", title: "지급처 선택" },
  { value: "3", label: "Step 3", title: "청구 확인" },
] as const;

/** 예전 4단계 초안의 4만 청구 확인으로 옮긴다. 이미 3단계인 초안은 그대로 둔다. */
function migrateComposeStep(step: string) {
  if (step === "4") return "3";
  if (step === "1" || step === "2" || step === "3") return step;
  return "1";
}

function StepMoveBar({ prev, next }: { prev?: React.ReactNode; next?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="shrink-0">{prev}</div>
      <div className="shrink-0">{next}</div>
    </div>
  );
}

function BillingComposePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { unbilled: unbilledFromLink, shipper: shipperFromLink } = Route.useSearch();
  const fromUnbilledLink = !!unbilledFromLink || !!shipperFromLink;
  const today = new Date().toISOString().slice(0, 10);
  const currentYearMonth = today.slice(0, 7);
  const previousYearMonth = previousMonthYm(currentYearMonth);

  const [step, setStep] = useState(() => (fromUnbilledLink ? "3" : "1"));
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lines, setLines] = useState<Record<string, ComposeLine>>({});
  const [draft, setDraft] = useState<InvoiceDraft | null>(null);
  const [fireInsuranceItems, setFireInsuranceItems] = useState<Record<string, FireInsuranceItem>>({});
  const [invoiceWfAmounts, setInvoiceWfAmounts] = useState<Record<string, number>>({});
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<{ done: number; total: number; current: string } | null>(null);
  const [ocrDragActive, setOcrDragActive] = useState(false);
  const [ocrSupplierWarnings, setOcrSupplierWarnings] = useState<OcrPendingSupplierWarning[]>([]);
  const [ocrRequiredFieldErrors, setOcrRequiredFieldErrors] = useState<OcrFileRequiredIssues[] | null>(null);
  /** 확인 창을 닫아도 다시 볼 수 있도록 마지막 업로드의 필요적 기재사항 오류를 보관 */
  const [ocrDuplicateWarnings, setOcrDuplicateWarnings] = useState<OcrDuplicateApprovalWarning[] | null>(null);
  const [ocrRequiredFieldHistory, setOcrRequiredFieldHistory] = useState<OcrFileRequiredIssues[]>([]);
  const ocrSupplierWarning = ocrSupplierWarnings[0] ?? null;
  const callOcr = parseTaxInvoice;
  const callGetBillingMonthCutoffs = getBillingMonthCutoffs;

  const [billingMonth, setBillingMonth] = useState(previousYearMonth);
  const [billingMonthRestoredFromDraft, setBillingMonthRestoredFromDraft] = useState(false);
  const [managerName, setManagerName] = useState("");
  const [teamName, setTeamName] = useState("");
  const [shipperId, setShipperId] = useState("");
  const [memo, setMemo] = useState("");
  const [actingOwnerId, setActingOwnerId] = useState("");
  const [ownerPickerOpen, setOwnerPickerOpen] = useState(false);
  const [ownerSearch, setOwnerSearch] = useState("");
  const [shipperPickerOpen, setShipperPickerOpen] = useState(false);
  const [shipperSearch, setShipperSearch] = useState("");
  const [debouncedShipperSearch, setDebouncedShipperSearch] = useState("");
  const [recentPayees, setRecentPayees] = useState<RecentPayee[]>(() => loadRecentPayees());
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [payeeBulkIds, setPayeeBulkIds] = useState<Set<string>>(new Set());
  const [payeeBulkOpen, setPayeeBulkOpen] = useState(false);
  const [payeeSearch, setPayeeSearch] = useState("");
  const [costSearch, setCostSearch] = useState("");
  const [bulkPayeeKind, setBulkPayeeKind] = useState<"supplier" | "ops">("supplier");
  const [bulkPayeeBank, setBulkPayeeBank] = useState("");
  const [bulkPayeeAccount, setBulkPayeeAccount] = useState("");
  const [bulkPayeeHolder, setBulkPayeeHolder] = useState("");
  const [bulkOpsAccountId, setBulkOpsAccountId] = useState<string | null>(null);
  const [salesBillingIds, setSalesBillingIds] = useState<Set<string>>(new Set());
  const [salesBillingGroups, setSalesBillingGroups] = useState<Record<string, string>>({});
  const [salesBillingDate, setSalesBillingDate] = useState("");
  const [salesBillingDateText, setSalesBillingDateText] = useState("");
  const salesBillingAmountRef = useRef<HTMLInputElement>(null);
  const [salesBillingAmount, setSalesBillingAmount] = useState("");
  const [salesBillingScheduled, setSalesBillingScheduled] = useState(false);
  const [salesBillingPartial, setSalesBillingPartial] = useState(false);
  const [editingSalesSplit, setEditingSalesSplit] = useState<{ entryId: string; index: number } | null>(null);
  const [plannedBillingMonths, setPlannedBillingMonths] = useState<Record<string, string>>({});
  const [plannedSalesAmounts, setPlannedSalesAmounts] = useState<Record<string, string>>({});
  const [selectedUnbilledIds, setSelectedUnbilledIds] = useState<Set<string>>(new Set());
  const [selectedScheduledIds, setSelectedScheduledIds] = useState<Set<string>>(new Set());
  const [unbilledSalesDates, setUnbilledSalesDates] = useState<Record<string, string>>({});
  const [scheduledSalesDates, setScheduledSalesDates] = useState<Record<string, string>>({});
  const [scheduledSalesAmounts, setScheduledSalesAmounts] = useState<Record<string, string>>({});
  const [bulkUnbilledPlannedMonth, setBulkUnbilledPlannedMonth] = useState(today.slice(0, 7));
  const [plannedFieldsColumnMissing, setPlannedFieldsColumnMissing] = useState(false);
  const [approvalNoColumnSupported, setApprovalNoColumnSupported] = useState<boolean | null>(null);

  const draftInputRef = useRef<BillingComposeDraftInput | null>(null);
  const hadComposeDraftRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedShipperSearch(shipperSearch), 300);
    return () => clearTimeout(timer);
  }, [shipperSearch]);

  useEffect(() => {
    void probeApprovalNoColumn(supabase).then(setApprovalNoColumnSupported);
  }, []);

  const { data: authUser, isFetched: authFetched } = useQuery({
    queryKey: ["auth", "user"],
    queryFn: async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      return data.user;
    },
  });
  const { data: myProfile, isFetched: profileFetched } = useMyProfile();
  const isAdmin = isAdminProfile(myProfile);

  const { data: staffUsers = [] } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => listUsersAdmin(),
    enabled: isAdmin,
  });

  const activeStaffUsers = useMemo(
    () =>
      [...staffUsers]
        .filter((user) => user.is_active)
        .sort(
          (a, b) =>
            compareTeamName(a.team_name, b.team_name) || a.display_name.localeCompare(b.display_name, "ko"),
        ),
    [staffUsers],
  );

  const effectiveOwnerId = (isAdmin && actingOwnerId ? actingOwnerId : authUser?.id) || authUser?.id || "";

  const { data: pendingScheduledGroups = [] } = useQuery({
    queryKey: ["dashboard", "my-unbilled", effectiveOwnerId],
    enabled: !!effectiveOwnerId,
    queryFn: () => fetchMyPendingScheduledSales(effectiveOwnerId),
  });

  const { data: invoices = [], isSuccess: invoicesLoaded } = useQuery({
    queryKey: ["purchase_invoices", effectiveOwnerId],
    enabled: !!effectiveOwnerId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_invoices")
        .select("*")
        .eq("owner_user_id", effectiveOwnerId);
      if (error) throw error;
      return ((data ?? []) as (Invoice & { ocr_raw?: unknown; wf_file_url?: string | null })[]).map((row) => ({
        ...row,
        wf_file_url: row.wf_file_url?.trim() || wfFileUrlFromOcrRaw(row.ocr_raw),
        remarks: invoiceRemarksText(row) || null,
      })) as Invoice[];
    },
  });

  useEffect(() => {
    if (!draftHydrated || !invoicesLoaded) return;
    const validInvoiceIds = new Set(invoices.map((inv) => inv.id));
    setSelectedIds((prev) => {
      const next = new Set(
        [...prev].filter((id) => isManualCostEntryId(id) || validInvoiceIds.has(id)),
      );
      return next.size === prev.size ? prev : next;
    });
    setLines((prev) => {
      const next: Record<string, ComposeLine> = {};
      let changed = false;
      for (const [id, line] of Object.entries(prev)) {
        if (isManualCostEntryId(id) || validInvoiceIds.has(id)) next[id] = line;
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [draftHydrated, invoicesLoaded, invoices]);

  useEffect(() => {
    setSelectedIds((prev) => {
      const next = new Set(
        [...prev].filter((id) => !isFireInsuranceEntryId(id) || !!fireInsuranceItems[id]),
      );
      return next.size === prev.size ? prev : next;
    });
    setLines((prev) => {
      const next: Record<string, ComposeLine> = {};
      let changed = false;
      for (const [id, line] of Object.entries(prev)) {
        if (!isFireInsuranceEntryId(id) || fireInsuranceItems[id]) next[id] = line;
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [fireInsuranceItems]);

  useEffect(() => {
    setLines((prev) => {
      let changed = false;
      const next: Record<string, ComposeLine> = {};
      for (const [id, line] of Object.entries(prev)) {
        if (isFutureMonthSalesDate(line.sales_issue_date)) {
          next[id] = { ...line, sales_issue_date: SALES_INVOICE_ISSUE_SCHEDULED, sales_amount: null };
          changed = true;
        } else {
          next[id] = line;
        }
      }
      for (const [id, line] of Object.entries(next)) {
        if (!isWfCostEntryId(id) || line.sales_issue_date) continue;
        const invoiceDate = next[id.slice(WF_COST_ID_PREFIX.length)]?.sales_issue_date;
        if (!invoiceDate) continue;
        next[id] = { ...line, sales_issue_date: invoiceDate, sales_amount: line.sales_amount ?? 0 };
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [lines]);

  const { data: invoiceUse = { used: new Set<string>(), approved: new Set<string>() } } = useQuery({
    queryKey: ["billing_items", "used_invoices"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("billing_items")
        .select("purchase_invoice_id, billing:billings!billing_items_billing_id_fkey(status)")
        .not("purchase_invoice_id", "is", null);
      if (error) throw error;
      const used = new Set<string>();
      const approved = new Set<string>();
      for (const row of (data ?? []) as unknown as {
        purchase_invoice_id: string | null;
        billing: { status: string } | { status: string }[] | null;
      }[]) {
        if (!row.purchase_invoice_id) continue;
        used.add(row.purchase_invoice_id);
        const billing = Array.isArray(row.billing) ? row.billing[0] : row.billing;
        if (billing?.status === "pending_payment" || billing?.status === "paid") {
          approved.add(row.purchase_invoice_id);
        }
      }
      return { used, approved };
    },
  });
  const usedInvoiceIds = invoiceUse.used;
  const approvedInvoiceIds = invoiceUse.approved;

  const { data: companyTotal = 0 } = useQuery({
    queryKey: ["companies", "count"],
    queryFn: fetchCompanyTotalCount,
  });

  const { data: shipperResults = [], isFetching: shipperFetching } = useQuery({
    queryKey: ["companies", "shipper-search", debouncedShipperSearch],
    queryFn: () => searchCompanies({ q: debouncedShipperSearch, limit: 100 }),
    enabled: debouncedShipperSearch.trim().length > 0,
  });

  const { data: selectedShipper } = useQuery({
    queryKey: ["companies", "one", shipperId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("companies")
        .select("id,name,business_no")
        .eq("id", shipperId)
        .single();
      if (error) throw error;
      return data as Company;
    },
    enabled: !!shipperId,
  });

  const {
    data: accounts = [],
    refetch: refetchAccounts,
    isError: accountsLoadError,
    error: accountsError,
  } = useQuery({
    queryKey: ["bank_accounts", "compose"],
    queryFn: fetchBankAccountsForCompose,
  });

  const { data: stashedFileNames = {} } = useQuery({
    queryKey: ["pending_invoice_files", authUser?.id, invoices.map((inv) => inv.id).join(",")],
    enabled: !!authUser?.id,
    queryFn: () => listStashedFileNames(authUser!.id).catch(() => ({}) as Record<string, string>),
  });

  const { data: stashedWfFileNames = {} } = useQuery({
    queryKey: ["pending_wf_files", authUser?.id, invoices.map((inv) => inv.id).join(",")],
    enabled: !!authUser?.id,
    queryFn: () => listStashedWfFileNames(authUser!.id).catch(() => ({}) as Record<string, string>),
  });

  const virtualAccounts = useMemo(
    () => accounts.filter((a) => a.payment_type === "virtual_account"),
    [accounts],
  );
  const directAccounts = useMemo(
    () => accounts.filter((a) => a.payment_type !== "virtual_account"),
    [accounts],
  );

  // 직접 입력·이전 계좌 불러오기로 들어온 계좌번호가 등록된 가상계좌와 같으면 구분을 "옵스"로 맞춘다
  useEffect(() => {
    if (virtualAccounts.length === 0) return;
    const byNumber = new Map<string, string>();
    for (const a of virtualAccounts) {
      const digits = (a.account_number ?? "").replace(/\D/g, "");
      if (digits) byNumber.set(digits, a.id);
    }
    setLines((prev) => {
      let changed = false;
      const next: typeof prev = {};
      for (const [id, line] of Object.entries(prev)) {
        const digits = (line.payee_account_number ?? "").replace(/\D/g, "");
        const accountId = line.payee_kind !== "ops" && digits ? byNumber.get(digits) : undefined;
        if (accountId) {
          changed = true;
          next[id] = {
            ...line,
            payee_kind: "ops",
            payee_account_id: accountId,
            payee_bank_name: null,
            payee_account_number: null,
            payee_account_holder: null,
            payment_type: "virtual_account",
          };
        } else {
          next[id] = line;
        }
      }
      return changed ? next : prev;
    });
  }, [virtualAccounts, lines]);

  useEffect(() => {
    if (step === "2") void refetchAccounts();
  }, [step, refetchAccounts]);

  useEffect(() => {
    if (step === "2" && accountsLoadError) {
      toast.error("가상계좌 목록을 불러오지 못했습니다", { description: errorToMessage(accountsError) });
    }
  }, [step, accountsLoadError, accountsError]);

  const { data: banks = [] } = useQuery({
    queryKey: ["banks", "active"],
    queryFn: () => fetchBanks(true),
  });

  const { data: billingMonthCutoffsAll = [], isFetching: billingMonthCutoffsLoading } = useQuery({
    queryKey: ["billing_month_cutoffs", "all"],
    queryFn: () => callGetBillingMonthCutoffs(),
    refetchOnMount: "always",
  });

  const availableBillingMonths = useMemo(
    () => listOpenBillingMonths(billingMonthCutoffsAll, previousYearMonth, currentYearMonth),
    [billingMonthCutoffsAll, currentYearMonth, previousYearMonth],
  );

  const closedMonths = useMemo(
    () => closedBillingMonths(billingMonthCutoffsAll),
    [billingMonthCutoffsAll],
  );

  const defaultBillingMonth = useMemo(
    () => defaultComposeBillingMonth(billingMonthCutoffsAll, previousYearMonth, currentYearMonth),
    [billingMonthCutoffsAll, currentYearMonth, previousYearMonth],
  );

  const appliedDefaultBillingMonthRef = useRef(false);

  useEffect(() => {
    if (!draftHydrated) return;
    if (billingMonthCutoffsLoading) return;
    if (availableBillingMonths.length === 0) return;

    if (!availableBillingMonths.includes(billingMonth)) {
      setBillingMonth(defaultBillingMonth);
      return;
    }

    if (!billingMonthRestoredFromDraft && !appliedDefaultBillingMonthRef.current) {
      setBillingMonth(defaultBillingMonth);
      appliedDefaultBillingMonthRef.current = true;
    }
  }, [
    availableBillingMonths,
    billingMonth,
    billingMonthCutoffsLoading,
    billingMonthRestoredFromDraft,
    defaultBillingMonth,
    draftHydrated,
  ]);

  function applySavedDraft(saved: BillingComposeDraft) {
    const hasSubstantiveProgress =
      !!saved.shipperId ||
      saved.selectedIds.length > 0 ||
      Object.keys(saved.lines).length > 0 ||
      Object.keys(saved.fireInsuranceItems ?? {}).length > 0 ||
      saved.step !== "1";

    setStep(fromUnbilledLink ? "3" : migrateComposeStep(saved.step));
    setShipperId(saved.shipperId);
    setSelectedIds(new Set(saved.selectedIds));
    setLines(saved.lines as Record<string, ComposeLine>);
    setFireInsuranceItems(saved.fireInsuranceItems ?? {});
    setInvoiceWfAmounts(migrateInvoiceWfAmounts(saved));
    setSalesBillingGroups(saved.salesBillingGroups ?? {});
    setSalesBillingIds(new Set(saved.salesBillingIds ?? []));
    setSalesBillingDate(saved.salesBillingDate ?? "");
    setSalesBillingAmount("");
    setSalesBillingScheduled(!!saved.salesBillingScheduled);
    setSalesBillingPartial(!!saved.salesBillingPartial);
    setSelectedUnbilledIds(new Set(saved.selectedUnbilledIds ?? []));
    if (saved.plannedBillingMonths) setPlannedBillingMonths(saved.plannedBillingMonths);
    if (saved.plannedSalesAmounts) setPlannedSalesAmounts(saved.plannedSalesAmounts);
    if (saved.unbilledSalesDates) setUnbilledSalesDates(saved.unbilledSalesDates);
    {
      const savedDraft = saved.invoiceDraft as InvoiceDraft | null;
      // 신규 수기 초안은 관리자만 복원. 직원은 OCR 등록분 수정 초안만 복원
      setDraft(savedDraft?.id || isAdmin ? savedDraft : null);
    }
    if (hasSubstantiveProgress && saved.billingMonth) {
      setBillingMonth(saved.billingMonth);
      setBillingMonthRestoredFromDraft(true);
    }
    setManagerName(saved.managerName ?? "");
    setTeamName(saved.teamName ?? "");
    setMemo(saved.memo ?? "");
    if (saved.actingOwnerId) setActingOwnerId(saved.actingOwnerId);
  }

  useEffect(() => {
    if (!authFetched || !profileFetched || draftHydrated) return;
    let cancelled = false;
    void (async () => {
      try {
        const userId = authUser?.id ?? null;
        const local = loadBillingComposeDraft(userId);
        let remote: BillingComposeDraft | null = null;
        if (userId) {
          try {
            remote = await fetchRemoteBillingComposeDraft();
          } catch {
            remote = null;
          }
        }
        if (cancelled) return;
        const saved = newerBillingComposeDraft(local, remote);
        if (saved) {
          hadComposeDraftRef.current = true;
          applySavedDraft(saved);
          if (!fromUnbilledLink) {
            toast.message("작성 중이던 내용을 불러왔습니다");
          }
        }
      } catch (error) {
        console.error("[billing-compose-draft] restore failed", error);
      } finally {
        if (!cancelled) setDraftHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authFetched, profileFetched, isAdmin, authUser?.id, draftHydrated, fromUnbilledLink]);

  const appliedUnbilledLinkRef = useRef(false);
  const unbilledSectionRef = useRef<HTMLDivElement>(null);
  const unbilledConfirmSectionRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!fromUnbilledLink) return;
    setStep("3");
  }, [fromUnbilledLink]);
  useEffect(() => {
    if (!draftHydrated || !fromUnbilledLink || appliedUnbilledLinkRef.current) return;
    if (billingMonthCutoffsLoading || availableBillingMonths.length === 0) return;
    appliedUnbilledLinkRef.current = true;
    setStep("3");
    setSalesBillingAmount("");
    setBillingMonth(defaultBillingMonth);
    setBillingMonthRestoredFromDraft(true);
    if (shipperFromLink && shipperFromLink !== shipperId) {
      setShipperId(shipperFromLink);
      setSelectedIds((prev) => new Set([...prev].filter((entryId) => isFireInsuranceEntryId(entryId))));
      setSelectedUnbilledIds(new Set());
      setSelectedScheduledIds(new Set());
      setSalesBillingIds(new Set());
      setPayeeBulkIds(new Set());
    }
    window.setTimeout(() => {
      unbilledConfirmSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 400);
  }, [
    draftHydrated,
    fromUnbilledLink,
    shipperFromLink,
    shipperId,
    billingMonthCutoffsLoading,
    availableBillingMonths,
    defaultBillingMonth,
  ]);

  useEffect(() => {
    if (!fromUnbilledLink || shipperId || shipperFromLink) return;
    const named = pendingScheduledGroups.filter((group) => group.shipperId && group.shipperId !== "__none__");
    if (named.length !== 1) return;
    setShipperId(named[0].shipperId);
  }, [fromUnbilledLink, shipperId, shipperFromLink, pendingScheduledGroups]);

  const draftInput: BillingComposeDraftInput = {
    step,
    shipperId,
    selectedIds: [...selectedIds],
    selectedUnbilledIds: [...selectedUnbilledIds],
    lines,
    fireInsuranceItems,
    invoiceWfAmounts,
    salesBillingGroups,
    salesBillingIds: [...salesBillingIds],
    salesBillingDate,
    salesBillingAmount,
    salesBillingScheduled,
    salesBillingPartial,
    plannedBillingMonths,
    plannedSalesAmounts,
    unbilledSalesDates,
    invoiceDraft: draft,
    billingMonth,
    managerName,
    teamName,
    memo,
    actingOwnerId,
  };
  draftInputRef.current = draftInput;
  const draftSnapshot = JSON.stringify(draftInput);

  useEffect(() => {
    if (!draftHydrated) return;
    const current = draftInputRef.current;
    if (!current) return;
    const saved = saveBillingComposeDraft(authUser?.id, current);
    if (saved) hadComposeDraftRef.current = true;
    if (!authUser?.id) return;
    const userId = authUser.id;
    const timer = window.setTimeout(() => {
      const latest = draftInputRef.current;
      if (!latest) return;
      const remoteDraft = saveBillingComposeDraft(userId, latest);
      if (remoteDraft) hadComposeDraftRef.current = true;
      if (!remoteDraft && !hadComposeDraftRef.current) return;
      void syncRemoteBillingComposeDraft(userId, remoteDraft);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [draftHydrated, authUser?.id, draftSnapshot]);

  useEffect(() => {
    if (!draftHydrated || !authUser?.id) return;
    const userId = authUser.id;
    const flush = () => {
      const current = draftInputRef.current;
      if (!current) return;
      const saved = saveBillingComposeDraft(userId, current);
      if (saved) hadComposeDraftRef.current = true;
      if (!saved && !hadComposeDraftRef.current) return;
      void syncRemoteBillingComposeDraft(userId, saved);
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [draftHydrated, authUser?.id]);

  useEffect(() => {
    if (actingOwnerId || !authUser?.id) return;
    setActingOwnerId(authUser.id);
  }, [actingOwnerId, authUser?.id]);

  useEffect(() => {
    if (!authUser || managerName.trim()) return;
    if (isAdmin && actingOwnerId && actingOwnerId !== authUser.id) return;
    const name = displayNameFromUser(authUser);
    if (name) setManagerName(name);
  }, [authUser, managerName, isAdmin, actingOwnerId]);

  const profileTeamName = myProfile?.team_name?.trim() ?? "";
  useEffect(() => {
    if (isAdmin && actingOwnerId && actingOwnerId !== authUser?.id) return;
    if (profileTeamName && teamName !== profileTeamName) setTeamName(profileTeamName);
  }, [profileTeamName, teamName, isAdmin, actingOwnerId, authUser?.id]);

  useEffect(() => {
    setRecentPayees(loadRecentPayees(authUser?.id));
  }, [authUser?.id]);

  const shipperName = selectedShipper?.name ?? "";
  const filteredStaffUsers = useMemo(() => {
    const q = ownerSearch.trim().toLowerCase();
    if (!q) return activeStaffUsers;
    return activeStaffUsers.filter(
      (user) =>
        user.display_name.toLowerCase().includes(q) ||
        (user.email ?? "").toLowerCase().includes(q) ||
        (user.team_name ?? "").toLowerCase().includes(q),
    );
  }, [activeStaffUsers, ownerSearch]);
  const actingOwner = activeStaffUsers.find((user) => user.id === effectiveOwnerId);
  const actingOwnerLabel = actingOwner
    ? `${actingOwner.display_name}${actingOwner.team_name ? ` · ${actingOwner.team_name}` : ""}`
    : "";

  const ownInvoices = useMemo(
    () => (effectiveOwnerId ? invoices.filter((inv) => inv.owner_user_id === effectiveOwnerId) : []),
    [invoices, effectiveOwnerId],
  );

  const sortedInvoices = useMemo(
    () => sortInvoicesBySupplierAndDate(ownInvoices),
    [ownInvoices],
  );

  const unbilledInvoices = useMemo(
    () =>
      shipperId && effectiveOwnerId
        ? sortedInvoices.filter(
            (inv) =>
              inv.owner_user_id === effectiveOwnerId &&
              inv.shipper_id === shipperId &&
              !usedInvoiceIds.has(inv.id) &&
              !isOpenMonthCostInvoice(inv.issue_date, billingMonth, closedMonths),
          )
        : [],
    [sortedInvoices, usedInvoiceIds, billingMonth, closedMonths, shipperId, effectiveOwnerId],
  );

  const scheduledUnbilledRows = useMemo(() => {
    const groups = shipperId
      ? pendingScheduledGroups.filter((group) => group.shipperId === shipperId)
      : pendingScheduledGroups;
    return groups.flatMap((group) => group.items.map((item) => ({ ...item, shipperName: group.shipperName })));
  }, [pendingScheduledGroups, shipperId]);

  const currentMonthInvoices = useMemo(
    () =>
      sortedInvoices.filter(
        (inv) =>
          isOpenMonthCostInvoice(inv.issue_date, billingMonth, closedMonths) &&
          !!shipperId &&
          inv.shipper_id === shipperId &&
          !!effectiveOwnerId &&
          inv.owner_user_id === effectiveOwnerId,
      ),
    [sortedInvoices, billingMonth, closedMonths, shipperId, effectiveOwnerId],
  );

  useEffect(() => {
    if (!draftHydrated || !invoicesLoaded) return;
    const valid = new Set(unbilledInvoices.map((inv) => inv.id));
    setSelectedUnbilledIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [draftHydrated, invoicesLoaded, unbilledInvoices]);

  useEffect(() => {
    setBulkUnbilledPlannedMonth(billingMonth);
  }, [billingMonth]);

  useEffect(() => {
    setPlannedBillingMonths((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const inv of invoices) {
        const db = inv.planned_billing_month ?? "";
        if (db && !next[inv.id]) {
          next[inv.id] = db;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [invoices]);

  useEffect(() => {
    setPlannedSalesAmounts((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const inv of invoices) {
        const db = inv.planned_sales_amount;
        if (db != null && Number(db) > 0 && !next[inv.id]) {
          next[inv.id] = String(db);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [invoices]);

  const selectedInvoices = useMemo(
    () => sortedInvoices.filter((inv) => selectedIds.has(inv.id)),
    [sortedInvoices, selectedIds],
  );

  const selectedOutOfMonthInvoices = useMemo(
    () => selectedInvoices.filter((inv) => !isOpenMonthCostInvoice(inv.issue_date, billingMonth, closedMonths)),
    [selectedInvoices, billingMonth, closedMonths],
  );

  useEffect(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const id of prev) {
        if (isFireInsuranceEntryId(id)) {
          if (fireInsuranceItems[id]) continue;
          next.delete(id);
          changed = true;
          continue;
        }
        if (isManualCostEntryId(id)) continue;
        const inv = invoices.find((item) => item.id === id);
        if (!inv || isOpenMonthCostInvoice(inv.issue_date, billingMonth, closedMonths)) continue;
        next.delete(id);
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [billingMonth, closedMonths, invoices, fireInsuranceItems]);

  const sortedSelectedEntries = useMemo(() => {
    const entries: SelectedEntry[] = [];
    for (const invoice of selectedInvoices) {
      if (!isOpenMonthCostInvoice(invoice.issue_date, billingMonth, closedMonths)) continue;
      entries.push({ kind: "invoice", id: invoice.id, invoice });
      const wfAmount = Number(invoiceWfAmounts[invoice.id] || 0);
      if (wfAmount > 0) {
        entries.push({
          kind: "wf_cost",
          id: wfEntryIdForInvoice(invoice.id),
          item: wfItemFromInvoice(invoice, wfAmount),
        });
      }
    }
    const fireEntries: SelectedEntry[] = [...selectedIds]
      .filter(isFireInsuranceEntryId)
      .map((id) => {
        const item = fireInsuranceItems[id];
        if (!item) return null;
        return { kind: "fire_insurance", id, item } as const;
      })
      .filter((entry): entry is SelectedEntry & { kind: "fire_insurance" } => entry != null)
      .sort((a, b) => {
        const nameCmp = a.item.insurer_name.trim().localeCompare(b.item.insurer_name.trim(), "ko");
        if (nameCmp !== 0) return nameCmp;
        const dateCmp = a.item.issue_date.localeCompare(b.item.issue_date);
        if (dateCmp !== 0) return dateCmp;
        return a.item.supply_amount + a.item.vat_amount - (b.item.supply_amount + b.item.vat_amount);
      });
    return [...entries, ...fireEntries];
  }, [
    selectedInvoices,
    selectedIds,
    fireInsuranceItems,
    invoiceWfAmounts,
    billingMonth,
    closedMonths,
  ]);

  const payeeStepEntries = useMemo(
    () => sortedSelectedEntries.filter((entry) => entry.kind !== "wf_cost"),
    [sortedSelectedEntries],
  );

  /** 입금처 → 공급자 → 작성일자 오름차순 */
  const payeeOrderedEntries = useMemo(
    () =>
      [...payeeStepEntries].sort((a, b) => compareEntriesByPayeeSupplierDate(a, b, lines, invoices)),
    [payeeStepEntries, lines, invoices],
  );

  const lineList = useMemo(() => {
    const ordered: ComposeLine[] = [];
    for (const entry of payeeOrderedEntries) {
      const line = lines[entry.id];
      if (line) ordered.push(line);
      if (entry.kind === "invoice") {
        const wfLine = lines[wfEntryIdForInvoice(entry.id)];
        if (wfLine) ordered.push(wfLine);
      }
    }
    return ordered;
  }, [payeeOrderedEntries, lines]);

  const totals = useMemo(() => {
    const supply = lineList.reduce((s, i) => s + Number(i.supply_amount || 0), 0);
    const vat = lineList.reduce((s, i) => s + Number(i.vat_amount || 0), 0);
    return { supply, vat, total: supply + vat };
  }, [lineList]);

  const canGoToCostStep = availableBillingMonths.length > 0;
  const hasBillableItems =
    currentMonthInvoices.some((inv) => !usedInvoiceIds.has(inv.id)) ||
    Object.values(fireInsuranceItems).length > 0;
  const canGoToPayeeStep = !!shipperId && hasBillableItems;
  const canGoToConfirmStep = lineList.length > 0 && lineList.every(isPayeeLineComplete);
  const hasUnbilledWork = scheduledUnbilledRows.length > 0 || unbilledInvoices.length > 0;
  const canSkipToConfirm = !hasBillableItems && hasUnbilledWork;
  const canOpenConfirmStep = canGoToConfirmStep || hasUnbilledWork || fromUnbilledLink;
  const hasComposeLineDraft = Object.keys(lines).length > 0;
  const confirmNeedsPayeeStep =
    !canGoToConfirmStep || (canGoToConfirmStep && payeeStepEntries.length === 0);
  const confirmNeedsCostStep = !canGoToPayeeStep && !hasComposeLineDraft;
  const showCurrentConfirmTable = !confirmNeedsCostStep && !confirmNeedsPayeeStep;
  const showConfirmBillingBar = showCurrentConfirmTable || hasUnbilledWork;

  function handleBillingMonthChange(nextMonth: string) {
    if (
      step === "3" &&
      selectedInvoices.some((inv) => !isIssueDateInMonth(inv.issue_date, nextMonth))
    ) {
      toast.error(
        `대상 월(${formatYearMonth(nextMonth)})과 작성일이 다른 매입계산서가 포함되어 있습니다. 먼저 Step 1에서 항목을 조정하세요.`,
      );
      return;
    }
    setBillingMonth(nextMonth);
  }

  function selectShipper(id: string) {
    if (id !== shipperId) {
      setSelectedIds((prev) => new Set([...prev].filter((entryId) => isFireInsuranceEntryId(entryId))));
      setSelectedUnbilledIds(new Set());
      setSalesBillingIds(new Set());
      setPayeeBulkIds(new Set());
    }
    setShipperId(id);
    setShipperPickerOpen(false);
    setShipperSearch("");
  }

  function selectActingOwner(id: string) {
    if (id !== actingOwnerId) {
      setSelectedIds((prev) => new Set([...prev].filter((entryId) => isFireInsuranceEntryId(entryId))));
      setSelectedUnbilledIds(new Set());
      setSalesBillingIds(new Set());
      setPayeeBulkIds(new Set());
    }
    setActingOwnerId(id);
    const owner = activeStaffUsers.find((user) => user.id === id);
    if (owner) {
      setManagerName(owner.display_name);
      setTeamName(owner.team_name?.trim() ?? "");
    } else if (id === authUser?.id) {
      setManagerName(displayNameFromUser(authUser) || myProfile?.display_name || "");
      setTeamName(myProfile?.team_name?.trim() ?? "");
    }
    setOwnerPickerOpen(false);
    setOwnerSearch("");
  }

  const allSalesLinesComplete = payeeStepEntries.every((entry) => {
    const groupId = salesBillingGroups[entry.id];
    if (groupId) {
      const members = payeeStepEntries.filter((e) => salesBillingGroups[e.id] === groupId);
      return isGroupSalesComplete(members, lines, invoiceWfAmounts);
    }
    return isMergedSalesLineComplete(entry, lines, invoiceWfAmounts);
  });
  const canSubmit = canGoToConfirmStep && !!shipperId && allSalesLinesComplete;
  const salesCompleteCount = useMemo(() => {
    const seenGroups = new Set<string>();
    let count = 0;
    for (const entry of payeeStepEntries) {
      const groupId = salesBillingGroups[entry.id];
      if (groupId) {
        if (seenGroups.has(groupId)) continue;
        seenGroups.add(groupId);
        const members = payeeStepEntries.filter((e) => salesBillingGroups[e.id] === groupId);
        if (isGroupSalesComplete(members, lines, invoiceWfAmounts)) count += members.length;
        continue;
      }
      if (isMergedSalesLineComplete(entry, lines, invoiceWfAmounts)) count += 1;
    }
    return count;
  }, [payeeStepEntries, lines, invoiceWfAmounts, salesBillingGroups]);
  const allSalesBillingSelected =
    payeeStepEntries.length > 0 &&
    payeeStepEntries.every((entry) => salesBillingIds.has(entry.id));

  const billingTableRows = useMemo(
    () => buildBillingTableRows(payeeOrderedEntries, salesBillingGroups),
    [payeeOrderedEntries, salesBillingGroups],
  );

  const mergedBillingGroupCount = useMemo(
    () => billingTableRows.filter((row) => row.billingGroup?.isFirst).length,
    [billingTableRows],
  );

  const displayedSalesBillingTotal = useMemo(() => {
    return billingTableRows.reduce((sum, row) => {
      if (row.billingGroup && !row.billingGroup.isFirst) return sum;
      return sum + displayedSalesAmount(row.entry, row.billingGroup, lines, invoiceWfAmounts);
    }, 0);
  }, [billingTableRows, lines, invoiceWfAmounts]);
  const displayedBilledPurchaseTotal = useMemo(() => {
    return billingTableRows.reduce((sum, row) => {
      const amount = displayedBilledPurchase(row.entry, row.billingGroup, lines, invoiceWfAmounts);
      return amount == null ? sum : sum + amount;
    }, 0);
  }, [billingTableRows, lines, invoiceWfAmounts]);
  const confirmSelectionRows = useMemo(() => {
    const rows: { id: string; kind: "current" | "unbilled"; issueDate: string; supplier: string; purchaseTotal: number }[] = [];
    for (const entry of payeeStepEntries) {
      if (!salesBillingIds.has(entry.id)) continue;
      rows.push({
        id: entry.id,
        kind: "current",
        issueDate: entryIssueDate(entry),
        supplier: entrySupplierName(entry),
        purchaseTotal: Number(entrySupplyAmount(entry) || 0),
      });
    }
    for (const inv of unbilledInvoices) {
      if (!selectedUnbilledIds.has(inv.id)) continue;
      rows.push({
        id: inv.id,
        kind: "unbilled",
        issueDate: inv.issue_date,
        supplier: inv.supplier_name,
        purchaseTotal: Number(inv.supply_amount || 0),
      });
    }
    return rows;
  }, [payeeStepEntries, salesBillingIds, unbilledInvoices, selectedUnbilledIds, invoiceWfAmounts]);
  const confirmSelectionPurchaseTotal = confirmSelectionRows.reduce((sum, row) => sum + row.purchaseTotal, 0);
  const remainingUnbilledInvoices = useMemo(
    () => unbilledInvoices.filter((inv) => !selectedUnbilledIds.has(inv.id)),
    [unbilledInvoices, selectedUnbilledIds],
  );
  const [unbilledSubmitWarningOpen, setUnbilledSubmitWarningOpen] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const selectedCostCount = useMemo(() => selectedIds.size, [selectedIds]);
  const deletableSelectedCount = useMemo(
    () =>
      [...selectedIds].filter(
        (id) =>
          (isFireInsuranceEntryId(id) && !!fireInsuranceItems[id]) ||
          (!isManualCostEntryId(id) && !usedInvoiceIds.has(id)),
      ).length,
    [selectedIds, usedInvoiceIds, fireInsuranceItems],
  );
  const duplicateIds = useMemo(() => findDuplicateIds(currentMonthInvoices), [currentMonthInvoices]);
  const sortedFireInsuranceItems = useMemo(
    () => Object.values(fireInsuranceItems).sort((a, b) => a.issue_date.localeCompare(b.issue_date)),
    [fireInsuranceItems],
  );
  const monthCostCount = currentMonthInvoices.length + sortedFireInsuranceItems.length;
  const costSearchActive = costSearch.trim().length > 0;
  const visibleMonthInvoices = useMemo(
    () =>
      currentMonthInvoices.filter((inv) =>
        matchesCostSearch(
          [
            inv.supplier_name,
            inv.supplier_business_no,
            inv.item_name,
            inv.approval_no,
            inv.issue_date,
            inv.supply_amount,
            inv.vat_amount,
            inv.total_amount,
          ],
          costSearch,
        ),
      ),
    [currentMonthInvoices, costSearch],
  );
  const visibleFireInsuranceItems = useMemo(
    () =>
      sortedFireInsuranceItems.filter((item) =>
        matchesCostSearch(
          [FIRE_INSURANCE_SUPPLIER_NAME, "화재보험료", item.memo, item.issue_date, item.supply_amount, item.vat_amount],
          costSearch,
        ),
      ),
    [sortedFireInsuranceItems, costSearch],
  );
  const visibleCostCount = visibleMonthInvoices.length + visibleFireInsuranceItems.length;
  const visibleDeletableInvoices = useMemo(
    () => visibleMonthInvoices.filter((inv) => !usedInvoiceIds.has(inv.id)),
    [visibleMonthInvoices, usedInvoiceIds],
  );
  const allDeletableSelected =
    visibleCostCount > 0 &&
    visibleDeletableInvoices.every((inv) => selectedIds.has(inv.id)) &&
    visibleFireInsuranceItems.every((item) => selectedIds.has(item.id)) &&
    (visibleDeletableInvoices.length > 0 || visibleFireInsuranceItems.length > 0);
  const combinedMonthStats = useMemo(() => {
    let supply = 0;
    let vat = 0;
    let invoiceTotal = 0;
    let wfTotal = 0;
    for (const inv of visibleMonthInvoices) {
      supply += Number(inv.supply_amount || 0);
      vat += Number(inv.vat_amount || 0);
      invoiceTotal += Number(inv.total_amount || 0);
      wfTotal += Number(invoiceWfAmounts[inv.id] || 0);
    }
    for (const item of visibleFireInsuranceItems) {
      supply += Number(item.supply_amount || 0);
      vat += Number(item.vat_amount || 0);
      invoiceTotal += Number(item.supply_amount || 0) + Number(item.vat_amount || 0);
    }
    return { supply, vat, invoiceTotal, wfTotal, total: invoiceTotal + wfTotal };
  }, [visibleMonthInvoices, visibleFireInsuranceItems, invoiceWfAmounts]);
  const payeeSelectedCount = useMemo(
    () => payeeStepEntries.filter((entry) => lines[entry.id] && isPayeeLineComplete(lines[entry.id])).length,
    [payeeStepEntries, lines],
  );

  /** 공급자 검색어로 걸러진 지급처 선택 대상 */
  const payeeFilteredEntries = useMemo(
    () =>
      payeeStepEntries.filter((entry) =>
        matchesInclusiveSearch(`${entrySupplierName(entry)} ${entrySubLabel(entry, invoices)}`, payeeSearch),
      ),
    [payeeStepEntries, payeeSearch, invoices],
  );

  const payeeListTotals = useMemo(() => {
    let supply = 0;
    let vat = 0;
    let wf = 0;
    let total = 0;
    for (const entry of payeeFilteredEntries) {
      supply += entrySupplyAmount(entry);
      vat += entryVatAmount(entry);
      wf += entryWfAmount(entry, invoiceWfAmounts);
      total += entryPayeeGrandTotal(entry, invoiceWfAmounts);
    }
    return { supply, vat, wf, total };
  }, [payeeFilteredEntries, invoiceWfAmounts]);

  const billingListTotals = useMemo(() => {
    let supply = 0;
    let vat = 0;
    let wf = 0;
    let total = 0;
    for (const entry of payeeStepEntries) {
      supply += entrySupplyAmount(entry);
      vat += entryVatAmount(entry);
      wf += entryWfAmount(entry, invoiceWfAmounts);
      total += entryPayeeGrandTotal(entry, invoiceWfAmounts);
    }
    return { supply, vat, wf, total };
  }, [payeeStepEntries, invoiceWfAmounts]);

  const allPayeeBulkSelected =
    payeeFilteredEntries.length > 0 && payeeFilteredEntries.every((entry) => payeeBulkIds.has(entry.id));

  /** 일괄 입력 대상에 포함된 공급자 이름(중복 제거) */
  const payeeBulkSupplierNames = useMemo(() => {
    const names: string[] = [];
    for (const entry of payeeStepEntries) {
      if (!payeeBulkIds.has(entry.id)) continue;
      const name = entrySupplierName(entry).trim();
      if (name && !names.includes(name)) names.push(name);
    }
    return names;
  }, [payeeStepEntries, payeeBulkIds]);

  function togglePayeeBulk(id: string, checked: boolean) {
    togglePayeeBulkMany([id], checked);
  }

  function togglePayeeBulkMany(ids: string[], checked: boolean) {
    setPayeeBulkIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  /** 검색 결과에 보이는 항목만 전체 선택/해제 */
  function togglePayeeBulkAll(checked: boolean) {
    togglePayeeBulkMany(
      payeeFilteredEntries.map((entry) => entry.id),
      checked,
    );
  }

  function resetBulkPayeeForm() {
    setBulkPayeeKind("supplier");
    setBulkPayeeBank("");
    setBulkPayeeAccount("");
    setBulkPayeeHolder("");
    setBulkOpsAccountId(null);
  }

  function syncInvoicePayeeToWf(next: Record<string, ComposeLine>, invoiceId: string) {
    const wfId = wfEntryIdForInvoice(invoiceId);
    if (Number(invoiceWfAmounts[invoiceId] || 0) <= 0) return;
    const invLine = next[invoiceId];
    const wfLine = next[wfId];
    if (!invLine || !wfLine) return;
    next[wfId] = { ...wfLine, ...payeeFieldsFromLine(invLine) };
  }

  function patchPayeeOnIds(targetIds: string[], patch: Partial<ComposeLine>) {
    if (targetIds.length === 0) return;
    const expandedTargets = new Set(targetIds);
    for (const id of targetIds) {
      if (Number(invoiceWfAmounts[id] || 0) > 0) expandedTargets.add(wfEntryIdForInvoice(id));
    }
    setLines((prev) => {
      const next = { ...prev };
      for (const id of expandedTargets) {
        const entry = sortedSelectedEntries.find((e) => e.id === id);
        const base =
          next[id] ??
          (entry?.kind === "invoice"
            ? buildLine(entry.invoice)
            : entry?.kind === "fire_insurance"
              ? buildLineFromFireInsurance(entry.item)
              : entry?.kind === "wf_cost"
                ? buildLineFromWfCost(entry.item)
                : null);
        if (!base) continue;
        next[id] = { ...base, ...patch };
      }
      return next;
    });
  }

  function applyPayeePatch(
    patch: ReturnType<typeof payeeFieldsFromLine>,
    targetIds: string[],
  ) {
    if (targetIds.length === 0) {
      toast.error("적용할 항목이 없습니다");
      return;
    }
    patchPayeeOnIds(targetIds, patch);
    toast.success(`${targetIds.length}건에 지급처를 적용했습니다`);
  }

  function applyPayeeBulk() {
    if (payeeBulkIds.size === 0) {
      toast.error("일괄 적용할 당월 매입을 선택하세요");
      return;
    }
    const targets = [...payeeBulkIds];
    if (bulkPayeeKind === "ops") {
      if (!bulkOpsAccountId) {
        toast.error("가상계좌를 선택하세요");
        return;
      }
      applyPayeePatch(
        {
          payee_kind: "ops",
          payee_account_id: bulkOpsAccountId,
          payee_bank_name: null,
          payee_account_number: null,
          payee_account_holder: null,
          payment_type: "virtual_account",
        },
        targets,
      );
      finishPayeeBulk();
      return;
    }
    if (!bulkPayeeBank.trim() || !bulkPayeeAccount.trim() || !bulkPayeeHolder.trim()) {
      toast.error("은행, 계좌번호, 예금주를 입력하세요");
      return;
    }
    applyPayeePatch(
      {
        payee_kind: "supplier",
        payee_account_id: null,
        payee_bank_name: bulkPayeeBank.trim(),
        payee_account_number: bulkPayeeAccount.trim(),
        payee_account_holder: bulkPayeeHolder.trim(),
        payment_type: "direct",
      },
      targets,
    );
    finishPayeeBulk();
  }

  /** 적용 후 다음 공급자를 바로 이어서 처리할 수 있도록 선택과 입력값을 비운다 */
  function finishPayeeBulk() {
    setPayeeBulkOpen(false);
    setPayeeBulkIds(new Set());
    resetBulkPayeeForm();
  }

  function toggleInvoice(id: string, checked: boolean) {
    if (usedInvoiceIds.has(id)) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** 검색 중이면 보이는 항목만 선택에 더한다 */
  function selectAllDeletable() {
    setSelectedIds(
      (prev) =>
        new Set([
          ...(costSearchActive ? prev : []),
          ...visibleDeletableInvoices.map((inv) => inv.id),
          ...visibleFireInsuranceItems.map((item) => item.id),
        ]),
    );
  }

  function clearInvoiceSelection() {
    setSelectedIds(new Set());
  }

  function toggleSelectAll(checked: boolean) {
    if (checked) selectAllDeletable();
    else if (costSearchActive) {
      const visible = new Set([
        ...visibleMonthInvoices.map((inv) => inv.id),
        ...visibleFireInsuranceItems.map((item) => item.id),
      ]);
      setSelectedIds((prev) => new Set([...prev].filter((id) => !visible.has(id))));
    } else clearInvoiceSelection();
  }

  /** 선택이 바뀌면 작성일자 입력칸은 비워 둔다. 표의 날짜를 눌러 수정한다. */
  function syncSalesInputsToSelection(ids: Set<string>) {
    setEditingSalesSplit((cur) => (cur && ids.has(cur.entryId) ? cur : null));
    const targets = [...ids];
    const billed = targets.filter((id) => lineSalesParts(lines[id]).length > 0);
    setSalesBillingPartial(
      billed.length > 0 && billed.every((id) => !!lines[id]?.sales_partial || splitHasPartial(lineSalesParts(lines[id]))),
    );
  }

  function toggleSalesBilling(id: string, checked: boolean) {
    const next = new Set(salesBillingIds);
    if (checked) next.add(id);
    else next.delete(id);
    setSalesBillingIds(next);
    syncSalesInputsToSelection(next);
  }

  function toggleSalesBillingAll(checked: boolean) {
    const next = checked ? new Set(payeeStepEntries.map((entry) => entry.id)) : new Set<string>();
    setSalesBillingIds(next);
    syncSalesInputsToSelection(next);
  }

  function syncInvoiceSalesToWf(
    next: Record<string, ComposeLine>,
    invoiceId: string,
    issueDate: string,
    entries: SelectedEntry[],
    wfSalesAmount?: number,
  ) {
    const wfId = wfEntryIdForInvoice(invoiceId);
    const wfCost = Number(invoiceWfAmounts[invoiceId] || 0);
    if (wfCost <= 0) return;
    const wfEntry = entries.find((e) => e.id === wfId);
    const wfBase =
      next[wfId] ?? (wfEntry?.kind === "wf_cost" ? buildLineFromWfCost(wfEntry.item) : null);
    if (!wfBase) return;
    next[wfId] = { ...wfBase, sales_issue_date: issueDate, sales_amount: wfSalesAmount ?? wfCost };
  }

  function selectAllConfirmTargets(checked: boolean) {
    if (checked) {
      setSalesBillingIds(new Set(payeeStepEntries.map((entry) => entry.id)));
      setSelectedUnbilledIds(new Set(unbilledInvoices.map((inv) => inv.id)));
      return;
    }
    setSalesBillingIds(new Set());
    setSelectedUnbilledIds(new Set());
  }

  async function applySalesBillingDate(options?: {
    scheduled?: boolean;
    date?: string;
    amount?: string;
    quiet?: boolean;
  }) {
    const requestedScheduled = options?.scheduled ?? salesBillingScheduled;
    const requestedDate = options?.date ?? salesBillingDate;
    const futureMonth = !requestedScheduled && isFutureMonthSalesDate(requestedDate);
    const scheduled = requestedScheduled || futureMonth;
    const dateValue = futureMonth ? "" : requestedDate;
    const amountText = options?.amount ?? salesBillingAmount;
    if (futureMonth) {
      setSalesBillingScheduled(true);
      setSalesBillingDate("");
      setSalesBillingDateText("");
      setSalesBillingAmount("");
      if (!options?.quiet) {
        toast.info("당월 이후 달은 매출 세금계산서 작성일자로 넣을 수 없어 발행예정으로 넣었습니다");
      }
    }
    const currentTargets = [...salesBillingIds];
    const unbilledTargets = unbilledInvoices.filter((inv) => selectedUnbilledIds.has(inv.id));
    const scheduledTargets = scheduledUnbilledRows.filter((row) => selectedScheduledIds.has(row.id));
    if (currentTargets.length === 0 && unbilledTargets.length === 0 && scheduledTargets.length === 0) {
      if (!options?.quiet) toast.error("청구할 항목을 선택하세요");
      return;
    }
    const issueDate = scheduled ? SALES_INVOICE_ISSUE_SCHEDULED : dateValue;
    if (!scheduled && !dateValue) {
      if (!options?.quiet) toast.error("매출 세금계산서 작성일자를 선택하거나 발행예정을 선택하세요");
      return;
    }
    const amount = amountText.trim() === "" ? null : Number(amountText.replace(/,/g, ""));
    if (!scheduled && (amount == null || Number.isNaN(amount) || amount <= 0)) {
      if (!options?.quiet) toast.error("계산서 합계금액을 입력하세요");
      return;
    }
    const combinedCount = currentTargets.length + unbilledTargets.length + scheduledTargets.length;
    const orderedCurrentIds = payeeOrderedEntries
      .map((entry) => entry.id)
      .filter((id) => currentTargets.includes(id));
    const amountHolderId = scheduled
      ? ""
      : (orderedCurrentIds[0] ?? unbilledTargets[0]?.id ?? scheduledTargets[0]?.id ?? "");
    const amountFor = (id: string) => (scheduled || id !== amountHolderId ? null : amount);

    if (currentTargets.length > 1) {
      const groupId = `sales:${Date.now()}:${currentTargets.join(",")}`;
      setSalesBillingGroups((prev) => {
        const next = { ...prev };
        for (const id of currentTargets) next[id] = groupId;
        return next;
      });
    } else if (currentTargets.length === 1) {
      setSalesBillingGroups((prev) => {
        const next = { ...prev };
        delete next[currentTargets[0]];
        return next;
      });
    }
    if (currentTargets.length > 0) {
      setLines((prev) => {
        const next = { ...prev };
        for (const id of currentTargets) {
          const entry = sortedSelectedEntries.find((e) => e.id === id);
          const base =
            next[id] ??
            (entry?.kind === "invoice"
              ? buildLine(entry.invoice)
              : entry?.kind === "fire_insurance"
                ? buildLineFromFireInsurance(entry.item)
                : entry?.kind === "wf_cost"
                  ? buildLineFromWfCost(entry.item)
                  : null);
          if (!base || !entry) continue;
          const salesAmount = amountFor(id);
          const updated = withSalesParts(
            { ...base, sales_partial: salesBillingPartial },
            [{ issue_date: issueDate, amount: salesAmount }],
          );
          next[id] = updated;
          if (entry.kind === "invoice" && Number(invoiceWfAmounts[id] || 0) > 0) {
            // W/F 행도 같은 청구일을 받지만 청구금액은 매입 행에만 둔다 (두 번 합산되지 않게)
            syncInvoiceSalesToWf(next, id, issueDate, sortedSelectedEntries, 0);
          }
        }
        return next;
      });
    }

    if (unbilledTargets.length > 0) {
      const plannedMonth = /^\d{4}-\d{2}-\d{2}$/.test(issueDate) ? issueDate.slice(0, 7) : null;
      const nextDates = { ...unbilledSalesDates };
      const nextAmounts = { ...plannedSalesAmounts };
      const nextMonths = { ...plannedBillingMonths };
      for (const inv of unbilledTargets) {
        const salesAmount = amountFor(inv.id);
        nextDates[inv.id] = issueDate;
        nextAmounts[inv.id] = salesAmount != null ? String(salesAmount) : "";
        if (plannedMonth) nextMonths[inv.id] = plannedMonth;
      }
      setUnbilledSalesDates(nextDates);
      setPlannedSalesAmounts(nextAmounts);
      if (plannedMonth) setPlannedBillingMonths(nextMonths);
      if (!plannedFieldsColumnMissing) {
        const results = await Promise.all(
          unbilledTargets.map((inv) =>
            supabase
              .from("purchase_invoices")
              .update({
                planned_sales_amount: scheduled ? null : Number(nextAmounts[inv.id] || 0),
                ...(plannedMonth ? { planned_billing_month: plannedMonth } : {}),
              } as never)
              .eq("id", inv.id),
          ),
        );
        const failed = results.find((row) => row.error);
        if (failed?.error && isMissingPlannedBillingFieldsColumn(failed.error)) {
          setPlannedFieldsColumnMissing(true);
        } else if (failed?.error) {
          toast.error(errorToMessage(failed.error));
        } else {
          qc.invalidateQueries({ queryKey: ["purchase_invoices"] });
        }
      }
    }

    if (scheduledTargets.length > 0) {
      const nextDates = { ...scheduledSalesDates };
      const nextAmounts = { ...scheduledSalesAmounts };
      for (const row of scheduledTargets) {
        const salesAmount = amountFor(row.id);
        nextDates[row.id] = issueDate;
        nextAmounts[row.id] = salesAmount != null ? String(salesAmount) : "";
      }
      setScheduledSalesDates(nextDates);
      setScheduledSalesAmounts(nextAmounts);
      const results = await Promise.all(
        scheduledTargets.map((row) =>
          supabase
            .from("billing_items")
            .update(
              scheduledSalesUpdate(row, issueDate, scheduled ? null : Number(nextAmounts[row.id] || 0) || null) as never,
            )
            .eq("id", row.id),
        ),
      );
      const failed = results.find((row) => row.error);
      if (failed?.error) {
        toast.error(errorToMessage(failed.error));
      } else {
        qc.invalidateQueries({ queryKey: ["dashboard", "my-unbilled"] });
        qc.invalidateQueries({ queryKey: ["billings"] });
      }
    }

    if (!options?.quiet) {
      const extraNotes = [
        unbilledTargets.length > 0 ? `당월 외 ${unbilledTargets.length}건` : "",
        scheduledTargets.length > 0 ? `발행예정 ${scheduledTargets.length}건` : "",
      ].filter(Boolean);
      const extraNote = extraNotes.length > 0 ? ` · ${extraNotes.join(" · ")}` : "";
      toast.success(
        scheduled
          ? `${combinedCount}건을 발행예정으로 반영했습니다. 계산서 합계금액은 실제 청구일자를 넣을 때 기재합니다${extraNote}`
          : `${combinedCount}건에 매출 세금계산서 작성일자·계산서 합계금액을 적용했습니다${extraNote}`,
      );
    }
  }

  useEffect(() => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(salesBillingDate)) setSalesBillingDateText(salesBillingDate);
  }, [salesBillingDate]);

  function commitSalesBillingDate(text: string) {
    setSalesBillingDateText(text);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return;
    if (text === salesBillingDate) return;
    setSalesBillingDate(text);
  }

  function parseDraftSalesPart(row: { date: string; scheduled: boolean; amount: string }): SalesSplit | { error: string } {
    if (row.scheduled) return { issue_date: SALES_INVOICE_ISSUE_SCHEDULED, amount: null };
    const date = isoDateFinal(row.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return { error: "작성일자를 입력하거나 발행예정을 선택하세요" };
    }
    if (isFutureMonthSalesDate(date)) {
      return { issue_date: SALES_INVOICE_ISSUE_SCHEDULED, amount: null };
    }
    const amount = Number(row.amount.replace(/,/g, ""));
    if (!amount || Number.isNaN(amount) || amount <= 0) {
      return { error: `${date} 발행금액을 입력하세요` };
    }
    return { issue_date: date, amount };
  }

  function clearSalesBillingBar() {
    setSalesBillingDate("");
    setSalesBillingDateText("");
    setSalesBillingAmount("");
    setSalesBillingScheduled(false);
    setEditingSalesSplit(null);
  }

  function salesMemberIds(entryId: string) {
    const groupId = salesBillingGroups[entryId];
    if (!groupId) return [entryId];
    const ids = payeeStepEntries.filter((entry) => salesBillingGroups[entry.id] === groupId).map((entry) => entry.id);
    return ids.length > 0 ? ids : [entryId];
  }

  function orderedSalesTargetIds(targetIds: string[]) {
    const ordered = payeeOrderedEntries.map((entry) => entry.id).filter((id) => targetIds.includes(id));
    return ordered.length > 0 ? ordered : targetIds;
  }

  function composeLineForEntry(entryId: string, lineMap: Record<string, ComposeLine>) {
    if (lineMap[entryId]) return lineMap[entryId];
    const entry = sortedSelectedEntries.find((e) => e.id === entryId);
    if (!entry) return null;
    if (entry.kind === "invoice") return buildLine(entry.invoice);
    if (entry.kind === "fire_insurance") return buildLineFromFireInsurance(entry.item);
    return buildLineFromWfCost(entry.item);
  }

  function applySalesPartsToIds(
    targetIds: string[],
    partsFor: (id: string, current: SalesSplit[]) => SalesSplit[],
    groupMode: "keep" | "ungroup" | "regroup",
    partial?: boolean,
  ) {
    const ids = orderedSalesTargetIds(targetIds);
    if (ids.length === 0) return;
    if (groupMode === "ungroup") {
      setSalesBillingGroups((prev) => {
        if (!ids.some((id) => prev[id])) return prev;
        const next = { ...prev };
        for (const id of ids) delete next[id];
        return next;
      });
    } else if (groupMode === "regroup" && ids.length > 1) {
      const groupId = `sales:${Date.now()}:${ids.join(",")}`;
      setSalesBillingGroups((prev) => {
        const next = { ...prev };
        for (const id of ids) next[id] = groupId;
        return next;
      });
    }
    setLines((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        const entry = sortedSelectedEntries.find((e) => e.id === id);
        const base = composeLineForEntry(id, next);
        if (!base || !entry) continue;
        const updated = withSalesParts(
          { ...base, sales_partial: partial ?? !!base.sales_partial },
          partsFor(id, lineSalesParts(next[id] ?? base)),
        );
        next[id] = updated;
        if (entry.kind === "invoice" && Number(invoiceWfAmounts[id] || 0) > 0 && updated.sales_issue_date) {
          syncInvoiceSalesToWf(next, id, updated.sales_issue_date, sortedSelectedEntries, 0);
        }
      }
      return next;
    });
  }

  function startEditSalesSplit(entryId: string, index: number) {
    if (editingSalesSplit?.entryId === entryId && editingSalesSplit.index === index) {
      clearSalesBillingBar();
      return;
    }
    const memberIds = salesMemberIds(entryId);
    const split =
      representativeSalesParts(memberIds, (id) => lineSalesParts(lines[id]))[index] ??
      lineSalesParts(lines[entryId])[index];
    if (!split) return;
    const scheduled = isSalesIssueScheduled(split.issue_date);
    setEditingSalesSplit({ entryId, index });
    setSalesBillingIds(new Set([entryId]));
    setSalesBillingScheduled(scheduled);
    setSalesBillingDate(scheduled ? "" : split.issue_date);
    setSalesBillingDateText(scheduled ? "" : split.issue_date);
    setSalesBillingAmount(split.amount != null && split.amount > 0 ? String(split.amount) : "");
    setSalesBillingPartial(!!lines[entryId]?.sales_partial || splitHasPartial(lineSalesParts(lines[entryId])));
  }

  function deleteSalesSplit(entryId: string, index: number) {
    const ids = salesMemberIds(entryId);
    applySalesPartsToIds(
      ids,
      (_id, current) => current.filter((_, i) => i !== index),
      ids.length > 1 ? "keep" : "ungroup",
    );
    if (editingSalesSplit && ids.includes(editingSalesSplit.entryId)) {
      clearSalesBillingBar();
    }
    const remaining = lineSalesParts(lines[entryId]).length - 1;
    toast.success(remaining <= 0 ? "매출 세금계산서를 지웠습니다" : "매출 세금계산서 한 장을 지웠습니다");
  }

  /** "반영" 버튼: 체크한 건에 입력한 청구일자·청구금액을 적용 */
  async function handleApplySalesBilling() {
    if (
      !editingSalesSplit &&
      salesBillingIds.size === 0 &&
      selectedUnbilledIds.size === 0 &&
      selectedScheduledIds.size === 0
    ) {
      toast.error("매출 세금계산서 작성일자를 반영할 건을 먼저 체크하세요");
      return;
    }
    const parsed = parseDraftSalesPart({
      date: salesBillingDateText || salesBillingDate,
      scheduled: salesBillingScheduled,
      amount: salesBillingAmount,
    });
    if ("error" in parsed) {
      toast.error(parsed.error);
      return;
    }
    if (!salesBillingScheduled && isFutureMonthSalesDate(isoDateFinal(salesBillingDateText || salesBillingDate))) {
      toast.info("당월 이후 달은 매출 세금계산서 작성일자로 넣을 수 없어 발행예정으로 넣었습니다");
    }

    if (editingSalesSplit) {
      const ids = salesMemberIds(editingSalesSplit.entryId);
      const holderId = orderedSalesTargetIds(ids)[0] ?? editingSalesSplit.entryId;
      applySalesPartsToIds(
        ids,
        (id, current) => {
          const next = [...current];
          if (!next[editingSalesSplit.index]) return current;
          next[editingSalesSplit.index] = {
            issue_date: parsed.issue_date,
            amount: id === holderId ? parsed.amount : null,
          };
          return next;
        },
        ids.length > 1 ? "keep" : "ungroup",
        salesBillingPartial,
      );
      clearSalesBillingBar();
      toast.success("매출 세금계산서를 수정했습니다");
      return;
    }

    const currentTargets = [...salesBillingIds];
    const withExisting = currentTargets.filter((id) => lineSalesParts(lines[id]).length > 0);
    if (withExisting.length > 0) {
      const ids = orderedSalesTargetIds(currentTargets);
      const holderId = ids[0];
      applySalesPartsToIds(
        ids,
        (id, current) => [
          ...current,
          { issue_date: parsed.issue_date, amount: id === holderId ? parsed.amount : null },
        ],
        ids.length > 1 ? "regroup" : "ungroup",
        salesBillingPartial,
      );
      clearSalesBillingBar();
      toast.success(
        ids.length > 1
          ? `${ids.length}건에 매출 세금계산서를 추가했습니다`
          : "매출 세금계산서를 추가했습니다",
      );
      return;
    }

    const dateValue = salesBillingScheduled ? "" : parsed.issue_date === SALES_INVOICE_ISSUE_SCHEDULED ? "" : parsed.issue_date;
    if (!salesBillingScheduled && parsed.issue_date !== SALES_INVOICE_ISSUE_SCHEDULED) {
      setSalesBillingDateText(parsed.issue_date);
      setSalesBillingDate(parsed.issue_date);
    }
    await applySalesBillingDate({
      date: dateValue,
      scheduled: parsed.issue_date === SALES_INVOICE_ISSUE_SCHEDULED,
      amount: parsed.amount != null ? String(parsed.amount) : "",
    });
    clearSalesBillingBar();
  }

  function buildLine(inv: Invoice, supplierId: string | null = null): ComposeLine {
    return {
      purchase_invoice_id: inv.id,
      supplier_id: supplierId,
      payee_kind: "supplier",
      category: "transport",
      description: inv.item_name ?? "",
      supply_amount: inv.supply_amount,
      vat_amount: inv.vat_amount,
      payee_account_id: null,
      payee_bank_name: null,
      payee_account_number: null,
      payee_account_holder: null,
      payment_type: "direct",
      sales_issue_date: null,
      sales_amount: null,
    };
  }

  function buildLineFromFireInsurance(item: FireInsuranceItem): ComposeLine {
    return {
      purchase_invoice_id: item.id,
      supplier_id: null,
      payee_kind: "supplier",
      category: "other",
      description: fireInsuranceDescription(item.memo, item.issue_date),
      supply_amount: item.supply_amount,
      vat_amount: item.vat_amount,
      payee_account_id: null,
      payee_bank_name: null,
      payee_account_number: null,
      payee_account_holder: null,
      payment_type: "direct",
      sales_issue_date: null,
      sales_amount: null,
    };
  }

  function buildLineFromWfCost(item: WfCostItem): ComposeLine {
    return {
      purchase_invoice_id: item.id,
      supplier_id: null,
      payee_kind: "supplier",
      category: "other",
      description: "W/F비용",
      supply_amount: item.supply_amount,
      vat_amount: 0,
      payee_account_id: null,
      payee_bank_name: null,
      payee_account_number: null,
      payee_account_holder: null,
      payment_type: "direct",
      sales_issue_date: null,
      sales_amount: null,
    };
  }

  async function syncLinesForPayeeStep() {
    const next: Record<string, ComposeLine> = {};
    for (const entry of sortedSelectedEntries) {
      if (lines[entry.id]) {
        next[entry.id] = lines[entry.id];
        continue;
      }
      if (entry.kind === "invoice") {
        const matched = await findCompanyForInvoice(entry.invoice);
        const line = buildLine(entry.invoice, matched?.id ?? null);
        if (selectedUnbilledIds.has(entry.id)) {
          const salesDate = unbilledSalesDates[entry.id] ?? "";
          const salesRaw = plannedSalesAmounts[entry.id] ?? "";
          const salesAmount = Number(salesRaw.replace(/,/g, ""));
          if (salesDate) line.sales_issue_date = salesDate;
          if (salesAmount > 0) line.sales_amount = salesAmount;
        }
        next[entry.id] = line;
      } else if (entry.kind === "fire_insurance") {
        next[entry.id] = buildLineFromFireInsurance(entry.item);
      } else {
        let supplierId: string | null = null;
        if (entry.item.linked_invoice_id) {
          const linked = invoices.find((inv) => inv.id === entry.item.linked_invoice_id);
          if (linked) {
            const matched = await findCompanyForInvoice(linked);
            supplierId = matched?.id ?? null;
          }
        }
        next[entry.id] = { ...buildLineFromWfCost(entry.item), supplier_id: supplierId };
      }
    }
    for (const entry of payeeStepEntries) {
      if (entry.kind === "invoice") syncInvoicePayeeToWf(next, entry.id);
    }
    for (const inv of unbilledInvoices) {
      next[inv.id] = lines[inv.id] ?? buildLine(inv);
    }
    setLines(next);
  }

  function rejectOutOfBillingMonthSelection() {
    if (selectedOutOfMonthInvoices.length === 0) return false;
    toast.error(
      `대상 월(${formatYearMonth(billingMonth)})과 작성일이 다른 매입계산서는 이 청구서에 포함할 수 없습니다. 당월 외 매입에서만 확인하세요.`,
    );
    return true;
  }

  function nextBillableCostIds() {
    const selectedCost = [...selectedIds].filter(
      (id) =>
        isFireInsuranceEntryId(id) ||
        currentMonthInvoices.some((inv) => inv.id === id && !usedInvoiceIds.has(inv.id)),
    );
    if (selectedCost.length > 0) return selectedCost;
    return [
      ...currentMonthInvoices.filter((inv) => !usedInvoiceIds.has(inv.id)).map((inv) => inv.id),
      ...sortedFireInsuranceItems.map((item) => item.id),
    ];
  }

  function ensureBillableSelection() {
    const nextCostIds = nextBillableCostIds();
    setSelectedIds(new Set(nextCostIds));
    return nextCostIds.length > 0;
  }

  function missingWfSupportingInvoices(invoiceIds: string[]) {
    return invoiceIds
      .map((id) => invoices.find((inv) => inv.id === id))
      .filter((inv): inv is Invoice => !!inv)
      .filter(
        (inv) =>
          wfSupportingFileRequired(invoiceWfAmounts[inv.id]) &&
          !hasWfSupportingFile(inv.wf_file_url, stashedWfFileNames[inv.id]),
      );
  }

  function rejectMissingWfSupportingFiles(invoiceIds: string[]) {
    const missing = missingWfSupportingInvoices(invoiceIds);
    if (missing.length === 0) return false;
    toast.error("대납비용이 3만원을 넘는 건은 인보이스 또는 운임내역서를 첨부하세요", {
      description: missing
        .map((inv) => `${inv.supplier_name} ${formatKRW(invoiceWfAmounts[inv.id])}`)
        .join(" · "),
    });
    return true;
  }

  async function attachWfSupportingFile(invoiceId: string, file: File) {
    if (!authUser?.id) return;
    try {
      await stashWfSupportingFile(authUser.id, invoiceId, file);
      await qc.invalidateQueries({ queryKey: ["pending_wf_files"] });
      toast.success("인보이스/운임내역서를 첨부했습니다");
    } catch (e) {
      toast.error("첨부하지 못했습니다", { description: errorToMessage(e) });
    }
  }

  function changeStep(v: string) {
    if (v !== "1" && !shipperId && v !== "3") {
      toast.error("화주를 먼저 선택하세요");
      return;
    }
    if (v === "3" && !canGoToPayeeStep && canOpenConfirmStep) {
      setStep("3");
      return;
    }
    if ((v === "2" || v === "3") && !canGoToPayeeStep) {
      toast.error(!shipperId ? "화주를 선택하세요" : "청구할 매입 건이 없습니다");
      return;
    }
    if (v === "2" || v === "3") ensureBillableSelection();
    if ((v === "2" || v === "3") && rejectOutOfBillingMonthSelection()) return;
    if (
      (v === "2" || v === "3") &&
      rejectMissingWfSupportingFiles(nextBillableCostIds().filter((id) => !isFireInsuranceEntryId(id)))
    ) {
      return;
    }
    if (v === "3" && !canGoToConfirmStep) {
      if (canOpenConfirmStep) {
        setStep("3");
        return;
      }
      toast.error("모든 항목에 지급처를 선택하세요");
      return;
    }
    if (v === "2" || v === "3") syncLinesForPayeeStep();
    if (v === "3") {
      const supplierPayees = payeeStepEntries
        .map((entry) => {
          const line = lines[entry.id];
          if (!line || line.payee_kind === "ops" || !isPayeeLineComplete(line)) return null;
          return {
            payee_name: entrySupplierName(entry),
            bank_name: line.payee_bank_name ?? "",
            account_number: line.payee_account_number ?? "",
            account_holder: line.payee_account_holder ?? "",
            payment_type: "direct",
          };
        })
        .filter((item): item is RecentPayee => !!item);
      if (supplierPayees.length > 0) {
        setRecentPayees(rememberSupplierPayees(authUser?.id, supplierPayees));
      }
    }
    setStep(v);
  }

  function goNext() {
    if (step === "1") {
      if (canSkipToConfirm) {
        setStep("3");
        return;
      }
      if (!shipperId) return toast.error("화주를 선택하세요");
      if (!hasBillableItems) return toast.error("청구할 매입 건이 없습니다");
      if (!ensureBillableSelection()) return toast.error("청구할 매입 건이 없습니다");
      if (rejectOutOfBillingMonthSelection()) return;
      if (rejectMissingWfSupportingFiles(nextBillableCostIds().filter((id) => !isFireInsuranceEntryId(id)))) return;
      setStep("2");
      return;
    }
    if (step === "2") {
      if (!canGoToConfirmStep) return toast.error("모든 항목에 지급처를 선택하세요");
      const supplierPayees = payeeStepEntries
        .map((entry) => {
          const line = lines[entry.id];
          if (!line || line.payee_kind === "ops" || !isPayeeLineComplete(line)) return null;
          return {
            payee_name: entrySupplierName(entry),
            bank_name: line.payee_bank_name ?? "",
            account_number: line.payee_account_number ?? "",
            account_holder: line.payee_account_holder ?? "",
            payment_type: "direct",
          };
        })
        .filter((item): item is RecentPayee => !!item);
      if (supplierPayees.length > 0) {
        setRecentPayees(rememberSupplierPayees(authUser?.id, supplierPayees));
      }
      setStep("3");
    }
  }

  function goPrev() {
    if (step === "2") setStep("1");
    else if (step === "3") setStep(canGoToPayeeStep ? "2" : "1");
  }

  useEffect(() => {
    if (step !== "2" && step !== "3") return;
    void syncLinesForPayeeStep();
  }, [step, selectedIds, selectedUnbilledIds]);

  function updateLine(entryId: string, patch: Partial<ComposeLine>) {
    setLines((prev) => {
      const entry = sortedSelectedEntries.find((e) => e.id === entryId);
      const unbilled = unbilledInvoices.find((inv) => inv.id === entryId);
      const base =
        prev[entryId] ??
        (entry?.kind === "invoice"
          ? buildLine(entry.invoice)
          : entry?.kind === "fire_insurance"
            ? buildLineFromFireInsurance(entry.item)
            : entry?.kind === "wf_cost"
              ? buildLineFromWfCost(entry.item)
              : unbilled
                ? buildLine(unbilled)
                : null);
      if (!base) return prev;
      const next = { ...prev, [entryId]: { ...base, ...patch } };
      if (!isFireInsuranceEntryId(entryId) && !isWfCostEntryId(entryId) && Number(invoiceWfAmounts[entryId] || 0) > 0) {
        syncInvoicePayeeToWf(next, entryId);
      }
      return next;
    });
  }

  function registerFireInsuranceFromOcr(items: OcrInvoiceItem[]) {
    const created: FireInsuranceItem[] = items.map((inv) => {
      const vat = Number(inv.vat_amount ?? 0);
      const total = Number(inv.total_amount ?? 0);
      const supplyRaw = Number(inv.supply_amount ?? 0);
      const supply = Number.isFinite(supplyRaw) && supplyRaw !== 0 ? supplyRaw : total - vat;
      return {
        id: newFireInsuranceId(),
        insurer_name: FIRE_INSURANCE_SUPPLIER_NAME,
        issue_date: inv.issue_date.trim() || today,
        supply_amount: supply,
        vat_amount: Number.isFinite(vat) ? vat : 0,
        memo: [inv.item_name?.trim(), inv.approval_no?.trim()].filter(Boolean).join(" · "),
      };
    });
    setFireInsuranceItems((prev) => {
      const next = { ...prev };
      for (const item of created) next[item.id] = item;
      return next;
    });
    setSelectedIds((prev) => new Set([...prev, ...created.map((item) => item.id)]));
    return created.length;
  }

  function registerErrorMessage(err: unknown) {
    const msg = errorToMessage(err);
    if (isMissingApprovalNoColumn(err) || msg.includes("approval_no")) {
      return `승인번호 컬럼이 DB에 없습니다. ${approvalNoSetupHint()}`;
    }
    return msg || "알 수 없는 오류가 발생했습니다.";
  }

  async function recognizeOcrInvoices(
    file: File,
    mimeType: string,
    onChunk?: (done: number, total: number) => void,
  ): Promise<{ invoices: OcrInvoiceItem[]; quotaExceeded: boolean; error?: string }> {
    if (mimeType !== "application/pdf") {
      onChunk?.(0, 1);
      const res = await callOcr({
        data: { fileName: file.name, mimeType, base64: await fileToBase64(file) },
      });
      if (!res.ok) {
        return { invoices: [], quotaExceeded: Boolean(res.quotaExceeded), error: res.error };
      }
      return { invoices: res.data.invoices, quotaExceeded: false };
    }

    const doc = await openPdfForOcr(file);
    const invoices: OcrInvoiceItem[] = [];
    let lastError: string | undefined;
    try {
      const total = Math.max(1, Math.ceil(doc.pageCount / OCR_PAGES_PER_REQUEST));
      for (let chunk = 0; chunk < total; chunk++) {
        onChunk?.(chunk, total);
        const start = chunk * OCR_PAGES_PER_REQUEST + 1;
        const end = Math.min(doc.pageCount, start + OCR_PAGES_PER_REQUEST - 1);
        const texts: string[] = [];
        const images: { base64: string; mime: "image/jpeg" | "image/png" }[] = [];
        for (let page = start; page <= end; page++) {
          try {
            const text = await doc.pageText(page);
            if (text) texts.push(text);
          } catch (err) {
            console.warn("[OCR] PDF 글자 추출 실패", err);
          }
          if (!doc.skipRaster) {
            try {
              const image = await doc.renderPage(page);
              if (image) images.push(image);
            } catch (err) {
              console.warn("[OCR] PDF 이미지 변환 실패", err);
            }
          }
        }
        const extractedText = texts.join("\n").trim() || undefined;
        const pages = images.length > 0 ? images.map((image) => image.base64) : undefined;
        const pageMime = images[0]?.mime;
        let base64 = "";
        const needPdf = !pages || doc.isScan || doc.skipRaster;
        if (needPdf) {
          try {
            base64 = await doc.pagePdfBase64(start, end);
          } catch (err) {
            console.warn("[OCR] PDF 쪽 분리 실패", err);
            if ((doc.skipRaster || doc.isScan) && start === 1 && end === doc.pageCount) base64 = doc.nativeBase64;
          }
        }
        const chunkName = doc.pageCount > 1 ? `${file.name} (${start}-${end}/${doc.pageCount})` : file.name;
        const scanned = doc.isScan || (!extractedText && !pages);
        let res = await callOcr({
          data: {
            fileName: chunkName,
            mimeType: pages ? (pageMime ?? "image/jpeg") : mimeType,
            base64,
            pages,
            pageMime,
            scanned,
            extractedText,
          },
        });
        // 스캔본은 이미지 변환이 빈 장이 될 수 있어, 원본 PDF로 한 번 더 읽는다
        if ((pages || scanned) && (!res.ok || res.data.invoices.length === 0) && !res.quotaExceeded) {
          try {
            const pdfBase64 = base64 || (await doc.pagePdfBase64(start, end)) || doc.nativeBase64;
            if (pdfBase64) {
              const retry = await callOcr({
                data: {
                  fileName: chunkName,
                  mimeType: "application/pdf",
                  base64: pdfBase64,
                  scanned: true,
                  extractedText,
                },
              });
              if (retry.ok && retry.data.invoices.length > 0) res = retry;
              else if (!res.ok && !retry.ok) res = retry;
            }
          } catch (err) {
            console.warn("[OCR] PDF 원본 재시도 실패", err);
          }
        }
        if (!res.ok) {
          if (res.quotaExceeded) {
            return { invoices, quotaExceeded: true, error: res.error };
          }
          lastError = res.error;
          continue;
        }
        invoices.push(...res.data.invoices);
      }
    } finally {
      await doc.destroy();
    }
    if (invoices.length === 0) {
      return {
        invoices: [],
        quotaExceeded: false,
        error: lastError || "여러 쪽을 읽었지만 계산서를 찾지 못했습니다. 파일을 확인해 주세요.",
      };
    }
    return { invoices: dedupeOcrInvoices(invoices), quotaExceeded: false };
  }

  async function processOcrFile(
    file: File,
    quiet: boolean,
    stats: OcrBatchContext,
    onChunk?: (done: number, total: number) => void,
  ): Promise<OcrFileResult> {
    const mimeType = resolveOcrMimeType(file) ?? "application/pdf";
    const recognized = await recognizeOcrInvoices(file, mimeType, onChunk);
    if (recognized.error && recognized.invoices.length === 0) {
      const quotaExceeded = recognized.quotaExceeded;
      const message = quotaExceeded
        ? "AI 요청 한도에 도달했습니다. 잠시 후 다시 시도해주세요."
        : recognized.error;
      return { status: "failed", message, quotaExceeded };
    }
    if (recognized.quotaExceeded && recognized.invoices.length === 0) {
      return {
        status: "failed",
        message: "AI 요청 한도에 도달했습니다. 잠시 후 다시 시도해주세요.",
        quotaExceeded: true,
      };
    }
    // 사업자등록번호는 읽었는데 상호만 못 읽은 경우 번호로 상호를 채운다
    const dated = recognized.invoices.map((inv) => ({
      ...inv,
      issue_date: normalizeOcrIssueDate(inv.issue_date) || inv.issue_date.trim(),
    }));
    const filled = await fillMissingPartyNames(dated);
    const ocrInvoices = filled.filter((inv) => !isSparseOcrInvoice(inv));
    const requiredIssues = collectOcrRequiredFieldIssues(ocrInvoices);
    const issueIndexes = new Set(requiredIssues.map((issue) => issue.index));
    const passing = ocrInvoices.filter((_, index) => !issueIndexes.has(index));

    const { taxInvoices, fireInvoices, skippedZeroFire } = splitOcrDocuments(passing);
    stats.zeroFireSkipped += skippedZeroFire;
    // 승인번호(발급번호)가 이미 목록에 있거나 앞서 읽은 파일과 같으면 경고 대상으로 모은다(등록은 막지 않음)
    for (const inv of taxInvoices) {
      const key = normalizeApprovalNo(inv.approval_no);
      if (!key) continue;
      const firstSeen = stats.approvalIndex.get(key);
      if (firstSeen) {
        stats.duplicates.push({
          fileLabel: ocrFileLabel(file),
          supplierName: inv.supplier_name.trim() || "미확인",
          issueDate: inv.issue_date.trim(),
          approvalNo: inv.approval_no.trim(),
          firstSeen,
        });
      } else {
        stats.approvalIndex.set(key, ocrFileLabel(file));
      }
    }
    const fireCount = fireInvoices.length > 0 ? registerFireInsuranceFromOcr(fireInvoices) : 0;
    if (taxInvoices.length === 0) {
      if (requiredIssues.length > 0) {
        return { status: "required", issues: requiredIssues, added: 0, fireCount, quotaExceeded: recognized.quotaExceeded };
      }
      if (fireCount > 0) {
        return { status: "fire_only", fireCount, issues: requiredIssues, quotaExceeded: recognized.quotaExceeded };
      }
      if (recognized.quotaExceeded) {
        return {
          status: "failed",
          message: "AI 요청 한도에 도달했습니다. 잠시 후 다시 시도해주세요.",
          quotaExceeded: true,
        };
      }
      return skippedZeroFire > 0 ? { status: "zero_fire_only", skipped: skippedZeroFire } : { status: "empty" };
    }
    const rows = taxInvoices.map((inv) =>
      normalizeInvoiceInput(
        {
          ...inv,
          supply_amount: inv.supply_amount ?? undefined,
          vat_amount: inv.vat_amount ?? undefined,
          total_amount: inv.total_amount ?? undefined,
        },
        today,
      ),
    );
    const warnings = collectOcrSupplierWarnings(taxInvoices);
    const parts = [
      `${taxInvoices.length}건 계산서`,
      fireCount > 0 ? `화재보험료 ${fireCount}건` : "",
    ].filter(Boolean);
    const successMessage = `${parts.join(" · ")}을 인식해 목록에 추가했습니다`;
    if (warnings.length > 0) {
      return {
        status: "warning",
        fireCount,
        issues: requiredIssues,
        quotaExceeded: recognized.quotaExceeded,
        pending: { fileLabel: ocrFileLabel(file), file, warnings, rows, successMessage },
      };
    }
    const added = await registerInvoices(rows, successMessage, file, { quiet });
    if (requiredIssues.length > 0) {
      return { status: "required", issues: requiredIssues, added, fireCount, quotaExceeded: recognized.quotaExceeded };
    }
    return { status: "registered", added, fireCount, quotaExceeded: recognized.quotaExceeded };
  }

  async function handleOcrFiles(rawFiles: File[]) {
    if (rawFiles.length === 0) return;
    if (!shipperId) return toast.error("화주를 먼저 선택하세요");
    if (ocrLoading) return toast.info("OCR 분석이 진행 중입니다. 끝난 뒤 다시 올려 주세요.");

    const supported = sortOcrFiles(rawFiles.filter(isOcrSupportedFile));
    const unsupportedCount = rawFiles.length - supported.length;
    const oversized = supported.filter((f) => f.size > OCR_MAX_FILE_BYTES);
    const files = supported.filter((f) => f.size <= OCR_MAX_FILE_BYTES);
    if (files.length === 0) {
      if (oversized.length > 0) {
        toast.error("8MB 이하의 파일만 가능합니다", { description: oversized.map(ocrFileLabel).join(", ") });
      } else {
        toast.error("PDF 또는 이미지 파일만 업로드할 수 있습니다");
      }
      return;
    }

    const batch = files.length > 1;
    const requiredErrors: OcrFileRequiredIssues[] = [];
    const pendingWarnings: OcrPendingSupplierWarning[] = [];
    const failures: string[] = [];
    let invoiceCount = 0;
    let fireTotal = 0;
    let emptyCount = 0;
    const approvalIndex = new Map<string, string>();
    for (const inv of ownInvoices) {
      const key = normalizeApprovalNo(inv.approval_no);
      if (key && !approvalIndex.has(key)) {
        approvalIndex.set(key, `기존 목록(${inv.supplier_name} · ${formatIssueDate(inv.issue_date)})`);
      }
    }
    const stats: OcrBatchContext = { zeroFireSkipped: 0, duplicates: [], approvalIndex };
    let quotaStoppedAt: number | null = null;

    setOcrLoading(true);
    try {
      for (const [i, file] of files.entries()) {
        const label = ocrFileLabel(file);
        setOcrProgress({ done: i, total: files.length, current: label });
        let result: OcrFileResult;
        try {
          result = await processOcrFile(file, batch, stats, (pageDone, pageTotal) => {
            setOcrProgress({
              done: batch ? i : pageDone,
              total: batch ? files.length : pageTotal,
              current: pageTotal > 1 ? `${label} ${pageDone + 1}/${pageTotal}쪽` : label,
            });
          });
        } catch (err) {
          if (!batch) {
            toast.error("등록 실패", { description: registerErrorMessage(err) });
            return;
          }
          failures.push(`${label}: ${registerErrorMessage(err)}`);
          continue;
        }

        switch (result.status) {
          case "registered":
            invoiceCount += result.added;
            fireTotal += result.fireCount;
            if (result.issues?.length) requiredErrors.push({ fileLabel: label, issues: result.issues });
            if (result.quotaExceeded) quotaStoppedAt = i;
            break;
          case "fire_only":
            fireTotal += result.fireCount;
            if (result.issues?.length) requiredErrors.push({ fileLabel: label, issues: result.issues });
            if (!batch) toast.success(`화재보험료 ${result.fireCount}건을 인식해 목록에 추가했습니다`);
            if (result.quotaExceeded) quotaStoppedAt = i;
            break;
          case "zero_fire_only":
            if (!batch) toast.info(`보험료 0원인 화재보험료 ${result.skipped}건은 내역에 추가하지 않았습니다`);
            break;
          case "empty":
            emptyCount++;
            if (!batch) toast.error("등록할 서류가 없습니다");
            break;
          case "failed":
            if (!batch) toast.error("OCR 실패", { description: result.message });
            else if (!result.quotaExceeded) failures.push(`${label}: ${result.message}`);
            if (result.quotaExceeded) quotaStoppedAt = i;
            break;
          case "required":
            invoiceCount += result.added;
            fireTotal += result.fireCount;
            requiredErrors.push({ fileLabel: label, issues: result.issues });
            if (result.quotaExceeded) quotaStoppedAt = i;
            break;
          case "warning":
            fireTotal += result.fireCount;
            pendingWarnings.push(result.pending);
            if (result.issues?.length) requiredErrors.push({ fileLabel: label, issues: result.issues });
            if (result.quotaExceeded) quotaStoppedAt = i;
            break;
        }
        if (quotaStoppedAt !== null) break;
      }
    } finally {
      setOcrLoading(false);
      setOcrProgress(null);
    }

    if (stats.duplicates.length > 0) setOcrDuplicateWarnings(stats.duplicates);
    setOcrRequiredFieldHistory(requiredErrors);
    if (requiredErrors.length > 0) setOcrRequiredFieldErrors(requiredErrors);
    if (pendingWarnings.length > 0) setOcrSupplierWarnings((prev) => [...prev, ...pendingWarnings]);

    if (!batch) return;
    const unprocessed = quotaStoppedAt === null ? [] : files.slice(quotaStoppedAt);
    const summary = [
      invoiceCount > 0 ? `계산서 ${invoiceCount}건 등록` : "",
      fireTotal > 0 ? `화재보험료 ${fireTotal}건 추가` : "",
      pendingWarnings.length > 0 ? `공급받는자 확인 ${pendingWarnings.length}개 파일` : "",
      requiredErrors.length > 0 ? `필요적 기재사항 오류 ${requiredErrors.length}개 파일` : "",
      stats.zeroFireSkipped > 0 ? `0원 화재보험료 ${stats.zeroFireSkipped}건 제외` : "",
      emptyCount > 0 ? `서류 없음 ${emptyCount}개 파일` : "",
      failures.length > 0 ? `실패 ${failures.length}개 파일` : "",
      oversized.length > 0 ? `8MB 초과 ${oversized.length}개 제외` : "",
      unsupportedCount > 0 ? `지원하지 않는 형식 ${unsupportedCount}개 제외` : "",
    ].filter(Boolean);
    if (unprocessed.length > 0) {
      const done = files.length - unprocessed.length;
      toast.error(`AI 요청 한도에 도달해 ${unprocessed.length}개 파일은 처리하지 못했습니다`, {
        description: [
          `${files.length}개 중 ${done}개 처리 · ${summary.join(" · ")}`,
          `처리 못 한 첫 파일: ${ocrFileLabel(unprocessed[0])}`,
          "한도가 풀린 뒤 처리 못 한 파일만 다시 올려 주세요.",
          ...failures,
        ]
          .filter(Boolean)
          .join("\n"),
        duration: Infinity,
        closeButton: true,
      });
      return;
    }
    const title = `OCR ${files.length}개 파일 처리 완료`;
    const description = [summary.join(" · "), ...failures].filter(Boolean).join("\n");
    if (failures.length > 0 || requiredErrors.length > 0) toast.warning(title, { description, duration: 10000 });
    else toast.success(title, { description });
  }

  function handleOcrInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    void handleOcrFiles(files);
  }

  function handleOcrDragOver(e: React.DragEvent<HTMLElement>) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!ocrDragActive) setOcrDragActive(true);
  }

  function handleOcrDragLeave(e: React.DragEvent<HTMLElement>) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setOcrDragActive(false);
  }

  async function handleOcrDrop(e: React.DragEvent<HTMLElement>) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    setOcrDragActive(false);
    const files = await collectDroppedFiles(e.dataTransfer);
    await handleOcrFiles(files);
  }

  async function confirmOcrSupplierWarning() {
    const current = ocrSupplierWarning;
    if (!current) return;
    setOcrSupplierWarnings((prev) => prev.slice(1));
    setOcrLoading(true);
    try {
      await registerInvoices(current.rows, current.successMessage, current.file);
    } catch (err) {
      toast.error("등록 실패", { description: registerErrorMessage(err) });
    } finally {
      setOcrLoading(false);
    }
  }

  async function registerInvoices(
    rows: Partial<InvoiceInput>[],
    successMessage: string,
    sourceFile?: File | null,
    options?: { quiet?: boolean },
  ): Promise<number> {
    const payload: {
      approval_no: string | null;
      supplier_name: string;
      supplier_business_no: string | null;
      matched_company_id: string | null;
      issue_date: string;
      item_name: string | null;
      ocr_raw?: Record<string, unknown> | null;
      supply_amount: number;
      vat_amount: number;
      total_amount: number;
      owner_user_id?: string | null;
    }[] = [];
    let matchedCount = 0;

    if (closedMonths.has(billingMonth)) {
      setNoticeMessage(`${formatYearMonth(billingMonth)}은 마감된 대상 월이라 매입계산서를 추가할 수 없습니다.`);
      return 0;
    }
    const outsideMonth = rows.filter((row) => !isIssueDateInMonth(row.issue_date || today, billingMonth));
    const inMonthRows = rows.filter((row) => isIssueDateInMonth(row.issue_date || today, billingMonth));
    if (inMonthRows.length === 0 && outsideMonth.length > 0) {
      setNoticeMessage(
        `대상 월(${formatYearMonth(billingMonth)})과 작성일이 다른 매입계산서는 첨부할 수 없습니다.`,
      );
      if (!options?.quiet) {
        toast.error("대상 월과 작성일이 같은 매입계산서만 첨부할 수 있습니다", {
          description: `대상 월 ${formatYearMonth(billingMonth)} · 제외 ${outsideMonth.length}건`,
        });
      }
      return 0;
    }
    for (const row of inMonthRows) {
      const approval_no = normalizeApprovalNo(row.approval_no);

      const raw = {
        approval_no,
        supplier_name: row.supplier_name || "미확인",
        supplier_business_no: row.supplier_business_no || null,
        issue_date: row.issue_date || today,
        item_name: row.item_name || null,
        ocr_raw: withRemarksInOcrRaw(row.ocr_raw, row.remarks),
        supply_amount: Number(row.supply_amount || 0),
        vat_amount: Number(row.vat_amount || 0),
        total_amount: Number(row.total_amount || 0) || Number(row.supply_amount || 0) + Number(row.vat_amount || 0),
      };
      const resolved = await resolveSupplierForInvoice({
        supplier_name: raw.supplier_name,
        supplier_business_no: raw.supplier_business_no,
      });
      const item = {
        ...raw,
        supplier_name: resolved.supplier_name,
        supplier_business_no: resolved.supplier_business_no,
        matched_company_id: resolved.matched_company_id,
        owner_user_id: (effectiveOwnerId || authUser?.id) ?? null,
        shipper_id: shipperId || null,
      };
      if (resolved.matched_company_id) matchedCount++;
      payload.push(item);
    }

    if (payload.length === 0) {
      if (outsideMonth.length > 0) return 0;
      if (!options?.quiet) toast.info("등록할 항목이 없습니다");
      return 0;
    }

    const duplicateIncluded = countIncomingDuplicates(ownInvoices, payload);
    const insertResult = await insertPurchaseInvoices(
      supabase,
      payload,
      approvalNoColumnSupported !== false,
    );
    if (insertResult.error) throw insertResult.error;
    if (insertResult.approvalNoStripped) {
      setApprovalNoColumnSupported(false);
      toast.info("승인번호는 저장되지 않았습니다", { description: approvalNoSetupHint() });
    }
    if (insertResult.duplicateApprovalStripped) {
      toast.warning("DB에 승인번호 중복 제한이 남아 있어 일부 승인번호를 저장하지 못했습니다", {
        id: "approval-no-unique-index",
        description: `Supabase SQL Editor에서 ${DROP_APPROVAL_NO_UNIQUE_SQL} 을 실행하면 중복 건도 승인번호까지 저장됩니다. (건은 모두 등록되었습니다)`,
        duration: 15000,
      });
    }
    if (insertResult.ownerUserIdStripped) {
      toast.info("담당자 정보는 저장되지 않았습니다", {
        description: "Supabase SQL Editor에서 supabase/setup_purchase_invoice_owner.sql 을 실행해 주세요.",
      });
    }
    const ids = (insertResult.data ?? []).map((r) => r.id);
    let fileSaved = false;
    if (sourceFile && authUser?.id && ids.length > 0) {
      try {
        // 청구서를 제출할 때 원본을 저장소에 올린다 (그 전에는 이 브라우저에 임시 보관)
        await stashInvoiceFile(authUser.id, ids, sourceFile);
        fileSaved = true;
      } catch (stashError) {
        console.warn("[billing-compose] stash failed, uploading now", stashError);
        try {
          await storeInvoiceFile(authUser.id, ids, sourceFile);
        } catch (err) {
          toast.warning("계산서는 등록됐지만 OCR 원본은 보관하지 못했습니다", {
            description: errorToMessage(err),
          });
        }
      }
    }
    qc.invalidateQueries({ queryKey: ["purchase_invoices"] });
    qc.invalidateQueries({ queryKey: ["dashboard", "my-unbilled"] });
    setSelectedIds((prev) => new Set([...prev, ...ids]));
    if (outsideMonth.length > 0) {
      setNoticeMessage(
        `${outsideMonth.length}건은 대상 월(${formatYearMonth(billingMonth)})과 작성일이 달라 첨부하지 않았습니다.`,
      );
    }
    const matchNote = matchedCount > 0 ? ` · 거래처 매칭 ${matchedCount}건` : "";
    const dupNote = duplicateIncluded > 0 ? ` · 중복 ${duplicateIncluded}건도 목록에 표시했습니다` : "";
    const fileNote = fileSaved ? " · OCR 원본은 청구서 제출 시 저장됩니다" : "";
    if (!options?.quiet) toast.success(`${successMessage}${matchNote}${dupNote}${fileNote}`);
    return ids.length;
  }

  const saveInvoice = useMutation({
    mutationFn: async (input: InvoiceDraft) => {
      const resolved = await resolveSupplierForInvoice({
        supplier_name: input.supplier_name || "미확인",
        supplier_business_no: input.supplier_business_no || null,
      });
      const item = {
        approval_no: normalizeApprovalNo(input.approval_no),
        supplier_name: resolved.supplier_name,
        supplier_business_no: resolved.supplier_business_no,
        matched_company_id: resolved.matched_company_id,
        issue_date: input.issue_date || today,
        item_name: input.item_name || null,
        ocr_raw: withRemarksInOcrRaw(
          invoices.find((inv) => inv.id === input.id)?.ocr_raw,
          input.remarks,
        ),
        supply_amount: Number(input.supply_amount || 0),
        vat_amount: Number(input.vat_amount || 0),
        total_amount:
          Number(input.total_amount || 0) || Number(input.supply_amount || 0) + Number(input.vat_amount || 0),
      };

      if (!input.id) {
        if (!isAdmin) throw new Error("수기 입력은 관리자만 할 수 있습니다");
        if (!shipperId) throw new Error("화주를 먼저 선택하세요");
        const created = await registerInvoices([input], "매입계산서를 수기로 등록했습니다");
        return created > 0 ? { mode: "create" as const } : { mode: "blocked" as const };
      }
      const originalMonth = invoices.find((inv) => inv.id === input.id)?.issue_date.slice(0, 7) ?? "";
      if (closedMonths.has(originalMonth) || closedMonths.has(item.issue_date.slice(0, 7))) {
        throw new Error("마감된 대상 월의 매입계산서는 수정할 수 없습니다");
      }
      if (!isIssueDateInMonth(item.issue_date, billingMonth)) {
        throw new Error(`작성일이 대상 월(${formatYearMonth(billingMonth)})인 매입계산서만 등록할 수 있습니다`);
      }
      if (approvedInvoiceIds.has(input.id)) throw new Error("관리자가 승인한 매입계산서는 수정할 수 없습니다");
      if (usedInvoiceIds.has(input.id)) throw new Error("청구에 사용된 계산서는 수정할 수 없습니다");
      const { error, approvalNoStripped } = await updatePurchaseInvoice(
        supabase,
        input.id,
        item,
        approvalNoColumnSupported !== false,
      );
      if (error) throw error;
      if (approvalNoStripped) {
        setApprovalNoColumnSupported(false);
        toast.info("승인번호는 저장되지 않았습니다", { description: approvalNoSetupHint() });
      }
      return { mode: "update" as const, id: input.id, item };
    },
    onSuccess: (result) => {
      if (result.mode === "blocked") return;
      if (result.mode === "create") {
        setDraft(null);
        return;
      }
      const { id, item } = result;
      setLines((prev) => {
        if (!prev[id]) return prev;
        return {
          ...prev,
          [id]: {
            ...prev[id],
            description: item.item_name ?? "",
            supply_amount: item.supply_amount,
            vat_amount: item.vat_amount,
          },
        };
      });
      qc.invalidateQueries({ queryKey: ["purchase_invoices"] });
      toast.success("매입계산서를 수정했습니다");
      setDraft(null);
    },
    onError: (e: unknown) => toast.error("저장 실패", { description: errorToMessage(e) }),
  });

  const deleteInvoices = useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase.from("purchase_invoices").delete().in("id", ids);
      if (error) throw error;
      return ids;
    },
    onSuccess: (ids) => {
      if (authUser?.id) {
        void discardStashedInvoices(authUser.id, ids).catch(() => undefined);
        void discardStashedWfFiles(authUser.id, ids).catch(() => undefined);
      }
      toast.success(`${ids.length}건이 삭제되었습니다`);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      setLines((prev) => {
        const next = { ...prev };
        ids.forEach((id) => {
          delete next[id];
          delete next[wfEntryIdForInvoice(id)];
        });
        return next;
      });
      setInvoiceWfAmounts((prev) => {
        const next = { ...prev };
        ids.forEach((id) => delete next[id]);
        return next;
      });
      qc.invalidateQueries({ queryKey: ["purchase_invoices"] });
      qc.invalidateQueries({ queryKey: ["billing_items", "used_invoices"] });
    },
    onError: (e: Error) => toast.error("삭제 실패", { description: e.message }),
  });

  function requestDelete(ids: string[]) {
    const currentMonthIds = new Set(currentMonthInvoices.map((inv) => inv.id));
    const targets = ids.filter((id) => currentMonthIds.has(id));
    if (targets.some((id) => approvedInvoiceIds.has(id))) {
      setNoticeMessage("관리자가 승인한 매입계산서는 삭제할 수 없습니다.");
      return;
    }
    const deletable = targets.filter((id) => !usedInvoiceIds.has(id) && !approvedInvoiceIds.has(id));
    if (deletable.length === 0) {
      toast.error("청구에 사용된 계산서는 삭제할 수 없습니다");
      return;
    }
    const skipped = ids.length - deletable.length;
    const message =
      skipped > 0
        ? `삭제 가능 ${deletable.length}건을 삭제합니다.\n(청구 사용 ${skipped}건은 제외됩니다)`
        : `선택한 ${deletable.length}건을 삭제하시겠습니까?`;
    if (!confirm(message)) return;
    deleteInvoices.mutate(deletable);
  }

  function deleteFireInsuranceItem(id: string) {
    if (!confirm("이 화재보험료 항목을 삭제하시겠습니까?")) return;
    setFireInsuranceItems((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setLines((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  function toggleFireInsurance(id: string, checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function setInvoiceWfAmount(invoiceId: string, raw: string) {
    const amount = raw.trim() === "" ? 0 : Number(raw.replace(/,/g, ""));
    const normalized = Number.isFinite(amount) && amount > 0 ? amount : 0;
    setInvoiceWfAmounts((prev) => {
      const next = { ...prev };
      if (normalized > 0) next[invoiceId] = normalized;
      else delete next[invoiceId];
      return next;
    });
    const wfId = wfEntryIdForInvoice(invoiceId);
    setLines((prev) => {
      const next = { ...prev };
      delete next[wfId];
      return next;
    });
  }

  function lineForEntry(entry: SelectedEntry): ComposeLine {
    if (lines[entry.id]) return lines[entry.id];
    if (entry.kind === "invoice") return buildLine(entry.invoice);
    if (entry.kind === "fire_insurance") return buildLineFromFireInsurance(entry.item);
    return buildLineFromWfCost(entry.item);
  }

  function plannedMonthForInvoice(inv: Invoice) {
    return plannedBillingMonths[inv.id] ?? inv.planned_billing_month ?? "";
  }

  function plannedSalesForInvoice(inv: Invoice) {
    return plannedSalesAmounts[inv.id] ?? (inv.planned_sales_amount ? String(inv.planned_sales_amount) : "");
  }

  async function updatePlannedBillingMonth(invoiceId: string, month: string) {
    setPlannedBillingMonths((prev) => ({ ...prev, [invoiceId]: month }));
    if (plannedFieldsColumnMissing) return;
    const { error } = await supabase
      .from("purchase_invoices")
      .update({ planned_billing_month: month || null } as never)
      .eq("id", invoiceId);
    if (error && isMissingPlannedBillingFieldsColumn(error)) {
      setPlannedFieldsColumnMissing(true);
      toast.error("청구 예정 정보 저장을 위해 DB 마이그레이션이 필요합니다");
      return;
    }
    if (error) {
      toast.error(errorToMessage(error));
      return;
    }
    qc.invalidateQueries({ queryKey: ["purchase_invoices"] });
  }

  async function updatePlannedSalesAmount(invoiceId: string, raw: string) {
    setPlannedSalesAmounts((prev) => ({ ...prev, [invoiceId]: raw }));
    if (plannedFieldsColumnMissing) return;
    const amount = raw.trim() === "" ? null : Number(raw.replace(/,/g, ""));
    if (raw.trim() !== "" && (amount == null || Number.isNaN(amount) || amount < 0)) return;
    const { error } = await supabase
      .from("purchase_invoices")
      .update({ planned_sales_amount: amount } as never)
      .eq("id", invoiceId);
    if (error && isMissingPlannedBillingFieldsColumn(error)) {
      setPlannedFieldsColumnMissing(true);
      toast.error("청구 예정 정보 저장을 위해 DB 마이그레이션이 필요합니다");
      return;
    }
    if (error) {
      toast.error(errorToMessage(error));
      return;
    }
    qc.invalidateQueries({ queryKey: ["purchase_invoices"] });
  }

  async function commitUnbilledSalesDate(invoiceId: string, raw: string) {
    const trimmed = raw.trim();
    if (trimmed === SALES_INVOICE_ISSUE_SCHEDULED || trimmed === "발행예정") {
      setUnbilledSalesDates((prev) => ({ ...prev, [invoiceId]: SALES_INVOICE_ISSUE_SCHEDULED }));
      setPlannedSalesAmounts((prev) => ({ ...prev, [invoiceId]: "" }));
      await updatePlannedSalesAmount(invoiceId, "");
      return;
    }
    let value = fullDateFinal(trimmed);
    if (isFutureMonthSalesDate(value)) {
      value = SALES_INVOICE_ISSUE_SCHEDULED;
      toast.info("당월 이후 달은 매출 세금계산서 작성일자로 넣을 수 없어 발행예정으로 넣었습니다");
      setUnbilledSalesDates((prev) => ({ ...prev, [invoiceId]: value }));
      setPlannedSalesAmounts((prev) => ({ ...prev, [invoiceId]: "" }));
      await updatePlannedSalesAmount(invoiceId, "");
      return;
    }
    setUnbilledSalesDates((prev) => ({ ...prev, [invoiceId]: value }));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    const amountRaw = plannedSalesAmounts[invoiceId] ?? "";
    const amount = amountRaw.trim() === "" ? null : Number(amountRaw.replace(/,/g, ""));
    if (amount == null || Number.isNaN(amount) || amount <= 0) {
      toast.info("계산서 합계금액을 입력하면 청구일자가 저장됩니다");
      return;
    }
    await updatePlannedBillingMonth(invoiceId, value.slice(0, 7));
  }

  async function applyBulkUnbilledPlannedMonth() {
    if (!bulkUnbilledPlannedMonth) {
      toast.error("청구 예정월을 선택하세요");
      return;
    }
    const targets =
      selectedUnbilledIds.size > 0
        ? unbilledInvoices.filter((inv) => selectedUnbilledIds.has(inv.id))
        : unbilledInvoices;
    if (targets.length === 0) return;
    const next: Record<string, string> = { ...plannedBillingMonths };
    for (const inv of targets) next[inv.id] = bulkUnbilledPlannedMonth;
    setPlannedBillingMonths(next);
    if (plannedFieldsColumnMissing) {
      toast.message(`${targets.length}건에 청구 예정월을 지정했습니다 (DB 미연동)`);
      return;
    }
    const results = await Promise.all(
      targets.map((inv) =>
        supabase
          .from("purchase_invoices")
          .update({ planned_billing_month: bulkUnbilledPlannedMonth } as never)
          .eq("id", inv.id),
      ),
    );
    const failed = results.find((r) => r.error);
    if (failed?.error && isMissingPlannedBillingFieldsColumn(failed.error)) {
      setPlannedFieldsColumnMissing(true);
      toast.error("청구 예정 정보 저장을 위해 DB 마이그레이션이 필요합니다");
      return;
    }
    if (failed?.error) {
      toast.error(errorToMessage(failed.error));
      return;
    }
    qc.invalidateQueries({ queryKey: ["purchase_invoices"] });
    toast.success(`${targets.length}건에 청구 예정월을 적용했습니다`);
  }

  function toggleUnbilledInvoice(id: string, checked: boolean) {
    setSelectedUnbilledIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleSelectAllUnbilled(checked: boolean) {
    if (checked) setSelectedUnbilledIds(new Set(unbilledInvoices.map((inv) => inv.id)));
    else setSelectedUnbilledIds(new Set());
  }

  function toggleScheduledInvoice(id: string, checked: boolean) {
    setSelectedScheduledIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleSelectAllUnbilledConfirm(checked: boolean) {
    toggleSelectAllUnbilled(checked);
    setSelectedScheduledIds(checked ? new Set(scheduledUnbilledRows.map((row) => row.id)) : new Set());
  }

  async function commitScheduledSalesDate(itemId: string, raw: string, amountOverride?: string) {
    const trimmed = raw.trim();
    let value =
      trimmed === SALES_INVOICE_ISSUE_SCHEDULED || trimmed === "발행예정"
        ? SALES_INVOICE_ISSUE_SCHEDULED
        : fullDateFinal(trimmed);
    if (isFutureMonthSalesDate(value)) {
      value = SALES_INVOICE_ISSUE_SCHEDULED;
      toast.info("당월 이후 달은 매출 세금계산서 작성일자로 넣을 수 없어 발행예정으로 넣었습니다");
    }
    setScheduledSalesDates((prev) => ({ ...prev, [itemId]: value }));
    const amountRaw = amountOverride ?? scheduledSalesAmounts[itemId] ?? "";
    const amount = amountRaw.trim() === "" ? null : Number(amountRaw.replace(/,/g, ""));
    const row = scheduledUnbilledRows.find((r) => r.id === itemId);
    if (value === SALES_INVOICE_ISSUE_SCHEDULED) {
      setScheduledSalesAmounts((prev) => ({ ...prev, [itemId]: "" }));
      const { error } = await supabase
        .from("billing_items")
        .update(scheduledSalesUpdate(row, value, null) as never)
        .eq("id", itemId);
      if (error) {
        toast.error(errorToMessage(error));
        return;
      }
      qc.invalidateQueries({ queryKey: ["dashboard", "my-unbilled"] });
      qc.invalidateQueries({ queryKey: ["billings"] });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    if (amount == null || Number.isNaN(amount) || amount <= 0) {
      toast.info("계산서 합계금액을 입력하면 청구일자가 저장됩니다");
      return;
    }
    const { error } = await supabase
      .from("billing_items")
      .update(scheduledSalesUpdate(row, value, amount) as never)
      .eq("id", itemId);
    if (error) {
      toast.error(errorToMessage(error));
      return;
    }
    qc.invalidateQueries({ queryKey: ["dashboard", "my-unbilled"] });
    qc.invalidateQueries({ queryKey: ["billings"] });
  }

  function entryNoteText(entry: SelectedEntry, line: ComposeLine) {
    if (entry.kind === "invoice") {
      const base = line.description || entry.invoice.item_name || "";
      if (Number(invoiceWfAmounts[entry.id] || 0) > 0) {
        return base ? `${base} · W/F비용` : "W/F비용";
      }
      return base;
    }
    if (line.description) return line.description;
    if (entry.kind === "fire_insurance") {
      return fireInsuranceDescription(entry.item.memo, entry.item.issue_date);
    }
    return "W/F비용";
  }

  const saveBilling = useMutation({
    mutationFn: async () => {
      if (!shipperId) throw new Error("화주를 선택하세요");
      if (isAdmin && !effectiveOwnerId) throw new Error("담당자를 선택하세요");
      if (!canGoToConfirmStep) throw new Error("지급처를 모두 선택하세요");
      if (!allSalesLinesComplete) throw new Error("모든 항목에 매출 세금계산서 작성일자를 지정하세요. 실제 청구일자를 넣은 건은 계산서 합계금액도 필요합니다");
      const wfInvoiceIds = payeeStepEntries.filter((entry) => entry.kind === "invoice").map((entry) => entry.id);
      const missingWfFiles = missingWfSupportingInvoices(wfInvoiceIds);
      if (missingWfFiles.length > 0) {
        throw new Error(
          `대납비용이 3만원을 넘는 건은 인보이스 또는 운임내역서를 첨부하세요 (${missingWfFiles
            .map((inv) => inv.supplier_name)
            .join(", ")})`,
        );
      }

      const hasFireInsurance = sortedSelectedEntries.some((entry) => entry.kind === "fire_insurance");
      const fireSupplier = hasFireInsurance ? await findFireInsuranceSupplier() : null;
      if (hasFireInsurance && !fireSupplier) {
        throw new Error("사단법인 손해보험협회 거래처를 찾을 수 없습니다. 거래처관리에 등록돼 있는지 확인하세요.");
      }

      const trimmedTeam = (actingOwner?.team_name || teamName).trim();
      const trimmedMemo = memo.trim();
      const memoWithTeam =
        trimmedMemo && trimmedTeam
          ? `${trimmedMemo}\n팀: ${trimmedTeam}`
          : trimmedTeam
            ? `팀: ${trimmedTeam}`
            : trimmedMemo || null;

      const baseRow = {
        billing_month: billingMonth,
        manager_name: (actingOwner?.display_name || managerName).trim() || null,
        owner_user_id: effectiveOwnerId || authUser?.id || null,
        shipper_id: shipperId,
        memo: trimmedMemo || null,
        status: "review" as const,
        total_supply: totals.supply,
        total_vat: totals.vat,
        total_amount: totals.total,
      };

      let billing: { id: string } | null = null;
      let teamNameSkipped = false;
      let ownerUserIdSkipped = false;

      if (trimmedTeam) {
        const { data, error } = await supabase
          .from("billings")
          .insert({ ...baseRow, team_name: trimmedTeam } as never)
          .select("id")
          .single();
        if (!error && data) {
          billing = data as { id: string };
        } else if (error && isMissingBillingsTeamNameColumn(error)) {
          teamNameSkipped = true;
        } else if (error && error.message?.includes("owner_user_id")) {
          ownerUserIdSkipped = true;
        } else if (error) {
          throw error;
        }
      }

      if (!billing) {
        const insertRow = ownerUserIdSkipped
          ? (({ owner_user_id: _o, ...rest }) => rest)(baseRow)
          : baseRow;
        const { data, error } = await supabase
          .from("billings")
          .insert({
            ...insertRow,
            memo: teamNameSkipped ? memoWithTeam : baseRow.memo,
          } as never)
          .select("id")
          .single();
        if (error) throw error;
        billing = data as { id: string };
      }

      const billingId = billing.id;

      let resolvedLines: typeof lineList;
      try {
        resolvedLines = await Promise.all(
          lineList.map(async (it) => {
            const entry = sortedSelectedEntries.find((e) => e.id === it.purchase_invoice_id);
            const supplierName =
              entry?.kind === "invoice"
                ? entry.invoice.supplier_name
                : entry?.kind === "fire_insurance"
                  ? FIRE_INSURANCE_SUPPLIER_NAME
                  : entry?.kind === "wf_cost"
                    ? entry.item.linked_invoice_id
                      ? invoices.find((inv) => inv.id === entry.item.linked_invoice_id)?.supplier_name ??
                        entry.item.payee_name
                      : entry.item.payee_name
                    : "";
            if (it.payee_kind === "ops") {
              if (!it.payee_account_id) throw new Error("가상계좌를 선택하세요");
              return it;
            }
            const payee_account_id = await ensureDirectPayeeAccount({
              supplierId: it.supplier_id,
              supplierName,
              bankName: it.payee_bank_name ?? "",
              accountNumber: it.payee_account_number ?? "",
              accountHolder: it.payee_account_holder ?? "",
            });
            return { ...it, payee_account_id, payment_type: "direct" as const };
          }),
        );
      } catch (err) {
        await supabase.from("billings").delete().eq("id", billingId);
        throw err;
      }

      const hasSalesSplits = resolvedLines.some((it) => normalizeSalesSplits(it.sales_splits) != null);
      const rows = resolvedLines.map((it, idx) => {
        const entry = sortedSelectedEntries.find((e) => e.id === it.purchase_invoice_id);
        const fireDescription =
          entry?.kind === "fire_insurance"
            ? fireInsuranceDescription(
                fireInsuranceMemo(it.description) || entry.item.memo,
                fireInsuranceIssueDateFromDescription(it.description) || entry.item.issue_date,
              )
            : it.description || null;
        return {
          billing_id: billingId,
          purchase_invoice_id: storagePurchaseInvoiceId(it.purchase_invoice_id, sortedSelectedEntries),
          supplier_id: entry?.kind === "fire_insurance" ? fireSupplier?.id ?? it.supplier_id : it.supplier_id,
          category: it.category,
          description: fireDescription,
          supply_amount: Number(it.supply_amount || 0),
          vat_amount: Number(it.vat_amount || 0),
          total_amount: Number(it.supply_amount || 0) + Number(it.vat_amount || 0),
          payee_account_id: it.payee_account_id,
          payment_type: it.payment_type,
          sort_order: idx,
          sales_invoice_issue_date: salesIssueDateForStorage(it.sales_issue_date),
          sales_invoice_recipient: shipperName || null,
          sales_invoice_amount:
            it.sales_amount != null && Number(it.sales_amount) > 0 ? Number(it.sales_amount) : null,
          ...(hasSalesSplits ? { sales_invoice_splits: normalizeSalesSplits(it.sales_splits) } : {}),
        };
      });

      let salesFieldsSkipped = false;
      let itemsError: { message: string } | null = null;
      ({ error: itemsError } = await supabase.from("billing_items").insert(rows as never));
      if (itemsError && hasSalesSplits && isMissingSalesSplitsColumn(itemsError)) {
        await supabase.from("billings").delete().eq("id", billingId);
        throw new Error(
          "매출 분할 입력을 저장할 DB 칸이 없습니다. 관리자에게 supabase/migrations/20261203180000_billing_items_sales_splits.sql 실행을 요청하세요",
        );
      }
      if (itemsError && isMissingBillingItemsSalesColumn(itemsError)) {
        salesFieldsSkipped = true;
        const basicRows = rows.map(
          ({ sales_invoice_issue_date, sales_invoice_recipient, sales_invoice_amount, ...rest }) => rest,
        );
        ({ error: itemsError } = await supabase.from("billing_items").insert(basicRows as never));
      }
      if (itemsError) {
        await supabase.from("billings").delete().eq("id", billingId);
        throw itemsError;
      }
      if (rows.length === 0) {
        await supabase.from("billings").delete().eq("id", billingId);
        throw new Error("청구 항목이 없습니다");
      }

      const rememberedPayees = rememberSupplierPayees(
        authUser?.id,
        resolvedLines
          .filter((it) => it.payee_kind !== "ops")
          .map((it) => {
            const entry = sortedSelectedEntries.find((e) => e.id === it.purchase_invoice_id);
            return {
              payee_name: entry ? entrySupplierName(entry) : it.payee_account_holder ?? "",
              bank_name: it.payee_bank_name ?? "",
              account_number: it.payee_account_number ?? "",
              account_holder: it.payee_account_holder ?? "",
              payment_type: "direct",
            };
          }),
      );

      const billedInvoiceIds = rows
        .map((row) => row.purchase_invoice_id)
        .filter((id): id is string => !!id);
      if (effectiveOwnerId && billedInvoiceIds.length > 0) {
        const { error: ownerError } = await supabase
          .from("purchase_invoices")
          .update({ owner_user_id: effectiveOwnerId } as never)
          .in("id", billedInvoiceIds);
        if (ownerError) {
          toast.warning("청구서는 제출됐지만 담당자 계정으로 매입을 옮기지 못했습니다", {
            description: errorToMessage(ownerError),
          });
        }
      }

      let fileSaveFailed = 0;
      if (authUser?.id) {
        try {
          const flushed = await flushStashedInvoiceFiles(authUser.id, billedInvoiceIds);
          fileSaveFailed = flushed.failed;
        } catch (flushError) {
          console.warn("[billing-compose] flush stashed files failed", flushError);
          fileSaveFailed = 1;
        }
        try {
          const wfFlushed = await flushStashedWfFiles(authUser.id, billedInvoiceIds);
          fileSaveFailed += wfFlushed.failed;
        } catch (flushError) {
          console.warn("[billing-compose] flush stashed wf files failed", flushError);
          fileSaveFailed += 1;
        }
      }

      return {
        billingId,
        teamNameSkipped,
        salesFieldsSkipped,
        rememberedPayees,
        fileSaveFailed,
        ownerName: actingOwner?.display_name || managerName.trim() || "",
        assignedOther: !!(effectiveOwnerId && authUser?.id && effectiveOwnerId !== authUser.id),
      };
    },
    onSuccess: ({ teamNameSkipped, salesFieldsSkipped, rememberedPayees, fileSaveFailed, ownerName, assignedOther }) => {
      clearBillingComposeDraft(authUser?.id);
      if (fileSaveFailed > 0) {
        toast.warning("청구서는 제출됐지만 OCR 원본 일부를 저장하지 못했습니다", {
          description: "관리자가 원본을 받을 수 없을 수 있습니다. 해당 계산서를 OCR로 다시 올려 주세요.",
          duration: 15000,
        });
      }
      setRecentPayees(rememberedPayees);
      const notes: string[] = [];
      if (teamNameSkipped) {
        notes.push("팀명은 비고에 저장되었습니다 (team_name 컬럼 추가 필요)");
      }
      if (salesFieldsSkipped) {
        notes.push(`매출 세금계산서 작성일자·계산서 합계금액은 DB에 저장되지 않았습니다. ${BILLING_SALES_COLUMNS_SETUP_HINT}`);
      }
      if (assignedOther && ownerName) {
        notes.unshift(`${ownerName} 담당자의 청구내역에 반영됩니다`);
      }
      if (notes.length > 0) {
        toast.success("청구서가 제출되었습니다", { description: notes.join(" · ") });
      } else {
        toast.success("청구서가 제출되었습니다");
      }
      qc.invalidateQueries({ queryKey: ["billings"] });
      qc.invalidateQueries({ queryKey: ["billing_items", "used_invoices"] });
      qc.invalidateQueries({ queryKey: ["dashboard", "my-unbilled"] });
      qc.invalidateQueries({ queryKey: ["purchase_invoices"] });
      setStep("1");
      setShipperId("");
      setActingOwnerId(authUser?.id ?? "");
      setSelectedIds(new Set());
      setSelectedUnbilledIds(new Set());
      setUnbilledSalesDates({});
      setLines({});
      setSalesBillingGroups({});
      setSalesBillingIds(new Set());
      setFireInsuranceItems({});
      setInvoiceWfAmounts({});
      setMemo("");
      setTeamName("");
      setManagerName("");
      setDraft(null);
      navigate({ to: "/billings", search: { feedback: "1" } });
    },
    onError: (e: unknown) => {
      const msg = errorToMessage(e);
      const description = isMissingBillingItemsSalesColumn(e)
        ? `${msg}\n\n${BILLING_SALES_COLUMNS_SETUP_HINT}`
        : msg;
      toast.error("제출 실패", { description });
    },
  });

  const unbilledInvoiceStats = useMemo(() => {
    let supply = 0;
    let vat = 0;
    let invoiceTotal = 0;
    let wfTotal = 0;
    for (const row of scheduledUnbilledRows) {
      supply += Number(row.supply || 0);
      vat += Number(row.vat || 0);
      invoiceTotal += Number(row.total || 0);
      wfTotal += row.purchaseInvoiceId ? Number(invoiceWfAmounts[row.purchaseInvoiceId] || 0) : 0;
    }
    for (const inv of unbilledInvoices) {
      supply += Number(inv.supply_amount || 0);
      vat += Number(inv.vat_amount || 0);
      invoiceTotal += Number(inv.total_amount || 0);
      wfTotal += Number(invoiceWfAmounts[inv.id] || 0);
    }
    return {
      supply,
      vat,
      invoiceTotal,
      wfTotal,
      total: invoiceTotal + wfTotal,
      count: scheduledUnbilledRows.length + unbilledInvoices.length,
    };
  }, [scheduledUnbilledRows, unbilledInvoices, invoiceWfAmounts]);

  const showWfColumn = billingListTotals.wf > 0;
  const showUnbilledWfColumn = unbilledInvoiceStats.wfTotal > 0;
  const payeeTableColSpan = showWfColumn ? 12 : 11;
  const unbilledTableColSpan = showUnbilledWfColumn ? 12 : 11;
  const unbilledConfirmTableColSpan = showUnbilledWfColumn ? 13 : 12;

  const unbilledSection = (
      <div ref={unbilledSectionRef} className="scroll-mt-28 space-y-3 rounded-2xl border border-red-200 bg-red-50/80 dark:border-red-900 dark:bg-red-950/30 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-red-950 dark:text-red-100">
              미청구 내역 {unbilledInvoiceStats.count}건
            </h3>
            <p className="text-sm text-muted-foreground mt-1">
              청구서는 제출했지만 매출 청구일자가 확정되지 않은 건입니다.
            </p>
            <p className="text-sm text-muted-foreground mt-1 tabular-nums">
              매입 총합계 {formatKRW(unbilledInvoiceStats.total)}
              {selectedUnbilledIds.size > 0 && <>{" · "}선택 {selectedUnbilledIds.size}건</>}
            </p>
          </div>
          {unbilledInvoices.length > 0 && (
            <div className="flex flex-wrap items-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => toggleSelectAllUnbilled(selectedUnbilledIds.size !== unbilledInvoices.length)}
              >
                {selectedUnbilledIds.size === unbilledInvoices.length ? "선택 해제" : "전체 선택"}
              </Button>
            </div>
          )}
        </div>
        <div className="rounded-xl border border-red-200/80 bg-red-50/50 dark:bg-red-950/20">
            <Table className={COMPOSE_TABLE_FREEZE} containerClassName={`${COMPOSE_TABLE_SCROLL} rounded-xl`}>
            <TableHeader className={`${COMPOSE_TH_STICKY} [&_th]:bg-red-100 dark:[&_th]:bg-red-950`}>
              <TableRow className="bg-red-100 hover:bg-red-100 dark:bg-red-950 dark:hover:bg-red-950">
                <TableHead className="w-12 text-center whitespace-nowrap">
                  {unbilledInvoices.length > 0 ? (
                    <Checkbox
                      checked={unbilledInvoices.every((inv) => selectedUnbilledIds.has(inv.id))}
                      onCheckedChange={(v) => toggleSelectAllUnbilled(v === true)}
                      aria-label="미청구 내역 전체 선택"
                    />
                  ) : null}
                </TableHead>
                <TableHead className="w-10 text-center whitespace-nowrap">연번</TableHead>
                <TableHead className="text-center whitespace-nowrap">화주명</TableHead>
                <TableHead className="text-center whitespace-nowrap">작성일</TableHead>
                <TableHead className="text-center whitespace-nowrap">공급자</TableHead>
                <TableHead className="text-center whitespace-nowrap">품목</TableHead>
                <TableHead className="text-center whitespace-nowrap">청구일</TableHead>
                <TableHead className="text-center whitespace-nowrap">공급가액</TableHead>
                <TableHead className="h-auto py-1.5 text-center min-w-[132px] whitespace-nowrap">
                  <WfCostColumnLabel />
                </TableHead>
                <TableHead className="text-center whitespace-nowrap">부가세</TableHead>
                <TableHead className="text-center whitespace-nowrap">합계</TableHead>
                <TableHead className="text-center whitespace-nowrap">총합계</TableHead>
                <TableHead className="text-center whitespace-nowrap">파일</TableHead>
                <TableHead className="w-20 text-center whitespace-nowrap"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {unbilledInvoiceStats.count === 0 && (
                <TableRow>
                  <TableCell colSpan={14} className="py-6 text-center text-sm text-muted-foreground whitespace-nowrap">
                    미청구 건이 없습니다.
                  </TableCell>
                </TableRow>
              )}
              {scheduledUnbilledRows.map((row, idx) => {
                const wfAmount = row.purchaseInvoiceId ? Number(invoiceWfAmounts[row.purchaseInvoiceId] || 0) : 0;
                const grandTotal = row.total + wfAmount;
                return (
                <TableRow
                  key={`scheduled-${row.id}`}
                  className="h-[60px] bg-red-50/70 dark:bg-red-950/25 hover:bg-red-100/70"
                >
                  <TableCell className="text-center whitespace-nowrap" />
                  <TableCell className="text-center text-muted-foreground tabular-nums whitespace-nowrap">{idx + 1}</TableCell>
                  <TableCell className="text-center whitespace-nowrap">{row.shipperName}</TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatIssueDate(row.issueDate)}</TableCell>
                  <TableCell className="max-w-[220px] font-medium text-center whitespace-nowrap">
                    <div className="truncate" title={row.supplierName}>
                      {row.supplierName}
                    </div>
                    <div className="truncate text-xs text-muted-foreground tabular-nums">
                      {formatBusinessNo(row.supplierBusinessNo) || "-"}
                    </div>
                  </TableCell>
                  <TableCell className="max-w-[260px] text-muted-foreground text-center">
                    <div className="line-clamp-2 break-words" title={row.itemName ?? undefined}>
                      {row.itemName}
                    </div>
                  </TableCell>
                  <TableCell className="text-center whitespace-nowrap font-medium text-red-800 dark:text-red-200">발행예정</TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(row.supply)}</TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap"><WfCostAmount amount={wfAmount} /></TableCell>
                  <TableCell className={vatMismatchClass(row.supply, row.vat, { base: "text-center tabular-nums" })}>
                    {formatKRW(row.vat)}
                  </TableCell>
                  <TableCell className="text-center tabular-nums font-semibold whitespace-nowrap">{formatKRW(row.total)}</TableCell>
                  <TableCell className="text-center tabular-nums font-semibold whitespace-nowrap">{formatKRW(grandTotal)}</TableCell>
                  <TableCell className="text-center whitespace-nowrap">
                    <InvoiceFileNamePopover path={row.sourceFileUrl} />
                  </TableCell>
                  <TableCell className="text-center whitespace-nowrap" />
                </TableRow>
                );
              })}
              {unbilledInvoices.map((inv, idx) => {
                const checked = selectedUnbilledIds.has(inv.id);
                const wfAmount = Number(invoiceWfAmounts[inv.id] || 0);
                const grandTotal = inv.total_amount + wfAmount;
                return (
                <TableRow
                  key={inv.id}
                  className={`h-[60px] bg-red-50/70 dark:bg-red-950/25 hover:bg-red-100/70 ${checked ? "bg-red-100/90 dark:bg-red-900/40" : ""}`}
                >
                  <TableCell className="text-center whitespace-nowrap">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) => toggleUnbilledInvoice(inv.id, v === true)}
                      aria-label={`${inv.supplier_name} 미청구 내역 선택`}
                    />
                  </TableCell>
                  <TableCell className="text-center text-muted-foreground tabular-nums whitespace-nowrap">
                    {scheduledUnbilledRows.length + idx + 1}
                  </TableCell>
                  <TableCell className="text-center whitespace-nowrap">{shipperName || "화주"}</TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatIssueDate(inv.issue_date)}</TableCell>
                  <TableCell className="max-w-[220px] font-medium text-center whitespace-nowrap">
                    <div className="truncate" title={inv.supplier_name}>
                      {inv.supplier_name}
                    </div>
                    <div className="truncate text-xs text-muted-foreground tabular-nums">
                      {formatBusinessNo(inv.supplier_business_no) || "-"}
                    </div>
                  </TableCell>
                  <TableCell className="max-w-[260px] text-muted-foreground text-center">
                    <div className="line-clamp-2 break-words" title={inv.item_name ?? undefined}>
                      {inv.item_name}
                    </div>
                  </TableCell>
                  <TableCell className="text-center whitespace-nowrap">-</TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(inv.supply_amount)}</TableCell>
                  <TableCell className="text-center whitespace-nowrap">
                    <Input
                      inputMode="numeric"
                      className={cn("h-9 w-[108px] mx-auto text-center tabular-nums bg-background", WF_COST_TEXT_CLASS)}
                      placeholder="0"
                      value={formatAmountInput(invoiceWfAmounts[inv.id] ?? "")}
                      onChange={(e) => setInvoiceWfAmount(inv.id, e.target.value)}
                    />
                    <WfSupportingFileButton
                      required={wfSupportingFileRequired(wfAmount)}
                      path={inv.wf_file_url}
                      pendingName={stashedWfFileNames[inv.id]}
                      onSelectFile={(file) => attachWfSupportingFile(inv.id, file)}
                    />
                  </TableCell>
                  <TableCell className={vatMismatchClass(inv.supply_amount, inv.vat_amount, { base: "text-center tabular-nums" })}>
                    {formatKRW(inv.vat_amount)}
                  </TableCell>
                  <TableCell className="text-center tabular-nums font-semibold whitespace-nowrap">{formatKRW(inv.total_amount)}</TableCell>
                  <TableCell className="text-center tabular-nums font-semibold whitespace-nowrap">{formatKRW(grandTotal)}</TableCell>
                  <TableCell className="text-center whitespace-nowrap">
                    <InvoiceFileNamePopover path={inv.source_file_url} pendingName={stashedFileNames[inv.id]} />
                  </TableCell>
                  <TableCell className="text-center whitespace-nowrap" />
                </TableRow>
                );
              })}
            </TableBody>
            {unbilledInvoiceStats.count > 0 && (
              <TableFooter className="bg-muted">
                <TableRow className="h-11 bg-muted hover:bg-muted border-t-2">
                  <TableCell colSpan={7} className="text-center whitespace-nowrap">
                    합계 · {unbilledInvoiceStats.count}건
                  </TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(unbilledInvoiceStats.supply)}</TableCell>
                  <TableCell className={cn("text-center tabular-nums whitespace-nowrap", WF_COST_TEXT_CLASS)}>{formatKRW(unbilledInvoiceStats.wfTotal)}</TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(unbilledInvoiceStats.vat)}</TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(unbilledInvoiceStats.invoiceTotal)}</TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(unbilledInvoiceStats.total)}</TableCell>
                  <TableCell colSpan={2} />
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </div>
      </div>
  );

  function unbilledPayeeCells(invoiceId: string) {
    const invoice = unbilledInvoices.find((inv) => inv.id === invoiceId);
    if (!invoice) return null;
    const line = lines[invoiceId] ?? buildLine(invoice);
    const payeeKind = line.payee_kind ?? "supplier";
    const selectedAccount = line.payee_kind === "ops" ? accounts.find((a) => a.id === line.payee_account_id) : undefined;
    const payeeBankName = resolvePayeeBankName(line, selectedAccount, banks);
    return (
      <>
        <TableCell className="align-middle border-l border-border bg-amber-50/80 text-center hover:bg-amber-50/80 dark:bg-amber-950/25">
          <Select
            value={payeeKind}
            onValueChange={(v) => {
              const kind = v as "supplier" | "ops";
              updateLine(invoiceId, {
                payee_kind: kind,
                payee_account_id: null,
                payee_bank_name: null,
                payee_account_number: null,
                payee_account_holder: null,
                payment_type: kind === "ops" ? "virtual_account" : "direct",
              });
            }}
          >
            <SelectTrigger className="h-9 w-[96px] bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="supplier">매입처</SelectItem>
              <SelectItem value="ops">옵스</SelectItem>
            </SelectContent>
          </Select>
        </TableCell>
        <TableCell className="align-middle bg-amber-50/80 hover:bg-amber-50/80 dark:bg-amber-950/25">
          {payeeKind === "ops" ? (
            <AccountHolderSearchField
              value={selectedAccount?.payee_name ?? ""}
              accounts={virtualAccounts}
              banks={banks}
              recentItems={[]}
              variant="ops"
              preferredName={invoice.supplier_name}
              onChange={() => {}}
              onPick={(payee) =>
                updateLine(invoiceId, {
                  payee_kind: "ops",
                  payee_account_id: payee.account_id,
                  payee_bank_name: null,
                  payee_account_number: null,
                  payee_account_holder: null,
                  payment_type: "virtual_account",
                })
              }
            />
          ) : (
            <AccountHolderSearchField
              value={line.payee_account_holder ?? ""}
              accounts={directAccounts}
              banks={banks}
              recentItems={recentPayees}
              preferredName={invoice.supplier_name}
              onChange={(holder) =>
                updateLine(invoiceId, {
                  payee_kind: "supplier",
                  payee_account_holder: holder,
                  payment_type: "direct",
                })
              }
              onPick={(payee) =>
                updateLine(invoiceId, {
                  payee_kind: "supplier",
                  payee_bank_name: payee.bank_name,
                  payee_account_number: payee.account_number,
                  payee_account_holder: payee.account_holder,
                  payee_account_id: null,
                  payment_type: "direct",
                })
              }
            />
          )}
        </TableCell>
        <TableCell className="align-middle bg-amber-50/80 hover:bg-amber-50/80 dark:bg-amber-950/25">
          {payeeKind === "ops" ? (
            <div className="flex h-9 items-center justify-center rounded-md border bg-white px-2 text-sm">
              {VIRTUAL_ACCOUNT_BANK}
            </div>
          ) : (
            <BankSelect
              banks={banks}
              showAdd={false}
              className="h-9 w-full min-w-[120px] bg-white"
              value={payeeBankName}
              onChange={(bankName) =>
                updateLine(invoiceId, {
                  payee_kind: "supplier",
                  payee_bank_name: bankName,
                  payee_account_number: null,
                  payee_account_holder: null,
                  payee_account_id: null,
                  payment_type: "direct",
                })
              }
            />
          )}
        </TableCell>
        <TableCell className="align-middle bg-amber-50/80 hover:bg-amber-50/80 dark:bg-amber-950/25">
          {payeeKind === "ops" ? (
            <div className="flex h-9 items-center justify-center rounded-md border bg-white px-2 text-sm tabular-nums">
              {selectedAccount
                ? formatAccountNumber(VIRTUAL_ACCOUNT_BANK, selectedAccount.account_number)
                : "계좌번호"}
            </div>
          ) : (
            <Input
              className="h-9 bg-white text-sm tabular-nums"
              placeholder="계좌번호"
              value={formatAccountNumber(payeeBankName, line.payee_account_number)}
              disabled={!payeeBankName}
              onChange={(e) =>
                updateLine(invoiceId, {
                  payee_kind: "supplier",
                  payee_account_number: e.target.value.replace(/\D/g, ""),
                  payment_type: "direct",
                })
              }
            />
          )}
        </TableCell>
      </>
    );
  }

  const unbilledPayeeSection = (
    <div className="scroll-mt-28 space-y-3 rounded-2xl border border-red-200 bg-red-50/80 dark:border-red-900 dark:bg-red-950/30 p-4">
      <div>
        <h3 className="text-sm font-semibold text-red-950 dark:text-red-100">
          미청구 내역 {unbilledInvoiceStats.count}건
        </h3>
        <p className="text-sm text-muted-foreground mt-1">
          청구서는 제출했지만 매출 청구일자가 확정되지 않은 건입니다.
        </p>
      </div>
      <div className="rounded-xl border border-red-200/80 bg-red-50/50 dark:bg-red-950/20">
        <Table className={COMPOSE_TABLE_FREEZE} containerClassName={`${COMPOSE_TABLE_SCROLL} rounded-xl`}>
          <TableHeader className={`${COMPOSE_TH_STICKY} [&_th]:bg-red-100 dark:[&_th]:bg-red-950`}>
            <TableRow className="bg-red-100 hover:bg-red-100 dark:bg-red-950 dark:hover:bg-red-950">
              <TableHead rowSpan={2} className="w-12 text-center align-middle whitespace-nowrap">
                {unbilledInvoices.length > 0 ? (
                  <Checkbox
                    checked={unbilledInvoices.every((inv) => selectedUnbilledIds.has(inv.id))}
                    onCheckedChange={(v) => toggleSelectAllUnbilled(v === true)}
                    aria-label="미청구 내역 전체 선택"
                  />
                ) : null}
              </TableHead>
              <TableHead rowSpan={2} className="w-10 text-center align-middle whitespace-nowrap">연번</TableHead>
              <TableHead rowSpan={2} className="text-center align-middle whitespace-nowrap">작성일</TableHead>
              <TableHead rowSpan={2} className="text-center align-middle whitespace-nowrap">공급자</TableHead>
              <TableHead rowSpan={2} className="text-center align-middle min-w-[110px] whitespace-nowrap">공급가액</TableHead>
              <WfColumn show={showUnbilledWfColumn}>
                <TableHead rowSpan={2} className="h-auto py-1.5 text-center align-middle min-w-[132px] whitespace-nowrap">
                  <WfCostColumnLabel />
                </TableHead>
              </WfColumn>
              <TableHead rowSpan={2} className="text-center align-middle min-w-[100px] whitespace-nowrap">세액</TableHead>
              <TableHead rowSpan={2} className="text-center align-middle min-w-[120px] whitespace-nowrap">
                {showUnbilledWfColumn ? "총합계(대납비용 포함)" : "총합계"}
              </TableHead>
              <TableHead colSpan={4} className="border-l border-border bg-amber-100 text-center font-semibold whitespace-nowrap dark:bg-amber-950">
                지급처
              </TableHead>
            </TableRow>
            <TableRow className="bg-red-100 hover:bg-red-100 dark:bg-red-950 dark:hover:bg-red-950">
              <TableHead className="min-w-[120px] border-l border-border bg-amber-100 text-center font-semibold whitespace-nowrap dark:bg-amber-950">구분</TableHead>
              <TableHead className="min-w-[180px] bg-amber-100 font-semibold text-center whitespace-nowrap dark:bg-amber-950">예금주명</TableHead>
              <TableHead className="min-w-[150px] bg-amber-100 font-semibold text-center whitespace-nowrap dark:bg-amber-950">은행</TableHead>
              <TableHead className="min-w-[200px] bg-amber-100 font-semibold text-center whitespace-nowrap dark:bg-amber-950">계좌번호</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {unbilledInvoiceStats.count === 0 && (
              <TableRow>
                <TableCell colSpan={unbilledTableColSpan} className="py-6 text-center text-sm text-muted-foreground whitespace-nowrap">
                  미청구 건이 없습니다.
                </TableCell>
              </TableRow>
            )}
            {scheduledUnbilledRows.map((row, idx) => {
              const wfAmount = row.purchaseInvoiceId ? Number(invoiceWfAmounts[row.purchaseInvoiceId] || 0) : 0;
              return (
                <TableRow key={`payee-scheduled-${row.id}`} className="h-[68px] bg-red-50/70 dark:bg-red-950/25">
                  <TableCell className="text-center whitespace-nowrap" />
                  <TableCell className="text-center text-muted-foreground whitespace-nowrap">{idx + 1}</TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatIssueDate(row.issueDate)}</TableCell>
                  <TableCell className="font-medium text-center whitespace-nowrap">
                    <div className="truncate" title={row.supplierName}>{row.supplierName}</div>
                    <div className="truncate text-xs text-muted-foreground">{formatBusinessNo(row.supplierBusinessNo) || "-"}</div>
                  </TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(row.supply)}</TableCell>
                  <WfColumn show={showUnbilledWfColumn}>
                    <TableCell className="text-center tabular-nums whitespace-nowrap"><WfCostAmount amount={wfAmount} /></TableCell>
                  </WfColumn>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(row.vat)}</TableCell>
                  <TableCell className="text-center tabular-nums font-semibold whitespace-nowrap">{formatKRW(row.total + wfAmount)}</TableCell>
                  <TableCell colSpan={4} className="border-l border-border text-center text-sm text-muted-foreground">발행예정</TableCell>
                </TableRow>
              );
            })}
            {unbilledInvoices.map((inv, idx) => (
              <TableRow
                key={`payee-unbilled-${inv.id}`}
                className={`h-auto bg-red-50/70 dark:bg-red-950/25 ${selectedUnbilledIds.has(inv.id) ? "bg-red-100/90 dark:bg-red-900/40" : ""}`}
              >
                <TableCell className="text-center whitespace-nowrap">
                  <Checkbox
                    checked={selectedUnbilledIds.has(inv.id)}
                    onCheckedChange={(v) => toggleUnbilledInvoice(inv.id, v === true)}
                    aria-label={`${inv.supplier_name} 미청구 내역 선택`}
                  />
                </TableCell>
                <TableCell className="text-center text-muted-foreground whitespace-nowrap">
                  {scheduledUnbilledRows.length + idx + 1}
                </TableCell>
                <TableCell className="text-center tabular-nums whitespace-nowrap">{formatIssueDate(inv.issue_date)}</TableCell>
                <TableCell className="font-medium text-center whitespace-nowrap">
                  <div className="truncate" title={inv.supplier_name}>{inv.supplier_name}</div>
                  <div className="truncate text-xs text-muted-foreground">{formatBusinessNo(inv.supplier_business_no) || "-"}</div>
                </TableCell>
                <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(inv.supply_amount)}</TableCell>
                <WfColumn show={showUnbilledWfColumn}>
                  <TableCell className="text-center tabular-nums whitespace-nowrap"><WfCostAmount amount={invoiceWfAmounts[inv.id]} filePath={inv.wf_file_url} /></TableCell>
                </WfColumn>
                <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(inv.vat_amount)}</TableCell>
                <TableCell className="text-center tabular-nums font-semibold whitespace-nowrap">
                  {formatKRW(invoicePurchaseGrandTotal(inv, invoiceWfAmounts))}
                </TableCell>
                {unbilledPayeeCells(inv.id)}
              </TableRow>
            ))}
          </TableBody>
          {unbilledInvoiceStats.count > 0 && (
            <TableFooter className="bg-muted">
              <TableRow className="h-11 bg-muted hover:bg-muted border-t-2">
                <TableCell colSpan={4} className="text-center whitespace-nowrap">합계 · {unbilledInvoiceStats.count}건</TableCell>
                <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(unbilledInvoiceStats.supply)}</TableCell>
                <WfColumn show={showUnbilledWfColumn}>
                  <TableCell className={cn("text-center tabular-nums whitespace-nowrap", WF_COST_TEXT_CLASS)}>{formatKRW(unbilledInvoiceStats.wfTotal)}</TableCell>
                </WfColumn>
                <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(unbilledInvoiceStats.vat)}</TableCell>
                <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(unbilledInvoiceStats.total)}</TableCell>
                <TableCell colSpan={4} />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </div>
  );

  const unbilledConfirmSection = (
    <div ref={unbilledConfirmSectionRef} className="scroll-mt-28 space-y-3 rounded-2xl border border-red-200 bg-red-50/80 dark:border-red-900 dark:bg-red-950/30 p-4">
      <div>
        <h3 className="text-sm font-semibold text-red-950 dark:text-red-100">
          미청구 내역 {unbilledInvoiceStats.count}건
        </h3>
        <p className="text-sm text-muted-foreground mt-1">
          아래 작성일자를 넣거나, 선택한 뒤 청구에서 반영할 수 있습니다. 발행예정은 금액을 비워 두고, 실제 청구일자를 넣을 때 계산서 합계금액을 기재합니다.
        </p>
      </div>
      <div className="rounded-xl border border-red-200/80 bg-red-50/50 dark:bg-red-950/20">
        <Table className={COMPOSE_TABLE_FREEZE} containerClassName={`${COMPOSE_TABLE_SCROLL} rounded-xl`}>
          <TableHeader className={`${COMPOSE_TH_STICKY} [&_th]:bg-red-100 dark:[&_th]:bg-red-950`}>
            <TableRow className="bg-red-100 hover:bg-red-100 dark:bg-red-950 dark:hover:bg-red-950">
              <TableHead className="w-10 text-center whitespace-nowrap">
                {unbilledInvoiceStats.count > 0 ? (
                  <Checkbox
                    checked={
                      (unbilledInvoices.length === 0 || unbilledInvoices.every((inv) => selectedUnbilledIds.has(inv.id))) &&
                      (scheduledUnbilledRows.length === 0 ||
                        scheduledUnbilledRows.every((row) => selectedScheduledIds.has(row.id)))
                    }
                    onCheckedChange={(v) => toggleSelectAllUnbilledConfirm(v === true)}
                    aria-label="미청구 내역 전체 선택"
                  />
                ) : null}
              </TableHead>
              <TableHead className="w-14 text-center whitespace-nowrap">연번</TableHead>
              <TableHead className="text-center whitespace-nowrap">작성일자</TableHead>
              <TableHead className="text-center whitespace-nowrap">공급자</TableHead>
              <TableHead className="text-center whitespace-nowrap">공급가액</TableHead>
              <WfColumn show={showUnbilledWfColumn}>
                <TableHead className="h-auto py-1.5 text-center min-w-[132px] whitespace-nowrap">
                  <WfCostColumnLabel />
                </TableHead>
              </WfColumn>
              <TableHead className="text-center whitespace-nowrap">세액</TableHead>
              <TableHead className="text-center whitespace-nowrap">매입 총합계</TableHead>
              <TableHead className="min-w-[10rem] text-center whitespace-nowrap">비고</TableHead>
              <TableHead className="min-w-[14rem] text-center whitespace-nowrap">입금처</TableHead>
              <TableHead className="min-w-[10rem] border-l border-border bg-amber-100 px-2 py-2 text-center font-semibold whitespace-nowrap dark:bg-amber-950">
                작성일자
              </TableHead>
              <TableHead className="min-w-[10rem] bg-amber-100 px-2 py-2 text-center font-semibold whitespace-nowrap dark:bg-amber-950">
                화주명
              </TableHead>
              <TableHead className="min-w-[10rem] bg-amber-100 px-2 py-2 text-center font-semibold whitespace-nowrap dark:bg-amber-950">
                합계 금액
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {unbilledInvoiceStats.count === 0 && (
              <TableRow>
                <TableCell colSpan={unbilledConfirmTableColSpan} className="py-6 text-center text-sm text-muted-foreground whitespace-nowrap">
                  미청구 건이 없습니다.
                </TableCell>
              </TableRow>
            )}
            {scheduledUnbilledRows.map((row, idx) => {
              const wfAmount = row.purchaseInvoiceId ? Number(invoiceWfAmounts[row.purchaseInvoiceId] || 0) : 0;
              const dateValue = scheduledSalesDates[row.id] ?? SALES_INVOICE_ISSUE_SCHEDULED;
              const amountValue = scheduledSalesAmounts[row.id] ?? "";
              const scheduledDate = isSalesIssueScheduled(dateValue);
              return (
                <TableRow
                  key={`confirm-scheduled-${row.id}`}
                  className={`h-[60px] bg-red-50/70 dark:bg-red-950/25 ${selectedScheduledIds.has(row.id) ? "bg-red-100/90 dark:bg-red-900/40" : ""}`}
                >
                  <TableCell className="text-center whitespace-nowrap">
                    <Checkbox
                      checked={selectedScheduledIds.has(row.id)}
                      onCheckedChange={(v) => toggleScheduledInvoice(row.id, v === true)}
                      aria-label={`${row.supplierName} 미청구 내역 선택`}
                    />
                  </TableCell>
                  <TableCell className="text-center text-muted-foreground whitespace-nowrap">{idx + 1}</TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatIssueDate(row.issueDate)}</TableCell>
                  <TableCell className="font-medium text-center whitespace-nowrap">
                    <div className="truncate" title={row.supplierName}>{row.supplierName}</div>
                    <div className="truncate text-xs text-muted-foreground">{formatBusinessNo(row.supplierBusinessNo) || "-"}</div>
                  </TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(row.supply)}</TableCell>
                  <WfColumn show={showUnbilledWfColumn}>
                    <TableCell className="text-center tabular-nums whitespace-nowrap"><WfCostAmount amount={wfAmount} /></TableCell>
                  </WfColumn>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(row.vat)}</TableCell>
                  <TableCell className="text-center tabular-nums font-semibold whitespace-nowrap">{formatKRW(row.total + wfAmount)}</TableCell>
                  <InvoiceRemarksCell text={row.remarks ?? ""} />
                  <TableCell className="text-center text-sm text-muted-foreground">-</TableCell>
                  <TableCell className="border-l border-border bg-amber-50/80 px-2 dark:bg-amber-950/25">
                    <SalesDatePicker
                      className="justify-center"
                      value={dateValue === SALES_INVOICE_ISSUE_SCHEDULED ? "발행예정" : dateValue}
                      onChange={(next) => setScheduledSalesDates((prev) => ({ ...prev, [row.id]: next }))}
                      onCommit={(next) =>
                        void commitScheduledSalesDate(
                          row.id,
                          next === "발행예정" ? SALES_INVOICE_ISSUE_SCHEDULED : next,
                        )
                      }
                      inputClassName="h-9 w-[120px] bg-background text-center tabular-nums"
                      buttonClassName="h-9 w-9 bg-background"
                    />
                  </TableCell>
                  <TableCell className="bg-amber-50/80 text-center whitespace-nowrap dark:bg-amber-950/25">
                    {row.shipperName || shipperName || "-"}
                  </TableCell>
                  <TableCell className="bg-amber-50/80 px-2 dark:bg-amber-950/25">
                    <Input
                      inputMode="numeric"
                      className="h-9 mx-auto w-[140px] bg-background text-right font-semibold tabular-nums"
                      placeholder={scheduledDate ? "청구일자 입력 시" : "금액"}
                      disabled={scheduledDate}
                      value={scheduledDate ? "" : formatAmountInput(amountValue)}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^\d.]/g, "");
                        setScheduledSalesAmounts((prev) => ({ ...prev, [row.id]: raw }));
                      }}
                      onBlur={(e) => {
                        if (isSalesIssueScheduled(scheduledSalesDates[row.id] ?? SALES_INVOICE_ISSUE_SCHEDULED)) return;
                        const raw = e.target.value.replace(/[^\d.]/g, "");
                        setScheduledSalesAmounts((prev) => ({ ...prev, [row.id]: raw }));
                        void commitScheduledSalesDate(
                          row.id,
                          scheduledSalesDates[row.id] ?? SALES_INVOICE_ISSUE_SCHEDULED,
                          raw,
                        );
                      }}
                    />
                    {row.salesSplits?.length ? (
                      <div className="mt-0.5 text-center text-[11px] text-muted-foreground">
                        이미 발행 {formatKRW(issuedSalesSplitTotal(row.salesSplits))} · 남은 장 금액 입력
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
            {unbilledInvoices.map((inv, idx) => {
              const line = lines[inv.id];
              const account = accounts.find((a) => a.id === line?.payee_account_id);
              const dateValue = unbilledSalesDates[inv.id] ?? "";
              const amountValue = plannedSalesForInvoice(inv);
              const scheduledDate = isSalesIssueScheduled(dateValue);
              return (
                <TableRow
                  key={`confirm-unbilled-${inv.id}`}
                  className={`h-[60px] bg-red-50/70 dark:bg-red-950/25 ${selectedUnbilledIds.has(inv.id) ? "bg-red-100/90 dark:bg-red-900/40" : ""}`}
                >
                  <TableCell className="text-center whitespace-nowrap">
                    <Checkbox
                      checked={selectedUnbilledIds.has(inv.id)}
                      onCheckedChange={(v) => toggleUnbilledInvoice(inv.id, v === true)}
                      aria-label={`${inv.supplier_name} 미청구 내역 선택`}
                    />
                  </TableCell>
                  <TableCell className="text-center text-muted-foreground whitespace-nowrap">
                    {scheduledUnbilledRows.length + idx + 1}
                  </TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatIssueDate(inv.issue_date)}</TableCell>
                  <TableCell className="font-medium text-center whitespace-nowrap">
                    <div className="truncate" title={inv.supplier_name}>{inv.supplier_name}</div>
                    <div className="truncate text-xs text-muted-foreground">{formatBusinessNo(inv.supplier_business_no) || "-"}</div>
                  </TableCell>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(inv.supply_amount)}</TableCell>
                  <WfColumn show={showUnbilledWfColumn}>
                    <TableCell className="text-center tabular-nums whitespace-nowrap"><WfCostAmount amount={invoiceWfAmounts[inv.id]} filePath={inv.wf_file_url} /></TableCell>
                  </WfColumn>
                  <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(inv.vat_amount)}</TableCell>
                  <TableCell className="text-center tabular-nums font-semibold whitespace-nowrap">
                    {formatKRW(invoicePurchaseGrandTotal(inv, invoiceWfAmounts))}
                  </TableCell>
                  <InvoiceRemarksCell text={invoiceRemarksText(inv)} />
                  <TableCell className="text-center text-sm">
                    {line ? formatPayeeLineForDisplay(line, account) : "-"}
                  </TableCell>
                  <TableCell className="border-l border-border bg-amber-50/80 px-2 dark:bg-amber-950/25">
                    <SalesDatePicker
                      className="justify-center"
                      value={dateValue === SALES_INVOICE_ISSUE_SCHEDULED ? "발행예정" : dateValue}
                      onChange={(next) => setUnbilledSalesDates((prev) => ({ ...prev, [inv.id]: next }))}
                      onCommit={(next) =>
                        void commitUnbilledSalesDate(
                          inv.id,
                          next === "발행예정" ? SALES_INVOICE_ISSUE_SCHEDULED : next,
                        )
                      }
                      inputClassName="h-9 w-[120px] bg-background text-center tabular-nums"
                      buttonClassName="h-9 w-9 bg-background"
                    />
                  </TableCell>
                  <TableCell className="bg-amber-50/80 text-center whitespace-nowrap dark:bg-amber-950/25">
                    {shipperName || "-"}
                  </TableCell>
                  <TableCell className="bg-amber-50/80 px-2 dark:bg-amber-950/25">
                    <Input
                      inputMode="numeric"
                      className="h-9 mx-auto w-[140px] bg-background text-right font-semibold tabular-nums"
                      placeholder={scheduledDate ? "청구일자 입력 시" : "금액"}
                      disabled={scheduledDate}
                      value={scheduledDate ? "" : formatAmountInput(amountValue)}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^\d.]/g, "");
                        setPlannedSalesAmounts((prev) => ({ ...prev, [inv.id]: raw }));
                      }}
                      onBlur={(e) => {
                        const date = unbilledSalesDates[inv.id] ?? "";
                        if (isSalesIssueScheduled(date)) return;
                        const raw = e.target.value.replace(/[^\d.]/g, "");
                        void (async () => {
                          await updatePlannedSalesAmount(inv.id, raw);
                          if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
                            await updatePlannedBillingMonth(inv.id, date.slice(0, 7));
                          }
                        })();
                      }}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
          {unbilledInvoiceStats.count > 0 && (
            <TableFooter className="bg-muted">
              <TableRow className="h-11 bg-muted hover:bg-muted border-t-2">
                <TableCell colSpan={4} className="text-center whitespace-nowrap">합계 · {unbilledInvoiceStats.count}건</TableCell>
                <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(unbilledInvoiceStats.supply)}</TableCell>
                <WfColumn show={showUnbilledWfColumn}>
                  <TableCell className={cn("text-center tabular-nums whitespace-nowrap", WF_COST_TEXT_CLASS)}>{formatKRW(unbilledInvoiceStats.wfTotal)}</TableCell>
                </WfColumn>
                <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(unbilledInvoiceStats.vat)}</TableCell>
                <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(unbilledInvoiceStats.total)}</TableCell>
                <TableCell />
                <TableCell colSpan={4} />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </div>
  );

  if (!draftHydrated) {
    return (
      <div>
        <PageHeader title="물류비용 청구서 작성" />
      </div>
    );
  }

  return (
    <>
    <Tabs
      value={step}
      onValueChange={changeStep}
      className="-my-6 flex h-svh flex-col overflow-hidden"
    >
        <div className="shrink-0 border-b bg-background pb-3 pt-6">
          <PageHeader title="물류비용 청구서 작성" />
          <div className="space-y-3">
          <TabsList className="w-full h-auto p-2 grid grid-cols-3 gap-1 bg-muted/60">
            {STEPS.map((s) => (
              <TabsTrigger
                key={s.value}
                value={s.value}
                disabled={
                  (s.value === "1" && !canGoToCostStep) ||
                  (s.value === "2" && !canGoToPayeeStep) ||
                  (s.value === "3" && !canOpenConfirmStep)
                }
                className="flex flex-col items-center gap-0.5 py-3 px-2 rounded-lg data-[state=active]:bg-background data-[state=active]:shadow-sm data-[state=active]:font-semibold"
              >
                <span className="text-[11px] uppercase tracking-wide text-muted-foreground data-[state=active]:text-primary">
                  {s.label}
                </span>
                <span className="text-sm">{s.title}</span>
              </TabsTrigger>
            ))}
          </TabsList>

          <div className="flex flex-nowrap items-center gap-3 overflow-x-auto rounded-xl border bg-card px-4 py-3 text-sm">
            <span className="shrink-0 text-sm text-muted-foreground">대상 월</span>
            <Select
              value={availableBillingMonths.includes(billingMonth) ? billingMonth : ""}
              onValueChange={handleBillingMonthChange}
              disabled={billingMonthCutoffsLoading || availableBillingMonths.length === 0}
            >
              <SelectTrigger className="h-10 w-[140px] shrink-0">
                <SelectValue placeholder={billingMonthCutoffsLoading ? "…" : "선택"} />
              </SelectTrigger>
              <SelectContent>
                {availableBillingMonths.map((m) => (
                  <SelectItem key={m} value={m}>
                    {formatYearMonth(m)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="mx-1 h-4 w-px shrink-0 bg-border" />
            <span className="shrink-0 text-sm text-muted-foreground">화주</span>
            <Popover
              open={shipperPickerOpen}
              onOpenChange={(open) => {
                setShipperPickerOpen(open);
                if (!open) setShipperSearch("");
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  role="combobox"
                  aria-expanded={shipperPickerOpen}
                  className="h-10 min-w-[260px] max-w-[400px] justify-between gap-2 px-3 font-normal"
                >
                  <span className={`truncate ${shipperName ? "font-medium" : "text-muted-foreground"}`}>
                    {shipperName
                      ? `${shipperName}${selectedShipper?.business_no ? ` · ${formatBusinessNo(selectedShipper.business_no)}` : ""}`
                      : "거래처명·사업자등록번호 검색"}
                  </span>
                  <ChevronsUpDown className="size-3.5 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[360px] p-0" align="start">
                <Command shouldFilter={false}>
                  <CommandInput
                    placeholder="거래처명 또는 사업자등록번호 검색"
                    value={shipperSearch}
                    onValueChange={setShipperSearch}
                  />
                  <CommandList>
                    {!shipperSearch.trim() ? (
                      <div className="px-3 py-6 text-center text-sm text-muted-foreground">
                        {companyTotal === 0 ? (
                          <Button variant="outline" size="sm" asChild>
                            <Link to="/companies">
                              <Building2 className="size-4" />
                              거래처 관리
                            </Link>
                          </Button>
                        ) : (
                          "거래처명 또는 사업자등록번호로 검색하세요"
                        )}
                      </div>
                    ) : shipperFetching ? (
                      <div className="px-3 py-6 text-center text-sm text-muted-foreground">검색 중...</div>
                    ) : shipperResults.length === 0 ? (
                      <div className="px-3 py-6 text-center text-sm text-muted-foreground">검색 결과가 없습니다</div>
                    ) : (
                      <CommandGroup heading={`검색 결과 ${shipperResults.length}건`}>
                        {shipperResults.map((c) => {
                          const selected = shipperId === c.id;
                          return (
                            <CommandItem
                              key={c.id}
                              value={c.id}
                              onSelect={() => selectShipper(c.id)}
                              className="flex items-start gap-2"
                            >
                              <Check className={`mt-0.5 size-4 shrink-0 ${selected ? "opacity-100" : "opacity-0"}`} />
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-medium">{c.name}</div>
                                <div className="tabular-nums text-xs text-muted-foreground">
                                  {formatBusinessNo(c.business_no) || "사업자등록번호 없음"}
                                </div>
                              </div>
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    )}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
            {isAdmin && (
              <>
                <span className="mx-1 h-4 w-px shrink-0 bg-border" />
                <span className="shrink-0 text-sm text-muted-foreground">담당자</span>
                <Popover
                  open={ownerPickerOpen}
                  onOpenChange={(open) => {
                    setOwnerPickerOpen(open);
                    if (!open) setOwnerSearch("");
                  }}
                >
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      role="combobox"
                      aria-expanded={ownerPickerOpen}
                      className="h-10 min-w-[220px] max-w-[320px] justify-between gap-2 px-3 font-normal"
                    >
                      <span className={`flex min-w-0 items-center gap-1.5 ${actingOwnerLabel ? "font-medium" : "text-muted-foreground"}`}>
                        <UserRound className="size-3.5 shrink-0 opacity-70" />
                        <span className="truncate">{actingOwnerLabel || "담당자 선택"}</span>
                      </span>
                      <ChevronsUpDown className="size-3.5 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[320px] p-0" align="start">
                    <Command shouldFilter={false}>
                      <CommandInput
                        placeholder="이름·팀·이메일 검색"
                        value={ownerSearch}
                        onValueChange={setOwnerSearch}
                      />
                      <CommandList>
                        {filteredStaffUsers.length === 0 ? (
                          <div className="px-3 py-6 text-center text-sm text-muted-foreground">
                            {activeStaffUsers.length === 0 ? "사용자 목록을 불러오는 중..." : "검색 결과가 없습니다"}
                          </div>
                        ) : (
                          <CommandGroup heading={`담당자 ${filteredStaffUsers.length}명`}>
                            {filteredStaffUsers.map((user) => {
                              const selected = effectiveOwnerId === user.id;
                              return (
                                <CommandItem
                                  key={user.id}
                                  value={user.id}
                                  onSelect={() => selectActingOwner(user.id)}
                                  className="flex items-start gap-2"
                                >
                                  <Check className={`mt-0.5 size-4 shrink-0 ${selected ? "opacity-100" : "opacity-0"}`} />
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate font-medium">{user.display_name}</div>
                                    <div className="truncate text-xs text-muted-foreground">
                                      {[user.team_name, user.email].filter(Boolean).join(" · ") || "계정 정보 없음"}
                                    </div>
                                  </div>
                                </CommandItem>
                              );
                            })}
                          </CommandGroup>
                        )}
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </>
            )}
          </div>
          {availableBillingMonths.length === 0 && !billingMonthCutoffsLoading && (
            <p className="text-xs text-destructive">
              마감으로 인해 선택 가능한 대상 월이 없습니다. 관리자에게 문의하세요.
            </p>
          )}
          </div>
        </div>

        <TabsContent
          value="1"
          className={`mt-0 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl transition-shadow ${ocrDragActive ? "ring-2 ring-primary ring-offset-4 ring-offset-background" : ""}`}
          onDragOver={handleOcrDragOver}
          onDragLeave={handleOcrDragLeave}
          onDrop={(e) => void handleOcrDrop(e)}
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-auto">
          {!shipperId && (
            <p className="rounded-lg border border-dashed bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
              상단에서 화주를 선택하면 당월 매입이 표시됩니다.
              {hasUnbilledWork ? " 미청구 내역은 화면 아래에서 확인할 수 있습니다." : ""}
              {isAdmin ? " 담당자를 고르면 그 계정의 청구내역·대시보드에 반영됩니다." : ""}
            </p>
          )}
          {ocrLoading && (
            <div className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2 text-sm text-foreground">
              <Sparkles className="size-4 animate-pulse text-primary" />
              {ocrProgress
                ? `OCR 분석 중 ${ocrProgress.done + 1}/${ocrProgress.total} · ${ocrProgress.current}`
                : "OCR 분석 중..."}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Input
              className="h-9 w-72 mr-auto"
              placeholder="공급자·사업자등록번호·품목·승인번호·금액 검색"
              value={costSearch}
              disabled={monthCostCount === 0}
              onChange={(e) => setCostSearch(e.target.value)}
            />
            <label>
              <input
                type="file"
                accept="application/pdf,image/*"
                multiple
                className="hidden"
                onChange={handleOcrInputChange}
                disabled={ocrLoading || !shipperId}
              />
              <Button asChild disabled={ocrLoading || !shipperId}>
                <span>
                  {ocrLoading ? (
                    <>
                      <Sparkles className="size-4 animate-pulse" />
                      분석 중...
                    </>
                  ) : (
                    <>
                      <Upload className="size-4" />
                      OCR 업로드
                    </>
                  )}
                </span>
              </Button>
            </label>
            <label>
              <input
                type="file"
                multiple
                className="hidden"
                onChange={handleOcrInputChange}
                disabled={ocrLoading || !shipperId}
                {...{ webkitdirectory: "", directory: "" }}
              />
              <Button asChild variant="outline" disabled={ocrLoading || !shipperId}>
                <span>
                  <FolderUp className="size-4" />
                  폴더 업로드
                </span>
              </Button>
            </label>
            {isAdmin && (
              <Button variant="outline" disabled={ocrLoading || !shipperId} onClick={() => setDraft({})}>
                <PenLine className="size-4" />
                수기 입력
              </Button>
            )}
            <Dialog open={!!draft && (!!draft.id || isAdmin)} onOpenChange={(open) => !open && setDraft(null)}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{draft?.id ? "매입계산서 수정" : "매입계산서 수기 입력"}</DialogTitle>
                  <DialogDescription>
                    작성일이 대상 월({formatYearMonth(billingMonth)})인 매입계산서만 등록할 수 있습니다.
                  </DialogDescription>
                </DialogHeader>
                {draft && (!!draft.id || isAdmin) && (
                  <ManualInvoiceForm
                    key={draft.id ?? "new"}
                    draft={draft}
                    billingMonth={billingMonth}
                    pending={saveInvoice.isPending}
                    onSubmit={(input) => saveInvoice.mutate(input)}
                  />
                )}
              </DialogContent>
            </Dialog>
            {ocrRequiredFieldHistory.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => setOcrRequiredFieldErrors(ocrRequiredFieldHistory)}
              >
                기재사항 오류 {ocrRequiredFieldHistory.length}개 파일 보기
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={visibleDeletableInvoices.length === 0 && visibleFireInsuranceItems.length === 0}
              onClick={selectAllDeletable}
            >
              {costSearchActive ? `검색 결과 ${visibleCostCount}건 선택` : "전체 선택"}
            </Button>
            <Button variant="outline" size="sm" disabled={selectedCostCount === 0} onClick={clearInvoiceSelection}>
              선택 해제
            </Button>
            <Button
              variant="outline"
              className="text-destructive hover:text-destructive"
              disabled={deletableSelectedCount === 0 || deleteInvoices.isPending}
              onClick={() => {
                const invoiceIds = [...selectedIds].filter((id) => !isManualCostEntryId(id));
                const fireIds = [...selectedIds].filter((id) => isFireInsuranceEntryId(id) && fireInsuranceItems[id]);
                if (invoiceIds.length === 0 && fireIds.length === 0) {
                  toast.error("삭제할 항목을 선택하세요");
                  return;
                }
                if (fireIds.length > 0) {
                  if (!confirm(`선택한 화재보험료 ${fireIds.length}건을 삭제할까요?`)) return;
                  setFireInsuranceItems((prev) => {
                    const next = { ...prev };
                    fireIds.forEach((id) => delete next[id]);
                    return next;
                  });
                  setSelectedIds((prev) => {
                    const next = new Set(prev);
                    fireIds.forEach((id) => next.delete(id));
                    return next;
                  });
                  setLines((prev) => {
                    const next = { ...prev };
                    fireIds.forEach((id) => delete next[id]);
                    return next;
                  });
                }
                if (invoiceIds.length > 0) requestDelete(invoiceIds);
              }}
            >
              <Trash2 className="size-4" />
              {deleteInvoices.isPending
                ? "삭제 중..."
                : `선택 삭제${deletableSelectedCount > 0 ? ` (${deletableSelectedCount})` : ""}`}
            </Button>
            <span className="text-sm text-muted-foreground">
              선택 {selectedCostCount}건
            </span>
          </div>

          <div className="rounded-2xl border bg-card">
            <Table className={COMPOSE_TABLE_FREEZE} containerClassName={`${COMPOSE_TABLE_SCROLL} rounded-2xl`}>
              <TableHeader className={`${COMPOSE_TH_STICKY} bg-card shadow-[0_1px_0_0_hsl(var(--border))] [&_th]:bg-card`}>
                <TableRow>
                  <TableHead className="w-12 text-center whitespace-nowrap">
                    <Checkbox
                      checked={allDeletableSelected}
                      disabled={visibleCostCount === 0}
                      onCheckedChange={(v) => toggleSelectAll(v === true)}
                      aria-label="전체 선택"
                    />
                  </TableHead>
                  <TableHead className="w-10 text-center whitespace-nowrap">연번</TableHead>
                  <TableHead className="text-center whitespace-nowrap">작성일</TableHead>
                  <TableHead className="text-center whitespace-nowrap">공급자</TableHead>
                  <TableHead className="text-center whitespace-nowrap">품목</TableHead>
                  <TableHead className="text-center whitespace-nowrap">공급가액</TableHead>
                  <TableHead className="h-auto py-1.5 text-center min-w-[132px] whitespace-nowrap">
                  <WfCostColumnLabel />
                </TableHead>
                  <TableHead className="text-center whitespace-nowrap">부가세</TableHead>
                  <TableHead className="text-center whitespace-nowrap">합계</TableHead>
                  <TableHead className="text-center whitespace-nowrap">총합계</TableHead>
                  <TableHead className="text-center whitespace-nowrap">파일</TableHead>
                  <TableHead className="w-20 text-center whitespace-nowrap"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleCostCount === 0 && (
                  <TableRow>
                    <TableCell colSpan={12} className="text-center text-sm text-muted-foreground py-12 whitespace-nowrap">
                      {monthCostCount > 0 && costSearchActive ? `'${costSearch.trim()}' 검색 결과가 없습니다` : "—"}
                    </TableCell>
                  </TableRow>
                )}
                {visibleMonthInvoices.map((inv, idx) => {
                  const used = usedInvoiceIds.has(inv.id);
                  const checked = selectedIds.has(inv.id);
                  const isDup = duplicateIds.has(inv.id);
                  const groupStart = idx > 0 && supplierGroupKey(inv) !== supplierGroupKey(visibleMonthInvoices[idx - 1]);
                  const wfAmount = Number(invoiceWfAmounts[inv.id] || 0);
                  const grandTotal = inv.total_amount + wfAmount;
                  return (
                    <TableRow
                      key={inv.id}
                      className={
                        [
                          "h-[60px]",
                          used && "opacity-50",
                          groupStart && "border-t-2 border-muted",
                          !used && isDup && "bg-amber-50/60 dark:bg-amber-950/20",
                        ]
                          .filter(Boolean)
                          .join(" ") || undefined
                      }
                    >
                      <TableCell className="text-center whitespace-nowrap">
                        <Checkbox
                          checked={checked}
                          disabled={used}
                          onCheckedChange={(v) => toggleInvoice(inv.id, v === true)}
                        />
                      </TableCell>
                      <TableCell className="text-center text-muted-foreground tabular-nums whitespace-nowrap">{idx + 1}</TableCell>
                      <TableCell className="text-center tabular-nums whitespace-nowrap">{formatIssueDate(inv.issue_date)}</TableCell>
                      <TableCell className="max-w-[220px] font-medium text-center whitespace-nowrap">
                        <div className="truncate" title={inv.supplier_name}>
                          {inv.supplier_name}
                        </div>
                        <div className="truncate text-xs text-muted-foreground tabular-nums">
                          {formatBusinessNo(inv.supplier_business_no) || "-"}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[260px] text-muted-foreground text-center">
                        <div className="line-clamp-2 break-words" title={inv.item_name ?? undefined}>
                          {inv.item_name}
                        </div>
                      </TableCell>
                      <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(inv.supply_amount)}</TableCell>
                      <TableCell className="text-center whitespace-nowrap">
                        <Input
                          inputMode="numeric"
                          className={cn("h-9 w-[108px] mx-auto text-center tabular-nums", WF_COST_TEXT_CLASS)}
                          placeholder="0"
                          disabled={used}
                          value={formatAmountInput(invoiceWfAmounts[inv.id] ?? "")}
                          onChange={(e) => setInvoiceWfAmount(inv.id, e.target.value)}
                        />
                        <WfSupportingFileButton
                          required={wfSupportingFileRequired(wfAmount)}
                          path={inv.wf_file_url}
                          pendingName={stashedWfFileNames[inv.id]}
                          disabled={used}
                          onSelectFile={(file) => attachWfSupportingFile(inv.id, file)}
                        />
                      </TableCell>
                      <TableCell className={vatMismatchClass(inv.supply_amount, inv.vat_amount, { base: "text-center tabular-nums" })}>
                        {formatKRW(inv.vat_amount)}
                      </TableCell>
                      <TableCell className="text-center tabular-nums font-semibold whitespace-nowrap">{formatKRW(inv.total_amount)}</TableCell>
                      <TableCell className="text-center tabular-nums font-semibold whitespace-nowrap">{formatKRW(grandTotal)}</TableCell>
                      <TableCell className="text-center whitespace-nowrap">
                        <InvoiceFileNamePopover path={inv.source_file_url} pendingName={stashedFileNames[inv.id]} />
                      </TableCell>
                      <TableCell className="text-center whitespace-nowrap">
                        {!used && (
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              title="삭제"
                              disabled={deleteInvoices.isPending}
                              onClick={() => requestDelete([inv.id])}
                            >
                              <Trash2 className="size-4 text-muted-foreground" />
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {visibleFireInsuranceItems.map((item, idx) => {
                  const checked = selectedIds.has(item.id);
                  const total = item.supply_amount + item.vat_amount;
                  const rowNum = visibleMonthInvoices.length + idx + 1;
                  return (
                    <TableRow key={item.id} className="h-[60px]">
                      <TableCell className="text-center whitespace-nowrap">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => toggleFireInsurance(item.id, v === true)}
                        />
                      </TableCell>
                      <TableCell className="text-center text-muted-foreground tabular-nums whitespace-nowrap">{rowNum}</TableCell>
                      <TableCell className="text-center tabular-nums whitespace-nowrap">{formatIssueDate(item.issue_date)}</TableCell>
                      <TableCell className="max-w-[220px] font-medium text-center whitespace-nowrap">
                        <div className="truncate" title={FIRE_INSURANCE_SUPPLIER_NAME}>
                          {FIRE_INSURANCE_SUPPLIER_NAME}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">화재보험료</div>
                      </TableCell>
                      <TableCell className="max-w-[260px] text-muted-foreground text-center">
                        <div className="line-clamp-2 break-words" title={item.memo || undefined}>
                          {item.memo || "-"}
                        </div>
                      </TableCell>
                      <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(item.supply_amount)}</TableCell>
                      <TableCell className="text-center whitespace-nowrap">
                        <WfCostAmount amount={0} />
                      </TableCell>
                      <TableCell className={vatMismatchClass(item.supply_amount, item.vat_amount, { base: "text-center tabular-nums" })}>
                        {formatKRW(item.vat_amount)}
                      </TableCell>
                      <TableCell className="text-center tabular-nums font-semibold whitespace-nowrap">{formatKRW(total)}</TableCell>
                      <TableCell className="text-center tabular-nums font-semibold whitespace-nowrap">{formatKRW(total)}</TableCell>
                      <TableCell className="text-center whitespace-nowrap text-muted-foreground">-</TableCell>
                      <TableCell className="text-center whitespace-nowrap">
                        <div className="flex justify-end">
                          <Button
                            variant="ghost"
                            size="icon"
                            title="삭제"
                            onClick={() => deleteFireInsuranceItem(item.id)}
                          >
                            <Trash2 className="size-4 text-muted-foreground" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
              {visibleCostCount > 0 && (
                <TableFooter className="bg-muted">
                  <TableRow className="h-11 bg-muted hover:bg-muted border-t-2">
                    <TableCell colSpan={5} className="text-center whitespace-nowrap">
                      {costSearchActive ? `검색 합계 · ${visibleCostCount}건 / 전체 ${monthCostCount}건` : `합계 · ${monthCostCount}건`}
                    </TableCell>
                    <TableCell className="text-center tabular-nums whitespace-nowrap">
                      {formatKRW(combinedMonthStats.supply)}
                    </TableCell>
                    <TableCell className={cn("text-center tabular-nums whitespace-nowrap", WF_COST_TEXT_CLASS)}>
                      {formatKRW(combinedMonthStats.wfTotal)}
                    </TableCell>
                    <TableCell className="text-center tabular-nums whitespace-nowrap">
                      {formatKRW(combinedMonthStats.vat)}
                    </TableCell>
                    <TableCell className="text-center tabular-nums whitespace-nowrap">
                      {formatKRW(combinedMonthStats.invoiceTotal)}
                    </TableCell>
                    <TableCell className="text-center tabular-nums whitespace-nowrap">
                      {formatKRW(combinedMonthStats.total)}
                    </TableCell>
                    <TableCell colSpan={2} />
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>
          {hasUnbilledWork ? unbilledSection : null}
          </div>
          <div className="shrink-0 bg-background pb-8 pt-3">
          <StepMoveBar
            next={
              <Button onClick={goNext} disabled={!canGoToPayeeStep && !canSkipToConfirm}>
                {canSkipToConfirm ? (
                  <>
                    Step 3. 청구 확인 <ChevronRight className="size-4" />
                  </>
                ) : (
                  <>
                    Step 2. 지급처 선택 <ChevronRight className="size-4" />
                  </>
                )}
              </Button>
            }
          />
          </div>
        </TabsContent>

        <TabsContent value="2" className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 space-y-4 overflow-auto">
          {accountsLoadError && (
            <p className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              가상계좌 목록을 불러오지 못했습니다. {errorToMessage(accountsError)} 페이지를 새로고침하거나 계좌 관리에서
              목록이 보이는지 확인해 주세요.
            </p>
          )}
          {!canGoToPayeeStep ? (
            <div className="rounded-2xl border border-dashed bg-muted/30 p-12 text-center">
              <p className="text-muted-foreground">—</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  className="h-9 w-64"
                  placeholder="공급자 상호·사업자등록번호 검색"
                  value={payeeSearch}
                  onChange={(e) => setPayeeSearch(e.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={payeeFilteredEntries.length === 0}
                  onClick={() => togglePayeeBulkAll(true)}
                >
                  {payeeSearch.trim() ? `검색 결과 ${payeeFilteredEntries.length}건 선택` : "전체 선택"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={payeeBulkIds.size === 0}
                  onClick={() => setPayeeBulkIds(new Set())}
                >
                  선택 해제
                </Button>
                <span className="ml-auto text-sm text-muted-foreground">
                  {payeeStepEntries.length}건 · 미입력 {payeeStepEntries.length - payeeSelectedCount} · 선택{" "}
                  {payeeBulkIds.size}건
                </span>
                <Button
                  type="button"
                  disabled={payeeBulkIds.size === 0}
                  onClick={() => setPayeeBulkOpen(true)}
                >
                  <Copy className="size-4" />
                  일괄 적용{payeeBulkIds.size > 0 ? ` (${payeeBulkIds.size})` : ""}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                예금주명 옆 돋보기로 매입처·옵스 등록 계좌를 찾거나, 체크한 뒤 오른쪽 위 일괄 적용으로 여러 건에 한 번에 넣습니다.
              </p>
              <Dialog open={payeeBulkOpen} onOpenChange={setPayeeBulkOpen}>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>일괄 적용 · {payeeBulkIds.size}건</DialogTitle>
                    <p className="text-xs text-muted-foreground">
                      대상 공급자:{" "}
                      {payeeBulkSupplierNames.length <= 3
                        ? payeeBulkSupplierNames.join(", ")
                        : `${payeeBulkSupplierNames.slice(0, 3).join(", ")} 외 ${payeeBulkSupplierNames.length - 3}곳`}
                    </p>
                  </DialogHeader>
                  <div className="grid grid-cols-1 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">구분</Label>
                    <Select
                      value={bulkPayeeKind}
                      onValueChange={(v) => {
                        const kind = v as "supplier" | "ops";
                        setBulkPayeeKind(kind);
                        setBulkPayeeBank("");
                        setBulkPayeeAccount("");
                        setBulkPayeeHolder("");
                        setBulkOpsAccountId(null);
                      }}
                    >
                      <SelectTrigger className="h-10">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="supplier">매입처</SelectItem>
                        <SelectItem value="ops">옵스</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">예금주명</Label>
                    {bulkPayeeKind === "ops" ? (
                      <AccountHolderSearchField
                        value={virtualAccounts.find((account) => account.id === bulkOpsAccountId)?.payee_name ?? ""}
                        accounts={virtualAccounts}
                        banks={banks}
                        recentItems={[]}
                        variant="ops"
                        preferredName={payeeBulkSupplierNames.length === 1 ? payeeBulkSupplierNames[0] : ""}
                        inputClassName="h-10"
                        onChange={() => {}}
                        onPick={(payee) => {
                          if (payee.account_id) setBulkOpsAccountId(payee.account_id);
                        }}
                      />
                    ) : (
                      <AccountHolderSearchField
                        value={bulkPayeeHolder}
                        accounts={directAccounts}
                        banks={banks}
                        recentItems={recentPayees}
                        preferredName={payeeBulkSupplierNames.length === 1 ? payeeBulkSupplierNames[0] : ""}
                        inputClassName="h-10"
                        onChange={setBulkPayeeHolder}
                        onPick={(payee) => {
                          setBulkPayeeBank(payee.bank_name);
                          setBulkPayeeAccount(payee.account_number);
                          setBulkPayeeHolder(payee.account_holder);
                        }}
                      />
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">은행</Label>
                    {bulkPayeeKind === "ops" ? (
                      <div className="flex h-10 items-center rounded-md border bg-muted/40 px-3 text-sm font-medium">
                        {VIRTUAL_ACCOUNT_BANK}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <DirectAccountPicker
                          accounts={directAccounts}
                          banks={banks}
                          preferredName={payeeBulkSupplierNames.length === 1 ? payeeBulkSupplierNames[0] : ""}
                          onPick={(account) => {
                            const bankName =
                              banks.find((b) => accountMatchesBank(account.bank_name, b.name))?.name ??
                              account.bank_name;
                            setBulkPayeeBank(bankName);
                            setBulkPayeeAccount((account.account_number ?? "").replace(/\D/g, ""));
                            setBulkPayeeHolder(account.account_holder?.trim() || account.payee_name);
                          }}
                        />
                        <RecentSupplierPayeePicker
                          items={recentPayees}
                          preferredName={payeeBulkSupplierNames.length === 1 ? payeeBulkSupplierNames[0] : ""}
                          onPick={(payee) => {
                            setBulkPayeeBank(payee.bank_name);
                            setBulkPayeeAccount(payee.account_number);
                            setBulkPayeeHolder(payee.account_holder);
                          }}
                        />
                        <BankSelect
                          banks={banks}
                          showAdd={false}
                          className="h-10 w-full"
                          value={bulkPayeeBank}
                          onChange={(bankName) => {
                            setBulkPayeeBank(bankName);
                            setBulkPayeeAccount("");
                            setBulkPayeeHolder("");
                          }}
                        />
                      </div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">계좌번호</Label>
                    {bulkPayeeKind === "ops" ? (
                      <div className="flex h-10 items-center rounded-md border bg-muted/40 px-3 text-sm font-medium tabular-nums">
                        {(() => {
                          const account = virtualAccounts.find((item) => item.id === bulkOpsAccountId);
                          return account
                            ? formatAccountNumber(VIRTUAL_ACCOUNT_BANK, account.account_number)
                            : "예금주명에서 가상계좌를 선택하세요";
                        })()}
                      </div>
                    ) : (
                      <Input
                        className="h-10 text-sm tabular-nums"
                        placeholder="계좌번호 입력"
                        value={formatAccountNumber(bulkPayeeBank, bulkPayeeAccount)}
                        disabled={!bulkPayeeBank}
                        onChange={(e) => setBulkPayeeAccount(e.target.value.replace(/\D/g, ""))}
                      />
                    )}
                  </div>
                </div>
                  <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setPayeeBulkOpen(false)}>
                      취소
                    </Button>
                    <Button type="button" onClick={applyPayeeBulk}>
                      일괄 적용
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              <div className="rounded-2xl border bg-card">
                <Table className={COMPOSE_TABLE_FREEZE} containerClassName={`${COMPOSE_TABLE_SCROLL} rounded-2xl`}>
                  <TableHeader className={`${COMPOSE_TH_STICKY} bg-card shadow-[0_1px_0_0_hsl(var(--border))]`}>
                    <TableRow className="hover:bg-card">
                      <TableHead rowSpan={2} className="w-10 align-middle bg-card text-center whitespace-nowrap">
                        <Checkbox
                          checked={allPayeeBulkSelected}
                          onCheckedChange={(v) => togglePayeeBulkAll(v === true)}
                          aria-label="전체 선택"
                        />
                      </TableHead>
                      <TableHead rowSpan={2} className="w-10 text-center align-middle bg-card whitespace-nowrap">연번</TableHead>
                      <TableHead rowSpan={2} className="text-center align-middle bg-card whitespace-nowrap">작성일</TableHead>
                      <TableHead rowSpan={2} className="align-middle bg-card text-center whitespace-nowrap">공급자</TableHead>
                      <TableHead rowSpan={2} className="align-middle text-center bg-card min-w-[110px] whitespace-nowrap">
                        공급가액
                      </TableHead>
                      <WfColumn show={showWfColumn}>
                        <TableHead rowSpan={2} className="h-auto py-1.5 align-middle text-center bg-card min-w-[132px] whitespace-nowrap">
                          <WfCostColumnLabel />
                        </TableHead>
                      </WfColumn>
                      <TableHead rowSpan={2} className="align-middle text-center bg-card min-w-[100px] whitespace-nowrap">
                        세액
                      </TableHead>
                      <TableHead rowSpan={2} className="align-middle text-center bg-card min-w-[120px] whitespace-nowrap">
                        {showWfColumn ? "총합계(대납비용 포함)" : "총합계"}
                      </TableHead>
                      <TableHead colSpan={4} className="border-l border-border bg-amber-100 text-center font-semibold shadow-[inset_0_-1px_0_0_hsl(var(--border))] whitespace-nowrap dark:bg-amber-950">
                        지급처
                      </TableHead>
                    </TableRow>
                    <TableRow className="hover:bg-card">
                      <TableHead className="min-w-[120px] border-l border-border bg-amber-100 text-center font-semibold whitespace-nowrap dark:bg-amber-950">구분</TableHead>
                      <TableHead className="min-w-[180px] bg-amber-100 font-semibold text-center whitespace-nowrap dark:bg-amber-950">예금주명</TableHead>
                      <TableHead className="min-w-[150px] bg-amber-100 font-semibold text-center whitespace-nowrap dark:bg-amber-950">은행</TableHead>
                      <TableHead className="min-w-[200px] bg-amber-100 font-semibold text-center whitespace-nowrap dark:bg-amber-950">계좌번호</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payeeFilteredEntries.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={payeeTableColSpan} className="py-10 text-center text-sm text-muted-foreground whitespace-nowrap">
                          검색 결과가 없습니다
                        </TableCell>
                      </TableRow>
                    )}
                    {payeeFilteredEntries.map((entry, idx) => {
                      const line = lineForEntry(entry);
                      const payeeKind = line.payee_kind ?? "supplier";
                      const selectedAccount = line.payee_kind === "ops" ? accounts.find((a) => a.id === line.payee_account_id) : undefined;
                      const payeeBankName = resolvePayeeBankName(line, selectedAccount, banks);
                      const kindBadge = entry.kind === "fire_insurance" ? entryKindBadge(entry) : null;
                      const grandTotal = entryPayeeGrandTotal(entry, invoiceWfAmounts);
                      return (
                        <TableRow key={entry.id} className="h-auto">
                          <TableCell className="align-middle text-center whitespace-nowrap">
                            <Checkbox
                              checked={payeeBulkIds.has(entry.id)}
                              onCheckedChange={(v) => togglePayeeBulk(entry.id, v === true)}
                              aria-label={`${entrySupplierName(entry)} 일괄 적용 선택`}
                            />
                          </TableCell>
                          <TableCell className="text-center text-muted-foreground align-middle whitespace-nowrap">{idx + 1}</TableCell>
                          <TableCell className="text-center text-sm text-muted-foreground align-middle tabular-nums whitespace-nowrap">{formatIssueDate(entryIssueDate(entry))}</TableCell>
                          <TableCell className="align-middle text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1 font-medium">
                              {entrySupplierName(entry)}
                              {kindBadge && <Badge variant="outline">{kindBadge}</Badge>}
                            </div>
                            <div className="text-xs text-muted-foreground">{entrySubLabel(entry, invoices)}</div>
                          </TableCell>
                          <TableCell className="text-center tabular-nums text-sm align-middle whitespace-nowrap">
                            {formatKRW(entrySupplyAmount(entry))}
                          </TableCell>
                          <WfColumn show={showWfColumn}>
                            <TableCell className="text-center tabular-nums text-sm align-middle whitespace-nowrap">
                              <WfCostAmount amount={entryWfAmount(entry, invoiceWfAmounts)} filePath={entryWfFilePath(entry)} />
                            </TableCell>
                          </WfColumn>
                          <TableCell className="text-center tabular-nums text-sm align-middle whitespace-nowrap">
                            {formatKRW(entryVatAmount(entry))}
                          </TableCell>
                          <TableCell className="text-center tabular-nums text-sm font-semibold align-middle whitespace-nowrap">
                            {formatKRW(grandTotal)}
                          </TableCell>

                          <TableCell className="align-middle border-l border-border bg-amber-50/80 text-center hover:bg-amber-50/80 dark:bg-amber-950/25">
                            <Select
                              value={payeeKind}
                              onValueChange={(v) => {
                                const kind = v as "supplier" | "ops";
                                updateLine(entry.id, {
                                  payee_kind: kind,
                                  payee_account_id: null,
                                  payee_bank_name: null,
                                  payee_account_number: null,
                                  payee_account_holder: null,
                                  payment_type: kind === "ops" ? "virtual_account" : "direct",
                                });
                              }}
                            >
                              <SelectTrigger className="h-9 w-[96px] bg-white">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="supplier">매입처</SelectItem>
                                <SelectItem value="ops">옵스</SelectItem>
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell className="align-middle bg-amber-50/80 hover:bg-amber-50/80 dark:bg-amber-950/25">
                            {payeeKind === "ops" ? (
                              <AccountHolderSearchField
                                value={selectedAccount?.payee_name ?? ""}
                                accounts={virtualAccounts}
                                banks={banks}
                                recentItems={[]}
                                variant="ops"
                                preferredName={entrySupplierName(entry)}
                                onChange={() => {}}
                                onPick={(payee) =>
                                  updateLine(entry.id, {
                                    payee_kind: "ops",
                                    payee_account_id: payee.account_id,
                                    payee_bank_name: null,
                                    payee_account_number: null,
                                    payee_account_holder: null,
                                    payment_type: "virtual_account",
                                  })
                                }
                              />
                            ) : (
                              <AccountHolderSearchField
                                value={line.payee_account_holder ?? ""}
                                accounts={directAccounts}
                                banks={banks}
                                recentItems={recentPayees}
                                preferredName={entrySupplierName(entry)}
                                onChange={(holder) =>
                                  updateLine(entry.id, {
                                    payee_kind: "supplier",
                                    payee_account_holder: holder,
                                    payment_type: "direct",
                                  })
                                }
                                onPick={(payee) =>
                                  updateLine(entry.id, {
                                    payee_kind: "supplier",
                                    payee_bank_name: payee.bank_name,
                                    payee_account_number: payee.account_number,
                                    payee_account_holder: payee.account_holder,
                                    payee_account_id: null,
                                    payment_type: "direct",
                                  })
                                }
                              />
                            )}
                          </TableCell>
                          <TableCell className="align-middle bg-amber-50/80 hover:bg-amber-50/80 dark:bg-amber-950/25">
                            {payeeKind === "ops" ? (
                              <div className="flex h-9 items-center justify-center rounded-md border bg-white px-2 text-sm">
                                {VIRTUAL_ACCOUNT_BANK}
                              </div>
                            ) : (
                              <BankSelect
                                banks={banks}
                                showAdd={false}
                                className="h-9 w-full min-w-[120px] bg-white"
                                value={payeeBankName}
                                onChange={(bankName) =>
                                  updateLine(entry.id, {
                                    payee_kind: "supplier",
                                    payee_bank_name: bankName,
                                    payee_account_number: null,
                                    payee_account_holder: null,
                                    payee_account_id: null,
                                    payment_type: "direct",
                                  })
                                }
                              />
                            )}
                          </TableCell>
                          <TableCell className="align-middle bg-amber-50/80 hover:bg-amber-50/80 dark:bg-amber-950/25">
                            {payeeKind === "ops" ? (
                              <div className="flex h-9 items-center justify-center rounded-md border bg-white px-2 text-sm tabular-nums">
                                {selectedAccount
                                  ? formatAccountNumber(VIRTUAL_ACCOUNT_BANK, selectedAccount.account_number)
                                  : "계좌번호"}
                              </div>
                            ) : (
                              <Input
                                className="h-9 bg-white text-sm tabular-nums"
                                placeholder="계좌번호"
                                value={formatAccountNumber(payeeBankName, line.payee_account_number)}
                                disabled={!payeeBankName}
                                onChange={(e) =>
                                  updateLine(entry.id, {
                                    payee_kind: "supplier",
                                    payee_account_number: e.target.value.replace(/\D/g, ""),
                                    payment_type: "direct",
                                  })
                                }
                              />
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                  {payeeFilteredEntries.length > 0 && (
                    <TableFooter className="bg-muted">
                      <TableRow className="h-11 bg-muted hover:bg-muted border-t-2">
                        <TableCell colSpan={4} className="text-center whitespace-nowrap">
                          합계{payeeSearch.trim() ? " (검색 결과)" : ""} · {payeeFilteredEntries.length}건
                        </TableCell>
                        <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(payeeListTotals.supply)}</TableCell>
                        <WfColumn show={showWfColumn}>
                          <TableCell className={cn("text-center tabular-nums whitespace-nowrap", WF_COST_TEXT_CLASS)}>{formatKRW(payeeListTotals.wf)}</TableCell>
                        </WfColumn>
                        <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(payeeListTotals.vat)}</TableCell>
                        <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(payeeListTotals.total)}</TableCell>
                        <TableCell colSpan={4} />
                      </TableRow>
                    </TableFooter>
                  )}
                </Table>
              </div>
            </>
          )}
          {hasUnbilledWork ? unbilledPayeeSection : null}
          </div>
          <div className="shrink-0 bg-background pb-8 pt-3">
          <StepMoveBar
            prev={<Button variant="outline" onClick={goPrev}><ChevronLeft className="size-4" />Step 1. 비용 항목</Button>}
            next={
              <Button onClick={goNext} disabled={!canGoToConfirmStep}>
                Step 3. 청구 확인 <ChevronRight className="size-4" />
              </Button>
            }
          />
          </div>
        </TabsContent>

        <TabsContent value="3" className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 space-y-4 overflow-auto">
          {!showCurrentConfirmTable && !hasUnbilledWork ? (
            <div className="rounded-2xl border border-dashed bg-muted/30 p-12 text-center">
              <p className="text-muted-foreground">—</p>
            </div>
          ) : null}
          {showCurrentConfirmTable ? (
              <div className="rounded-2xl border bg-card">
                <Table className={COMPOSE_TABLE_FREEZE} containerClassName={`${COMPOSE_TABLE_SCROLL} rounded-2xl`}>
                  <TableHeader className={`${COMPOSE_TH_STICKY} bg-card shadow-[0_1px_0_0_hsl(var(--border))]`}>
                    <TableRow className="hover:bg-card">
                      <TableHead className="w-10 bg-card text-center align-middle whitespace-nowrap">
                        <Checkbox
                          checked={allSalesBillingSelected}
                          onCheckedChange={(v) => toggleSalesBillingAll(v === true)}
                          aria-label="전체 선택"
                        />
                      </TableHead>
                      <TableHead className="w-14 bg-card text-center align-middle whitespace-nowrap border-b border-border">
                        연번
                      </TableHead>
                      <TableHead className="bg-card text-center align-middle whitespace-nowrap border-b border-border">
                        작성일자
                      </TableHead>
                      <TableHead className="bg-card text-center align-middle whitespace-nowrap border-b border-border">
                        공급자
                      </TableHead>
                      <TableHead className="bg-card text-center align-middle whitespace-nowrap border-b border-border">
                        공급가액
                      </TableHead>
                      <WfColumn show={showWfColumn}>
                        <TableHead className="h-auto py-1.5 bg-card text-center align-middle min-w-[132px] whitespace-nowrap border-b border-border">
                          <WfCostColumnLabel />
                        </TableHead>
                      </WfColumn>
                      <TableHead className="bg-card text-center align-middle whitespace-nowrap border-b border-border">
                        세액
                      </TableHead>
                      <TableHead className="bg-card text-center align-middle whitespace-nowrap border-b border-border">
                        매입 총합계
                      </TableHead>
                      <TableHead className="min-w-[10rem] bg-card text-center align-middle whitespace-nowrap border-b border-border">
                        비고
                      </TableHead>
                      <TableHead className="min-w-[11rem] bg-card text-center align-middle whitespace-nowrap border-l border-muted border-b border-border">
                        입금처
                      </TableHead>
                      <TableHead className="min-w-[8rem] w-[12%] border-l border-border bg-amber-100 px-2 py-2 text-center font-semibold align-middle whitespace-nowrap border-b border-border dark:bg-amber-950">
                        작성일자
                      </TableHead>
                      <TableHead className="min-w-[7rem] bg-amber-100 px-2 py-2 text-center font-semibold align-middle whitespace-nowrap border-b border-border dark:bg-amber-950">
                        화주명
                      </TableHead>
                      <TableHead className="min-w-[8rem] bg-amber-100 px-2 py-2 text-center font-semibold align-middle whitespace-nowrap border-b border-border dark:bg-amber-950">
                        공급가액
                      </TableHead>
                      <TableHead className="min-w-[8rem] w-[12%] bg-amber-100 px-2 py-2 text-center font-semibold align-middle whitespace-nowrap border-b border-border dark:bg-amber-950">
                        합계 금액
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {billingTableRows.map((tableRow, idx) => {
                      const { entry, rowNum } = tableRow;
                      const line = lineForEntry(entry);
                      const account = accounts.find((a) => a.id === line?.payee_account_id);
                      const kindBadge = entry.kind === "fire_insurance" ? entryKindBadge(entry) : null;
                      const grandTotal = entryPayeeGrandTotal(entry, invoiceWfAmounts);
                      const supplyAmount = entrySupplyAmount(entry);
                      const wfAmount = entryWfAmount(entry, invoiceWfAmounts);
                      const payeeSpan = payeeDestinationSpan(billingTableRows, idx, lines);
                      const groupStart =
                        idx > 0 &&
                        payeeSpanKey(entry, lines[entry.id]) !==
                          payeeSpanKey(billingTableRows[idx - 1].entry, lines[billingTableRows[idx - 1].entry.id]);
                      const group = tableRow.billingGroup;
                      const groupParts = group
                        ? representativeSalesParts(group.entries, (item) => lineSalesParts(lines[item.id]))
                        : [];
                      const groupAnchorId = group?.entries[0]?.id ?? entry.id;
                      const parts = group ? [] : lineSalesParts(lines[entry.id]);
                      const splitCount = Math.max(1, parts.length);
                      const targets = group ? group.entries : [entry];
                      const done = group
                        ? isGroupSalesComplete(group.entries, lines, invoiceWfAmounts)
                        : isMergedSalesLineComplete(entry, lines, invoiceWfAmounts);
                      const amount = displayedSalesAmount(entry, group, lines, invoiceWfAmounts);
                      const date = lines[entry.id]?.sales_issue_date ?? "";
                      const scheduled = isSalesIssueScheduled(date);
                      const groupPartial = group
                        ? group.entries.some(
                            (item) =>
                              !!lines[item.id]?.sales_partial || splitHasPartial(lineSalesParts(lines[item.id])),
                          )
                        : !!lines[entry.id]?.sales_partial || splitHasPartial(parts);
                      const billedPurchase = displayedBilledPurchase(entry, group, lines, invoiceWfAmounts);

                      return (
                        <Fragment key={entry.id}>
                          {Array.from({ length: splitCount }, (_, splitIndex) => {
                            const split = parts[splitIndex];
                            const isFirstSplit = splitIndex === 0;
                            const selected =
                              !!split &&
                              editingSalesSplit?.entryId === entry.id &&
                              editingSalesSplit.index === splitIndex;
                            return (
                              <TableRow
                                key={`${entry.id}-${splitIndex}`}
                                className={
                                  isFirstSplit && groupStart ? "h-[60px] border-t-2 border-muted" : "h-[60px]"
                                }
                              >
                                {isFirstSplit ? (
                                  <>
                                    <TableCell
                                      rowSpan={splitCount}
                                      className="align-middle text-center whitespace-nowrap"
                                    >
                                      <Checkbox
                                        checked={salesBillingIds.has(entry.id)}
                                        onCheckedChange={(v) => toggleSalesBilling(entry.id, v === true)}
                                        aria-label={`${entrySupplierName(entry)} 청구 선택`}
                                      />
                                    </TableCell>
                                    <TableCell
                                      rowSpan={splitCount}
                                      className="align-middle text-center tabular-nums whitespace-nowrap"
                                    >
                                      {rowNum}
                                    </TableCell>
                                    <TableCell
                                      rowSpan={splitCount}
                                      className="align-middle text-center tabular-nums whitespace-nowrap"
                                    >
                                      {formatIssueDate(entryIssueDate(entry))}
                                    </TableCell>
                                    <TableCell
                                      rowSpan={splitCount}
                                      className="align-middle font-medium text-center whitespace-nowrap"
                                    >
                                      <div className="flex items-center justify-center gap-1">
                                        {entrySupplierName(entry)}
                                        {kindBadge && <Badge variant="outline">{kindBadge}</Badge>}
                                      </div>
                                      <div className="text-xs font-normal text-muted-foreground">
                                        {entrySubLabel(entry, invoices)}
                                      </div>
                                    </TableCell>
                                    <TableCell
                                      rowSpan={splitCount}
                                      className="align-middle text-center tabular-nums whitespace-nowrap"
                                    >
                                      {formatKRW(supplyAmount)}
                                    </TableCell>
                                    <WfColumn show={showWfColumn}>
                                      <TableCell
                                        rowSpan={splitCount}
                                        className="align-middle text-center tabular-nums whitespace-nowrap"
                                      >
                                        <WfCostAmount amount={wfAmount} filePath={entryWfFilePath(entry)} />
                                      </TableCell>
                                    </WfColumn>
                                    <TableCell
                                      rowSpan={splitCount}
                                      className={vatMismatchClass(entrySupplyAmount(entry), entryVatAmount(entry), {
                                        base: "align-middle text-center tabular-nums whitespace-nowrap",
                                      })}
                                    >
                                      {formatKRW(entryVatAmount(entry))}
                                    </TableCell>
                                    <TableCell
                                      rowSpan={splitCount}
                                      className="align-middle text-center tabular-nums font-semibold whitespace-nowrap"
                                    >
                                      {formatKRW(grandTotal)}
                                    </TableCell>
                                    <InvoiceRemarksCell text={entryRemarks(entry)} rowSpan={splitCount} />
                                    {payeeSpan.isFirst ? (
                                      <TableCell
                                        rowSpan={payeeSpan.rowSpan}
                                        className="align-middle min-w-[11rem] px-2 text-center text-sm leading-snug border-l border-muted"
                                      >
                                        {line ? formatPayeeLineForDisplay(line, account) : "-"}
                                      </TableCell>
                                    ) : null}
                                  </>
                                ) : null}
                                {group && !group.isFirst
                                  ? null
                                  : split ? (
                                      <>
                                        <TableCell
                                          className={cn(
                                            "align-middle min-w-[8rem] w-[12%] px-2 border-l border-border bg-amber-50/80 text-center tabular-nums whitespace-nowrap hover:bg-amber-50/80 dark:bg-amber-950/25",
                                            splitIndex > 0 && "border-t border-border",
                                          )}
                                        >
                                          <div className="flex items-center justify-center gap-0.5">
                                            <Button
                                              type="button"
                                              variant="ghost"
                                              size="icon"
                                              className="size-6 text-muted-foreground hover:text-destructive"
                                              aria-label={`${isSalesIssueScheduled(split.issue_date) ? "발행예정" : split.issue_date} 삭제`}
                                              onClick={() => deleteSalesSplit(entry.id, splitIndex)}
                                            >
                                              <X className="size-3.5" />
                                            </Button>
                                            <button
                                              type="button"
                                              className={cn(
                                                "rounded px-1.5 hover:bg-amber-200 dark:hover:bg-amber-900",
                                                selected && "bg-amber-200 font-semibold dark:bg-amber-900",
                                              )}
                                              onClick={() => startEditSalesSplit(entry.id, splitIndex)}
                                            >
                                              {isSalesIssueScheduled(split.issue_date) ? (
                                                <span className="font-medium text-red-700 dark:text-red-300">
                                                  발행예정
                                                </span>
                                              ) : (
                                                split.issue_date
                                              )}
                                            </button>
                                          </div>
                                        </TableCell>
                                        <TableCell
                                          className={cn(
                                            "align-middle min-w-[7rem] px-2 bg-amber-50/80 text-center whitespace-nowrap hover:bg-amber-50/80 dark:bg-amber-950/25",
                                            splitIndex > 0 && "border-t border-border",
                                          )}
                                        >
                                          <div className="flex flex-col items-center gap-1">
                                            <span>{shipperName || "-"}</span>
                                            {isFirstSplit ? (
                                              <SalesClaimKindBadges
                                                splitCount={Math.max(parts.length, 1)}
                                                partial={groupPartial}
                                              />
                                            ) : null}
                                          </div>
                                        </TableCell>
                                        {isFirstSplit ? (
                                          <TableCell
                                            rowSpan={splitCount}
                                            className="align-middle min-w-[8rem] bg-amber-50/80 px-2 text-center tabular-nums whitespace-nowrap hover:bg-amber-50/80 dark:bg-amber-950/25"
                                          >
                                            {billedPurchase == null ? "-" : formatKRW(billedPurchase)}
                                          </TableCell>
                                        ) : null}
                                        <TableCell
                                          className={cn(
                                            "align-middle min-w-[8rem] w-[12%] px-4 bg-amber-50/80 text-center tabular-nums whitespace-nowrap hover:bg-amber-50/80 dark:bg-amber-950/25",
                                            splitIndex > 0 && "border-t border-border",
                                          )}
                                        >
                                          {split.amount != null && split.amount > 0 ? formatKRW(split.amount) : "-"}
                                        </TableCell>
                                      </>
                                    ) : groupParts.length >= 2 ? (
                                      <>
                                        <TableCell
                                          rowSpan={group?.rowSpan}
                                          className="align-middle min-w-[8rem] w-[12%] px-2 border-l border-border bg-amber-50/80 text-center tabular-nums whitespace-nowrap hover:bg-amber-50/80 dark:bg-amber-950/25"
                                        >
                                          <div className="flex flex-col">
                                            {groupParts.map((part, partIndex) => {
                                              const partSelected =
                                                editingSalesSplit?.entryId === groupAnchorId &&
                                                editingSalesSplit.index === partIndex;
                                              return (
                                                <div
                                                  key={`${groupAnchorId}-${partIndex}`}
                                                  className={cn(
                                                    "flex items-center justify-center gap-0.5 py-1",
                                                    partIndex > 0 && "border-t border-border",
                                                  )}
                                                >
                                                  <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="size-6 text-muted-foreground hover:text-destructive"
                                                    aria-label={`${isSalesIssueScheduled(part.issue_date) ? "발행예정" : part.issue_date} 삭제`}
                                                    onClick={() => deleteSalesSplit(groupAnchorId, partIndex)}
                                                  >
                                                    <X className="size-3.5" />
                                                  </Button>
                                                  <button
                                                    type="button"
                                                    className={cn(
                                                      "rounded px-1.5 hover:bg-amber-200 dark:hover:bg-amber-900",
                                                      partSelected && "bg-amber-200 font-semibold dark:bg-amber-900",
                                                    )}
                                                    onClick={() => startEditSalesSplit(groupAnchorId, partIndex)}
                                                  >
                                                    {isSalesIssueScheduled(part.issue_date) ? (
                                                      <span className="font-medium text-red-700 dark:text-red-300">
                                                        발행예정
                                                      </span>
                                                    ) : (
                                                      part.issue_date
                                                    )}
                                                  </button>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        </TableCell>
                                        <TableCell
                                          rowSpan={group?.rowSpan}
                                          className="align-middle min-w-[7rem] px-2 bg-amber-50/80 text-center whitespace-nowrap hover:bg-amber-50/80 dark:bg-amber-950/25"
                                        >
                                          <div className="flex flex-col items-center gap-1">
                                            <span>{shipperName || "-"}</span>
                                            <SalesClaimKindBadges splitCount={groupParts.length} partial={groupPartial} />
                                          </div>
                                        </TableCell>
                                        <TableCell
                                          rowSpan={group?.rowSpan}
                                          className="align-middle min-w-[8rem] bg-amber-50/80 px-2 text-center tabular-nums whitespace-nowrap hover:bg-amber-50/80 dark:bg-amber-950/25"
                                        >
                                          {billedPurchase == null ? "-" : formatKRW(billedPurchase)}
                                        </TableCell>
                                        <TableCell
                                          rowSpan={group?.rowSpan}
                                          className="align-middle min-w-[8rem] w-[12%] px-4 bg-amber-50/80 text-center tabular-nums whitespace-nowrap hover:bg-amber-50/80 dark:bg-amber-950/25"
                                        >
                                          <div className="flex flex-col">
                                            {groupParts.map((part, partIndex) => (
                                              <div
                                                key={`${groupAnchorId}-amt-${partIndex}`}
                                                className={cn("py-1", partIndex > 0 && "border-t border-border")}
                                              >
                                                {part.amount != null && part.amount > 0 ? formatKRW(part.amount) : "-"}
                                              </div>
                                            ))}
                                          </div>
                                        </TableCell>
                                      </>
                                    ) : (
                                      <>
                                        <TableCell
                                          rowSpan={group?.rowSpan}
                                          className="align-middle min-w-[8rem] w-[12%] px-4 border-l border-border bg-amber-50/80 text-center tabular-nums whitespace-nowrap hover:bg-amber-50/80 dark:bg-amber-950/25"
                                        >
                                          {done ? (
                                            date
                                          ) : (
                                            <Badge
                                              variant="outline"
                                              className="border-amber-500 text-amber-700 dark:text-amber-400"
                                            >
                                              미지정
                                            </Badge>
                                          )}
                                        </TableCell>
                                        <TableCell
                                          rowSpan={group?.rowSpan}
                                          className="align-middle min-w-[7rem] px-2 bg-amber-50/80 text-center whitespace-nowrap hover:bg-amber-50/80 dark:bg-amber-950/25"
                                        >
                                          <div className="flex flex-col items-center gap-1">
                                            <span>{shipperName || "-"}</span>
                                            <SalesClaimKindBadges
                                              splitCount={Math.max(groupParts.length, date ? 1 : 0)}
                                              partial={groupPartial}
                                            />
                                          </div>
                                        </TableCell>
                                        <TableCell
                                          rowSpan={group?.rowSpan}
                                          className="align-middle min-w-[8rem] bg-amber-50/80 px-2 text-center tabular-nums whitespace-nowrap hover:bg-amber-50/80 dark:bg-amber-950/25"
                                        >
                                          {billedPurchase == null ? "-" : formatKRW(billedPurchase)}
                                        </TableCell>
                                        <TableCell
                                          rowSpan={group?.rowSpan}
                                          className="align-middle min-w-[8rem] w-[12%] px-4 bg-amber-50/80 text-center tabular-nums whitespace-nowrap hover:bg-amber-50/80 dark:bg-amber-950/25"
                                        >
                                          {done && !scheduled && amount > 0 ? formatKRW(amount) : "-"}
                                        </TableCell>
                                      </>
                                    )}
                              </TableRow>
                            );
                          })}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                  {billingTableRows.length > 0 && (
                    <TableFooter className="bg-muted">
                      <TableRow className="h-11 bg-muted hover:bg-muted border-t-2">
                        <TableCell colSpan={4} className="text-center whitespace-nowrap">
                          합계 · {billingTableRows.length}건
                        </TableCell>
                        <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(billingListTotals.supply)}</TableCell>
                        <WfColumn show={showWfColumn}>
                          <TableCell className={cn("text-center tabular-nums whitespace-nowrap", WF_COST_TEXT_CLASS)}>{formatKRW(billingListTotals.wf)}</TableCell>
                        </WfColumn>
                        <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(billingListTotals.vat)}</TableCell>
                        <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(billingListTotals.total)}</TableCell>
                        <TableCell />
                        <TableCell />
                        <TableCell />
                        <TableCell />
                        <TableCell className="text-center tabular-nums whitespace-nowrap">
                          {formatKRW(displayedBilledPurchaseTotal)}
                        </TableCell>
                        <TableCell className="text-center tabular-nums whitespace-nowrap">{formatKRW(displayedSalesBillingTotal)}</TableCell>
                      </TableRow>
                    </TableFooter>
                  )}
                </Table>
              </div>
          ) : null}

              {hasUnbilledWork ? unbilledConfirmSection : null}

          {showConfirmBillingBar ? (
            <>
              <div className="rounded-2xl border border-amber-200 bg-amber-100 p-5 dark:border-amber-900 dark:bg-amber-950">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <div className="text-lg font-semibold whitespace-nowrap">청구</div>
                <div className="flex items-start gap-2">
                  <div className="flex flex-col gap-0.5 pt-1">
                    <Label className="text-sm font-medium whitespace-nowrap">작성일자</Label>
                    <span className="text-[13px] leading-snug text-muted-foreground break-keep">
                      매입 계산서를 청구한 매출 세금계산서의 작성일자
                    </span>
                  </div>
                  <SalesDatePicker
                    value={salesBillingScheduled ? "" : (salesBillingDateText || salesBillingDate)}
                    onChange={(next) => {
                      setSalesBillingScheduled(false);
                      setSalesBillingDateText(next);
                      setSalesBillingDate(/^\d{4}-\d{2}-\d{2}$/.test(next) ? next : "");
                    }}
                    onCommit={(next) => {
                      const final = /^\d{4}-\d{2}-\d{2}$/.test(next) ? next : fullDateFinal(next);
                      if (/^\d{4}-\d{2}-\d{2}$/.test(final)) setSalesBillingScheduled(false);
                      setSalesBillingDateText(final);
                      setSalesBillingDate(/^\d{4}-\d{2}-\d{2}$/.test(final) ? final : "");
                    }}
                    inputClassName="h-10 w-[160px] bg-background tabular-nums"
                    buttonClassName="h-10 w-10 bg-background"
                  />
                  <Button
                    type="button"
                    variant={salesBillingScheduled ? "default" : "outline"}
                    className="h-10"
                    aria-pressed={salesBillingScheduled}
                    onClick={() => {
                      const next = !salesBillingScheduled;
                      setSalesBillingScheduled(next);
                      if (!next) return;
                      setSalesBillingDate("");
                      setSalesBillingDateText("");
                      setSalesBillingAmount("");
                    }}
                  >
                    발행예정
                  </Button>
                </div>
                {salesBillingScheduled ? (
                  <p className="text-sm text-muted-foreground">
                    발행금액은 실제 청구일자를 넣을 때 기재합니다.
                  </p>
                ) : (
                  <div className="flex items-start gap-2">
                    <div className="flex flex-col gap-0.5 pt-1">
                      <Label className="text-sm font-medium whitespace-nowrap">발행금액</Label>
                      <span className="text-[13px] leading-snug text-muted-foreground whitespace-nowrap">
                        매출 세금계산서의 세액을 포함한 총 합계 금액
                      </span>
                    </div>
                    <Input
                      ref={salesBillingAmountRef}
                      inputMode="numeric"
                      className="h-10 w-[170px] bg-background text-right font-semibold tabular-nums"
                      placeholder="금액"
                      value={formatAmountInput(salesBillingAmount)}
                      onChange={(e) => setSalesBillingAmount(e.target.value.replace(/[^\d.]/g, ""))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleApplySalesBilling();
                        }
                      }}
                    />
                  </div>
                )}
                {confirmSelectionRows.length > 0 ? (
                  <div className="flex flex-col gap-0.5 pt-1">
                    <span className="text-sm font-medium whitespace-nowrap">공급가액</span>
                    <span className="text-sm font-semibold tabular-nums">
                      {formatKRW(confirmSelectionPurchaseTotal)}
                    </span>
                  </div>
                ) : null}
                <div className="flex items-start gap-2">
                  <Checkbox
                    id="sales-billing-partial"
                    checked={salesBillingPartial}
                    onCheckedChange={(value) => setSalesBillingPartial(value === true)}
                    className="mt-2"
                    aria-label="일부 청구"
                  />
                  <div className="flex flex-col gap-0.5 pt-1">
                    <Label htmlFor="sales-billing-partial" className="text-sm font-medium cursor-pointer whitespace-nowrap">
                      일부 청구
                    </Label>
                    <span className="text-[13px] leading-snug text-muted-foreground break-keep">
                      이 매입의 나머지 매출은 아직 발행하지 않음. 매출 금액과 매입 금액은 비교하지 않습니다.
                    </span>
                  </div>
                </div>
                {editingSalesSplit && (
                  <Button type="button" variant="outline" className="h-10" onClick={clearSalesBillingBar}>
                    취소
                  </Button>
                )}
                <Button
                  type="button"
                  className="h-10"
                  disabled={
                    !editingSalesSplit &&
                    salesBillingIds.size === 0 &&
                    selectedUnbilledIds.size === 0 &&
                    selectedScheduledIds.size === 0
                  }
                  onClick={() => void handleApplySalesBilling()}
                >
                  <Check className="size-4" />
                  {editingSalesSplit ? "수정" : "반영"}
                  {!editingSalesSplit &&
                    salesBillingIds.size + selectedUnbilledIds.size + selectedScheduledIds.size > 0 &&
                    ` (${salesBillingIds.size + selectedUnbilledIds.size + selectedScheduledIds.size}건)`}
                </Button>
              </div>
              </div>

              <div className="rounded-2xl border bg-card p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <Label className="text-sm font-medium whitespace-nowrap">비고</Label>
                  <Input
                    className="h-11 min-w-[240px] flex-1 bg-background"
                    value={memo}
                    onChange={(e) => setMemo(e.target.value)}
                    placeholder="비고"
                  />
                </div>
              </div>
            </>
          ) : null}
          </div>
          <div className="shrink-0 bg-background pb-8 pt-3">
          <StepMoveBar
            prev={
              <Button variant="outline" onClick={goPrev}>
                <ChevronLeft className="size-4" />
                {canGoToPayeeStep ? "Step 2. 지급처 선택" : "Step 1. 비용 항목"}
              </Button>
            }
            next={
              <div className="flex flex-col items-end gap-1">
                {canSubmit ? (
                  <Button
                    onClick={() => {
                      if (remainingUnbilledInvoices.length > 0) setUnbilledSubmitWarningOpen(true);
                      else saveBilling.mutate();
                    }}
                    disabled={saveBilling.isPending}
                  >
                    <CheckCircle2 className="size-4" />
                    {saveBilling.isPending ? "제출 중..." : "청구서 제출"}
                  </Button>
                ) : hasUnbilledWork && payeeStepEntries.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    미청구 건에 실제 청구일자와 계산서 합계금액을 넣으면 바로 저장됩니다.
                  </p>
                ) : (
                    <TooltipProvider delayDuration={200}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="inline-flex cursor-not-allowed">
                            <Button disabled>
                              <CheckCircle2 className="size-4" />
                              청구서 제출
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent
                          side="top"
                          className="max-w-xs border-none bg-red-600 px-3.5 py-2 text-center text-sm font-semibold text-white dark:bg-red-500"
                        >
                          작성일자와 금액을 넣은 뒤 반영을 누르세요.
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                )}
              </div>
            }
          />
          </div>
        </TabsContent>
      </Tabs>

      <AlertDialog open={!!noticeMessage} onOpenChange={(open) => !open && setNoticeMessage(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>알림</AlertDialogTitle>
            <AlertDialogDescription>{noticeMessage}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setNoticeMessage(null)}>확인</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={unbilledSubmitWarningOpen} onOpenChange={setUnbilledSubmitWarningOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>당월 외 매입이 아직 {remainingUnbilledInvoices.length}건 남아 있습니다</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  {shipperName || "이 화주"}의 이전 달 매입계산서 중 이번 청구에 포함하지 않은 건입니다. 그래도 제출할까요?
                </p>
                <ul className="max-h-48 overflow-auto rounded-md border bg-muted/30 divide-y">
                  {remainingUnbilledInvoices.map((inv) => (
                    <li key={inv.id} className="flex items-center justify-between gap-3 px-3 py-2 text-foreground">
                      <span className="truncate">
                        <span className="tabular-nums text-muted-foreground">{formatIssueDate(inv.issue_date)}</span> {inv.supplier_name}
                      </span>
                      <span className="tabular-nums font-medium shrink-0">
                        {formatKRW(invoicePurchaseGrandTotal(inv, invoiceWfAmounts))}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>돌아가서 확인</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setUnbilledSubmitWarningOpen(false);
                saveBilling.mutate();
              }}
            >
              그대로 제출
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!ocrRequiredFieldErrors}
        onOpenChange={(open) => {
          if (!open) setOcrRequiredFieldErrors(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>필요적 기재사항 인식 오류</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  계산서는 공급자·공급받는자 사업자등록번호/상호, 공급가액, 작성연월일이 필요합니다.
                  세액(부가세)이 0원이거나 없어도 영세율 계산서로 보아 등록합니다.
                  화재보험료는 보험사명·납부일·보험료가 필요하며, 보험료가 0원이면 추가하지 않고 건너뜁니다.
                  합계금액만 잘린 계산서는 등록 가능합니다.
                </p>
                {ocrRequiredFieldErrors && (
                  <div className="max-h-72 space-y-3 overflow-y-auto">
                    {ocrRequiredFieldErrors.map((entry, i) => (
                      <div key={`${entry.fileLabel}-${i}`}>
                        <p className="break-all font-medium text-foreground">{entry.fileLabel}</p>
                        <ul className="list-disc space-y-1 pl-5 text-foreground">
                          {entry.issues.map((issue) => (
                            <li key={issue.index}>
                              {describeOcrRequiredFieldIssue(issue)}
                              <span className="block text-xs text-muted-foreground">
                                {issue.recognized.length > 0
                                  ? `읽힌 값: ${issue.recognized.join(" · ")}`
                                  : "읽힌 값 없음"}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
                <p>위 건은 목록에 넣지 않았습니다. 같은 파일에서 읽힌 나머지 계산서는 등록됩니다.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setOcrRequiredFieldErrors(null)}>확인</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!ocrSupplierWarning && !ocrRequiredFieldErrors}
        onOpenChange={(open) => {
          if (!open) setOcrSupplierWarnings((prev) => prev.slice(1));
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {ocrSupplierWarning ? ocrSupplierWarningTitle(ocrSupplierWarning.warnings) : "공급받는자 확인"}
              {ocrSupplierWarnings.length > 1 ? ` (남은 ${ocrSupplierWarnings.length}개 파일)` : ""}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                {ocrSupplierWarning && (
                  <p className="break-all font-medium text-foreground">{ocrSupplierWarning.fileLabel}</p>
                )}
                <p>
                  {ocrSupplierWarning
                    ? ocrSupplierWarningDescription(ocrSupplierWarning.warnings)
                    : ""}
                </p>
                {ocrSupplierWarning && (
                  <ul className="list-disc space-y-1 pl-5 text-foreground">
                    {ocrSupplierWarning.warnings.map((w) => (
                      <li key={w.index}>{describeOcrSupplierWarning(w)}</li>
                    ))}
                  </ul>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{ocrSupplierWarnings.length > 1 ? "이 파일 건너뛰기" : "취소"}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                // 기본 닫기 동작이 onOpenChange로 큐를 한 번 더 비우지 않도록 막는다
                e.preventDefault();
                void confirmOcrSupplierWarning();
              }}
            >
              계속 등록
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!ocrDuplicateWarnings && !ocrRequiredFieldErrors && !ocrSupplierWarning}
        onOpenChange={(open) => {
          if (!open) setOcrDuplicateWarnings(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>승인번호가 같은 계산서가 있습니다</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  OCR로 읽은 계산서 중 승인번호(발급번호)가 이미 목록에 있거나 다른 파일과 같은 건이 있습니다.
                  같은 계산서를 중복으로 올렸는지 확인해 주세요. 해당 건은 목록에 등록되어 있으니 필요 없으면 삭제하세요.
                </p>
                {ocrDuplicateWarnings && (
                  <ul className="max-h-72 list-disc space-y-2 overflow-y-auto pl-5 text-foreground">
                    {ocrDuplicateWarnings.map((w, i) => (
                      <li key={`${w.approvalNo}-${i}`}>
                        <span className="break-all font-medium">{w.fileLabel}</span>
                        <span className="block text-xs text-muted-foreground">
                          {w.supplierName}
                          {w.issueDate ? ` · ${w.issueDate}` : ""} · 승인번호 {w.approvalNo}
                        </span>
                        <span className="block break-all text-xs text-muted-foreground">
                          같은 번호: {w.firstSeen}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setOcrDuplicateWarnings(null)}>확인</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function isPayeeLineComplete(line: ComposeLine): boolean {
  if (line.payee_kind === "ops") return !!line.payee_account_id;
  return !!(
    line.payee_bank_name?.trim() &&
    line.payee_account_number?.trim() &&
    line.payee_account_holder?.trim()
  );
}

/** 입금처(은행·계좌·예금주 또는 옵스 가상계좌). 미입력이면 빈 값 */
function payeeDestinationKey(line: ComposeLine | undefined): string {
  if (!line || !isPayeeLineComplete(line)) return "";
  if (line.payee_kind === "ops") return `ops:${line.payee_account_id ?? ""}`;
  return [
    "direct",
    (line.payee_bank_name ?? "").trim(),
    (line.payee_account_number ?? "").replace(/\D/g, ""),
    (line.payee_account_holder ?? "").trim(),
  ].join("|");
}

/** 같은 계좌라도 공급자·화재보험료는 입금처 칸을 나눈다 */
function payeeSpanKey(entry: SelectedEntry, line: ComposeLine | undefined): string {
  const payee = payeeDestinationKey(line);
  if (!payee) return "";
  const kind = entry.kind === "fire_insurance" ? "fi" : "inv";
  return `${payee}\0${kind}\0${entrySupplierName(entry)}`;
}

function compareEntriesByPayeeSupplierDate(
  a: SelectedEntry,
  b: SelectedEntry,
  lines: Record<string, ComposeLine>,
  invoices: Invoice[],
) {
  const ka = payeeDestinationKey(lines[a.id]);
  const kb = payeeDestinationKey(lines[b.id]);
  const aDone = ka !== "";
  const bDone = kb !== "";
  if (aDone !== bDone) return aDone ? -1 : 1;
  if (ka !== kb) return ka.localeCompare(kb, "ko");
  const ga = entryGroupKey(a, invoices);
  const gb = entryGroupKey(b, invoices);
  if (ga !== gb) return ga.localeCompare(gb, "ko");
  const nameCmp = entrySupplierName(a).localeCompare(entrySupplierName(b), "ko");
  if (nameCmp !== 0) return nameCmp;
  return entryIssueDate(a).localeCompare(entryIssueDate(b));
}

function salesVisualRowCount(
  row: { entry: SelectedEntry; billingGroup?: BillingTableRow["billingGroup"] },
  lines: Record<string, ComposeLine>,
) {
  if (row.billingGroup) return 1;
  return Math.max(1, lineSalesParts(lines[row.entry.id]).length);
}

function payeeDestinationSpan(
  rows: BillingTableRow[],
  index: number,
  lines: Record<string, ComposeLine>,
) {
  const keyOf = (row: BillingTableRow) => payeeSpanKey(row.entry, lines[row.entry.id]);
  const key = keyOf(rows[index]);
  if (!key) return { isFirst: true, rowSpan: salesVisualRowCount(rows[index], lines) };
  if (index > 0 && keyOf(rows[index - 1]) === key) {
    return { isFirst: false, rowSpan: 0 };
  }
  let span = 0;
  for (let i = index; i < rows.length; i++) {
    if (keyOf(rows[i]) !== key) break;
    span += salesVisualRowCount(rows[i], lines);
  }
  return { isFirst: true, rowSpan: span };
}

/** 지난 청구서의 발행예정 건에 작성일자를 넣을 때. 분할 매출이면 남은 발행예정 장만 바꾼다. */
function scheduledSalesUpdate(
  row: { salesSplits?: SalesSplit[] | null } | undefined,
  issueDate: string,
  amount: number | null,
) {
  if (row?.salesSplits?.length) {
    const resolved = resolveScheduledSalesSplits(row.salesSplits, issueDate, amount);
    const splits = normalizeSalesSplits(resolved);
    if (splits) {
      const summary = aggregateSalesSplits(splits);
      return {
        sales_invoice_issue_date: summary.issue_date,
        sales_invoice_amount: summary.amount,
        sales_invoice_splits: splits,
      };
    }
  }
  const scheduled = isSalesIssueScheduled(issueDate);
  return {
    sales_invoice_issue_date: salesIssueDateForStorage(issueDate),
    sales_invoice_amount: scheduled ? null : amount,
    ...(row?.salesSplits?.length ? { sales_invoice_splits: null } : {}),
  };
}

function isSalesLineComplete(line: ComposeLine): boolean {
  if (!isSalesIssueDateComplete(line.sales_issue_date)) return false;
  if (!isSalesAmountRequired(line.sales_issue_date)) return true;
  return line.sales_amount != null && Number(line.sales_amount) > 0;
}


function payeeFieldsFromLine(
  line: ComposeLine,
): Pick<
  ComposeLine,
  | "payee_kind"
  | "payee_account_id"
  | "payee_bank_name"
  | "payee_account_number"
  | "payee_account_holder"
  | "payment_type"
> {
  return {
    payee_kind: line.payee_kind,
    payee_account_id: line.payee_account_id,
    payee_bank_name: line.payee_bank_name,
    payee_account_number: line.payee_account_number,
    payee_account_holder: line.payee_account_holder,
    payment_type: line.payment_type,
  };
}

function formatPayeeLineForDisplay(line: ComposeLine, account?: Account) {
  const src =
    line.payee_kind === "ops" && account
      ? {
          bank_name: account.bank_name,
          account_number: account.account_number,
          account_holder: account.account_holder,
        }
      : {
          bank_name: line.payee_bank_name || account?.bank_name || "",
          account_number: line.payee_account_number || account?.account_number || "",
          account_holder: line.payee_account_holder || account?.account_holder || "",
        };
  const bank = src.bank_name?.trim() ?? "";
  const number = formatAccountNumber(src.bank_name, src.account_number);
  const holder = src.account_holder?.trim() ?? "";
  if (!bank && !number && !holder) return "-";
  return (
    <div className="inline-flex max-w-full flex-col items-center justify-center leading-tight">
      <div className="max-w-full overflow-hidden text-ellipsis whitespace-nowrap">
        {[bank, number].filter(Boolean).join(" ") || "-"}
      </div>
      <div className="max-w-full overflow-hidden text-ellipsis whitespace-nowrap">{holder || "-"}</div>
    </div>
  );
}

function resolvePayeeBankName(line: ComposeLine, account: Account | undefined, banks: Bank[]): string {
  if (line.payee_bank_name) return line.payee_bank_name;
  if (!account) return "";
  const match = banks.find((b) => accountMatchesBank(account.bank_name, b.name));
  return match?.name ?? "";
}

/** 상호·사업자등록번호·품목·승인번호·작성일·금액 중 하나라도 맞으면 보인다. 공백·하이픈·쉼표는 무시 */
function matchesCostSearch(values: (string | number | null | undefined)[], search: string) {
  const q = search.trim().replace(/[\s\-,.]/g, "").toLowerCase();
  if (!q) return true;
  return values.some((value) =>
    String(value ?? "")
      .replace(/[\s\-,.]/g, "")
      .toLowerCase()
      .includes(q),
  );
}

function matchesInclusiveSearch(value: string, search: string) {
  const q = search.trim().replace(/[\s-]/g, "").toLowerCase();
  if (!q) return true;
  return value.replace(/[\s-]/g, "").toLowerCase().includes(q);
}

function RecentSupplierPayeePicker({
  items,
  preferredName,
  onPick,
}: {
  items: RecentPayee[];
  preferredName: string;
  onPick: (payee: RecentPayee) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const ordered = useMemo(() => {
    const preferred = preferredName.trim().toLowerCase();
    const matched: RecentPayee[] = [];
    const others: RecentPayee[] = [];
    for (const item of items) {
      if (preferred && item.payee_name.trim().toLowerCase() === preferred) matched.push(item);
      else others.push(item);
    }
    return [...matched, ...others];
  }, [items, preferredName]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ordered;
    return ordered.filter((item) => {
      const haystack = [item.payee_name, item.bank_name, item.account_number, item.account_holder]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [ordered, search]);

  if (items.length === 0) return null;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-8 w-full justify-start text-xs">
          최근 매입처 계좌 ({items.length})
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[360px] p-0" align="start" side="bottom" avoidCollisions={false}>
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="상호·은행·계좌·예금주 검색"
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            {filtered.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground px-4">
                최근 계좌가 없거나 검색 결과가 없습니다
              </div>
            ) : (
              <CommandGroup heading="내가 입력한 매입처 계좌">
                {filtered.map((item) => {
                  const sameSupplier =
                    preferredName.trim() &&
                    item.payee_name.trim().toLowerCase() === preferredName.trim().toLowerCase();
                  return (
                    <CommandItem
                      key={recentPayeeKey(item)}
                      value={recentPayeeKey(item)}
                      onSelect={() => {
                        onPick(item);
                        setOpen(false);
                        setSearch("");
                      }}
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium">
                          {item.payee_name || item.account_holder}
                          {sameSupplier && (
                            <span className="ml-2 text-[10px] font-normal text-primary">동일 공급자</span>
                          )}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatPayeeLine(item)}
                        </span>
                      </div>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function AccountHolderSearchField({
  value,
  accounts,
  banks,
  recentItems,
  preferredName,
  inputClassName,
  variant = "supplier",
  onChange,
  onPick,
}: {
  value: string;
  accounts: Account[];
  banks: Bank[];
  recentItems: RecentPayee[];
  preferredName?: string;
  inputClassName?: string;
  variant?: "supplier" | "ops";
  onChange: (value: string) => void;
  onPick: (payee: {
    account_id: string | null;
    bank_name: string;
    account_number: string;
    account_holder: string;
    payee_name: string;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [menuWidth, setMenuWidth] = useState(0);
  const anchorRef = useRef<HTMLDivElement>(null);
  const preferred = preferredName?.trim().toLowerCase() ?? "";

  const filteredAccounts = useMemo(() => {
    const q = search.trim();
    const matched = q
      ? accounts.filter((account) => matchesInclusiveSearch(virtualAccountSearchHaystack(account), q))
      : accounts;
    const holderFirst = [...matched].sort((a, b) => {
      if (!q) return 0;
      const needle = q.toLowerCase();
      const nameOf = (account: Account) =>
        (variant === "ops" ? account.payee_name || account.account_holder : account.account_holder || account.payee_name) ||
        "";
      const aHit = nameOf(a).toLowerCase().includes(needle) ? 0 : 1;
      const bHit = nameOf(b).toLowerCase().includes(needle) ? 0 : 1;
      return aHit - bHit;
    });
    if (!preferred) return holderFirst;
    const same: Account[] = [];
    const others: Account[] = [];
    for (const account of holderFirst) {
      const name = (
        variant === "ops" ? account.payee_name || account.account_holder : account.account_holder || account.payee_name
      )
        ?.trim()
        .toLowerCase();
      if (name && name === preferred) same.push(account);
      else others.push(account);
    }
    return [...same, ...others];
  }, [accounts, search, preferred, variant]);

  const filteredRecent = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = q
      ? recentItems.filter((item) =>
          [item.account_holder, item.payee_name, item.bank_name, item.account_number].join(" ").toLowerCase().includes(q),
        )
      : recentItems;
    if (!preferred) return matched;
    const same: RecentPayee[] = [];
    const others: RecentPayee[] = [];
    for (const item of matched) {
      const name = (item.account_holder || item.payee_name).trim().toLowerCase();
      if (name === preferred) same.push(item);
      else others.push(item);
    }
    return [...same, ...others];
  }, [recentItems, search, preferred]);

  const openMenu = () => {
    const width = anchorRef.current?.getBoundingClientRect().width ?? 0;
    setMenuWidth(width);
    setSearch("");
    setOpen(true);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          const width = anchorRef.current?.getBoundingClientRect().width ?? 0;
          setMenuWidth(width);
          setSearch("");
        } else {
          setSearch("");
        }
      }}
    >
      <PopoverAnchor asChild>
        <div ref={anchorRef} className="relative w-full">
          <Input
            className={cn("h-9 cursor-pointer bg-white pr-9 text-sm", inputClassName)}
            placeholder={variant === "ops" ? "가상계좌 예금주 검색" : "매입처 예금주 검색"}
            value={value}
            readOnly
            onChange={(e) => onChange(e.target.value)}
            onClick={() => {
              if (!open) openMenu();
            }}
          />
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-0.5 top-1/2 z-10 h-8 w-8 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label="등록된 계좌 검색"
            >
              <Search className="size-4" />
            </Button>
          </PopoverTrigger>
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        side="bottom"
        sideOffset={4}
        collisionPadding={16}
        className="z-[200] overflow-hidden p-0"
        style={{ width: Math.max(menuWidth || 0, 320) }}
      >
        <Command shouldFilter={false}>
          <CommandInput placeholder="상호·예금주·계좌 검색" value={search} onValueChange={setSearch} />
          <CommandList>
            {filteredAccounts.length === 0 && (variant === "ops" || filteredRecent.length === 0) ? (
              <div className="px-4 py-6 text-center text-sm text-muted-foreground">
                {accounts.length === 0 && (variant === "ops" || recentItems.length === 0)
                  ? variant === "ops"
                    ? "등록된 가상계좌가 없습니다. 계좌 관리에서 추가하세요."
                    : "등록된 매입처 계좌가 없습니다. 계좌 관리에서 추가하세요."
                  : search.trim()
                    ? `"${search.trim()}"에 맞는 계좌가 없습니다.`
                    : "검색 결과가 없습니다"}
              </div>
            ) : (
              <>
                {filteredAccounts.length > 0 && (
                  <CommandGroup
                    heading={`${variant === "ops" ? "등록된 가상계좌" : "등록된 매입처"} (${filteredAccounts.length}건)`}
                  >
                    {filteredAccounts.map((account) => {
                      const bankName =
                        banks.find((b) => accountMatchesBank(account.bank_name, b.name))?.name ??
                        (variant === "ops" ? VIRTUAL_ACCOUNT_BANK : account.bank_name);
                      const title =
                        variant === "ops"
                          ? account.payee_name || account.account_holder
                          : account.account_holder || account.payee_name;
                      const sameSupplier =
                        preferred &&
                        (variant === "ops"
                          ? account.payee_name || account.account_holder
                          : account.account_holder || account.payee_name
                        )
                          ?.trim()
                          .toLowerCase() === preferred;
                      return (
                        <CommandItem
                          key={account.id}
                          value={account.id}
                          onSelect={() => {
                            onPick({
                              account_id: account.id,
                              bank_name: bankName,
                              account_number: (account.account_number ?? "").replace(/\D/g, ""),
                              account_holder: account.account_holder?.trim() || account.payee_name,
                              payee_name: account.payee_name,
                            });
                            setOpen(false);
                            setSearch("");
                          }}
                        >
                          <div className="flex flex-col gap-0.5">
                            <span className="font-medium">
                              {title}
                              {sameSupplier && (
                                <span className="ml-2 text-[10px] font-normal text-primary">동일 공급자</span>
                              )}
                            </span>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {variant === "ops"
                                ? [
                                    account.account_holder && account.account_holder !== account.payee_name
                                      ? account.account_holder
                                      : null,
                                    account.branch,
                                    account.account_code,
                                    formatAccountNumber(VIRTUAL_ACCOUNT_BANK, account.account_number),
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")
                                : [
                                    account.payee_name && account.payee_name !== account.account_holder
                                      ? account.payee_name
                                      : null,
                                    bankName,
                                    formatAccountNumber(bankName, account.account_number),
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                            </span>
                          </div>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                )}
                {variant !== "ops" && filteredRecent.length > 0 && (
                  <CommandGroup heading={`최근 입력 (${filteredRecent.length}건)`}>
                    {filteredRecent.map((item) => {
                      const sameSupplier =
                        preferred && (item.account_holder || item.payee_name).trim().toLowerCase() === preferred;
                      return (
                        <CommandItem
                          key={recentPayeeKey(item)}
                          value={`recent:${recentPayeeKey(item)}`}
                          onSelect={() => {
                            onPick({
                              account_id: null,
                              bank_name: item.bank_name,
                              account_number: item.account_number,
                              account_holder: item.account_holder,
                              payee_name: item.payee_name,
                            });
                            setOpen(false);
                            setSearch("");
                          }}
                        >
                          <div className="flex flex-col gap-0.5">
                            <span className="font-medium">
                              {item.account_holder || item.payee_name}
                              {sameSupplier && (
                                <span className="ml-2 text-[10px] font-normal text-primary">동일 공급자</span>
                              )}
                            </span>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {[
                                item.payee_name && item.payee_name !== item.account_holder ? item.payee_name : null,
                                item.bank_name,
                                formatAccountNumber(item.bank_name, item.account_number),
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </div>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                )}
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function DirectAccountPicker({
  accounts,
  banks,
  preferredName,
  onPick,
}: {
  accounts: Account[];
  banks: Bank[];
  preferredName?: string;
  onPick: (account: Account) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const preferred = preferredName?.trim().toLowerCase() ?? "";

  const filteredAccounts = useMemo(() => {
    const q = search.trim();
    const matched = q
      ? accounts.filter((a) => matchesInclusiveSearch(virtualAccountSearchHaystack(a), q))
      : accounts;
    if (!preferred) return matched;
    const same: Account[] = [];
    const others: Account[] = [];
    for (const account of matched) {
      const name = (account.payee_name || account.account_holder || "").trim().toLowerCase();
      if (name && name === preferred) same.push(account);
      else others.push(account);
    }
    return [...same, ...others];
  }, [accounts, search, preferred]);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-8 w-full justify-start text-xs">
          등록된 계좌 검색{accounts.length > 0 ? ` (${accounts.length.toLocaleString("ko-KR")})` : ""}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[360px] p-0" align="start" side="bottom" avoidCollisions={false}>
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="상호·은행·계좌·예금주 검색"
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            {filteredAccounts.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground px-4">
                {accounts.length === 0
                  ? "등록된 매입처 계좌가 없습니다. 계좌 관리에서 추가하세요."
                  : search.trim()
                    ? `"${search.trim()}"에 맞는 계좌가 없습니다.`
                    : "검색 결과가 없습니다"}
              </div>
            ) : (
              <CommandGroup heading={`등록된 계좌 (${filteredAccounts.length}건)`}>
                {filteredAccounts.map((account) => {
                  const bankName =
                    banks.find((b) => accountMatchesBank(account.bank_name, b.name))?.name ?? account.bank_name;
                  const sameSupplier =
                    preferred &&
                    (account.payee_name || account.account_holder || "").trim().toLowerCase() === preferred;
                  return (
                    <CommandItem
                      key={account.id}
                      value={account.id}
                      onSelect={() => {
                        onPick(account);
                        setOpen(false);
                        setSearch("");
                      }}
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium">
                          {account.payee_name || account.account_holder}
                          {sameSupplier && (
                            <span className="ml-2 text-[10px] font-normal text-primary">동일 공급자</span>
                          )}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatPayeeLine({
                            bank_name: bankName,
                            account_number: account.account_number,
                            account_holder: account.account_holder,
                          })}
                        </span>
                      </div>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="text-xs">{label}</Label>{children}</div>;
}

function parseYmdParts(date: string | undefined, fallback: string) {
  const raw = (date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : fallback).slice(0, 10);
  const [y, m, d] = raw.split("-");
  return { year: y, month: String(Number(m)), day: String(Number(d)) };
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

function clampMonth(raw: string) {
  const n = Number(digitsOnly(raw));
  if (!n) return "";
  return String(Math.min(12, Math.max(1, n)));
}

function daysInMonth(year: string, month: string) {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isFinite(y) || m < 1 || m > 12) return 31;
  return new Date(y, m, 0).getDate();
}

function clampDay(raw: string, year: string, month: string) {
  const n = Number(digitsOnly(raw));
  if (!n) return "";
  return String(Math.min(daysInMonth(year, month), Math.max(1, n)));
}

function initialAmount(value: number | undefined) {
  if (value == null) return "";
  return String(Math.round(Number(value)));
}

function signedAmountDigits(value: string) {
  const compact = value.replace(/,/g, "").trim();
  const negative = compact.startsWith("-");
  const digits = compact.replace(/\D/g, "");
  if (digits === "") return negative ? "-" : "";
  return negative ? `-${digits}` : digits;
}

function parseAmountOrZero(raw: string) {
  const signed = signedAmountDigits(raw);
  if (signed === "" || signed === "-") return 0;
  const n = Number(signed);
  return Number.isFinite(n) ? n : 0;
}

function amountFieldText(raw: string) {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === "-") return trimmed;
  const n = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(n)) return "";
  return n.toLocaleString("ko-KR");
}

/** 1~9월은 한 자리, 10~12월과 0으로 시작하는 월은 두 자리로 나눈다. 예: 930 → 9월 30일, 1030 → 10월 30일 */
function splitMonthDay(body: string) {
  if (!body) return { month: "", day: "" };
  if (body[0] === "0" || (body[0] === "1" && body.length >= 2 && "012".includes(body[1]))) {
    return { month: body.slice(0, 2), day: body.slice(2, 4) };
  }
  return { month: body.slice(0, 1), day: body.slice(1, 3) };
}

/** 연월일 8자리까지 직접 입력 (예: 20261130 → 2026-11-30) */
function fullDateFromTyping(raw: string) {
  const digits = digitsOnly(raw).slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

function fullDateFinal(raw: string) {
  const digits = digitsOnly(raw).slice(0, 8);
  if (digits.length === 0) return "";
  const year = digits.slice(0, 4);
  if (digits.length <= 4) return year;
  const month = clampMonth(digits.slice(4, 6));
  if (digits.length <= 6) return `${year}-${month}`;
  const day = clampDay(digits.slice(6, 8), year, month);
  return `${year}-${month}-${day}`;
}

function isoDateFinal(raw: string) {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const digits = digitsOnly(trimmed).slice(0, 8);
  if (digits.length === 8) return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  const finalized = fullDateFinal(trimmed);
  const matched = finalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!matched) return "";
  return `${matched[1]}-${matched[2].padStart(2, "0")}-${matched[3].padStart(2, "0")}`;
}

function issueDateBody(raw: string, year: string) {
  const digits = digitsOnly(raw);
  const body = digits.startsWith(year) ? digits.slice(year.length) : digits;
  return body.slice(0, 4);
}

function issueDateFromTyping(raw: string, year: string) {
  const { month, day } = splitMonthDay(issueDateBody(raw, year));
  if (!month) return `${year}-`;
  const monthDone = month.length === 2 || (month.length === 1 && Number(month) >= 2);
  if (day.length === 2 && monthDone) return issueDateFinal(raw, year);
  if (!day) return `${year}-${month}`;
  return `${year}-${month}-${day}`;
}

function issueDateFinal(raw: string, year: string) {
  const parts = splitMonthDay(issueDateBody(raw, year));
  const month = clampMonth(parts.month);
  if (!month) return `${year}-`;
  const day = clampDay(parts.day, year, month);
  if (!day) return `${year}-${month.padStart(2, "0")}-`;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function focusNextOnEnter(
  event: React.KeyboardEvent<HTMLInputElement>,
  next: { current: HTMLInputElement | null },
) {
  if (event.key !== "Enter") return;
  event.preventDefault();
  next.current?.focus();
  next.current?.select();
}

function ManualInvoiceForm({
  draft,
  billingMonth,
  pending,
  onSubmit,
}: {
  draft: InvoiceDraft;
  billingMonth: string;
  pending: boolean;
  onSubmit: (input: InvoiceDraft) => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const initial = parseYmdParts(draft.issue_date, today);
  const [supplierName, setSupplierName] = useState(draft.supplier_name ?? "");
  const [supplierBizNo, setSupplierBizNo] = useState(formatBusinessNo(draft.supplier_business_no));
  const [year] = useState(initial.year);
  const [issueDateText, setIssueDateText] = useState(() =>
    initial.month && initial.day
      ? `${initial.year}-${initial.month.padStart(2, "0")}-${initial.day.padStart(2, "0")}`
      : `${initial.year}-`,
  );
  const [itemName, setItemName] = useState(draft.item_name ?? "");
  const [remarks, setRemarks] = useState(draft.remarks ?? "");
  const [supplyAmount, setSupplyAmount] = useState(initialAmount(draft.supply_amount));
  const [vatAmount, setVatAmount] = useState(initialAmount(draft.vat_amount) || "0");
  const [totalAmount, setTotalAmount] = useState(initialAmount(draft.total_amount));
  const [supplierSuggestOpen, setSupplierSuggestOpen] = useState(false);
  const [debouncedSupplierSearch, setDebouncedSupplierSearch] = useState("");
  const bizRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const itemRef = useRef<HTMLInputElement>(null);
  const supplyRef = useRef<HTMLInputElement>(null);
  const vatRef = useRef<HTMLInputElement>(null);
  const totalRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSupplierSearch(supplierName), 200);
    return () => clearTimeout(timer);
  }, [supplierName]);

  const supplierQuery = debouncedSupplierSearch.trim();
  const { data: supplierResults = [], isFetching: supplierFetching } = useQuery({
    queryKey: ["companies", "manual-invoice-supplier", supplierQuery],
    queryFn: () => searchCompanies({ q: supplierQuery, limit: 8 }),
    enabled: supplierSuggestOpen && supplierQuery.length > 0,
  });

  function pickSupplier(company: { name: string; business_no: string | null }) {
    setSupplierName(company.name);
    setSupplierBizNo(formatBusinessNo(company.business_no));
    setSupplierSuggestOpen(false);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!supplierName.trim()) {
          toast.error("상호명을 입력하세요");
          return;
        }
        if (digitsOnly(supplierBizNo).length !== 10) {
          toast.error("등록번호를 000-00-00000 형식으로 입력하세요");
          return;
        }
        const issueDate = issueDateFinal(issueDateText, year);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) {
          toast.error("작성일자를 입력하세요");
          return;
        }
        if (!isIssueDateInMonth(issueDate, billingMonth)) {
          toast.error(`작성일이 대상 월(${formatYearMonth(billingMonth)})인 매입계산서만 등록할 수 있습니다`);
          return;
        }
        if (!itemName.trim()) {
          toast.error("품목명을 입력하세요");
          return;
        }
        if (supplyAmount.trim() === "") {
          toast.error("공급가액을 입력하세요");
          return;
        }
        const supply = parseAmountOrZero(supplyAmount);
        const vat = parseAmountOrZero(vatAmount);
        const total = totalAmount.trim() === "" ? supply + vat : parseAmountOrZero(totalAmount);
        const fd = new FormData(e.currentTarget);
        onSubmit({
          id: draft.id,
          approval_no: String(fd.get("approval_no") || "") || null,
          supplier_name: supplierName.trim(),
          supplier_business_no: digitsOnly(supplierBizNo),
          issue_date: issueDate,
          item_name: itemName.trim(),
          remarks: remarks.trim() || null,
          supply_amount: supply,
          vat_amount: vat,
          total_amount: total,
        });
      }}
      className="space-y-4"
    >
      <div className="space-y-1.5">
        <div className="text-xs font-medium">공급자정보</div>
      <div className="grid grid-cols-2 gap-3">
        <F label="상호명*">
          <div
            className="space-y-1"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSupplierSuggestOpen(false);
            }}
          >
            <Input
              value={supplierName}
              onChange={(e) => {
                setSupplierName(e.target.value);
                setSupplierSuggestOpen(true);
              }}
              onFocus={() => {
                if (supplierName.trim()) setSupplierSuggestOpen(true);
              }}
              required
              placeholder="거래처명을 입력하세요"
              autoComplete="off"
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                setSupplierSuggestOpen(false);
                focusNextOnEnter(e, bizRef);
              }}
            />
            {supplierSuggestOpen && supplierName.trim().length > 0 && (
              <div className="max-h-48 overflow-auto rounded-md border bg-popover shadow-sm">
                {supplierFetching || supplierName.trim() !== supplierQuery ? (
                  <div className="px-3 py-2 text-sm text-muted-foreground">검색 중...</div>
                ) : supplierResults.length === 0 ? (
                  <div className="px-3 py-2 text-sm text-muted-foreground">포함된 거래처가 없습니다. 입력한 이름으로 등록할 수 있습니다.</div>
                ) : (
                  supplierResults.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="flex w-full flex-col px-3 py-2 text-left hover:bg-muted"
                      onClick={() => pickSupplier(c)}
                    >
                      <span className="text-sm font-medium">{c.name}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{formatBusinessNo(c.business_no) || "사업자등록번호 없음"}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </F>
        <F label="등록번호*">
          <Input
            ref={bizRef}
            value={supplierBizNo}
            onChange={(e) => setSupplierBizNo(formatBusinessNo(e.target.value))}
            placeholder="000-00-00000"
            inputMode="numeric"
            maxLength={12}
            required
            className="tabular-nums"
            onKeyDown={(e) => focusNextOnEnter(e, dateRef)}
          />
        </F>
      </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <F label="작성일자*">
          <Input
            ref={dateRef}
            inputMode="numeric"
            enterKeyHint="next"
            autoComplete="off"
            required
            value={issueDateText}
            placeholder={`${year}-mm-dd`}
            className="tabular-nums"
            onChange={(e) => setIssueDateText(issueDateFromTyping(e.target.value, year))}
            onBlur={() => setIssueDateText((prev) => issueDateFinal(prev, year))}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              const next = issueDateFinal(issueDateText, year);
              setIssueDateText(next);
              focusNextOnEnter(e, itemRef);
            }}
          />
        </F>
        <F label="품목명*">
          <Input
            ref={itemRef}
            value={itemName}
            required
            onChange={(e) => setItemName(e.target.value)}
            onKeyDown={(e) => focusNextOnEnter(e, supplyRef)}
          />
        </F>
      </div>
      <F label="비고">
        <Input
          value={remarks}
          placeholder="계산서 비고 (BL 번호 등)"
          onChange={(e) => setRemarks(e.target.value)}
        />
      </F>
      <div className="grid grid-cols-3 gap-3">
        <F label="공급가액*">
          <Input
            ref={supplyRef}
            inputMode="numeric"
            enterKeyHint="next"
            autoComplete="off"
            required
            value={amountFieldText(supplyAmount)}
            placeholder="0"
            className="text-right tabular-nums"
            onChange={(e) => {
              const next = signedAmountDigits(e.target.value);
              setSupplyAmount(next);
              if (next !== "" && next !== "-") setTotalAmount(String(Number(next) + parseAmountOrZero(vatAmount)));
            }}
            onKeyDown={(e) => focusNextOnEnter(e, vatRef)}
            onFocus={(e) => e.currentTarget.select()}
          />
        </F>
        <F label="세액">
          <Input
            ref={vatRef}
            inputMode="numeric"
            enterKeyHint="next"
            autoComplete="off"
            value={amountFieldText(vatAmount)}
            placeholder="0"
            className="text-right tabular-nums"
            onChange={(e) => {
              const next = signedAmountDigits(e.target.value);
              setVatAmount(next);
              if (supplyAmount !== "" && supplyAmount !== "-") {
                setTotalAmount(String(Number(supplyAmount) + parseAmountOrZero(next)));
              }
            }}
            onKeyDown={(e) => focusNextOnEnter(e, totalRef)}
            onFocus={(e) => e.currentTarget.select()}
          />
        </F>
        <F label="합계*">
          <Input
            ref={totalRef}
            inputMode="numeric"
            enterKeyHint="next"
            autoComplete="off"
            required
            value={amountFieldText(totalAmount)}
            placeholder="0"
            className="text-right tabular-nums"
            onChange={(e) => setTotalAmount(signedAmountDigits(e.target.value))}
            onFocus={(e) => e.currentTarget.select()}
          />
        </F>
      </div>
      <F label="국세청 승인번호">
        <Input name="approval_no" defaultValue={draft.approval_no ?? ""} placeholder="선택 입력" />
      </F>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending
            ? draft.id
              ? "저장 중..."
              : "등록 중..."
            : draft.id
              ? "저장"
              : "등록"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Row({
  k,
  v,
  highlight,
  valueClassName,
}: {
  k: string;
  v: string;
  highlight?: boolean;
  valueClassName?: string;
}) {
  return (
    <div className="flex items-baseline justify-between">
      <span className="text-sm text-muted-foreground">{k}</span>
      <span
        className={[
          highlight ? "text-xl font-semibold tabular-nums" : "text-sm tabular-nums",
          valueClassName,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {v}원
      </span>
    </div>
  );
}

function dedupeOcrInvoices(invoices: OcrInvoiceItem[]): OcrInvoiceItem[] {
  const seen = new Set<string>();
  const out: OcrInvoiceItem[] = [];
  for (const inv of invoices) {
    const approval = normalizeApprovalNo(inv.approval_no);
    const key = approval
      ? `a:${approval}`
      : `c:${inv.supplier_name.trim()}|${inv.issue_date.trim()}|${inv.supply_amount ?? ""}|${inv.total_amount ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(inv);
  }
  return out;
}

function fileToBase64(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = reject;
    r.readAsDataURL(f);
  });
}

function normalizeInvoiceInput(
  inv: {
    supplier_name?: string;
    supplier_business_no?: string;
    approval_no?: string;
    issue_date?: string;
    item_name?: string;
    remarks?: string;
    supply_amount?: number;
    vat_amount?: number;
    total_amount?: number;
  },
  today: string,
): Partial<InvoiceInput> {
  const supply = Number(inv.supply_amount || 0);
  const vat = Number(inv.vat_amount || 0);
  const ocrTotal = Number(inv.total_amount || 0);
  // 세액이 공급가액의 10%(또는 영세율 0원)로 맞으면 공급가액·세액을 믿고, 자릿수가 빠진 합계는 다시 계산한다
  const vatConsistent = supply !== 0 && (vat === 0 || Math.abs(vat - Math.round(supply * 0.1)) <= 1);
  const total = ocrTotal && !(vatConsistent && ocrTotal !== supply + vat) ? ocrTotal : supply + vat;
  const biz = (inv.supplier_business_no || "").replace(/\D/g, "");
  return {
    approval_no: normalizeApprovalNo(inv.approval_no),
    supplier_name: inv.supplier_name?.trim() || "미확인",
    supplier_business_no: biz.length >= 3 ? biz : null,
    issue_date: normalizeOcrIssueDate(inv.issue_date) || inv.issue_date?.trim() || today,
    item_name: inv.item_name?.trim() || null,
    remarks: inv.remarks?.trim() || null,
    supply_amount: supply,
    vat_amount: vat,
    total_amount: total,
  };
}
