import { formatBusinessNo } from "./domain";
import { isWfCostDescription, WF_COST_LABEL } from "./wf-cost";

export const FIRE_INSURANCE_LABEL = "화재보험료";

export function isFireInsuranceDescription(description: string | null | undefined) {
  return (description ?? "").trim().startsWith(FIRE_INSURANCE_LABEL);
}

export function fireInsuranceMemo(description: string | null | undefined) {
  return (description ?? "").replace(/^화재보험료\s*-?\s*/u, "").trim();
}

type NamedBillingItem = {
  description?: string | null;
  supplier?: { name?: string | null; business_no?: string | null } | null;
  invoice?: { supplier_name?: string | null; supplier_business_no?: string | null } | null;
};

export function billingItemSupplierName(item: NamedBillingItem) {
  const named = item.supplier?.name?.trim() || item.invoice?.supplier_name?.trim();
  if (named) return named;
  if (isFireInsuranceDescription(item.description)) return FIRE_INSURANCE_LABEL;
  if (isWfCostDescription(item.description)) return WF_COST_LABEL;
  return item.description?.trim() || "-";
}

export function billingItemSupplierSubLabel(item: NamedBillingItem) {
  if (!item.supplier?.name && !item.invoice?.supplier_name && isFireInsuranceDescription(item.description)) {
    return fireInsuranceMemo(item.description) || FIRE_INSURANCE_LABEL;
  }
  return formatBusinessNo(item.supplier?.business_no ?? item.invoice?.supplier_business_no) || "-";
}
