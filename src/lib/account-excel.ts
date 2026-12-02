import * as XLSX from "xlsx";

/** 은행 가상계좌 엑셀 행 (지점·상호·코드·가상계좌번호) */
export type VirtualAccountExcelRow = {
  branch: string;
  trade_name: string;
  code: string;
  virtual_account_number: string;
};

const HEADER_ALIASES: Record<string, keyof VirtualAccountExcelRow> = {
  지점: "branch",
  지점명: "branch",
  지점이름: "branch",
  branch: "branch",
  상호: "trade_name",
  상호명: "trade_name",
  trade_name: "trade_name",
  name: "trade_name",
  코드: "code",
  code: "code",
  거래처코드: "code",
  고객코드: "code",
  관리코드: "code",
  가상계좌번호: "virtual_account_number",
  가상계좌: "virtual_account_number",
  가상계좌no: "virtual_account_number",
  "가상계좌no.": "virtual_account_number",
  계좌번호: "virtual_account_number",
  virtual_account_number: "virtual_account_number",
  account_number: "virtual_account_number",
};

function normalizeHeader(h: string) {
  return String(h || "")
    .replace(/\uFEFF/g, "")
    .trim()
    .replace(/\s+/g, "");
}

function resolveField(headerCell: string) {
  const raw = String(headerCell || "")
    .replace(/\uFEFF/g, "")
    .trim();
  const compact = normalizeHeader(raw);
  const lower = compact.toLowerCase();
  return HEADER_ALIASES[raw] ?? HEADER_ALIASES[compact] ?? HEADER_ALIASES[lower];
}

function resolveFieldCombined(a: string, b: string) {
  return resolveField(normalizeHeader(`${a}${b}`));
}

function cellStr(v: unknown) {
  if (v == null) return "";
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return String(v).trim();
}

/** 가상계좌번호(숫자) 우선, 없으면 코드 기준 */
export function virtualAccountMatchKey(row: { code: string; virtual_account_number: string }) {
  const acct = String(row.virtual_account_number || "").replace(/\D/g, "");
  if (acct) return `a:${acct}`;
  const code = String(row.code || "").trim();
  if (code) return `c:${code}`;
  return "";
}

function findHeaderIndex(rows: string[][]) {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const map = new Map<number, keyof VirtualAccountExcelRow>();
    const row = rows[i];
    for (let c = 0; c < row.length; c++) {
      let field = resolveField(row[c]);
      if (!field && c + 1 < row.length) {
        field = resolveFieldCombined(row[c], row[c + 1]);
        if (field) {
          map.set(c, field);
          continue;
        }
      }
      if (field) map.set(c, field);
    }
    const fields = new Set(map.values());
    if (fields.has("virtual_account_number") && fields.has("branch") && fields.has("trade_name")) {
      return { headerRow: i, colMap: map };
    }
  }
  return null;
}

function parseSheetRows(strRows: string[][]): VirtualAccountExcelRow[] {
  const header = findHeaderIndex(strRows);
  if (!header) return [];

  const seen = new Map<string, VirtualAccountExcelRow>();
  for (let i = header.headerRow + 1; i < strRows.length; i++) {
    const row = strRows[i];
    const draft: Partial<VirtualAccountExcelRow> = {};

    for (const [col, field] of header.colMap) {
      draft[field] = row[col] ?? "";
    }

    const item: VirtualAccountExcelRow = {
      branch: cellStr(draft.branch),
      trade_name: cellStr(draft.trade_name),
      code: cellStr(draft.code),
      virtual_account_number: cellStr(draft.virtual_account_number),
    };

    if (!item.branch && !item.trade_name && !item.virtual_account_number) continue;
    if (!item.virtual_account_number) continue;

    const key = virtualAccountMatchKey(item);
    if (key) seen.set(key, item);
  }

  return [...seen.values()];
}

export function parseVirtualAccountsFromWorkbook(wb: XLSX.WorkBook): VirtualAccountExcelRow[] {
  const seen = new Map<string, VirtualAccountExcelRow>();

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" }) as unknown[][];
    const strRows = rows.map((r) => (r as unknown[]).map(cellStr));
    for (const item of parseSheetRows(strRows)) {
      const key = virtualAccountMatchKey(item);
      if (key) seen.set(key, item);
    }
  }

  const result = [...seen.values()];
  if (result.length === 0) {
    throw new Error("엑셀 헤더를 찾을 수 없습니다. 지점·상호·가상계좌번호 열이 필요합니다.");
  }
  return result;
}

export async function parseVirtualAccountsExcelFile(file: File): Promise<VirtualAccountExcelRow[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });
  return parseVirtualAccountsFromWorkbook(wb);
}
