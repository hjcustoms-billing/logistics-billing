import { supabase } from "@/integrations/supabase/client";
import { errorToMessage, isMissingAccountCodeColumn } from "@/lib/errors";
import { VIRTUAL_ACCOUNT_BANK } from "@/lib/domain";
import { virtualAccountMatchKey, type VirtualAccountExcelRow } from "@/lib/account-excel";

export type UpsertVirtualAccountsResult = {
  inserted: number;
  updated: number;
  savedWithoutCode: boolean;
  missingColumns: string[];
};

const BATCH = 200;
const UPDATE_CONCURRENCY = 25;
const OPS_ACCOUNT_HOLDER = "관세법인한주";

type ExistingAccount = {
  id: string;
  account_code: string | null;
  account_number: string;
};

type BankAccountColumns = {
  branch: boolean;
  account_code: boolean;
};

type DbRow = {
  payee_name: string;
  bank_name: string;
  branch?: string | null;
  account_code?: string | null;
  account_number: string;
  account_holder: string;
  payment_type: "virtual_account";
  company_id: null;
  is_active: boolean;
};

async function bankAccountColumnExists(column: "branch" | "account_code"): Promise<boolean> {
  const { error } = await supabase.from("bank_accounts").select(column).limit(0);
  return !error;
}

/** DB에 branch·account_code 컬럼 존재 여부 (없으면 저장·조회 시 제외) */
export async function resolveBankAccountColumns(): Promise<BankAccountColumns> {
  const [branch, account_code] = await Promise.all([
    bankAccountColumnExists("branch"),
    bankAccountColumnExists("account_code"),
  ]);
  return { branch, account_code };
}

export function missingBankAccountColumnLabels(cols: BankAccountColumns): string[] {
  const missing: string[] = [];
  if (!cols.branch) missing.push("branch(지점)");
  if (!cols.account_code) missing.push("account_code(코드)");
  return missing;
}

function toDbRow(row: VirtualAccountExcelRow, cols: BankAccountColumns): DbRow {
  const base: DbRow = {
    payee_name: row.trade_name,
    bank_name: VIRTUAL_ACCOUNT_BANK,
    account_number: row.virtual_account_number,
    account_holder: OPS_ACCOUNT_HOLDER,
    payment_type: "virtual_account",
    company_id: null,
    is_active: true,
  };
  if (cols.branch) base.branch = row.branch || null;
  if (cols.account_code) base.account_code = row.code || null;
  return base;
}

async function fetchExistingForChunk(
  chunk: VirtualAccountExcelRow[],
  includeCode: boolean,
): Promise<ExistingAccount[]> {
  const byId = new Map<string, ExistingAccount>();
  const numbers = [...new Set(chunk.map((r) => r.virtual_account_number).filter(Boolean))];
  if (numbers.length === 0) return [];

  const selectCols = includeCode ? "id,account_code,account_number" : "id,account_number";
  const { data, error } = await supabase
    .from("bank_accounts")
    .select(selectCols)
    .eq("payment_type", "virtual_account")
    .in("account_number", numbers);
  if (error) throw error;

  for (const row of data ?? []) {
    const r = row as { id: string; account_number: string; account_code?: string | null };
    byId.set(r.id, {
      id: r.id,
      account_number: r.account_number,
      account_code: includeCode ? (r.account_code ?? null) : null,
    });
  }

  return [...byId.values()];
}

async function insertRows(rows: DbRow[]): Promise<void> {
  if (rows.length === 0) return;

  const { data, error } = await supabase.from("bank_accounts").insert(rows as never).select("id");
  if (error) throw error;
  if ((data?.length ?? 0) !== rows.length) {
    throw new Error(
      `가상계좌 ${rows.length}건 저장 요청 중 ${data?.length ?? 0}건만 반영되었습니다. Supabase SQL Editor에서 setup_bank_accounts_columns.sql 실행 후 다시 시도해 주세요.`,
    );
  }
}

async function updateRow(id: string, row: DbRow): Promise<void> {
  const { data, error } = await supabase.from("bank_accounts").update(row as never).eq("id", id).select("id");
  if (error) throw error;
  if (!data?.length) {
    throw new Error("가상계좌 수정이 반영되지 않았습니다. DB 권한을 확인해 주세요.");
  }
}

