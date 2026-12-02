import type { BankExcelRow } from "@/lib/bank-excel";
import type { Bank } from "@/lib/bank-queries";
import { createClientId } from "@/lib/utils";

const STORAGE_KEY = "flowwise.banks.v1";

function sortBanks(list: Bank[]) {
  return [...list].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "ko"));
}

export function loadLocalBanks(): Bank[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortBanks(
      parsed
        .map((x) => ({
          id: String(x?.id || ""),
          name: String(x?.name || "").trim(),
          code: x?.code ? String(x.code) : null,
          sort_order: Number(x?.sort_order) || 0,
          is_active: x?.is_active !== false,
        }))
        .filter((x) => x.id && x.name),
    );
  } catch {
    return [];
  }
}

export function saveLocalBanks(banks: Bank[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sortBanks(banks)));
}

export function upsertLocalBanksFromExcel(rows: BankExcelRow[]): Bank[] {
  const existing = loadLocalBanks();
  const byName = new Map(existing.map((b) => [b.name, b]));
  const byCode = new Map(existing.filter((b) => b.code).map((b) => [b.code!, b]));

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const prev = byCode.get(row.code) ?? byName.get(row.name);
    const next: Bank = {
      id: prev?.id ?? `local-${row.code || row.name}`,
      name: row.name,
      code: row.code,
      sort_order: (i + 1) * 10,
      is_active: true,
    };
    byName.set(next.name, next);
    if (next.code) byCode.set(next.code, next);
  }

  const saved = sortBanks([...byName.values()]);
  saveLocalBanks(saved);
  return saved;
}

export function upsertLocalBank(input: {
  id?: string;
  name: string;
  code?: string | null;
  sort_order?: number;
  is_active: boolean;
}): Bank {
  const banks = loadLocalBanks();
  const id = input.id ?? `local-${createClientId()}`;
  const row: Bank = {
    id,
    name: input.name.trim(),
    code: input.code?.trim() || null,
    sort_order: input.sort_order ?? (banks.length + 1) * 10,
    is_active: input.is_active,
  };
  const next = banks.filter((b) => b.id !== id && b.name !== row.name);
  next.push(row);
  saveLocalBanks(next);
  return row;
}

export function deleteLocalBank(id: string) {
  saveLocalBanks(loadLocalBanks().filter((b) => b.id !== id));
}
