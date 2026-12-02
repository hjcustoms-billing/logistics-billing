import { appPath, appPathname } from "@/lib/app-path";
export const PW_RECOVERY_PENDING_KEY = "pw-recovery-pending";
export const EXPECT_PASSWORD_RESET_KEY = "expect-password-reset";
const EXPECT_PASSWORD_RESET_MS = 15 * 60 * 1000;

export function isPasswordRecoveryUrl(hash = "", search = ""): boolean {
  const combined = `${hash}${search}`;
  return (
    combined.includes("type=recovery") ||
    combined.includes("access_token=") ||
    combined.includes("refresh_token=") ||
    /[?&#]code=/.test(combined)
  );
}

export function markExpectPasswordReset(): void {
  localStorage.setItem(EXPECT_PASSWORD_RESET_KEY, String(Date.now()));
}

export function clearExpectPasswordReset(): void {
  localStorage.removeItem(EXPECT_PASSWORD_RESET_KEY);
}

export function isExpectingPasswordReset(): boolean {
  const raw = localStorage.getItem(EXPECT_PASSWORD_RESET_KEY);
  if (!raw) return false;
  const age = Date.now() - Number(raw);
  if (Number.isNaN(age) || age > EXPECT_PASSWORD_RESET_MS) {
    clearExpectPasswordReset();
    return false;
  }
  return true;
}

export function shouldBlockAuthenticatedArea(): boolean {
  return isPasswordRecoveryPending();
}

export function clearAuthRecoveryFlags(): void {
  clearPasswordRecoveryPending();
}

/** recovery 링크면 /reset-password로 이동 (hash 유지). 이미 이동 중이면 true */
export function redirectToPasswordRecoveryIfNeeded(): boolean {
  if (typeof window === "undefined") return false;
  const { hash, search } = window.location;
  if (appPathname() === "/reset-password") return false;

  const fromRecoveryLink = isPasswordRecoveryUrl(hash, search);
  const fromForgotPasswordEmail =
    isExpectingPasswordReset() && fromRecoveryLink;

  if (fromRecoveryLink || isPasswordRecoveryPending() || fromForgotPasswordEmail) {
    if (fromRecoveryLink || fromForgotPasswordEmail) {
      markPasswordRecoveryPending();
    }
    window.location.replace(appPath(`/reset-password${hash}${search}`));
    return true;
  }
  return false;
}

export function markPasswordRecoveryPending(): void {
  sessionStorage.setItem(PW_RECOVERY_PENDING_KEY, "1");
}

export function clearPasswordRecoveryPending(): void {
  sessionStorage.removeItem(PW_RECOVERY_PENDING_KEY);
  clearExpectPasswordReset();
}

export function isPasswordRecoveryPending(): boolean {
  return sessionStorage.getItem(PW_RECOVERY_PENDING_KEY) === "1";
}