/** 수기 추가·수정 (계좌 관리 화면) */
export async function saveVirtualAccountRow(
  input: VirtualAccountExcelRow,
  editingId?: string | null,
): Promise<void> {
  const cols = await resolveBankAccountColumns();
  const row = toDbRow(input, cols);

  if (editingId) {
    await updateRow(editingId, row);
    return;
  }

  await insertRows([row]);
}

/** 가상계좌 엑셀 행을 DB에 등록·갱신 */
export async function upsertVirtualAccountsFromRows(
  rows: VirtualAccountExcelRow[],
): Promise<UpsertVirtualAccountsResult> {
  const cols = await resolveBankAccountColumns();
  const missingColumns = missingBankAccountColumnLabels(cols);
  let inserted = 0;
  let updated = 0;
  let includeCode = cols.account_code;

  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    let existing: ExistingAccount[];
    try {
      existing = await fetchExistingForChunk(chunk, includeCode);
    } catch (err) {
      if (!includeCode || !isMissingAccountCodeColumn(err)) throw err;
      includeCode = false;
      existing = await fetchExistingForChunk(chunk, false);
    }

    const index = new Map<string, string>();
    for (const a of existing) {
      const key = virtualAccountMatchKey({
        code: a.account_code ?? "",
        virtual_account_number: a.account_number,
      });
      if (key && !index.has(key)) index.set(key, a.id);
    }

    const toInsert: DbRow[] = [];
    const toUpdate: { id: string; row: VirtualAccountExcelRow }[] = [];

    for (const row of chunk) {
      const id = index.get(virtualAccountMatchKey(row));
      if (id) toUpdate.push({ id, row });
      else toInsert.push(toDbRow(row, { ...cols, account_code: includeCode }));
    }

    if (toInsert.length > 0) {
      await insertRows(toInsert);
      inserted += toInsert.length;
    }

    for (let j = 0; j < toUpdate.length; j += UPDATE_CONCURRENCY) {
      const slice = toUpdate.slice(j, j + UPDATE_CONCURRENCY);
      await Promise.all(
        slice.map(async ({ id, row }) => {
          await updateRow(id, toDbRow(row, { ...cols, account_code: includeCode }));
        }),
      );
      updated += slice.length;
    }
  }

  return {
    inserted,
    updated,
    savedWithoutCode: missingColumns.length > 0,
    missingColumns,
  };
}

export function virtualAccountRowFromDb(a: {
  bank_name: string;
  payee_name: string;
  branch?: string | null;
  account_code?: string | null;
  account_number: string;
}): VirtualAccountExcelRow {
  return {
    branch: a.branch ?? (a.bank_name !== VIRTUAL_ACCOUNT_BANK ? a.bank_name : ""),
    trade_name: a.payee_name,
    code: a.account_code ?? "",
    virtual_account_number: a.account_number,
  };
}

export type ComposeBankAccount = {
  id: string;
  payee_name: string;
  bank_name: string;
  branch?: string | null;
  account_code?: string | null;
  account_number: string;
  account_holder: string;
  payment_type: string;
  company_id: string | null;
  is_active?: boolean;
};

export function virtualAccountSearchHaystack(account: ComposeBankAccount): string {
  return [
    account.payee_name,
    account.account_holder,
    account.bank_name,
    account.branch,
    account.account_code,
    account.account_number,
  ]
    .filter(Boolean)
    .join(" ");
}

/** 청구 작성 화면용 계좌 목록 (가상계좌 검색 포함) */
export async function fetchBankAccountsForCompose(): Promise<ComposeBankAccount[]> {
  const cols = await resolveBankAccountColumns();
  const selectWithOptional = [
    "id",
    "payee_name",
    "bank_name",
    cols.branch ? "branch" : null,
    cols.account_code ? "account_code" : null,
    "account_number",
    "account_holder",
    "payment_type",
    "company_id",
    "is_active",
  ]
    .filter(Boolean)
    .join(",");

  let result = await supabase
    .from("bank_accounts")
    .select(selectWithOptional)
    .eq("is_active", true)
    .order("payee_name")
    .order("account_number");

  if (result.error && isMissingAccountCodeColumn(result.error)) {
    result = await supabase
      .from("bank_accounts")
      .select("id,payee_name,bank_name,account_number,account_holder,payment_type,company_id,is_active")
      .eq("is_active", true)
      .order("payee_name")
      .order("account_number");
  }

  if (result.error) throw result.error;
  return (result.data ?? []) as ComposeBankAccount[];
}
