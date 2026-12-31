import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.108.2";
import { createGoogleGenerativeAI } from "npm:@ai-sdk/google@3.0.83";
import { generateText, Output, type LanguageModel } from "npm:ai@6.0.209";
import { z } from "npm:zod@3.24.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type AppRole = "admin" | "user";

type UserProfile = {
  id: string;
  email: string | null;
  display_name: string;
  role: AppRole;
  is_active: boolean;
  team_name?: string | null;
  created_at: string;
  updated_at: string;
};

class HttpError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function env(name: string) {
  return Deno.env.get(name) ?? "";
}

const SUPABASE_URL = env("SUPABASE_URL");
const SERVICE_ROLE_KEY = env("SERVICE_ROLE_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");

function isNewSupabaseApiKey(value: string) {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    if (init?.headers) new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    if (isNewSupabaseApiKey(supabaseKey) && headers.get("Authorization") === `Bearer ${supabaseKey}`) {
      headers.delete("Authorization");
    }
    headers.set("apikey", supabaseKey);
    return fetch(input, { ...init, headers });
  };
}

const admin: SupabaseClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  global: { fetch: createSupabaseFetch(SERVICE_ROLE_KEY) },
  auth: { persistSession: false, autoRefreshToken: false },
});

function errorMessage(err: unknown) {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) return String((err as { message: unknown }).message);
  return String(err);
}

// ---------- 인증·프로필 ----------

async function requireAuth(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || token.split(".").length !== 3) throw new HttpError("로그인이 필요합니다", 401);
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user?.id) throw new HttpError("로그인이 필요합니다", 401);
  return { userId: data.user.id, email: data.user.email ?? null };
}

function adminEmails() {
  return new Set(
    env("ADMIN_EMAILS")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

function roleForEmail(email: string | null | undefined): AppRole {
  return email && adminEmails().has(email.trim().toLowerCase()) ? "admin" : "user";
}

function fallbackProfile(userId: string, email: string | null, role?: AppRole): UserProfile {
  const now = new Date().toISOString();
  return {
    id: userId,
    email,
    display_name: email?.split("@")[0] || "사용자",
    role: role ?? roleForEmail(email),
    is_active: true,
    created_at: now,
    updated_at: now,
  };
}

async function getOrCreateProfile(userId: string, email: string | null): Promise<UserProfile> {
  const { data: existing, error } = await admin.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) throw error;
  if (existing) {
    const profile = existing as UserProfile;
    if (profile.role !== "admin" && roleForEmail(email ?? profile.email) === "admin") {
      const { data } = await admin.from("profiles").update({ role: "admin" }).eq("id", userId).select("*").single();
      if (data) return data as UserProfile;
    }
    return profile;
  }

  const { data: authUser } = await admin.auth.admin.getUserById(userId);
  const resolvedEmail = email ?? authUser.user?.email ?? null;
  const meta = authUser.user?.user_metadata ?? {};
  const display_name =
    (typeof meta.full_name === "string" && meta.full_name) ||
    (typeof meta.name === "string" && meta.name) ||
    resolvedEmail?.split("@")[0] ||
    "사용자";
  const { data: created, error: insertError } = await admin
    .from("profiles")
    .insert({ id: userId, email: resolvedEmail, display_name, role: roleForEmail(resolvedEmail) })
    .select("*")
    .single();
  if (insertError) return fallbackProfile(userId, resolvedEmail);
  return created as UserProfile;
}

async function assertAdmin(userId: string, email: string | null) {
  try {
    const profile = await getOrCreateProfile(userId, email);
    if (profile.role === "admin" && profile.is_active) return;
  } catch {
    // 아래 BOOTSTRAP_ADMIN 확인으로 넘어간다
  }
  if (env("BOOTSTRAP_ADMIN") !== "true") throw new HttpError("관리자 권한이 필요합니다", 403);
}

async function myProfile(req: Request) {
  const { userId, email } = await requireAuth(req);
  try {
    return await getOrCreateProfile(userId, email);
  } catch {
    return fallbackProfile(userId, email, env("BOOTSTRAP_ADMIN") === "true" ? "admin" : undefined);
  }
}

// ---------- 로그인 ----------

async function login(input: unknown) {
  const { email } = z.object({ email: z.string().email() }).parse(input);
  const normalized = email.trim().toLowerCase();

  const { data: profile, error } = await admin
    .from("profiles")
    .select("id, email, role, is_active")
    .ilike("email", normalized)
    .maybeSingle();
  if (error) throw error;

  let account = profile as { id: string; email: string | null; role: string; is_active: boolean } | null;
  if (!account) {
    const { data: listed, error: listError } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (listError) throw listError;
    const user = listed.users.find((row) => row.email?.toLowerCase() === normalized);
    if (!user) throw new HttpError("등록되지 않은 아이디입니다");
    account = { id: user.id, email: user.email ?? normalized, role: "user", is_active: true };
  }
  if (!account.is_active) throw new HttpError("비활성화된 계정입니다. 관리자에게 문의하세요.");

  const { data, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: (account.email || normalized).trim().toLowerCase(),
  });
  const tokenHash = data?.properties?.hashed_token;
  if (linkError || !tokenHash) throw new HttpError(errorMessage(linkError ?? "로그인에 실패했습니다"));
  return { token_hash: tokenHash, role: (account.role === "admin" ? "admin" : "user") as AppRole };
}

