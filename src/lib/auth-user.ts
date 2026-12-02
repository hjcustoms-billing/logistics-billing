import type { User } from "@supabase/supabase-js";

/** 로그인 계정에서 표시 이름 추출 (Google OAuth·이메일 가입 공통) */
export function displayNameFromUser(user: User | null | undefined): string {
  if (!user) return "";
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  for (const key of ["full_name", "name", "display_name", "user_name"]) {
    const value = meta[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  const email = user.email?.trim();
  if (email) return email.split("@")[0] ?? email;
  return "";
}
