/** Supabase/PostgREST 등 객체형 오류의 원문 메시지 (가공 없음) */
export function rawErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  if (err && typeof err === "object") {
    const anyErr = err as Record<string, unknown>;
    return (
      (typeof anyErr.message === "string" && anyErr.message) ||
      (typeof anyErr.error === "string" && anyErr.error) ||
      (typeof anyErr.details === "string" && anyErr.details) ||
      (typeof anyErr.hint === "string" && anyErr.hint) ||
      ""
    );
  }
  return String(err);
}

/** Supabase/PostgREST 등 객체형 오류를 사용자 메시지로 변환 */
export function errorToMessage(err: unknown): string {
  const raw = rawErrorMessage(err);
  if (!raw) {
    if (err && typeof err === "object") {
      try {
        return JSON.stringify(err);
      } catch {
        // fall through
      }
    }
    return String(err);
  }
  const lower = raw.toLowerCase();
  if (lower.includes("json object requested") || lower.includes("multiple (or no) rows")) {
    return "같은 계좌가 여러 건 등록되어 있어 저장하지 못했습니다. 다시 제출해 주세요.";
  }
  // 컬럼 누락(schema cache)은 원문 유지 — isMissing*Column 판별·안내에 필요
  if (
    (lower.includes("schema cache") || lower.includes("could not find the table")) &&
    !lower.includes("column")
  ) {
    return "Supabase DB에 테이블이 없습니다. 대시보드 SQL Editor에서 migration SQL을 먼저 실행해 주세요.";
  }
  return raw;
}

function looksLikeInfrastructureOutage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("error code 521") ||
    lower.includes("error code: 521") ||
    lower.includes("web server is down") ||
    lower.includes("cloudflare") ||
    lower.includes("<!doctype html") ||
    lower.includes("<html") ||
    lower.includes("failed to fetch") ||
    lower.includes("fetch failed") ||
    lower.includes("networkerror") ||
    lower.includes("load failed")
  );
}

const SUPABASE_OUTAGE_MESSAGE =
  "Supabase 서버에 연결하지 못했습니다(521). 로컬 앱 문제가 아니라 백엔드가 응답하지 않습니다. supabase.com/dashboard에서 프로젝트 상태를 확인한 뒤, 정상이면 잠시 후 다시 로그인해 주세요.";

/** Supabase Auth 등록/로그인 오류를 한국어로 변환 */
export function authErrorMessage(err: unknown): string {
  if (err && typeof err === "object") {
    const anyErr = err as Record<string, unknown>;
    const code = typeof anyErr.code === "string" ? anyErr.code : "";
    const status = typeof anyErr.status === "number" ? anyErr.status : undefined;

    if (code === "invalid_credentials" || code === "invalid_grant") {
      return "이메일 또는 비밀번호가 올바르지 않습니다. Supabase 대시보드 → Authentication → Users에서 계정이 있는지 확인하고, SQL로 만든 계정이면 setup_reset_hjpark_password.sql을 다시 실행해 주세요.";
    }
    if (code === "email_not_confirmed") {
      return "이메일 인증이 필요합니다. Supabase 대시보드 → Authentication → Users에서 해당 사용자를 Confirm 해 주세요.";
    }
    if (code === "user_banned") {
      return "비활성화된 계정입니다. 관리자에게 문의하세요.";
    }
    if (status === 0 || status === 521 || code === "fetch_error") {
      return SUPABASE_OUTAGE_MESSAGE;
    }
  }

  const msg = errorToMessage(err);
  if (!msg || msg === "[]" || msg === "{}") {
    return "로그인에 실패했습니다. 이메일·비밀번호를 확인하거나 Supabase Authentication 설정을 점검해 주세요.";
  }
  if (looksLikeInfrastructureOutage(msg)) {
    return SUPABASE_OUTAGE_MESSAGE;
  }
  const lower = msg.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "이메일 또는 비밀번호가 올바르지 않습니다. SQL로 만든 계정은 Supabase Users에서 비밀번호를 다시 설정해야 할 수 있습니다.";
  }
  if (lower.includes("already registered") || lower.includes("user already registered")) {
    return "이미 가입된 이메일입니다.";
  }
  if (lower.includes("weak") && lower.includes("password")) {
    return "비밀번호가 Supabase 보안 정책에 막혔습니다. 관리자 화면에서 등록하거나 setup_create_user_admin.sql을 먼저 실행해 주세요.";
  }
  if (lower.includes("setup_create_user_admin") || lower.includes("사용자 등록 sql")) {
    return msg;
  }
  if (lower.includes("password") && lower.includes("at least")) {
    return "비밀번호가 너무 짧습니다. 8자 이상으로 설정해 주세요.";
  }
  if (lower.includes("different from the old password")) {
    return "새 비밀번호는 기존 비밀번호와 달라야 합니다.";
  }
  return msg;
}