// ---------- 사용자 관리 ----------

async function listUsers() {
  const { data: listData, error } = await admin.auth.admin.listUsers({ perPage: 200 });
  if (error) throw error;
  const authUsers = listData.users ?? [];
  const { data: profiles } = await admin
    .from("profiles")
    .select("*")
    .in(
      "id",
      authUsers.map((u) => u.id),
    );
  const byId = new Map((profiles ?? []).map((p) => [p.id as string, p as UserProfile]));
  const rows = [];
  for (const u of authUsers) {
    const profile = byId.get(u.id) ?? (await getOrCreateProfile(u.id, u.email ?? null));
    rows.push({ ...profile, email: profile.email ?? u.email ?? null, last_sign_in_at: u.last_sign_in_at ?? null });
  }
  return rows.sort((a, b) => a.display_name.localeCompare(b.display_name, "ko"));
}

const RoleSchema = z.enum(["admin", "user"]);

async function createUser(input: unknown) {
  const data = z
    .object({
      email: z.string().email(),
      password: z.string().min(8),
      display_name: z.string().min(1),
      role: RoleSchema.default("user"),
      team_name: z.string().max(100).optional().nullable(),
    })
    .parse(input);

  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: data.email,
      password: data.password,
      email_confirm: true,
      password_check: false,
      user_metadata: { full_name: data.display_name, name: data.display_name },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg = [body.msg, body.message, body.error_description].find((v) => typeof v === "string");
    throw new HttpError((msg as string) || "사용자 생성에 실패했습니다");
  }
  const id = typeof body.id === "string" ? body.id : null;
  if (!id) throw new HttpError("사용자 생성에 실패했습니다");

  const { error } = await admin.from("profiles").upsert(
    {
      id,
      email: data.email,
      display_name: data.display_name,
      role: data.role,
      is_active: true,
      team_name: data.team_name?.trim() || null,
    },
    { onConflict: "id" },
  );
  if (error) throw error;
  return { id, emailConfirmationRequired: false };
}

async function updateUser(callerId: string, input: unknown) {
  const data = z
    .object({
      id: z.string().uuid(),
      display_name: z.string().min(1),
      role: RoleSchema,
      is_active: z.boolean(),
      team_name: z.string().max(100).optional().nullable(),
    })
    .parse(input);

  if (data.id === callerId && data.role !== "admin") throw new HttpError("본인의 관리자 권한은 해제할 수 없습니다");
  if (data.id === callerId && !data.is_active) throw new HttpError("본인 계정은 비활성화할 수 없습니다");
  if (data.role !== "admin" || !data.is_active) {
    const activeAdmins = (await listUsers()).filter((u) => u.role === "admin" && u.is_active);
    if (activeAdmins.some((a) => a.id === data.id) && activeAdmins.length <= 1) {
      throw new HttpError("최소 1명의 활성 관리자가 필요합니다");
    }
  }

  const { error } = await admin
    .from("profiles")
    .update({
      display_name: data.display_name,
      role: data.role,
      is_active: data.is_active,
      team_name: data.team_name?.trim() || null,
    })
    .eq("id", data.id);
  if (error) throw error;
  await admin.auth.admin.updateUserById(data.id, {
    user_metadata: { full_name: data.display_name, name: data.display_name },
    ban_duration: data.is_active ? "none" : "876000h",
  });
  return { ok: true as const };
}

