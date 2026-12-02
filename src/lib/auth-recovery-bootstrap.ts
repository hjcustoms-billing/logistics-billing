import { supabase } from "@/integrations/supabase/client";
import { appPath, appPathname } from "@/lib/app-path";
import {
  clearExpectPasswordReset,
  isExpectingPasswordReset,
  isPasswordRecoveryUrl,
  markPasswordRecoveryPending,
  redirectToPasswordRecoveryIfNeeded,
} from "@/lib/auth-recovery";

function goToPasswordRecovery() {
  markPasswordRecoveryPending();
  clearExpectPasswordReset();
  const { hash, search } = window.location;
  if (!appPathname().startsWith("/reset-password")) {
    window.location.replace(appPath(`/reset-password${hash}${search}`));
  }
}

function shouldHandleRecoveryFromAuth(): boolean {
  const { hash, search } = window.location;
  return isPasswordRecoveryUrl(hash, search) && isExpectingPasswordReset();
}

if (typeof window !== "undefined") {
  redirectToPasswordRecoveryIfNeeded();

  supabase.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") {
      goToPasswordRecovery();
      return;
    }

    if (
      (event === "SIGNED_IN" || event === "INITIAL_SESSION") &&
      shouldHandleRecoveryFromAuth()
    ) {
      goToPasswordRecovery();
    }
  });
}
