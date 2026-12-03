/** 전자세금계산서 작성일자 칸의 두 자리 연도(26)를 2026으로 풀어 YYYY-MM-DD로 맞춘다. */

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function expandYear(year: number) {
  if (year < 100) return 2000 + year;
  return year;
}

function toIsoDate(year: number, month: number, day: number) {
  const y = expandYear(year);
  if (y < 2000 || y > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return "";
  const parsed = new Date(y, month - 1, day);
  if (parsed.getFullYear() !== y || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) return "";
  return `${y}-${pad2(month)}-${pad2(day)}`;
}

/** OCR이 돌려준 작성일자를 YYYY-MM-DD로 정규화. 못 읽으면 빈 문자열. */
export function normalizeOcrIssueDate(raw: string | null | undefined): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";

  const korean = s.match(/(?:(\d{2,4})\s*년)?\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (korean) {
    const year = korean[1] ? Number(korean[1]) : NaN;
    if (Number.isFinite(year)) {
      const iso = toIsoDate(year, Number(korean[2]), Number(korean[3]));
      if (iso) return iso;
    }
  }

  const dashed = s.match(/^(\d{2,4})[.\/-](\d{1,2})[.\/-](\d{1,2})$/);
  if (dashed) {
    const iso = toIsoDate(Number(dashed[1]), Number(dashed[2]), Number(dashed[3]));
    if (iso) return iso;
  }

  const digits = s.replace(/\D/g, "");
  if (digits.length === 8) {
    const iso = toIsoDate(Number(digits.slice(0, 4)), Number(digits.slice(4, 6)), Number(digits.slice(6, 8)));
    if (iso) return iso;
  }
  if (digits.length === 6) {
    const iso = toIsoDate(Number(digits.slice(0, 2)), Number(digits.slice(2, 4)), Number(digits.slice(4, 6)));
    if (iso) return iso;
  }

  return "";
}
