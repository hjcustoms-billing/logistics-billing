import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Truck } from "lucide-react";
import { authErrorMessage } from "@/lib/errors";
import { appPath } from "@/lib/app-path";
import {
  clearExpectPasswordReset,
  clearPasswordRecoveryPending,
  isExpectingPasswordReset,
  isPasswordRecoveryUrl,
  markPasswordRecoveryPending,
  isPasswordRecoveryPending,
} from "@/lib/auth-recovery";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [{ title: "비밀번호 재설정 · 물류비용청구서" }] }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      const hash = window.location.hash;
      const search = window.location.search;
      const isRecoveryUrl = isPasswordRecoveryUrl(hash, search);
      const expectingReset = isExpectingPasswordReset();

      const { data, error: sessionError } = await supabase.auth.getSession();
      if (cancelled) return;

      if (sessionError) {
        setError(authErrorMessage(sessionError));
        setReady(true);
        return;
      }

      const inRecoveryFlow =
        isRecoveryUrl ||
        isPasswordRecoveryPending() ||
        (expectingReset && Boolean(data.session));

      if (inRecoveryFlow) {
        markPasswordRecoveryPending();
        if (expectingReset) clearExpectPasswordReset();
        setRecoveryMode(true);
      } else if (data.session && !isRecoveryUrl) {
        window.location.replace(appPath("/dashboard"));
      }
      setReady(true);
    }

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        markPasswordRecoveryPending();
        clearExpectPasswordReset();
        setRecoveryMode(true);
        setReady(true);
      }
    });

    void init();
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 6) {
      setError("비밀번호는 6자 이상이어야 합니다.");
      return;
    }
    if (password !== confirm) {
      setError("비밀번호 확인이 일치하지 않습니다.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      clearPasswordRecoveryPending();
      setDone(true);
      window.history.replaceState({}, "", "/reset-password");
      setTimeout(() => {
        window.location.replace(appPath("/dashboard"));
      }, 1500);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] px-4">
      <div className="w-full max-w-sm space-y-5 rounded-2xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/60">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-lg bg-[#0f1b3d] font-bold text-white">
            <Truck className="size-5" />
          </div>
          <div>
            <span className="font-display text-lg font-bold text-[#0f1b3d]">물류비용청구서</span>
            <p className="text-xs text-slate-500">비밀번호 재설정</p>
          </div>
        </div>

        {!ready && <p className="text-sm text-muted-foreground">링크 확인 중...</p>}

        {ready && !recoveryMode && !done && (
          <div className="space-y-3 text-sm">
            <p className="text-destructive">
              비밀번호 재설정 링크가 만료되었거나 유효하지 않습니다.
            </p>
            <p className="text-muted-foreground">
              개발 서버(<code className="text-xs">npm.cmd run dev</code>)를 켠 상태에서 로그인 화면에서
              비밀번호 찾기를 다시 요청해 주세요.
            </p>
            <Button asChild className="w-full bg-[#0f1b3d] hover:bg-[#1e3a5f]">
              <Link to="/login">로그인으로 돌아가기</Link>
            </Button>
          </div>
        )}

        {ready && recoveryMode && !done && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-sm text-muted-foreground">새 비밀번호를 입력하세요.</p>
            <div className="space-y-2">
              <Label htmlFor="password">새 비밀번호</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm">비밀번호 확인</Label>
              <Input
                id="confirm"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                minLength={6}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full bg-[#0f1b3d] hover:bg-[#1e3a5f]" disabled={loading}>
              {loading ? "저장 중..." : "비밀번호 저장"}
            </Button>
          </form>
        )}

        {done && (
          <p className="text-sm text-emerald-700">
            비밀번호가 변경되었습니다. 대시보드로 이동합니다...
          </p>
        )}
      </div>
    </div>
  );
}
