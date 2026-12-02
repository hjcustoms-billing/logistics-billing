import * as XLSX from "xlsx";

export type CompanyImportRow = {
  name: string;
  business_no: string | null;
  erp_vendor_code: string | null;
  type: string;
  is_active: boolean;
};

const CODE_COL = 0;
const NAME_COL = 1;
const BIZ_COL = 4;
const ACTIVE_COL = 33;

function formatErpCodeCell(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(Math.trunc(value)).padStart(5, "0").slice(0, 10);
  }
  return String(value).trim().slice(0, 10) || null;
}

/** 엑셀·DB 동일 건 판별 키 (사업자번호 우선, 없으면 거래처명) */
export function companyMatchKey(row: { name: string; business_no?: string | null }) {
  const digits = String(row.business_no || "").replace(/\D/g, "");
  const business_no = digits.length >= 3 ? digits : null;
  const name = String(row.name || "").trim();
  return business_no ? `b:${business_no}` : `n:${name}`;
}

export function parseCompaniesFromWorkbook(wb: XLSX.WorkBook): CompanyImportRow[] {
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" }) as string[][];
  const seen = new Map<string, CompanyImportRow>();

  for (let i = 2; i < rows.length; i++) {
    const row = rows[i];
    const name = String(row[NAME_COL] || "").trim();
    if (!name) continue;

    const active = String(row[ACTIVE_COL] || "").trim();
    if (active && active !== "사용") continue;

    const digits = String(row[BIZ_COL] || "").replace(/\D/g, "");
    const business_no = digits.length >= 3 ? digits : null;
    const erp_vendor_code = formatErpCodeCell(row[CODE_COL]);
    const key = companyMatchKey({ name, business_no });

    if (seen.has(key)) continue;
    seen.set(key, { name, business_no, erp_vendor_code, type: "logistics", is_active: true });
  }

  return [...seen.values()];
}

export async function parseCompaniesExcelFile(file: File): Promise<CompanyImportRow[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });
  return parseCompaniesFromWorkbook(wb);
}
