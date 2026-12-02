export function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

export function formatYmDigits(digits: string) {
  const d = digitsOnly(digits).slice(0, 6);
  if (d.length <= 4) return d;
  return `${d.slice(0, 4)}-${d.slice(4)}`;
}

export function isoYmToDigits(isoYm: string) {
  if (!isoYm) return "";
  return digitsOnly(isoYm).slice(0, 6);
}

export function ymDigitsToIso(digits: string) {
  const d = digitsOnly(digits);
  if (d.length !== 6) return null;
  const year = Number(d.slice(0, 4));
  const month = Number(d.slice(4, 6));
  if (year < 1900 || year > 2100 || month < 1 || month > 12) return null;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}`;
}

export function formatYmdDigits(digits: string) {
  const d = digitsOnly(digits).slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
}

export function isoYmdToDigits(isoYmd: string) {
  if (!isoYmd) return "";
  return digitsOnly(isoYmd).slice(0, 8);
}

export function ymdDigitsToIso(digits: string) {
  const d = digitsOnly(digits);
  if (d.length !== 8) return null;
  const year = Number(d.slice(0, 4));
  const month = Number(d.slice(4, 6));
  const day = Number(d.slice(6, 8));
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const iso = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return iso;
}
