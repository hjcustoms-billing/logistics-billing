export const COMPANY_TYPES = [
  { value: "shipper", label: "화주" },
  { value: "logistics", label: "물류업체" },
  { value: "transport", label: "운송사" },
  { value: "warehouse", label: "창고" },
  { value: "forwarder", label: "포워더" },
] as const;

export const COST_CATEGORIES = [
  { value: "transport", label: "운송비" },
  { value: "warehouse", label: "창고료" },
  { value: "forwarding", label: "포워딩비" },
  { value: "customs", label: "통관료" },
  { value: "other", label: "기타" },
] as const;

export const PAYMENT_TYPES = [
  { value: "direct", label: "매입처 직접 지급" },
  { value: "virtual_account", label: "회사 가상계좌" },
] as const;

/** 옵스 가상계좌 은행 (전건 동일) */
export const VIRTUAL_ACCOUNT_BANK = "우리은행";

/** 은행별 계좌 표시. 자릿수가 맞는 형식만 하이픈을 넣는다. */
const BANK_ACCOUNT_GROUPS: { test: RegExp; groups: number[][] }[] = [
  { test: /우리/, groups: [[3, 3, 3, 5], [4, 3, 6]] },
  { test: /국민|KB/i, groups: [[6, 2, 6], [6, 2, 4]] },
  { test: /신한/, groups: [[3, 3, 6], [3, 2, 6]] },
  { test: /하나/, groups: [[3, 6, 5]] },
  { test: /기업|IBK/i, groups: [[3, 6, 2, 3]] },
  { test: /농협|NH/i, groups: [[3, 4, 4, 2], [3, 4, 4, 3]] },
  { test: /카카오/, groups: [[4, 2, 7]] },
  { test: /토스/, groups: [[4, 4, 4]] },
  { test: /케이뱅크|K뱅크/i, groups: [[3, 3, 6]] },
  { test: /SC|제일/, groups: [[3, 2, 6]] },
  { test: /씨티|시티/, groups: [[3, 5, 4], [3, 6, 3]] },
  { test: /산업|KDB/i, groups: [[3, 4, 4, 3]] },
  { test: /수협/, groups: [[4, 4, 4], [3, 4, 4, 3]] },
  { test: /우체국/, groups: [[6, 2, 6]] },
  { test: /새마을/, groups: [[4, 2, 6, 1]] },
  { test: /신협/, groups: [[3, 3, 6]] },
  { test: /대구|아이엠|iM/i, groups: [[3, 2, 6, 1], [3, 2, 7]] },
  { test: /부산/, groups: [[3, 4, 4], [3, 4, 4, 2]] },
  { test: /경남/, groups: [[3, 4, 4, 2]] },
  { test: /광주/, groups: [[3, 3, 6]] },
  { test: /전북/, groups: [[3, 2, 7]] },
  { test: /제주/, groups: [[2, 2, 6]] },
];

function groupDigits(digits: string, groups: number[], allowPartial: boolean): string | null {
  const total = groups.reduce((sum, n) => sum + n, 0);
  if (digits.length > total) return null;
  if (!allowPartial && digits.length !== total) return null;
  const parts: string[] = [];
  let index = 0;
  for (const size of groups) {
    if (index >= digits.length) break;
    parts.push(digits.slice(index, index + size));
    index += size;
  }
  return parts.join("-");
}

