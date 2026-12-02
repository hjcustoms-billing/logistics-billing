import { useEffect } from "react";
import { toast } from "sonner";
import { appPath } from "@/lib/app-path";

const BUILD_ID = import.meta.env.VITE_BUILD_ID as string | undefined;
const CHECK_INTERVAL_MS = 60_000;
const TOAST_ID = "app-update";

/** GitHub Pages는 index.html을 10분간 캐시하고 열린 탭은 옛 JS를 계속 쓰므로, 새 배포를 감지해 새로고침을 안내한다. */
export function AppUpdateWatcher() {
  useEffect(() => {
    if (!BUILD_ID) return;
    let notified = false;

    const check = async () => {
      if (notified || document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`${appPath("/version.json")}?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const { id } = (await res.json()) as { id?: string };
        if (!id || id === BUILD_ID) return;
        notified = true;
        toast("새 버전이 배포되었습니다", {
          id: TOAST_ID,
          description: "새로고침하면 최신 화면이 적용됩니다.",
          duration: Infinity,
          action: { label: "새로고침", onClick: () => window.location.reload() },
        });
      } catch {
        // 네트워크 오류는 다음 확인 때 다시 시도
      }
    };

    void check();
    const timer = window.setInterval(check, CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, []);

  return null;
}
