import { createFileRoute, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { shouldBlockAuthenticatedArea } from "@/lib/auth-recovery";
import { useAdminPasswordOk } from "@/lib/admin-session";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import { AppSidebar } from "@/components/app-sidebar";
import { Separator } from "@/components/ui/separator";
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
  const adminPath = pathname.startsWith("/admin");
  const adminAllowed = isAdminProfile(profile) && unlocked;

  useEffect(() => {
    if (!adminPath || profileLoading) return;
    if (!adminAllowed) navigate({ to: "/dashboard" });
  }, [adminAllowed, adminPath, navigate, profileLoading]);

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-svh overflow-hidden">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 h-4" />
          <span className="text-sm font-medium text-muted-foreground">물류비용청구서</span>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-clip">
          <div className="mx-auto w-full max-w-[1440px] px-8 py-8">
            {adminPath && (profileLoading || !adminAllowed) ? null : <Outlet />}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
