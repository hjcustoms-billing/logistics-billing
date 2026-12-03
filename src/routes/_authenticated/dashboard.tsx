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
import { formatIssueDate, formatKRW, formatYearMonth, previousMonthYm } from "@/lib/domain";
import { defaultComposeBillingMonth } from "@/lib/billing-month-cutoffs";
import { getBillingMonthCutoffs } from "@/lib/billing-month-cutoffs.functions";
import { fetchMyPendingScheduledSales } from "@/lib/billing-queries";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import { PenLine, Sparkles } from "lucide-react";
import { appPath } from "@/lib/app-path";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: Dashboard,
});

function currentYearMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function Dashboard() {
  const navigate = useNavigate();
  const month = currentYearMonth();
  const previousMonth = previousMonthYm(month);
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

  const { data: cutoffs = [] } = useQuery({
    queryKey: ["billing_month_cutoffs", "all"],
    queryFn: getBillingMonthCutoffs,
  });
  const targetMonth = defaultComposeBillingMonth(cutoffs, previousMonth, month);
  const cutoffDate =
    cutoffs.find((row) => row.billing_month === targetMonth)?.cutoff_date ||
    cutoffs.find((row) => row.billing_month === month)?.cutoff_date ||
    "";

  return (
    <div>
      <PageHeader
        title="대시보드"
        description={`${formatYearMonth(targetMonth)} 청구 마감일과 미청구를 확인합니다`}
      />

      <CutoffDateCard cutoffDate={cutoffDate} targetMonth={targetMonth} festive={month.endsWith("-12")} />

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

      <section className="mt-8 rounded-2xl border bg-card p-6">
        <h2 className="text-sm font-semibold">물류비용 청구서 작성 요령</h2>
        <ol className="mt-4 space-y-5 text-sm text-muted-foreground">
          <li className="space-y-2">
            <div className="font-medium text-foreground">1. 대상 월·화주 선택</div>
            <ul className="list-disc space-y-1 pl-5">
              <li>대상 월을 선택합니다.</li>
              <li>거래처명 또는 사업자등록번호를 검색하여 해당 화주를 선택합니다.</li>
            </ul>
          </li>
          <li className="space-y-2">
            <div className="font-medium text-foreground">2. 비용 항목 입력</div>
            <ul className="list-disc space-y-1 pl-5">
              <li>OCR 또는 폴더를 선택하거나 파일을 끌어다 놓아 비용 증빙을 업로드합니다.</li>
              <li>대납비용(W/F)이 발생한 경우에만 해당 금액을 수기로 입력합니다.</li>
            </ul>
          </li>
          <li className="space-y-2">
            <div className="font-medium text-foreground">3. 지급처 선택</div>
            <ul className="list-disc space-y-1 pl-5">
              <li>각 비용 건별로 지급처를 입력합니다.</li>
              <li>대납하지 않은 경우: 구분을 ‘매입처’로 선택한 후 은행 계좌번호를 입력합니다.</li>
              <li>대납한 경우: 구분을 ‘옵스’로 선택한 후 대납한 가상계좌를 입력합니다.</li>
              <li>예금주명을 클릭하면 등록된 매입처 및 옵스 계좌를 검색할 수 있습니다.</li>
              <li>동일한 계좌를 사용하는 경우, 해당 계좌를 선택한 후 ‘일괄 적용’을 통해 여러 건의 지급처를 한 번에 입력할 수 있습니다.</li>
            </ul>
          </li>
          <li className="space-y-2">
            <div className="font-medium text-foreground">4. 청구 확인</div>
            <ul className="list-disc space-y-1 pl-5">
              <li>작성일자: 매입 세금계산서를 수취한 후, 한주가 해당 화주에게 발행한 매출 세금계산서의 작성일자를 입력합니다.</li>
              <li>합계 금액: 화주에게 발행한 매출 세금계산서의 부가세를 포함한 총 금액을 입력합니다.</li>
              <li>동일한 매출로 묶을 매입 건을 선택한 후 작성일자와 발행금액을 반영합니다.</li>
              <li>매입 1건에 대해 매출 세금계산서를 여러 건으로 나누어 발행한 경우, 최초 반영 후 해당 매입 건을 다시 선택하여 추가 작성일자를 반영합니다.</li>
              <li>아직 매출 세금계산서를 발행하지 않은 경우에는 ‘발행예정’을 선택합니다.</li>
            </ul>
          </li>
          <li className="space-y-2">
            <div className="font-medium text-foreground">5. 제출</div>
            <ul className="list-disc space-y-1 pl-5">
              <li>작성일자를 모두 선택하고 입력 내용을 확인한 후 제출합니다.</li>
            </ul>
          </li>
          <li className="space-y-2">
            <div className="font-medium text-foreground">6. 미청구 관리</div>
            <ul className="list-disc space-y-1 pl-5">
              <li>미청구는 매출 세금계산서가 발행되지 않아 ‘발행예정’으로 선택한 매입 건입니다.</li>
              <li>전월 미청구 건을 확인한 후, 당월에 청구한 매출 세금계산서의 작성일자와 합계 금액을 입력합니다.</li>
              <li>대시보드의 ‘미청구’ 항목에서 ‘이번달에 청구하기’를 클릭하면 ‘청구 확인’ 화면으로 바로 이동합니다.</li>
            </ul>
          </li>
          <li className="space-y-2">
            <div className="font-medium text-foreground">7. 작성 내역 확인 및 수정</div>
            <ul className="list-disc space-y-1 pl-5">
              <li>검토중: 청구서 내용을 수정하거나 삭제할 수 있습니다.</li>
              <li>검토완료 / 지급대기 / 지급완료: 각 단계별 청구 진행 상태를 확인할 수 있습니다.</li>
              <li>지급완료 건에서는 경영지원팀의 지급일자(익월 말일)를 확인할 수 있습니다.</li>
            </ul>
          </li>
        </ol>
      </section>

      {profile?.id && (
        <AdminPasswordDialog open={needAdminPassword} userId={profile.id} email={profile.email} />
      )}
    </div>
  );
}