async function deleteUser(callerId: string, input: unknown) {
  const { id } = z.object({ id: z.string().uuid() }).parse(input);
  if (id === callerId) throw new HttpError("본인 계정은 삭제할 수 없습니다");
  const { error: deleteError } = await admin.auth.admin.deleteUser(id);
  if (!deleteError) return { deactivatedOnly: false as const };
  const { error: hardDeleteError } = await admin.rpc("admin_hard_delete_user", { target_user_id: id });
  if (hardDeleteError) {
    throw new HttpError(
      `${errorMessage(deleteError)} · SQL 완전 삭제도 실패했습니다. Supabase SQL Editor에서 setup_admin_hard_delete_user.sql을 실행해 주세요.`,
    );
  }
  return { deactivatedOnly: false as const };
}

// ---------- 청구월 마감 ----------

const CUTOFF_COLUMNS = "billing_month,cutoff_date,cutoff_at,is_closed";

/** cutoffDate(YYYY-MM-DD)의 한국 시간 23:59:59.999 */
function cutoffAtFromCutoffDate(cutoffDate: string) {
  const [y, m, d] = cutoffDate.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - 9 * 60 * 60 * 1000).toISOString();
}

async function listCutoffs() {
  const { data, error } = await admin.from("billing_month_cutoffs").select(CUTOFF_COLUMNS).order("billing_month");
  if (error) throw error;
  return data ?? [];
}

async function upsertCutoff(userId: string, input: unknown) {
  const data = z
    .object({ billing_month: z.string().regex(/^\d{4}-\d{2}$/), cutoff_date: z.string(), is_closed: z.boolean() })
    .parse(input);
  const cutoffDate = data.cutoff_date.trim();
  const cutoffAt = cutoffDate ? cutoffAtFromCutoffDate(cutoffDate) : null;
  if (cutoffDate && !cutoffAt) throw new HttpError("청구마감일은 YYYYMMDD 8자리로 입력하세요");
  const { data: saved, error } = await admin
    .from("billing_month_cutoffs")
    .upsert(
      {
        billing_month: data.billing_month,
        cutoff_date: cutoffDate || null,
        cutoff_at: cutoffAt,
        is_closed: data.is_closed,
        updated_by: userId,
      },
      { onConflict: "billing_month" },
    )
    .select(CUTOFF_COLUMNS)
    .single();
  if (error) throw error;
  return { ok: true as const, row: saved };
}

async function deleteCutoff(input: unknown) {
  const { billing_month } = z.object({ billing_month: z.string().regex(/^\d{4}-\d{2}$/) }).parse(input);
  const { error } = await admin.from("billing_month_cutoffs").delete().eq("billing_month", billing_month);
  if (error) throw error;
  return { ok: true as const };
}

// ---------- OCR ----------

const OcrInputSchema = z.object({
  fileName: z.string(),
  mimeType: z.string(),
  base64: z.string(),
  pages: z.array(z.string()).max(8).optional(),
  pageMime: z.enum(["image/jpeg", "image/png"]).optional(),
  scanned: z.boolean().optional(),
  extractedText: z.string().max(30000).optional(),
});

