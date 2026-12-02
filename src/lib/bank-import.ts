import { supabase } from "@/integrations/supabase/client";
import { errorToMessage, isMissingBankCodeColumn, isMissingBanksTable } from "@/lib/errors";
import type { BankExcelRow } from "@/lib/bank-excel";

export type UpsertBanksResult = {
  inserted: number;
  updated: number;
  savedWithoutCode: boolean;
};

type ExistingBank = { id: string; name: string; code?: string | null };

const BATCH = 100;
const UPDATE_CONCURRENCY = 25;

async function probeCodeColumn(): Promise<boolean> {
  const { error } = await supabase.from("banks").select("code").limit(1);
  if (!error) return true;
  if (isMissingBanksTable(error)) {
    throw new Error("banks 테이블이 없습니다. Supabase에서 create_banks 마이그레이션을 적용해 주세요.");
  }
  if (isMissingBankCodeColumn(error)) return false;
  throw error;
}

async function fetchExistingBanks(useCode: boolean): Promise<ExistingBank[]> {
  let { data, error } = await supabase.from("banks").select(useCode ? "id,name,code" : "id,name");
  if (error) {
    if (isMissingBanksTable(error)) {
      throw new Error("banks 테이블이 없습니다. Supabase에서 create_banks 마이그레이션을 적용해 주세요.");
    }
    if (useCode && isMissingBankCodeColumn(error)) {
      ({ data, error } = await supabase.from("banks").select("id,name"));
      if (error) throw error;
      return (data ?? []) as ExistingBank[];
    }
    throw error;
  }
  return (data ?? []) as ExistingBank[];
}

function isUniqueViolation(err: unknown): boolean {
  const msg = errorToMessage(err).toLowerCase();
  return msg.includes("duplicate") || msg.includes("unique") || msg.includes("23505");
}

type DbRow = {
  name: string;
  sort_order: number;
  is_active: boolean;
  code?: string;
};

function toRow(row: BankExcelRow, sortOrder: number, useCode: boolean): DbRow {
  const base = { name: row.name, sort_order: sortOrder, is_active: true };
  return useCode ? { ...base, code: row.code } : base;
}

async function insertRows(rows: DbRow[]): Promise<{ savedWithoutCode: boolean }> {
  let { error } = await supabase.from("banks").insert(rows as never);
  if (!error) return { savedWithoutCode: false };
  if (!isMissingBankCodeColumn(error)) throw error;

  const stripped = rows.map(({ code: _c, ...rest }) => rest);
  ({ error } = await supabase.from("banks").insert(stripped as never));
  if (error) throw error;
  return { savedWithoutCode: true };
}

async function updateRow(id: string, row: DbRow): Promise<{ savedWithoutCode: boolean }> {
  let { error } = await supabase.from("banks").update(row as never).eq("id", id);
  if (!error) return { savedWithoutCode: false };
  if (!isMissingBankCodeColumn(error)) throw error;

  const { code: _c, ...rest } = row;
  ({ error } = await supabase.from("banks").update(rest as never).eq("id", id));
  if (error) throw error;
  return { savedWithoutCode: true };
}

/** 은행 엑셀 행을 DB에 등록·갱신 */
export async function upsertBanksFromRows(rows: BankExcelRow[]): Promise<UpsertBanksResult> {
  let useCode = await probeCodeColumn();
  let savedWithoutCode = !useCode;
  let existing = await fetchExistingBanks(useCode);

  const byName = new Map(existing.map((b) => [b.name, b.id]));
  const byCode = new Map(
    useCode ? existing.filter((b) => b.code).map((b) => [String(b.code), b.id]) : [],
  );

  const toInsert: DbRow[] = [];
  const toUpdate: { id: string; row: DbRow }[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const dbRow = toRow(row, (i + 1) * 10, useCode);
    const id = (useCode ? byCode.get(row.code) : undefined) ?? byName.get(row.name);
    if (id) toUpdate.push({ id, row: dbRow });
    else toInsert.push(dbRow);
  }

  let inserted = 0;
  let updated = 0;

  for (let i = 0; i < toInsert.length; i += BATCH) {
    const chunk = toInsert.slice(i, i + BATCH);
    const result = await insertRows(chunk);
    if (result.savedWithoutCode) {
      useCode = false;
      savedWithoutCode = true;
    }
    inserted += chunk.length;
  }

  for (let i = 0; i < toUpdate.length; i += UPDATE_CONCURRENCY) {
    const slice = toUpdate.slice(i, i + UPDATE_CONCURRENCY);
    const results = await Promise.all(
      slice.map(async ({ id, row }) => {
        const result = await updateRow(id, row);
        if (result.savedWithoutCode) {
          useCode = false;
          savedWithoutCode = true;
        }
      }),
    );
    void results;
    updated += slice.length;
  }

  // 저장 검증
  const after = await fetchExistingBanks(useCode);
  if (after.length === 0 && rows.length > 0) {
    throw new Error("DB에 저장되지 않았습니다. Supabase banks 테이블·RLS 설정을 확인해 주세요.");
  }

  return { inserted, updated, savedWithoutCode };
}
