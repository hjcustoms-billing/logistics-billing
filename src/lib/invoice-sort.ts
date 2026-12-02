export function normalizeBusinessNo(v: string | null | undefined): string {
  return (v || "").replace(/\D/g, "");
}

export function compareBusinessNo(a: string | null | undefined, b: string | null | undefined): number {
  const na = normalizeBusinessNo(a);
  const nb = normalizeBusinessNo(b);
  if (na && nb) return na.localeCompare(nb, "ko", { numeric: true });
  if (na) return -1;
  if (nb) return 1;
  return 0;
}

export function supplierGroupKey(inv: {
  supplier_name: string;
  supplier_business_no: string | null;
}): string {
  const biz = normalizeBusinessNo(inv.supplier_business_no);
  return biz ? `biz:${biz}` : `name:${inv.supplier_name.trim()}`;
}

/** 같은 매입처(사업자번호) → 같은 공급자명 → 작성일 → 금액 */
export function sortInvoicesBySupplierAndDate<T extends {
  supplier_name: string;
  supplier_business_no: string | null;
  issue_date: string;
  total_amount?: number | string | null;
}>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const bizCmp = compareBusinessNo(a.supplier_business_no, b.supplier_business_no);
    if (bizCmp !== 0) return bizCmp;
    const nameCmp = a.supplier_name.trim().localeCompare(b.supplier_name.trim(), "ko");
    if (nameCmp !== 0) return nameCmp;
    const dateCmp = a.issue_date.localeCompare(b.issue_date);
    if (dateCmp !== 0) return dateCmp;
    return Number(a.total_amount || 0) - Number(b.total_amount || 0);
  });
}

export function sortCompaniesByBusinessNo<T extends { business_no: string | null; name: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const bizCmp = compareBusinessNo(a.business_no, b.business_no);
    if (bizCmp !== 0) return bizCmp;
    return a.name.localeCompare(b.name, "ko");
  });
}
