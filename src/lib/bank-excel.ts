import * as XLSX from "xlsx";

export type BankExcelRow = {
  code: string;
  name: string;
};

const HEADER_ALIASES: Record<string, keyof BankExcelRow> = {
  코드: "code",
  code: "code",
  은행코드: "code",
  은행: "name",
  은행명: "name",
  name: "name",
  bank: "name",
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

function cellStr(v: unknown) {
  if (v == null) return "";
  if (typeof v === "number" && Number.isFinite(v)) {
    return String(Math.trunc(v)).padStart(3, "0");
  }
  const s = String(v).trim();
  if (/^\d+$/.test(s) && s.length <= 3) return s.padStart(3, "0");
  return s;
}

function findHeaderIndex(rows: string[][]) {
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const map = new Map<number, keyof BankExcelRow>();
    for (let c = 0; c < rows[i].length; c++) {
      const field = resolveField(rows[i][c]);
      if (field) map.set(c, field);
    }
    if (map.has(0) || (map.size >= 2 && [...map.values()].includes("code") && [...map.values()].includes("name"))) {
      return { headerRow: i, columns: map };
    }
  }
  return null;
}

function parseSheetRows(rows: string[][]): BankExcelRow[] {
  const header = findHeaderIndex(rows);
  if (!header) return [];

  const out: BankExcelRow[] = [];
  for (let i = header.headerRow + 1; i < rows.length; i++) {
    const row = rows[i];
    const item: Partial<BankExcelRow> = {};
    for (const [col, field] of header.columns) {
      item[field] = cellStr(row[col]);
    }
    const code = String(item.code || "").trim();
    const name = String(item.name || "").trim();
    if (!code || !name) continue;
    out.push({ code, name });
  }
  return out;
}

export async function parseBanksExcelFile(file: File): Promise<BankExcelRow[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const all: BankExcelRow[] = [];
  const seen = new Set<string>();

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: "" }) as string[][];
    for (const row of parseSheetRows(rows)) {
      const key = row.code;
      if (seen.has(key)) continue;
      seen.add(key);
      all.push(row);
    }
  }

  if (all.length === 0) throw new Error("은행 데이터를 찾을 수 없습니다 (코드·은행 헤더 확인)");
  return all;
}
