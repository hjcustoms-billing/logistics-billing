import { supabase } from "@/integrations/supabase/client";
import { erpVendorCodeColumnError, isMissingErpVendorCodeColumn } from "@/lib/errors";
import { companyMatchKey, type CompanyImportRow } from "@/lib/company-excel";

export type UpsertCompaniesResult = {
  inserted: number;
  updated: number;
};

/** DB에 erp_vendor_code 컬럼이 있는지 확인 */
export async function isErpVendorCodeColumnAvailable(): Promise<boolean> {
  const { error } = await supabase.from("companies").select("erp_vendor_code").limit(1);
  if (!error) return true;
  return !isMissingErpVendorCodeColumn(error);
}

async function assertErpVendorCodeColumn(rows: CompanyImportRow[]) {
  const hasCodes = rows.some((row) => !!row.erp_vendor_code?.trim());
  if (!hasCodes) return;
  const available = await isErpVendorCodeColumnAvailable();
  if (!available) throw erpVendorCodeColumnError();
}

const BATCH = 200;
const UPDATE_CONCURRENCY = 25;

type ExistingCompany = { id: string; name: string; business_no: string | null; erp_vendor_code?: string | null };

async function fetchExistingForChunk(chunk: CompanyImportRow[]): Promise<ExistingCompany[]> {
  const bizNos = [...new Set(chunk.map((r) => r.business_no).filter((b): b is string => !!b))];
  const names = [...new Set(chunk.map((r) => r.name))];
  const byId = new Map<string, ExistingCompany>();
  const selectCols = "id,name,business_no,erp_vendor_code";

  if (bizNos.length > 0) {
    let { data, error } = await supabase.from("companies").select(selectCols).in("business_no", bizNos);
    if (error && isMissingErpVendorCodeColumn(error)) {
      ({ data, error } = await supabase.from("companies").select("id,name,business_no").in("business_no", bizNos));
    }
    if (error) throw error;
    for (const row of data ?? []) byId.set(row.id, row as ExistingCompany);
  }

  if (names.length > 0) {
    let { data, error } = await supabase.from("companies").select(selectCols).in("name", names);
    if (error && isMissingErpVendorCodeColumn(error)) {
      ({ data, error } = await supabase.from("companies").select("id,name,business_no").in("name", names));
    }
    if (error) throw error;
    for (const row of data ?? []) byId.set(row.id, row as ExistingCompany);
  }

  return [...byId.values()];
}

function toDbRow(row: CompanyImportRow) {
  return {
    name: row.name,
    business_no: row.business_no,
    erp_vendor_code: row.erp_vendor_code,
    type: row.type,
    is_active: row.is_active,
  };
}

async function insertCompanies(rows: CompanyImportRow[]) {
  const payload = rows.map(toDbRow);
  const { error } = await supabase.from("companies").insert(payload as never);
  if (!error) return;
  if (isMissingErpVendorCodeColumn(error)) throw erpVendorCodeColumnError();
  throw error;
}

async function updateCompany(id: string, row: CompanyImportRow) {
  const payload = toDbRow(row);
  const { error } = await supabase.from("companies").update(payload as never).eq("id", id);
  if (!error) return;
  if (isMissingErpVendorCodeColumn(error)) throw erpVendorCodeColumnError();
  throw error;
}

/** 엑셀 행을 DB에 등록·갱신 (동일 키는 덮어쓰기) */
export async function upsertCompaniesFromRows(rows: CompanyImportRow[]): Promise<UpsertCompaniesResult> {
  await assertErpVendorCodeColumn(rows);
  let inserted = 0;
  let updated = 0;

  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    const existing = await fetchExistingForChunk(chunk);

    const index = new Map<string, string>();
    for (const c of existing) {
      const key = companyMatchKey(c);
      if (!index.has(key)) index.set(key, c.id);
    }

    const toInsert: CompanyImportRow[] = [];
    const toUpdate: { id: string; row: CompanyImportRow }[] = [];

    for (const row of chunk) {
      const id = index.get(companyMatchKey(row));
      if (id) toUpdate.push({ id, row });
      else toInsert.push(row);
    }

    if (toInsert.length > 0) {
      await insertCompanies(toInsert);
      inserted += toInsert.length;
    }

    for (let j = 0; j < toUpdate.length; j += UPDATE_CONCURRENCY) {
      const slice = toUpdate.slice(j, j + UPDATE_CONCURRENCY);
      await Promise.all(slice.map(({ id, row }) => updateCompany(id, row)));
      updated += slice.length;
    }
  }

  return { inserted, updated };
}