const optionalAmount = z.preprocess((value) => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = String(value).trim();
  if (/없|미상|불명|훼손|잘림|읽을\s*수\s*없/i.test(raw)) return null;
  const negative = /[-△▲]|^\(.*\)$|마이너스/.test(raw);
  const n = Number(raw.replace(/[▲△(),\s원-]/g, "").replace(/마이너스|음수/g, ""));
  if (!Number.isFinite(n)) return null;
  if (n === 0) return 0;
  return negative ? -Math.abs(n) : n;
}, z.number().nullable());

const DocumentKindSchema = z.preprocess(
  (value) => {
    const raw = String(value ?? "")
      .trim()
      .toLowerCase();
    if (raw.includes("fire") || raw.includes("보험")) return "fire_insurance";
    if (raw.includes("tax") || raw.includes("세금") || raw.includes("계산서")) return "tax_invoice";
    if (raw === "fire_insurance" || raw === "tax_invoice" || raw === "other") return raw;
    return "tax_invoice";
  },
  z.enum(["tax_invoice", "fire_insurance", "other"]),
);

const InvoiceItemSchema = z.object({
  document_kind: DocumentKindSchema.default("tax_invoice"),
  supplier_name: z.coerce.string().default(""),
  supplier_business_no: z.coerce.string().default(""),
  recipient_name: z.coerce.string().default(""),
  recipient_business_no: z.coerce.string().default(""),
  approval_no: z.coerce.string().default(""),
  issue_date: z.coerce.string().default(""),
  item_name: z.coerce.string().default(""),
  remarks: z.coerce.string().default(""),
  supply_amount: optionalAmount.default(null),
  vat_amount: optionalAmount.default(null),
  total_amount: optionalAmount.default(null),
});

const InvoicesResultSchema = z.object({ invoices: z.array(InvoiceItemSchema).default([]) });
type OcrInvoiceItem = z.infer<typeof InvoiceItemSchema>;

function expandOcrYear(year: number) {
  return year < 100 ? 2000 + year : year;
}