/** 계좌번호를 은행 표시 형식으로 만든다. 옵스(우리) 14자리는 000-000-000-00000 */
export function formatAccountNumber(
  bankName: string | null | undefined,
  accountNumber: string | null | undefined,
): string {
  const raw = String(accountNumber ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  if (!digits) return raw;
  const bank = String(bankName ?? "").replace(/\s+/g, "");
  const patterns = BANK_ACCOUNT_GROUPS.find((row) => row.test.test(bank))?.groups ?? [];
  const exact = patterns.find((groups) => groups.reduce((sum, n) => sum + n, 0) === digits.length);
  if (exact) return groupDigits(digits, exact, false) ?? digits;
  const partial = patterns.find((groups) => groups.reduce((sum, n) => sum + n, 0) > digits.length);
  if (partial) return groupDigits(digits, partial, true) ?? digits;
  return digits;
}

export const BILLING_STATUSES = [
  { value: "draft", label: "작성중", tone: "muted" },
  { value: "rejected", label: "반려", tone: "danger" },
  { value: "review", label: "검토중", tone: "warning" },
  { value: "pending_payment", label: "지급대기", tone: "warning" },
  { value: "paid", label: "지급완료", tone: "success" },
] as const;

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function formatLocalYmd(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** 관공서 공휴일(설·추석·대체·선거 포함). 주말은 별도로 본다. */
const KR_PUBLIC_HOLIDAYS = new Set([
  "2024-01-01",
  "2024-02-09",
  "2024-02-10",
  "2024-02-11",
  "2024-02-12",
  "2024-03-01",
  "2024-04-10",
  "2024-05-05",
  "2024-05-06",
  "2024-05-15",
  "2024-06-06",
  "2024-08-15",
  "2024-09-16",
  "2024-09-17",
  "2024-09-18",
  "2024-10-01",
  "2024-10-03",
  "2024-10-09",
  "2024-12-25",
  "2025-01-01",
  "2025-01-28",
  "2025-01-29",
  "2025-01-30",
  "2025-03-01",
  "2025-03-03",
  "2025-05-05",
  "2025-05-06",
  "2025-06-06",
  "2025-08-15",
  "2025-10-03",
  "2025-10-05",
  "2025-10-06",
  "2025-10-07",
  "2025-10-08",
  "2025-10-09",
  "2025-12-25",
  "2026-01-01",
  "2026-02-16",
  "2026-02-17",
  "2026-02-18",
  "2026-03-01",
  "2026-03-02",
  "2026-05-01",
  "2026-05-05",
  "2026-05-24",
  "2026-05-25",
  "2026-06-03",
  "2026-06-06",
  "2026-07-17",
  "2026-08-15",
  "2026-08-17",
  "2026-09-24",
  "2026-09-25",
  "2026-09-26",
  "2026-10-03",
  "2026-10-05",
  "2026-10-09",
  "2026-12-25",
  "2027-01-01",
  "2027-02-06",
  "2027-02-07",
  "2027-02-08",
  "2027-02-09",
  "2027-03-01",
  "2027-05-01",
  "2027-05-03",
  "2027-05-05",
  "2027-05-13",
  "2027-06-06",
  "2027-07-17",
  "2027-07-19",
  "2027-08-15",
  "2027-08-16",
  "2027-09-14",
  "2027-09-15",
  "2027-09-16",
  "2027-10-03",
  "2027-10-04",
  "2027-10-09",
  "2027-10-11",
  "2027-12-25",
  "2027-12-27",
]);

function isKoreanHoliday(date: Date) {
  const day = date.getDay();
  if (day === 0 || day === 6) return true;
  return KR_PUBLIC_HOLIDAYS.has(formatLocalYmd(date));
}

/** 말일이 토·일·공휴일이면 직전 평일 */
function previousOpenBankingDay(date: Date) {
  const cur = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  while (isKoreanHoliday(cur)) {
    cur.setDate(cur.getDate() - 1);
  }
  return formatLocalYmd(cur);
}

/** 매입 익월 말일. 말일이 휴일이면 전날. 예: 2026-09-26 → 2026-10-30 */
export function paymentCompletesOn(issueDates: Array<string | null | undefined>): string | null {
  const dates = issueDates
    .map((value) => String(value ?? "").slice(0, 10))
    .filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value));
  if (dates.length === 0) return null;
  const latest = dates.sort().at(-1)!;
  return paymentCompletesOnFromMonth(latest.slice(0, 7));
}

/** 매입월(YYYY-MM) 기준 지급일자. 9월 → 10월 말일, 휴일이면 전날 */
export function paymentCompletesOnFromMonth(ym: string | null | undefined): string | null {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return null;
  const [year, month] = ym.split("-").map(Number);
  const monthEnd = new Date(year, month + 1, 0);
  return previousOpenBankingDay(monthEnd);
}

