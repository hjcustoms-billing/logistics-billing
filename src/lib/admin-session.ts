import { useSyncExternalStore } from "react";

const ADMIN_PASSWORD_OK_KEY = "fw-admin-password-ok";
const ADMIN_UNLOCK_EVENT = "fw-admin-unlock";

export function isAdminPasswordOk(userId: string | undefined | null): boolean {
  if (!userId || typeof sessionStorage === "undefined") return false;
  return sessionStorage.getItem(ADMIN_PASSWORD_OK_KEY) === userId;
}

export function markAdminPasswordOk(userId: string) {
  sessionStorage.setItem(ADMIN_PASSWORD_OK_KEY, userId);
  window.dispatchEvent(new Event(ADMIN_UNLOCK_EVENT));
}

export function clearAdminPasswordOk() {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.removeItem(ADMIN_PASSWORD_OK_KEY);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(ADMIN_UNLOCK_EVENT));
}

function subscribeAdminUnlock(onChange: () => void) {
  window.addEventListener(ADMIN_UNLOCK_EVENT, onChange);
  return () => window.removeEventListener(ADMIN_UNLOCK_EVENT, onChange);
}

export function useAdminPasswordOk(userId: string | undefined) {
  return useSyncExternalStore(
    subscribeAdminUnlock,
    () => isAdminPasswordOk(userId),
    () => false,
  );
}
