import { formatKRW } from "./domain";

export const WF_COST_LABEL = "W/F비용";
export const WF_COST_COLUMN_LABEL = "대납비용(W/F 등)";
/** 이 금액을 초과하면 인보이스·운임내역서 첨부가 필요하다 */
export const WF_FILE_REQUIRED_OVER = 30_000;
export const OCR_RAW_WF_FILE_KEY = "__wf_file_url";

export function isWfCostDescription(description: string | null | undefined) {
  return (description ?? "").trim() === WF_COST_LABEL;
}

export function wfSupportingFileRequired(amount: number | null | undefined) {
  return Number(amount || 0) > WF_FILE_REQUIRED_OVER;
}

export function hasWfSupportingFile(path: string | null | undefined, pendingName?: string | null) {
  return Boolean(path?.trim() || pendingName?.trim());
}

export function wfFileUrlFromOcrRaw(raw: unknown): string | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = (raw as Record<string, unknown>)[OCR_RAW_WF_FILE_KEY];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function withWfFileUrlInOcrRaw(raw: unknown, path: string) {
  const base =
    raw && typeof raw === "object" && !Array.isArray(raw) ? { ...(raw as Record<string, unknown>) } : {};
  return { ...base, [OCR_RAW_WF_FILE_KEY]: path };
}

type FoldableBillingItem = {
  id: string;
  sort_order: number;
  purchase_invoice_id?: string | null;
  category?: string | null;
  description?: string | null;
  supply_amount: number;
  vat_amount: number;
  total_amount: number;
  sales_invoice_amount?: number | null;
  wf_amount?: number;
};

function invoiceKeyOf<T extends FoldableBillingItem>(item: T) {
  return item.purchase_invoice_id?.trim() || "";
}

function isWfCostMember<T extends FoldableBillingItem>(item: T, group: T[]) {
  if (group.length < 2) return false;
  const exact = isWfCostDescription(item.description);
  const exactCount = group.filter((row) => isWfCostDescription(row.description)).length;
  if (exact && exactCount < group.length) return true;
  if (exact && exactCount === group.length) {
    const first = [...group].sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id))[0];
    return item.id !== first.id;
  }
  return item.category === "other" && exact;
}

function sumAmount(values: Array<number | null | undefined>) {
  return values.reduce((sum, value) => sum + Number(value || 0), 0);
}

export function formatWfCostAmount(amount: number | null | undefined) {
  const wf = Number(amount || 0);
  return wf > 0 ? formatKRW(wf) : "—";
}

/** 같은 매입계산서의 W/F 행을 숨기고, 대납금액과 총합계에만 합친다. */
export function foldWfCostItems<T extends FoldableBillingItem>(items: T[]): Array<T & { wf_amount: number }> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = invoiceKeyOf(item);
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }

  const folded: Array<T & { wf_amount: number }> = [];
  const consumed = new Set<string>();

  for (const item of items) {
    if (consumed.has(item.id)) continue;
    const key = invoiceKeyOf(item);
    const group = key ? groups.get(key) : null;
    if (!group || group.length < 2) {
      folded.push({ ...item, wf_amount: Number(item.wf_amount || 0) });
      consumed.add(item.id);
      continue;
    }

    const main =
      group.find((row) => !isWfCostMember(row, group)) ??
      [...group].sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id))[0];
    if (item.id !== main.id) continue;

    const extras = group.filter((row) => row.id !== main.id);
    folded.push({
      ...main,
      supply_amount: Number(main.supply_amount || 0),
      vat_amount: Number(main.vat_amount || 0) + sumAmount(extras.map((row) => row.vat_amount)),
      total_amount: Number(main.total_amount || 0) + sumAmount(extras.map((row) => row.total_amount)),
      wf_amount: sumAmount(extras.map((row) => row.supply_amount)),
      sales_invoice_amount:
        main.sales_invoice_amount == null && extras.every((row) => row.sales_invoice_amount == null)
          ? main.sales_invoice_amount
          : sumAmount([main.sales_invoice_amount, ...extras.map((row) => row.sales_invoice_amount)]),
    });
    for (const row of group) consumed.add(row.id);
  }

  return folded;
}