/** 한국 날짜 YYYY-MM-DD */
export function seoulYmd(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function localToday(): string {
  return seoulYmd();
}

/** 지급일(말일·휴일이면 전날)이 지나 한국 시간 0시가 된 뒤에만 지급완료 */
export function isAfterPaymentCompleteMidnight(today: string, completesOn: string | null | undefined): boolean {
  return !!completesOn && today > completesOn;
}

/** 다음 한국 자정(00:00)까지 밀리초 */
export function msUntilNextSeoulMidnight(now = new Date()): number {
  const today = seoulYmd(now);
  const [year, month, day] = today.split("-").map(Number);
  const nextMidnightUtc = Date.UTC(year, month - 1, day, 15, 0, 0, 0);
  const ms = nextMidnightUtc - now.getTime();
  return ms > 0 ? ms : ms + 24 * 60 * 60 * 1000;
}

export const APP_ROLES = [
  { value: "admin", label: "관리자" },
  { value: "user", label: "일반" },
] as const;

export function labelOf<T extends { value: string; label: string }>(list: readonly T[], v: string | null | undefined) {
  return list.find((x) => x.value === v)?.label ?? v ?? "";
}

export function formatKRW(n: number | string | null | undefined): string {
  const v = Number(n ?? 0);
  if (!Number.isFinite(v)) return "0";
  return v.toLocaleString("ko-KR");
}

/** 사업자번호 000-00-00000 */
export function formatBusinessNo(value: string | null | undefined): string {
  const digits = String(value ?? "").replace(/\D/g, "").slice(0, 10);
  if (!digits) return "";
  if (digits.length <= 3) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
}

/** 작성일 yyyy-mm-dd. 시간대가 포함된 값은 한국 날짜로 맞춘다 */
export function formatIssueDate(value: string | null | undefined): string {
  if (!value) return "";
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const head = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (head && !text.includes("T")) return head[1];
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return head?.[1] ?? text;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** 청구월 11월부터 제출일자를 보여 준다 */
export const SUBMITTED_AT_VISIBLE_FROM_MONTH = "2026-11";

export function showsBillingSubmittedAt(billingMonth: string | null | undefined) {
  const ym = String(billingMonth ?? "").slice(0, 7);
  return /^\d{4}-\d{2}$/.test(ym) && ym >= SUBMITTED_AT_VISIBLE_FROM_MONTH;
}

/** 담당자가 제출한 한국 날짜. 11월 이전 청구월은 빈 값 */
export function formatBillingSubmittedAt(
  billingMonth: string | null | undefined,
  createdAt: string | null | undefined,
) {
  if (!showsBillingSubmittedAt(billingMonth)) return "";
  return formatIssueDate(createdAt);
}

/** 금액 입력칸. 0과 빈 값은 빈 문자열이라 placeholder가 보인다 */
export function formatAmountInput(value: string | number | null | undefined): string {
  if (value == null || value === "") return "";
  const n = typeof value === "number" ? value : Number(String(value).replace(/,/g, ""));
  if (!Number.isFinite(n) || n === 0) return "";
  return Math.round(n).toLocaleString("ko-KR");
}

/** yyyy-mm 기준 전월 */
export function previousMonthYm(fromYm?: string): string {
  const base = fromYm ?? new Date().toISOString().slice(0, 7);
  const [y, m] = base.split("-").map(Number);
  const prev = new Date(y, m - 2, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
}

export function formatYearMonth(ym: string): string {
  const [y, m] = ym.split("-");
  return `${y}년 ${Number(m)}월`;
}

export function isIssueDateInMonth(issueDate: string, ym: string): boolean {
  return issueDate.startsWith(ym);
}

const VAT_RATE_TOLERANCE_WON = 5;

/** 부가세가 공급가액의 10% ±5원 이내인지 */
export function isStandardVatRate(supply: number | string | null | undefined, vat: number | string | null | undefined): boolean {
  const s = Number(supply ?? 0);
  const v = Number(vat ?? 0);
  if (s === 0) return v === 0;
  return Math.abs(v - s * 0.1) <= VAT_RATE_TOLERANCE_WON;
}

export function vatMismatchClass(
  supply: number | string | null | undefined,
  vat: number | string | null | undefined,
  options?: { exempt?: boolean; base?: string },
): string {
  const base = options?.base ?? "text-right tabular-nums";
  const v = Number(vat ?? 0);
  if (options?.exempt || v === 0 || isStandardVatRate(supply, vat)) return base;
  return `${base} text-destructive font-semibold`;
}