function ocrIsoDate(year: number, month: number, day: number) {
  const y = expandOcrYear(year);
  if (y < 2000 || y > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return "";
  const parsed = new Date(y, month - 1, day);
  if (parsed.getFullYear() !== y || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) return "";
  return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** 작성일자 칸의 26년 10월 27일·0026-10-27을 2026-10-27로 맞춘다 */
function normalizeOcrIssueDate(raw: string) {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  const korean = s.match(/(?:(\d{2,4})\s*년)?\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (korean?.[1]) {
    const iso = ocrIsoDate(Number(korean[1]), Number(korean[2]), Number(korean[3]));
    if (iso) return iso;
  }
  const dashed = s.match(/^(\d{2,4})[.\/-](\d{1,2})[.\/-](\d{1,2})$/);
  if (dashed) {
    const iso = ocrIsoDate(Number(dashed[1]), Number(dashed[2]), Number(dashed[3]));
    if (iso) return iso;
  }
  const digits = s.replace(/\D/g, "");
  if (digits.length === 8) {
    const iso = ocrIsoDate(Number(digits.slice(0, 4)), Number(digits.slice(4, 6)), Number(digits.slice(6, 8)));
    if (iso) return iso;
  }
  if (digits.length === 6) {
    const iso = ocrIsoDate(Number(digits.slice(0, 2)), Number(digits.slice(2, 4)), Number(digits.slice(4, 6)));
    if (iso) return iso;
  }
  return "";
}

const OCR_PROMPT =
  "이 문서에 포함된 한국 매입 세금계산서와 화재보험료 영수증/납부확인서를 모두 찾아 각각 분리해 추출하세요. " +
  "1장이면 invoices 배열에 1개, 한 장에 여러 건이면 건마다 1개씩 넣으세요. " +
  "서로 다른 계산서의 상호·사업자번호·금액·승인번호를 섞지 마세요. " +
  "정말로 아무 글자·숫자도 없는 흰 장만 있을 때만 invoices는 빈 배열. " +
  "복합기 스캔·흑백·기울어진 인쇄본·사진 촬영본이어도 세금계산서 양식(공급자/공급받는자/공급가액)이 보이면 반드시 추출하세요. 전자 원본이 아닌 스캔본도 tax_invoice입니다. " +
  "document_kind는 tax_invoice(전자세금계산서) 또는 fire_insurance(화재보험료 영수증·납입증명서·보세화물 화재보험 등) 중 하나로 넣으세요. " +
  "세금계산서: supplier_name·supplier_business_no는 **공급자**, recipient_name·recipient_business_no는 **공급받는자**, approval_no는 승인번호(발급번호)로, 하이픈 포함 숫자·문자 그대로 읽으세요. " +
  "화재보험료: supplier_name은 보험사/협회명, recipient_name은 납부자(관세법인한주 등), issue_date는 납부일/발행일, " +
  "supply_amount·total_amount는 보험료(부가세 없으면 vat_amount=0), item_name은 품목, remarks는 비고. " +
  "세금계산서 품목 표: item_name은 **품목** 칸만, remarks는 **비고** 칸만 넣으세요. 비고에는 BL 번호 등이 자주 있습니다. 품목과 비고를 한 칸에 합치지 마세요. 비고가 없으면 remarks는 빈 문자열. " +
  "사업자등록번호는 숫자 10자리(하이픈 없이). 금액은 숫자만. " +
  "작성일자는 년·월·일 칸을 각각 읽고 YYYY-MM-DD로 넣으세요. 년 칸이 26이면 2026년입니다. 두 자리 연도(24~29)는 20xx로 풀고, 오늘 날짜나 스캔한 날짜로 바꾸지 마세요. " +
  "세금계산서 필요적 기재사항이 안 보이거나 훼손되면 추측하지 말고 빈 문자열/null. " +
  "영세율 세금계산서는 세액(vat_amount)이 0이거나 비어 있을 수 있으니 억지로 채우지 마세요. " +
  "합계금액(total_amount)만 잘려도 세금계산서는 오류가 아닙니다. " +
  "금액은 위쪽 자릿수 칸보다 아래 품목 행·합계금액 칸의 쉼표 숫자를 우선 읽고, 공급가액+세액=합계금액인지 확인하세요. " +
  "수정세금계산서·마이너스 계산서는 공급가액·세액·합계금액을 음수 그대로 넣으세요. 절댓값으로 바꾸지 마세요.";

const OCR_SCAN_PROMPT =
  "이 파일은 복합기 스캔본입니다. 글자 레이어가 없고 그림만 있습니다. " +
  "흑백·노이즈·기울어짐·작은 글씨가 있어도 화면에 보이는 상호·사업자번호·작성일자(년 26 월 10 일 27 → 2026-10-27)·공급가액·세액·합계·승인번호를 읽으세요. " +
  "디에스브이(DSV) 등 인쇄된 전자세금계산서 스캔도 세금계산서입니다. 스캔이라는 이유로 빈 배열을 반환하지 마세요.";

const OCR_SYSTEM =
  "당신은 한국 세금계산서·화재보험료 영수증 OCR 추출기입니다. 문서에 여러 건이 있으면 모두 invoices 배열에 넣으세요. " +
  "화재보험료 영수증은 document_kind=fire_insurance, 전자세금계산서는 tax_invoice로 구분하세요. " +
  "세금계산서의 supplier는 왼쪽(공급자) 칸에서만 읽으세요. " +
  "복합기 스캔본·흑백 팩스 이미지도 정상 서류로 읽고, 양식이 보이면 빈 결과로 포기하지 마세요. " +
  "안 보이거나 훼손된 필수 항목은 추측하지 말고 null/빈 값으로 두세요. 합계금액이 잘려도 문제 없습니다. " +
  "수정세금계산서·마이너스 계산서는 금액을 음수로 넣으세요. " +
  "지정된 JSON 스키마로만 응답하세요.";

/** 유료여도 OCR은 Lite. Flash는 thinking 때문에 한 건당 훨씬 느리다. */
const DEFAULT_GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

function resolveOcrModels(): { id: string; model: LanguageModel }[] {
  const googleKey = env("GOOGLE_GENERATIVE_AI_API_KEY");
  if (!googleKey) throw new HttpError("AI API 키가 설정되지 않았습니다. Supabase Edge Function 비밀값에 GOOGLE_GENERATIVE_AI_API_KEY를 추가하세요.");
  const google = createGoogleGenerativeAI({ apiKey: googleKey });
  const names = env("OCR_GEMINI_MODELS")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return (names.length > 0 ? names : DEFAULT_GEMINI_MODELS).map((id) => ({ id, model: google(id) }));
}

/** 함수 인스턴스가 살아 있는 동안, 한도가 찼거나 없는 모델을 잠시 건너뛴다 */
const blockedUntil = new Map<string, number>();

function remainingBlockMs(id: string) {
  const until = blockedUntil.get(id);
  if (until === undefined) return 0;
  const left = until - Date.now();
  if (left <= 0) blockedUntil.delete(id);
  return Math.max(0, left);
}

function isQuotaError(err: unknown) {
  const msg = errorMessage(err);
  return msg.includes("429") || msg.toLowerCase().includes("quota");
}

function isModelUnavailableError(err: unknown) {
  const msg = errorMessage(err).toLowerCase();
  return (
    msg.includes("is not found") ||
    msg.includes("not found for api version") ||
    msg.includes("is not supported for generatecontent") ||
    msg.includes("no longer available")
  );
}

/** 한도 오류가 분당인지 일일인지, 얼마나 막아 둘지 오류 문구에서 읽는다 */
function quotaBlockMs(err: unknown) {
  const msg = errorMessage(err);
  const daily = /per\s*day|PerDay/i.test(msg);
  const retry = msg.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
  const retrySec = retry ? Number(retry[1] ?? 0) * 3600 + Number(retry[2] ?? 0) * 60 + Number(retry[3] ?? 0) : 0;
  return daily
    ? Math.min(Math.max(retrySec, 600), 12 * 3600) * 1000
    : Math.min(Math.max(retrySec, 15), 70) * 1000;
}

function formatOcrError(err: unknown) {
  const msg = errorMessage(err);
  if (msg.includes("API key") || msg.includes("API 키")) return msg;
  if (isQuotaError(err)) return "AI 요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.";
  if (msg.includes("document has no pages") || msg.includes("INVALID_ARGUMENT")) {
    return "PDF 파일을 읽을 수 없습니다. 스캔 이미지(PNG/JPG)로 다시 시도해 주세요.";
  }
  if (msg.toLowerCase().includes("schema") || msg.includes("No object generated")) {
    return "서류 내용을 구조화하지 못했습니다. 선명한 이미지로 다시 시도해 주세요.";
  }
  return msg;
}

async function parseTaxInvoice(input: unknown) {
  const data = OcrInputSchema.parse(input);
  const candidates = resolveOcrModels();
  const hasPages = Boolean(data.pages?.length);
  const hasFile = Boolean(data.base64);
  const scanned = data.scanned === true || (!data.extractedText?.trim() && (hasPages || hasFile));
  if (!hasPages && !hasFile && !data.extractedText?.trim()) {
    return { ok: false as const, error: "인식된 서류가 없습니다. 파일을 확인해 주세요." };
  }
  const promptText = [
    OCR_PROMPT,
    scanned ? OCR_SCAN_PROMPT : "",
    data.extractedText?.trim()
      ? `아래는 PDF에서 추출한 글자입니다. 표 칸이 떨어져 있어도 이 글자를 우선해 공급자·공급받는자·금액·날짜·승인번호를 채우세요.\n${data.extractedText.trim()}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const pageMime = data.pageMime === "image/png" ? "image/png" : "image/jpeg";
  const userContent: Array<
    | { type: "text"; text: string }
    | { type: "image"; image: string }
    | { type: "file"; data: string; mediaType: string; filename: string }
  > = [{ type: "text", text: promptText }];
  if (hasPages) {
    for (const page of data.pages!) {
      userContent.push({ type: "image", image: `data:${pageMime};base64,${page}` });
    }
  }
  if (hasFile && (data.mimeType === "application/pdf" || hasPages)) {
    userContent.push({
      type: "file",
      data: `data:application/pdf;base64,${data.base64}`,
      mediaType: "application/pdf",
      filename: data.fileName,
    });
  } else if (hasFile && !hasPages) {
    userContent.push({ type: "image", image: `data:${data.mimeType};base64,${data.base64}` });
  }

  try {
    let output: { invoices: OcrInvoiceItem[] } | undefined;
    let lastError: unknown = null;
    let sawQuota = false;

    // 분당 한도는 곧 풀리므로 기다렸다가 다시 시도하고, 일일 한도는 해당 모델을 오래 건너뛴다
    for (let round = 0; round < 3 && !output; round++) {
      lastError = null;
      for (const { id, model } of candidates) {
        if (remainingBlockMs(id) > 0) continue;
        try {
          const res = await generateText({
            model,
            maxRetries: 0,
            system: OCR_SYSTEM,
            messages: [{ role: "user", content: userContent as never }],
            experimental_output: Output.object({ schema: InvoicesResultSchema }),
          });
          output = res.experimental_output;
          lastError = null;
          break;
        } catch (err) {
          lastError = err;
          if (isQuotaError(err)) {
            sawQuota = true;
            blockedUntil.set(id, Date.now() + quotaBlockMs(err));
            continue;
          }
          if (isModelUnavailableError(err)) {
            blockedUntil.set(id, Date.now() + 6 * 60 * 60 * 1000);
            continue;
          }
          throw err;
        }
      }
      if (output) break;

      const waitMs = Math.min(...candidates.map(({ id }) => remainingBlockMs(id)).filter((ms) => ms > 0));
      if (!Number.isFinite(waitMs) || waitMs > 70_000 || round === 2) break;
      await new Promise((resolve) => setTimeout(resolve, waitMs + 500));
    }

    if (!output) {
      if (lastError && !sawQuota) throw lastError;
      return { ok: false as const, error: "AI 요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.", quotaExceeded: true };
    }

    const invoices = (output.invoices ?? [])
      .map((inv) => ({
        ...inv,
        issue_date: normalizeOcrIssueDate(inv.issue_date) || inv.issue_date.trim(),
      }))
      .filter(
        (inv) =>
          inv.supplier_name.trim() ||
          inv.recipient_name.trim() ||
          (inv.supply_amount ?? 0) !== 0 ||
          (inv.total_amount ?? 0) !== 0 ||
          inv.issue_date.trim(),
      );
    if (invoices.length === 0) return { ok: false as const, error: "인식된 서류가 없습니다. 파일을 확인해 주세요." };
    return { ok: true as const, data: { invoices } };
  } catch (err) {
    console.error("[OCR]", err);
    return { ok: false as const, error: formatOcrError(err), quotaExceeded: isQuotaError(err) };
  }
}

// ---------- 라우팅 ----------

async function handle(req: Request, action: string, data: unknown) {
  if (action === "login") return login(data);
  if (action === "my-profile") return myProfile(req);

  const { userId, email } = await requireAuth(req);
  switch (action) {
    case "ocr":
      return parseTaxInvoice(data);
    case "cutoffs":
      return listCutoffs();
  }

  await assertAdmin(userId, email);
  switch (action) {
    case "users-list":
      return listUsers();
    case "users-create":
      return createUser(data);
    case "users-update":
      return updateUser(userId, data);
    case "users-delete":
      return deleteUser(userId, data);
    case "cutoffs-admin-list":
      return listCutoffs();
    case "cutoffs-upsert":
      return upsertCutoff(userId, data);
    case "cutoffs-delete":
      return deleteCutoff(data);
  }
  throw new HttpError(`알 수 없는 요청입니다: ${action}`, 404);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST만 지원합니다" }, 405);
  try {
    const body = (await req.json().catch(() => ({}))) as { action?: string; data?: unknown };
    return json(await handle(req, String(body.action ?? ""), body.data));
  } catch (err) {
    if (err instanceof z.ZodError) return json({ error: "입력값이 올바르지 않습니다" }, 400);
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error(err);
    return json({ error: errorMessage(err) }, status);
  }
});
