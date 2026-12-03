import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Building2,
  Landmark,
  Receipt,
  Truck,
  PenLine,
  Settings,
  ChevronRight,
  Banknote,
  Users,
  ClipboardCheck,
  BadgeCheck,
  CalendarClock,
  Wallet,
  MessageSquare,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarHeader,
  SidebarFooter,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useEffect, useState } from "react";
import { clearAdminPasswordOk, useAdminPasswordOk } from "@/lib/admin-session";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import { supabase } from "@/integrations/supabase/client";
import { LogOut } from "lucide-react";
import { appPath } from "@/lib/app-path";

type Item = { to: string; label: string; icon: React.ComponentType<{ className?: string }>; exact?: boolean };

const MAIN_ITEMS: Item[] = [
  { to: "/dashboard", label: "대시보드", icon: LayoutDashboard },
  { to: "/billing-compose", label: "물류비용 청구서 작성", icon: PenLine },
  { to: "/billings", label: "청구 내역", icon: Receipt, exact: true },
];

const STAFF_DATA_ITEMS: Item[] = [
  { to: "/companies", label: "거래처 관리", icon: Building2 },
  { to: "/accounts", label: "계좌 관리", icon: Landmark },
];

const ADMIN_ITEMS: Item[] = [
  { to: "/admin/billings", label: "청구서 검토", icon: ClipboardCheck },
  { to: "/admin/sales-confirm", label: "청구 확인", icon: BadgeCheck },
  { to: "/admin/payments", label: "지급 취합", icon: Wallet },
];

const ADMIN_SETTINGS_ITEMS: Item[] = [
  { to: "/banks", label: "은행 관리", icon: Banknote },
  { to: "/admin/users", label: "사용자 관리", icon: Users },
  { to: "/admin/billing-cutoffs", label: "대상 월 마감", icon: CalendarClock },
  { to: "/admin/feedback", label: "사용 의견", icon: MessageSquare },
];

const ADMIN_SETTINGS_PATHS = ADMIN_SETTINGS_ITEMS.map((i) => i.to);

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const { data: myProfile } = useMyProfile();
  const adminUnlocked = useAdminPasswordOk(myProfile?.id);
  const showAdmin = isAdminProfile(myProfile) && adminUnlocked;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isActive = (item: Item) =>
    item.exact ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`);
  const settingsOpen = ADMIN_SETTINGS_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const [settingsExpanded, setSettingsExpanded] = useState(settingsOpen);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  useEffect(() => {
    if (settingsOpen) setSettingsExpanded(true);
  }, [settingsOpen]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setSignedInEmail(data.user?.email ?? null);
    });
  }, []);

  async function handleLogout() {
    clearAdminPasswordOk();
    await supabase.auth.signOut();
    window.location.href = appPath("/login");
  }

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="border-b border-sidebar-border p-4">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#3b6fa0] text-white shadow-sm">
            <Truck className="size-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-sidebar-foreground">물류비용청구서</div>
            </div>
          )}
          <SidebarTrigger className="ml-auto" />
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="text-sidebar-foreground/60">메뉴</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {MAIN_ITEMS.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive(item)}
                    className="data-[active=true]:bg-[#3b6fa0] data-[active=true]:text-white hover:bg-[#1e3a5f] hover:text-white"
                  >
                    <Link to={item.to} className="flex items-center gap-2">
                      <item.icon className="size-4" />
                      {!collapsed && <span>{item.label}</span>}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel className="text-sidebar-foreground/60">자료</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {STAFF_DATA_ITEMS.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive(item)}
                    className="data-[active=true]:bg-[#3b6fa0] data-[active=true]:text-white hover:bg-[#1e3a5f] hover:text-white"
                  >
                    <Link to={item.to} className="flex items-center gap-2">
                      <item.icon className="size-4" />
                      {!collapsed && <span>{item.label}</span>}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {showAdmin && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-sidebar-foreground/60">관리</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {ADMIN_ITEMS.map((item) => (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive(item)}
                      className="data-[active=true]:bg-[#3b6fa0] data-[active=true]:text-white hover:bg-[#1e3a5f] hover:text-white"
                    >
                      <Link to={item.to} className="flex items-center gap-2">
                        <item.icon className="size-4" />
                        {!collapsed && <span>{item.label}</span>}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}

        {showAdmin && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-sidebar-foreground/60">환경설정</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <Collapsible open={settingsExpanded} onOpenChange={setSettingsExpanded} className="group/collapsible">
                  <SidebarMenuItem>
                    <CollapsibleTrigger asChild>
                      <SidebarMenuButton
                        className="hover:bg-[#1e3a5f] hover:text-white data-[state=open]:bg-sidebar-accent"
                        tooltip={collapsed ? "환경설정" : undefined}
                      >
                        <Settings className="size-4" />
                        {!collapsed && <span>환경설정</span>}
                        {!collapsed && (
                          <ChevronRight className="ml-auto size-4 transition-transform group-data-[state=open]/collapsible:rotate-90" />
                        )}
                      </SidebarMenuButton>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <SidebarMenuSub>
                        {ADMIN_SETTINGS_ITEMS.map((item) => (
                          <SidebarMenuSubItem key={item.to}>
                            <SidebarMenuSubButton asChild isActive={isActive(item)}>
                              <Link to={item.to}>
                                <item.icon className="size-4" />
                                <span>{item.label}</span>
                              </Link>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        ))}
                      </SidebarMenuSub>
                    </CollapsibleContent>
                  </SidebarMenuItem>
                </Collapsible>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-3">
        {!collapsed && signedInEmail && (
          <p className="mb-2 truncate px-1 text-[11px] text-sidebar-foreground/70">{signedInEmail}</p>
        )}
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="hover:bg-[#1e3a5f] hover:text-white"
              tooltip={collapsed ? "로그아웃" : undefined}
              onClick={handleLogout}
            >
              <LogOut className="size-4" />
              {!collapsed && <span>로그아웃</span>}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
