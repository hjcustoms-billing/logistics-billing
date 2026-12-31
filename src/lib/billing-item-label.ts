import { formatBusinessNo } from "./domain";
import { isWfCostDescription, WF_COST_LABEL } from "./wf-cost";

export const FIRE_INSURANCE_LABEL = "화재보험료";
export const FIRE_INSURANCE_SUPPLIER_NAME = "사단법인 손해보험협회";

const FIRE_INSURANCE_ISSUE_DATE_SUFFIX = /\s*·\s*납부일\s+(\d{4}-\d{2}-\d{2})\s*$/u;

export function isFireInsuranceDescription(description: string | null | undefined) {
  return (description ?? "").trim().startsWith(FIRE_INSURANCE_LABEL);
}

export function fireInsuranceIssueDateFromDescription(description: string | null | undefined) {
  const match = (description ?? "").match(FIRE_INSURANCE_ISSUE_DATE_SUFFIX);
  return match?.[1] ?? "";
}

export function fireInsuranceMemo(description: string | null | undefined) {
  return (description ?? "")
    .replace(/^화재보험료\s*-?\s*/u, "")
    .replace(FIRE_INSURANCE_ISSUE_DATE_SUFFIX, "")
    .trim();
}

/** 화재보험료 비고. 납부일은 작성일자로 다시 읽도록 끝에 붙인다. */
export function fireInsuranceDescription(memo: string, issueDate?: string | null) {
  const trimmed = fireInsuranceMemo(memo);
  const base = trimmed ? `${FIRE_INSURANCE_LABEL} - ${trimmed}` : FIRE_INSURANCE_LABEL;
  const date = (issueDate ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return base;
  return `${base} · 납부일 ${date}`;
}

type PurchaseDatedItem = {
  description?: string | null;
  invoice?: { issue_date?: string | null } | null;
  sales_invoice_issue_date?: string | null;
};

/** 매입 작성일자. 화재보험료는 계산서 행이 없어도 납부일(또는 매출 작성일)을 쓴다. */
export function billingItemPurchaseIssueDate(item: PurchaseDatedItem) {
  const fromInvoice = item.invoice?.issue_date?.trim() ?? "";
  if (fromInvoice) return fromInvoice;
  const fromDescription = fireInsuranceIssueDateFromDescription(item.description);
  if (fromDescription) return fromDescription;
  if (isFireInsuranceDescription(item.description)) {
    const sales = (item.sales_invoice_issue_date ?? "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(sales)) return sales;
  }
  return "";
}

type NamedBillingItem = {
  description?: string | null;
  supplier?: { name?: string | null; business_no?: string | null } | null;
  invoice?: { supplier_name?: string | null; supplier_business_no?: string | null } | null;
  payee?: { payee_name?: string | null; account_holder?: string | null } | null;
};

export function billingItemSupplierName(item: NamedBillingItem) {
  const named = item.supplier?.name?.trim() || item.invoice?.supplier_name?.trim();
  if (named) return named;
  if (isFireInsuranceDescription(item.description)) return FIRE_INSURANCE_LABEL;
  if (isWfCostDescription(item.description)) return WF_COST_LABEL;
  return item.description?.trim() || "-";
}

export function billingItemPayeePartyName(item: NamedBillingItem) {
  return item.payee?.payee_name?.trim() || item.payee?.account_holder?.trim() || "";
}

/** 전표 미지급금 거래처. 화재보험료·W/F처럼 매입처가 없으면 입금처(예금주)를 쓴다. */
export function billingItemVoucherPartyName(item: NamedBillingItem) {
  const named = item.supplier?.name?.trim() || item.invoice?.supplier_name?.trim();
  if (named) return named;
  const payee = billingItemPayeePartyName(item);
  if (
    payee &&
    (isFireInsuranceDescription(item.description) || isWfCostDescription(item.description))
  ) {
    return payee;
  }
  return billingItemSupplierName(item);
}

export function billingItemSupplierSubLabel(item: NamedBillingItem) {
  if (isFireInsuranceDescription(item.description)) {
    return (
      fireInsuranceMemo(item.description) ||
      formatBusinessNo(item.supplier?.business_no ?? item.invoice?.supplier_business_no) ||
      FIRE_INSURANCE_LABEL
    );
  }
  return formatBusinessNo(item.supplier?.business_no ?? item.invoice?.supplier_business_no) || "-";
}
