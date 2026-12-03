import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { markAdminPasswordOk, clearAdminPasswordOk, useAdminPasswordOk } from "@/lib/admin-session";
import { formatIssueDate, formatKRW } from "@/lib/domain";
import { fetchMyPendingScheduledSales } from "@/lib/billing-queries";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import { Receipt, FileText, Wallet, CircleDollarSign, PenLine } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { appPath } from "@/lib/app-path";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: Dashboard,
});

function currentYearMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function nextMonthStart(ym: string) {
  const [year, month] = ym.split("-").map(Number);
  const next = new Date(year, month, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-01`;
}

function Dashboard() {
  const navigate = useNavigate();
  const month = currentYearMonth();
  const { data: profile, isSuccess: profileReady } = useMyProfile();
  const unlocked = useAdminPasswordOk(profile?.id);
  const needAdminPassword = profileReady && isAdminProfile(profile) && !unlocked;

  const { data: authUser } = useQuery({
    queryKey: ["auth", "user"],
    queryFn: async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      return data.user;
    },
  });

  const { data: unbilledByShipper = [], isFetching: unbilledFetching } = useQuery({
    queryKey: ["dashboard", "my-unbilled", authUser?.id],
    enabled: !!authUser?.id,
    queryFn: () => fetchMyPendingScheduledSales(authUser!.id),
  });
  const unbilledCount = unbilledByShipper.reduce((sum, group) => sum + group.count, 0);
  const unbilledTotal = unbilledByShipper.reduce((sum, group) => sum + group.total, 0);

  const { data } = useQuery({
    queryKey: ["dashboard", "mine", authUser?.id, month],
    enabled: !!authUser?.id,
    queryFn: async () => {
      const userId = authUser!.id;
      const [billings, invoices] = await Promise.all([
        supabase
          .from("billings")
          .select("status,total_amount")
          .eq("billing_month", month)
          .eq("owner_user_id", userId),
        supabase
          .from("purchase_invoices")
          .select("total_amount")
          .eq("owner_user_id", userId)
          .gte("issue_date", `${month}-01`)
          .lt("issue_date", nextMonthStart(month)),
      ]);
      const list = billings.data ?? [];
      const totalBill = list.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
      const paid = list.filter((r) => r.status === "paid").reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
      const unpaid = totalBill - paid;
      const totalPurchase = (invoices.data ?? []).reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
      return { totalBill, paid, unpaid, totalPurchase, margin: totalBill - totalPurchase };
    },
  });

  return (
    <div>
      <PageHeader
        title="대시보드"
        description={`내가 등록한 ${month.replace("-", "년 ")}월 현황`}
      />
      <section className="mb-8 rounded-2xl border border-red-200 bg-red-50/80 p-6 dark:border-red-900 dark:bg-red-950/30">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-red-950 dark:text-red-100">화주별 미청구</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              청구서는 제출했지만 매출 청구일자가 확정되지 않은 건입니다.
              {unbilledCount > 0 ? " 행을 누르면 청구 내역에서 작성 내용을 볼 수 있습니다." : " 미청구 건이 없습니다."}
            </p>
          </div>
          <Button asChild>
            <Link to="/billing-compose" search={{ unbilled: "1" }}>
              <PenLine className="size-4" />
              이번달에 청구하기
            </Link>
          </Button>
        </div>
        {unbilledFetching && unbilledByShipper.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">불러오는 중...</p>
        ) : unbilledByShipper.length === 0 ? null : (
          <div className="mt-4 overflow-hidden rounded-xl border border-red-200/80 bg-background">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium whitespace-nowrap">화주명</th>
                    <th className="px-3 py-2 text-center font-medium whitespace-nowrap">일자</th>
                    <th className="px-3 py-2 text-left font-medium whitespace-nowrap">공급자</th>
                    <th className="px-3 py-2 text-center font-medium whitespace-nowrap">청구일</th>
                    <th className="px-3 py-2 text-right font-medium whitespace-nowrap">공급가</th>
                    <th className="px-3 py-2 text-right font-medium whitespace-nowrap">세액</th>
                    <th className="px-3 py-2 text-right font-medium whitespace-nowrap">금액</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {unbilledByShipper.flatMap((group) =>
                    group.items.map((item) => (
                      <tr
                        key={item.id}
                        className="cursor-pointer hover:bg-red-50/80 dark:hover:bg-red-950/20"
                        onClick={() => void navigate({ to: "/billings", search: { open: item.billingId } })}
                      >
                        <td className="px-3 py-2 whitespace-nowrap">{group.shipperName}</td>
                        <td className="px-3 py-2 text-center tabular-nums whitespace-nowrap">{formatIssueDate(item.issueDate)}</td>
                        <td className="px-3 py-2">{item.supplierName}</td>
                        <td className="px-3 py-2 text-center whitespace-nowrap">발행예정</td>
                        <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{formatKRW(item.supply)}</td>
                        <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{formatKRW(item.vat)}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium whitespace-nowrap">{formatKRW(item.total)}</td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
              <span>{unbilledCount}건</span>
              <span className="tabular-nums">매입 합계 {formatKRW(unbilledTotal)}원</span>
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat icon={Receipt} label="총 청구금액" value={formatKRW(data?.totalBill ?? 0)} suffix="원" tone="primary" />
        <Stat icon={FileText} label="매입금액" value={formatKRW(data?.totalPurchase ?? 0)} suffix="원" />
        <Stat icon={CircleDollarSign} label="마진" value={formatKRW(data?.margin ?? 0)} suffix="원" tone="success" />
        <Stat icon={Wallet} label="미지급" value={formatKRW(data?.unpaid ?? 0)} suffix="원" tone="warning" />
      </div>

      <section className="mt-8 rounded-2xl border bg-card p-6">
        <h2 className="text-sm font-semibold">작성요령</h2>
        <ol className="mt-4 space-y-3 text-sm text-muted-foreground">
          <li>
            <span className="font-medium text-foreground">1. 대상 월·화주</span>
            {" — "}상단에서 대상 월과 화주를 고릅니다. 화주를 골라야 당월 매입이 나옵니다. 대시보드 미청구에서 「이번달에 청구하기」를 누르면 청구 확인으로 바로 갑니다.
          </li>
          <li>
            <span className="font-medium text-foreground">2. 비용 항목</span>
            {" — "}OCR 업로드 또는 폴더 업로드로 계산서를 올립니다. 화면 위에 파일을 끌어다 놓아도 됩니다. 대납비용(W/F)만 금액 칸에 입력하고, 매입계산서 내용은 고치지 않습니다. 잘못 올린 건은 삭제 후 다시 올립니다.
          </li>
          <li>
            <span className="font-medium text-foreground">3. 지급처 선택</span>
            {" — "}같은 계좌로 지급할 건을 체크한 뒤 구분을 골라 한 번에 적용합니다. 예금주명 칸(돋보기)에서 매입처·옵스 등록 계좌를 검색해 넣을 수 있습니다. 구분을 옵스로 두면 옵스 가상계좌를 조회합니다.
          </li>
          <li>
            <span className="font-medium text-foreground">4. 청구 확인</span>
            {" — "}같은 매출 세금계산서로 묶을 매입을 체크하고, 작성일자와 발행금액(세액 포함 총액)을 넣은 뒤 반영합니다. 여러 건을 함께 반영하면 표에서 한 칸으로 모이고, 넣은 금액은 매입별로 나누지 않습니다. 매입 1건을 매출 여러 장으로 나눈 경우에는 그 1건만 다시 선택해 작성일자를 더 넣습니다. 표의 날짜를 누르면 수정·삭제할 수 있습니다. 발행예정은 금액 없이 두고, 실제 청구일자를 넣을 때 기재합니다. 바닥 합계 금액은 작성일자가 찍힌 칸만 더하며, 미지정·발행예정은 넣지 않습니다.
          </li>
          <li>
            <span className="font-medium text-foreground">5. 제출</span>
            {" — "}모든 건에 매출 세금계산서 작성일자가 들어가면 마진이 표시됩니다. 제출하면 OCR 원본이 저장되고, 검토중·반려 상태만 수정·삭제할 수 있습니다. 수정한 뒤에는 다시 제출해야 합니다.
          </li>
          <li>
            <span className="font-medium text-foreground">6. 작성 내역</span>
            {" — "}청구 내역에서 행을 누르면 작성 화면과 같은 표(작성일자·화주명·합계 금액)로 확인합니다. 인쇄하면 가로 A4로 나옵니다. 관리자는 청구서 검토에서 첨부 매입계산서를 ZIP으로 일괄 받을 수 있습니다.
          </li>
        </ol>
      </section>

      {profile?.id && (
        <AdminPasswordDialog open={needAdminPassword} userId={profile.id} email={profile.email} />
      )}
    </div>
  );
}

function AdminPasswordDialog({
  open,
  userId,
  email,
}: {
  open: boolean;
  userId: string;
  email: string | null;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const loginEmail = email?.trim();
    if (!loginEmail) {
      setError("계정 이메일을 확인하지 못했습니다. 다시 로그인해 주세요.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password,
      });
      if (authError) {
        setError("비밀번호가 올바르지 않습니다.");
        return;
      }
      markAdminPasswordOk(userId);
      setPassword("");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    clearAdminPasswordOk();
    await supabase.auth.signOut();
    window.location.href = appPath("/login");
  }

  return (
    <Dialog open={open} onOpenChange={() => undefined}>
      <DialogContent
        className="sm:max-w-md [&>button]:hidden"
        onPointerDownOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>관리자 비밀번호</DialogTitle>
            <DialogDescription>관리자 메뉴를 사용하려면 비밀번호를 입력하세요.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="admin-password">비밀번호</Label>
            <Input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={loading} onClick={handleLogout}>
              로그아웃
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "확인 중..." : "확인"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Stat({
  icon: Icon, label, value, suffix, tone = "default",
}: { icon: LucideIcon; label: string; value: string; suffix?: string; tone?: "default" | "primary" | "success" | "warning" }) {
  const toneClass = {
    default: "bg-muted text-muted-foreground",
    primary: "bg-primary/10 text-primary",
    success: "bg-success/10 text-success",
    warning: "bg-warning/15 text-warning-foreground",
  }[tone];
  return (
    <div className="rounded-2xl border bg-card p-5">
      <div className="flex items-center justify-between mb-3">
        <div className="text-xs text-muted-foreground font-medium">{label}</div>
        <div className={`size-8 rounded-lg grid place-items-center ${toneClass}`}><Icon className="size-4" /></div>
      </div>
      <div className="flex items-baseline gap-1">
        <div className="text-2xl font-semibold tracking-tight">{value}</div>
        {suffix && <div className="text-xs text-muted-foreground">{suffix}</div>}
      </div>
    </div>
  );
}