const SNOWFLAKES = [
  { left: "6%", delay: "0s", duration: "7.5s", size: "13px", char: "❄" },
  { left: "18%", delay: "1.2s", duration: "9s", size: "18px", char: "❅" },
  { left: "31%", delay: "0.4s", duration: "8.2s", size: "11px", char: "✨" },
  { left: "44%", delay: "2.1s", duration: "10s", size: "16px", char: "❄" },
  { left: "57%", delay: "0.8s", duration: "7.8s", size: "12px", char: "⭐" },
  { left: "69%", delay: "1.6s", duration: "9.4s", size: "15px", char: "❅" },
  { left: "81%", delay: "0.2s", duration: "8.6s", size: "14px", char: "❄" },
  { left: "92%", delay: "2.6s", duration: "11s", size: "17px", char: "✨" },
];

function cuteCutoffDate(ymd: string) {
  const [year, month, day] = ymd.split("-").map(Number);
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][new Date(year, month - 1, day).getDay()];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(year, month - 1, day);
  const daysLeft = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  return { title: `${month}월 ${day}일`, weekday: `${weekday}요일`, daysLeft };
}

function cutoffDdayLabel(daysLeft: number) {
  if (daysLeft < 0) return "마감일이 지났어요";
  if (daysLeft === 0) return "오늘이 마감일이에요";
  if (daysLeft === 1) return "내일 마감이에요";
  return `마감까지 ${daysLeft}일`;
}

function CutoffDateCard({
  cutoffDate,
  targetMonth,
  festive,
}: {
  cutoffDate: string;
  targetMonth: string;
  festive: boolean;
}) {
  const pretty = cutoffDate ? cuteCutoffDate(cutoffDate) : null;
  const urgent = pretty != null && pretty.daysLeft <= 3;

  return (
    <div
      className={
        festive
          ? "relative mb-8 overflow-hidden rounded-3xl border-2 border-rose-200/90 bg-gradient-to-br from-[#fff6ee] via-[#ffe4ea] to-[#e7f7ee] shadow-[0_12px_32px_-12px_rgba(190,24,93,0.35)] dark:border-rose-800/60 dark:from-rose-950/50 dark:via-emerald-950/30 dark:to-amber-950/20"
          : "relative mb-8 overflow-hidden rounded-3xl border-2 border-sky-200/90 bg-gradient-to-br from-sky-50 via-indigo-50 to-violet-50 shadow-[0_12px_32px_-12px_rgba(59,111,160,0.35)] dark:border-sky-800/50 dark:from-sky-950/40 dark:via-indigo-950/30 dark:to-violet-950/20"
      }
    >
      {festive ? (
        <div
          className="h-2 w-full bg-[repeating-linear-gradient(115deg,#e11d48_0_12px,#fff7ed_12px_22px,#15803d_22px_34px,#fff7ed_34px_44px)]"
          aria-hidden
        />
      ) : (
        <div className="h-1.5 w-full bg-gradient-to-r from-sky-400 via-indigo-400 to-violet-400" aria-hidden />
      )}

      {festive ? (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          {SNOWFLAKES.map((flake) => (
            <span
              key={`${flake.left}-${flake.delay}`}
              className="cutoff-snow absolute top-[-12%] text-rose-400/70 dark:text-rose-200/50"
              style={{
                left: flake.left,
                fontSize: flake.size,
                ["--snow-delay" as string]: flake.delay,
                ["--snow-duration" as string]: flake.duration,
              }}
            >
              {flake.char}
            </span>
          ))}
        </div>
      ) : null}

      <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={
                festive
                  ? "inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:bg-rose-900/70 dark:text-rose-100"
                  : "inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:bg-sky-900/70 dark:text-sky-100"
              }
            >
              {festive ? "🎄 이번달 마감일자" : "이번달 마감일자"}
            </span>
            {pretty ? (
              <span
                className={
                  urgent
                    ? "inline-flex rounded-full bg-rose-500 px-2.5 py-1 text-xs font-semibold text-white"
                    : festive
                      ? "inline-flex rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-100"
                      : "inline-flex rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-800 dark:bg-indigo-900/70 dark:text-indigo-100"
                }
              >
                {cutoffDdayLabel(pretty.daysLeft)}
              </span>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              {pretty ? pretty.title : "미지정"}
            </p>
            {pretty ? <p className="text-base font-medium text-muted-foreground">{pretty.weekday}</p> : null}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            대상 월 {formatYearMonth(targetMonth)}
            {festive ? " · 따뜻한 연말에도 마감은 꼭!" : " · 마감 전에 제출해 주세요"}
          </p>
        </div>

        <div
          className={
            festive
              ? "flex size-16 shrink-0 items-center justify-center rounded-2xl bg-white/80 text-3xl shadow-sm ring-1 ring-rose-200 dark:bg-rose-950/50 dark:ring-rose-800"
              : "flex size-16 shrink-0 items-center justify-center rounded-2xl bg-white/80 text-sky-600 shadow-sm ring-1 ring-sky-200 dark:bg-sky-950/50 dark:text-sky-200 dark:ring-sky-800"
          }
        >
          {festive ? (
            <span className="cutoff-twinkle" aria-hidden>
              🎁
            </span>
          ) : (
            <Sparkles className="size-7" />
          )}
        </div>
      </div>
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

