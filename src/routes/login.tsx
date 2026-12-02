import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Truck } from "lucide-react";

import { authErrorMessage } from "@/lib/errors";
import { toLoginEmail, loadRememberedEmailLocal, saveRememberedEmailLocal, clearRememberedEmailLocal } from "@/lib/login-email";
import { clearAuthRecoveryFlags, redirectToPasswordRecoveryIfNeeded } from "@/lib/auth-recovery";
import { clearAdminPasswordOk } from "@/lib/admin-session";
import { signInWithoutPassword } from "@/lib/passwordless-login.functions";
import { FixedDomainEmailInput } from "@/components/fixed-domain-email-input";
import { appPath } from "@/lib/app-path";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  head: () => ({ meta: [{ title: "로그인 · 물류비용청구서" }] }),
  component: LoginPage,
});

function loginErrorMessage(err: unknown): string {
  const msg = authErrorMessage(err);
  if (msg.includes("등록되지 않은") || msg.includes("user not found") || msg.includes("User not found")) {
    return "등록되지 않은 아이디입니다. 관리자에게 문의하세요.";
  }
  return msg;
}

function LoginPage() {
  const { redirect: redirectRaw } = Route.useSearch();
  const redirect = (() => {
    try {
      return decodeURIComponent(redirectRaw || "/dashboard");
    } catch {
      return "/dashboard";
    }
  })();

  const [emailLocal, setEmailLocal] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existingEmail, setExistingEmail] = useState<string | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [rememberId, setRememberId] = useState(false);
  const callSignIn = signInWithoutPassword;

  useEffect(() => {
    const remembered = loadRememberedEmailLocal();
    if (remembered) {
      setEmailLocal(remembered);
      setRememberId(true);
    }
  }, []);

  useEffect(() => {
    if (redirectToPasswordRecoveryIfNeeded()) return;
    supabase.auth.getSession().then(({ data }) => {
      setExistingEmail(data.session?.user.email ?? null);
      setSessionChecked(true);
    });
  }, []);

  async function handleLogout() {
    setLoading(true);
    setError(null);
    try {
      clearAdminPasswordOk();
      await supabase.auth.signOut();
      setExistingEmail(null);
    } catch (err) {
      setError(loginErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const email = toLoginEmail(emailLocal);
      clearAuthRecoveryFlags();
      clearAdminPasswordOk();
      const signedIn = await callSignIn({ data: { email } });
      const { error: authError } = await supabase.auth.verifyOtp({
        token_hash: signedIn.token_hash,
        type: "magiclink",
      });
      if (authError) throw authError;
      if (rememberId) {
        saveRememberedEmailLocal(emailLocal);
      } else {
        clearRememberedEmailLocal();
      }
      window.location.replace(appPath(signedIn.role === "admin" ? "/dashboard" : redirect));
    } catch (err) {
      setError(loginErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] px-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm space-y-5 rounded-2xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/60"
      >
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-lg bg-[#0f1b3d] font-bold text-white shadow-lg shadow-slate-300/60">
            <Truck className="size-5" />
          </div>
          <div>
            <span className="font-display text-lg font-bold tracking-tight text-[#0f1b3d]">물류비용청구서</span>
          </div>
        </div>
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[#0f1b3d]">로그인</h1>
          <p className="mt-1 text-sm text-slate-500">아이디만 입력하면 로그인됩니다.</p>
        </div>
        {sessionChecked && existingEmail && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-950">
            <p>
              <span className="font-medium">{existingEmail}</span> 계정으로 이미 로그인되어 있습니다.
            </p>
            <div className="mt-3 flex flex-col gap-2">
              <Button
                type="button"
                className="w-full bg-[#0f1b3d] hover:bg-[#1e3a5f]"
                disabled={loading}
                onClick={() => window.location.replace(appPath(redirect))}
              >
                대시보드로 계속
              </Button>
              <Button type="button" variant="outline" className="w-full" disabled={loading} onClick={handleLogout}>
                로그아웃 후 다른 계정으로 로그인
              </Button>
            </div>
          </div>
        )}
        {error && sessionChecked && existingEmail && <p className="text-sm text-destructive">{error}</p>}
        {(!existingEmail || !sessionChecked) && (
          <>
            <div className="space-y-2">
              <Label htmlFor="email">아이디</Label>
              <FixedDomainEmailInput
                id="email"
                value={emailLocal}
                onChange={setEmailLocal}
                required
                placeholder=""
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="remember-id"
                checked={rememberId}
                onCheckedChange={(checked) => {
                  const next = checked === true;
                  setRememberId(next);
                  if (!next) clearRememberedEmailLocal();
                }}
              />
              <Label htmlFor="remember-id" className="cursor-pointer text-sm font-normal text-muted-foreground">
                아이디 기억하기
              </Label>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full bg-[#0f1b3d] hover:bg-[#1e3a5f]" disabled={loading}>
              {loading ? "처리 중..." : "로그인"}
            </Button>
            <p className="text-center text-sm text-muted-foreground">계정이 없으면 관리자에게 문의하세요.</p>
          </>
        )}
      </form>
    </div>
  );
}
