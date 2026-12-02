export const LOGIN_EMAIL_DOMAIN = "hjcustoms.co.kr";
export const REMEMBERED_EMAIL_LOCAL_KEY = "fw-remembered-email-local";

export function emailLocalPart(value: string): string {
  const trimmed = value.trim();
  const at = trimmed.indexOf("@");
  return (at >= 0 ? trimmed.slice(0, at) : trimmed).trim();
}

export function toLoginEmail(localPart: string): string {
  const local = emailLocalPart(localPart);
  return local ? `${local}@${LOGIN_EMAIL_DOMAIN}` : "";
}

export function loadRememberedEmailLocal(): string {
  if (typeof localStorage === "undefined") return "";
  return emailLocalPart(localStorage.getItem(REMEMBERED_EMAIL_LOCAL_KEY) ?? "");
}

export function saveRememberedEmailLocal(localPart: string): void {
  const local = emailLocalPart(localPart);
  if (!local) return;
  localStorage.setItem(REMEMBERED_EMAIL_LOCAL_KEY, local);
}

export function clearRememberedEmailLocal(): void {
  localStorage.removeItem(REMEMBERED_EMAIL_LOCAL_KEY);
}

export function hasRememberedEmailLocal(): boolean {
  return Boolean(loadRememberedEmailLocal());
}