export function isMissingAccountCodeColumn(err: unknown): boolean {
  const msg = errorToMessage(err).toLowerCase();
  return msg.includes("account_code") || msg.includes("branch") || msg.includes("schema cache");
}

/** banks 테이블 자체가 없을 때 */
export function isMissingBanksTable(err: unknown): boolean {
  const msg = errorToMessage(err).toLowerCase();
  return (
    msg.includes("banks") &&
    (msg.includes("schema cache") || msg.includes("does not exist") || msg.includes("relation"))
  );
}

/** banks.code 컬럼이 없을 때 (account_code 등과 구분) */
export function isMissingBankCodeColumn(err: unknown): boolean {
  const msg = errorToMessage(err).toLowerCase();
  if (msg.includes("account_code")) return false;
  if (isMissingBanksTable(err)) return false;
  return (
    (msg.includes("banks") && msg.includes("code")) ||
    (msg.includes("column") && msg.includes("code") && msg.includes("schema cache"))
  );
}

/** teams 테이블 자체가 없을 때 */
export function isMissingTeamsTable(err: unknown): boolean {
  const msg = errorToMessage(err).toLowerCase();
  return (
    msg.includes("teams") &&
    (msg.includes("schema cache") || msg.includes("does not exist") || msg.includes("relation"))
  );
}

/** billings.team_name 컬럼이 없을 때 */
export function isMissingBillingsTeamNameColumn(err: unknown): boolean {
  const msg = errorToMessage(err).toLowerCase();
  return msg.includes("team_name") && msg.includes("billings");
}

/** billing_items 매출 세금계산서 컬럼이 없을 때 */
export function isMissingBillingItemsSalesColumn(err: unknown): boolean {
  const msg = rawErrorMessage(err).toLowerCase();
  return (
    msg.includes("sales_invoice_amount") ||
    msg.includes("sales_invoice_issue_date") ||
    msg.includes("sales_invoice_recipient") ||
    (msg.includes("billing_items") && msg.includes("sales_invoice"))
  );
}

export const BILLING_SALES_COLUMNS_SETUP_HINT =
  "Supabase SQL Editor에서 supabase/setup_billing_submission.sql 파일 내용을 실행해 주세요.";

/** purchase_invoices.planned_billing_month 컬럼이 없을 때 */
export function isMissingPlannedBillingMonthColumn(err: unknown): boolean {
  const msg = errorToMessage(err).toLowerCase();
  return msg.includes("planned_billing_month");
}

/** purchase_invoices.planned_sales_amount 컬럼이 없을 때 */
export function isMissingPlannedSalesAmountColumn(err: unknown): boolean {
  const msg = errorToMessage(err).toLowerCase();
  return msg.includes("planned_sales_amount");
}

export function isMissingPlannedBillingFieldsColumn(err: unknown): boolean {
  return isMissingPlannedBillingMonthColumn(err) || isMissingPlannedSalesAmountColumn(err);
}

export function isMissingApprovalNoColumn(err: unknown): boolean {
  const msg = errorToMessage(err).toLowerCase();
  return msg.includes("approval_no");
}

export function isMissingOwnerUserIdColumn(err: unknown): boolean {
  const msg = rawErrorMessage(err).toLowerCase();
  return msg.includes("owner_user_id");
}

export function isMissingWfFileUrlColumn(err: unknown): boolean {
  const msg = rawErrorMessage(err).toLowerCase();
  return msg.includes("wf_file_url");
}

export function isMissingPaidAtColumn(err: unknown): boolean {
  const msg = rawErrorMessage(err).toLowerCase();
  return msg.includes("paid_at");
}

export function isMissingErpVendorCodeColumn(err: unknown): boolean {
  const msg = errorToMessage(err).toLowerCase();
  return msg.includes("erp_vendor_code");
}

export const ERP_VENDOR_CODE_SETUP_HINT =
  "Supabase SQL Editor에서 supabase/setup_companies_erp_vendor_code.sql 파일 내용을 실행해 주세요.";

export function erpVendorCodeColumnError(): Error {
  return new Error(`ERP 거래처코드(erp_vendor_code) 컬럼이 DB에 없습니다. ${ERP_VENDOR_CODE_SETUP_HINT}`);
}

export function isDuplicateApprovalNoError(err: unknown): boolean {
  const msg = errorToMessage(err).toLowerCase();
  return msg.includes("approval_no") && (msg.includes("duplicate") || msg.includes("unique"));
}

/** @deprecated use isMissingBankCodeColumn */
export function isMissingCodeColumn(err: unknown): boolean {
  return isMissingBankCodeColumn(err);
}
