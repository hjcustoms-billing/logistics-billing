export type InvoiceDupFields = {
  supplier_name: string;
  issue_date: string;
  total_amount: number;
  approval_no?: string | null;
};

/** 승인번호 비교용 정규화 (공백·하이픈 제거, 대문자) */
export function normalizeApprovalNo(value: string | null | undefined): string | null {
  const normalized = (value || "").replace(/[\s-]/g, "").trim().toUpperCase();
  return normalized || null;
}

/** 공급자·작성일·합계금액. 등록을 막지 않고 목록에서 중복으로 표시할 때 사용 */
export function invoiceContentKey(inv: Pick<InvoiceDupFields, "supplier_name" | "issue_date" | "total_amount">): string {
  return `${inv.supplier_name.trim()}|${(inv.issue_date || "").slice(0, 10)}|${Number(inv.total_amount)}`;
}

/** 승인번호 기준 중복 여부 */
export function isDuplicateApprovalNo<T extends { approval_no?: string | null; id?: string }>(
  candidate: { approval_no?: string | null },
  existing: T[],
  excludeId?: string,
): boolean {
  const key = normalizeApprovalNo(candidate.approval_no);
  if (!key) return false;
  return existing.some((inv) => inv.id !== excludeId && normalizeApprovalNo(inv.approval_no) === key);
}

function rememberDuplicateKeys(seenApproval: Set<string>, seenContent: Set<string>, inv: InvoiceDupFields) {
  const approvalKey = normalizeApprovalNo(inv.approval_no);
  if (approvalKey) seenApproval.add(approvalKey);
  seenContent.add(invoiceContentKey(inv));
}

function matchesDuplicateKeys(seenApproval: Set<string>, seenContent: Set<string>, inv: InvoiceDupFields): boolean {
  const approvalKey = normalizeApprovalNo(inv.approval_no);
  return (approvalKey != null && seenApproval.has(approvalKey)) || seenContent.has(invoiceContentKey(inv));
}

/** 먼저 등록된 건을 남기고, 이후 동일 승인번호 또는 공급자·작성일·금액은 중복으로 표시 */
export function findDuplicateIds<T extends InvoiceDupFields & { id: string }>(items: T[]): Set<string> {
  const duplicates = new Set<string>();
  const seenApproval = new Set<string>();
  const seenContent = new Set<string>();

  for (const inv of [...items].reverse()) {
    if (matchesDuplicateKeys(seenApproval, seenContent, inv)) duplicates.add(inv.id);
    rememberDuplicateKeys(seenApproval, seenContent, inv);
  }

  return duplicates;
}

/** 이번에 넣는 행 중, 이미 있거나 같은 묶음 안에서 겹치는 건수. 저장은 막지 않는다. */
export function countIncomingDuplicates<T extends InvoiceDupFields>(existing: T[], incoming: T[]): number {
  const seenApproval = new Set<string>();
  const seenContent = new Set<string>();
  for (const inv of existing) rememberDuplicateKeys(seenApproval, seenContent, inv);

  let count = 0;
  for (const inv of incoming) {
    if (matchesDuplicateKeys(seenApproval, seenContent, inv)) count++;
    rememberDuplicateKeys(seenApproval, seenContent, inv);
  }
  return count;
}

export function isDuplicateInvoice<T extends InvoiceDupFields & { id?: string }>(
  candidate: T,
  existing: (InvoiceDupFields & { id?: string })[],
  excludeId?: string,
): boolean {
  return isDuplicateApprovalNo(candidate, existing, excludeId);
}
