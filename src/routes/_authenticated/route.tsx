import { createFileRoute, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { shouldBlockAuthenticatedArea } from "@/lib/auth-recovery";
import { useAdminPasswordOk } from "@/lib/admin-session";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import { usePromoteDueBillings } from "@/lib/use-promote-due-billings";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    if (typeof window !== "undefined" && shouldBlockAuthenticatedArea()) {
      throw redirect({ to: "/reset-password" });
    }
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      throw redirect({
        to: "/login",
        search: { redirect: location.pathname },
      });
    }
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { data: profile, isLoading: profileLoading } = useMyProfile();
  const unlocked = useAdminPasswordOk(profile?.id);
  const isAdmin = isAdminProfile(profile);
  const adminPath = pathname.startsWith("/admin");
  const adminAllowed = isAdmin && unlocked;
  usePromoteDueBillings(Boolean(isAdmin && !profileLoading));

  useEffect(() => {
    if (!adminPath || profileLoading) return;
    if (!adminAllowed) navigate({ to: "/dashboard" });
  }, [adminAllowed, adminPath, navigate, profileLoading]);

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-svh overflow-hidden">
        <SidebarTrigger className="fixed left-3 top-3 z-50 md:hidden" />
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-clip">
          <div className="mx-auto w-full max-w-[1440px] px-8 py-6">
            {adminPath && (profileLoading || !adminAllowed) ? null : <Outlet />}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
