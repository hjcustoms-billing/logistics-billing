import { createFileRoute, redirect } from "@tanstack/react-router";
import { isPasswordRecoveryPending, isPasswordRecoveryUrl, shouldBlockAuthenticatedArea } from "@/lib/auth-recovery";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    if (typeof window !== "undefined") {
      if (
        isPasswordRecoveryUrl(window.location.hash, window.location.search) ||
        shouldBlockAuthenticatedArea()
      ) {
        throw redirect({ to: "/reset-password" });
      }
    }
    throw redirect({ to: "/dashboard" });
  },
});
