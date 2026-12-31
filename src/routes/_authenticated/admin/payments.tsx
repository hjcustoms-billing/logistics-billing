import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InvoiceFileButton } from "@/components/invoice-file-button";
import { fetchBanks } from "@/lib/bank-queries";
import {
  exportErpAccountingExcelFromBillings,
  fetchPayableBillingDetails,
  teamNameFromBilling,
} from "@/lib/billing-queries";
import { compareTeamName } from "@/lib/team-order";
import { formatKRW, formatYearMonth, previousMonthYm } from "@/lib/domain";
import { listBillingMonthsFromPast } from "@/lib/billing-month-cutoffs";
import { getBillingMonthCutoffs } from "@/lib/billing-month-cutoffs.functions";
import { downloadPaymentTransferExcel } from "@/lib/payment-transfer-excel";
import {
  buildPaymentLines,
  lineHasError,
  summarizePaymentsByBillingPayee,
  type PayeePaymentSummary,
  type PaymentLine,
} from "@/lib/payment-verification";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, ScrollText } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/payments")({
  component: AdminPaymentsPage,
});

function currentYearMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function AdminPaymentsPage() {
  const navigate = useNavigate();
  const { data: myProfile, isLoading: profileLoading } = useMyProfile();
  const isAdmin = isAdminProfile(myProfile);
  const callGetBillingMonthCutoffs = getBillingMonthCutoffs;
  const [month, setMonth] = useState("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectionKey, setSelectionKey] = useState("");
  const [exporting, setExporting] = useState<"payment" | "voucher" | null>(null);

  useEffect(() => {
    if (!profileLoading && myProfile && !isAdmin) {
      toast.error("관리자만 접근할 수 있습니다");
      navigate({ to: "/dashboard" });
    }
  }, [profileLoading, myProfile, isAdmin, navigate]);

  const { data: details = [], isFetching } = useQuery({
    queryKey: ["billings", "payable-details"],
    queryFn: fetchPayableBillingDetails,
    enabled: isAdmin,
  });

  const { data: banks = [] } = useQuery({
    queryKey: ["banks", "payment-codes"],
    queryFn: () => fetchBanks(true),
    enabled: isAdmin,
  });

  const { data: billingMonthCutoffs = [] } = useQuery({
    queryKey: ["billing_month_cutoffs", "all"],
    queryFn: () => callGetBillingMonthCutoffs(),
    enabled: isAdmin,
  });

  const lines = useMemo(
    () => buildPaymentLines(details, banks),
    [details, banks],
  );
  const nowYm = currentYearMonth();
  const months = useMemo(
    () =>
      listBillingMonthsFromPast(
        details.map((row) => row.billing_month),
        billingMonthCutoffs,
        previousMonthYm(nowYm),
        nowYm,
      ),
    [details, billingMonthCutoffs, nowYm],
  );
  const monthLines = useMemo(
    () => (month === "all" ? lines : lines.filter((line) => line.billingMonth.slice(0, 7) === month)),
    [lines, month],
  );
  const monthBillings = useMemo(() => {
    const ids = new Set(monthLines.map((line) => line.billingId));
    return details.filter(
      (row) => ids.has(row.id) && (month === "all" || row.billing_month.slice(0, 7) === month),
    );
  }, [details, monthLines, month]);

  useEffect(() => {
    if (month === "all" || months.includes(month)) return;
    setMonth("all");
  }, [month, months]);

  const nextSelectionKey = `${month}:${monthBillings.map((row) => row.id).join(",")}`;
  if (nextSelectionKey !== selectionKey) {
    setSelectionKey(nextSelectionKey);
    setSelected(new Set(monthBillings.map((row) => row.id)));
  }

  const selectedLines = monthLines.filter((line) => selected.has(line.billingId));
  const payeeSummaries = useMemo(
    () => summarizePaymentsByBillingPayee(selectedLines),
    [selectedLines],
  );
  const errorCount = selectedLines.filter(lineHasError).length;
  const warnCount = selectedLines.filter((line) => !lineHasError(line) && line.issues.length > 0).length;
  const payableTotal = payeeSummaries.reduce((sum, row) => sum + row.amount, 0);

  const groups = useMemo(() => {
    const map = new Map<string, { manager: string; team: string; billingIds: string[] }>();
    for (const billing of monthBillings) {
      const manager = billing.manager_name?.trim() || "담당자 미지정";
      const group = map.get(manager) ?? { manager, team: teamNameFromBilling(billing), billingIds: [] };
      group.billingIds.push(billing.id);
      map.set(manager, group);
    }
    return [...map.values()].sort(
      (a, b) => compareTeamName(a.team, b.team) || a.manager.localeCompare(b.manager, "ko"),
    );
  }, [monthBillings]);

  async function downloadPaymentFile() {
    if (payeeSummaries.length === 0) {
      toast.error("지급자료로 만들 수 있는 항목이 없습니다", {
        description: "지급대기 청구서의 입금 계좌를 확인해 주세요",
      });
      return;
    }
    const label = month === "all" ? "전체" : month;
    setExporting("payment");
    try {
      await downloadPaymentTransferExcel(
        payeeSummaries.map((row) => row.transfer),
        `지급자료_${label}.xls`,
      );
      toast.success(
        `청구서별 지급처 ${payeeSummaries.length.toLocaleString("ko-KR")}건 · ${formatKRW(payableTotal)}원 자료를 만들었습니다`,
      );
    } catch (e) {
      toast.error("지급자료 생성 실패", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setExporting(null);
    }
  }

  async function downloadVoucherFile() {
    const selectedDetails = monthBillings.filter((row) => selected.has(row.id));
    const itemIds = new Set(
      selectedLines.filter((line) => !lineHasError(line)).map((line) => line.itemId),
    );
    if (selectedDetails.length === 0 || itemIds.size === 0) {
      toast.error("전표로 만들 출금내역이 없습니다", {
        description: "선택한 지급대기 청구서의 입금 계좌를 확인해 주세요",
      });
      return;
    }
    const label = month === "all" ? "전체" : month;
    setExporting("voucher");
    try {
      const result = await exportErpAccountingExcelFromBillings(
        selectedDetails,
        `자동전표처리_${label}.xlsx`,
        itemIds,
      );
      toast.success(
        `출금 ${result.voucherCount.toLocaleString("ko-KR")}건 · ${formatKRW(result.total)}원 전표를 만들었습니다`,
      );
    } catch (e) {
      toast.error("전표 생성 실패", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setExporting(null);
    }
  }

  function toggle(id: string, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  if (profileLoading || !isAdmin) {
    return (
      <div className="rounded-2xl border bg-card p-12 text-center text-muted-foreground">
        {profileLoading ? "권한 확인 중..." : "접근 권한이 없습니다"}
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="지급 취합"
        description="청구서 검토에서 검토 완료한 지급대기 청구서를 모아, 청구서별 지급처 금액으로 월별 지급자료와 회계 ERP 전표를 만듭니다. 검토중은 담당자가 제출한 상태이고, 지급대기는 관리자가 검토 완료를 누른 상태입니다."
        action={
          <Select value={month} onValueChange={setMonth}>
            <SelectTrigger className="w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">전체 대상 월</SelectItem>
              {months.map((ym) => (
                <SelectItem key={ym} value={ym}>
                  {formatYearMonth(ym)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <SummaryCard label="선택 청구서" value={`${selected.size.toLocaleString("ko-KR")}건`} />
        <SummaryCard label="지급처" value={`${payeeSummaries.length.toLocaleString("ko-KR")}건`} />
        <SummaryCard label="검증 오류" value={`${errorCount.toLocaleString("ko-KR")}건`} tone={errorCount ? "bad" : "ok"} />
        <SummaryCard label="지급 합계" value={`${formatKRW(payableTotal)}원`} />
      </div>

      <div className="mb-4 flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          검토 완료(지급대기) 청구서가 포함됩니다. 오류 {errorCount}건은 지급자료·전표에서 빠집니다.
          {warnCount > 0 && ` 경고 ${warnCount}건은 포함됩니다.`}
        </p>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button onClick={() => void downloadPaymentFile()} disabled={payeeSummaries.length === 0 || !!exporting}>
            <FileSpreadsheet className="size-4" />
            {exporting === "payment" ? "생성 중..." : "월별 지급자료 만들기"}
          </Button>
          <Button
            variant="outline"
            onClick={() => void downloadVoucherFile()}
            disabled={payeeSummaries.length === 0 || !!exporting}
          >
            <ScrollText className="size-4" />
            {exporting === "voucher" ? "생성 중..." : "전표 생성"}
          </Button>
        </div>
      </div>

      {isFetching && (
        <div className="rounded-2xl border bg-card p-12 text-center text-muted-foreground">불러오는 중...</div>
      )}
      {!isFetching && monthBillings.length === 0 && (
        <div className="rounded-2xl border bg-card p-12 text-center text-muted-foreground">
          지급대기 청구서가 없습니다. 청구서 검토에서 검토 완료하면 여기에 모입니다.
        </div>
      )}

      <div className="space-y-4">
        {groups.map((group) => {
          const groupSummaries = payeeSummaries.filter((row) => group.billingIds.includes(row.billingId));
          const groupTotal = groupSummaries.reduce((sum, row) => sum + row.amount, 0);
          return (
            <section key={group.manager} className="rounded-2xl border bg-card">
              <div className="flex items-center justify-between border-b px-4 py-3">
                <h2 className="text-sm font-semibold">
                  {group.team && <span className="mr-2 text-muted-foreground">{group.team}</span>}
                  {group.manager}
                  <span className="ml-2 font-normal text-muted-foreground">청구서 {group.billingIds.length}건</span>
                </h2>
                <span className="text-sm tabular-nums text-muted-foreground">지급 {formatKRW(groupTotal)}원</span>
              </div>
              {group.billingIds.map((billingId) => {
                const billing = monthBillings.find((row) => row.id === billingId);
                const billingLines = monthLines.filter((line) => line.billingId === billingId);
                const billingSummaries = payeeSummaries.filter((row) => row.billingId === billingId);
                if (!billing) return null;
                const billingPayable = billingSummaries.reduce((sum, row) => sum + row.amount, 0);
                return (
                  <div key={billingId} className="border-b last:border-b-0">
                    <div className="flex items-center gap-3 px-4 py-3">
                      <Checkbox
                        checked={selected.has(billingId)}
                        onCheckedChange={(checked) => toggle(billingId, checked === true)}
                        aria-label={`${group.manager} 청구서 선택`}
                      />
                      <div className="min-w-0 flex-1 text-sm">
                        <span className="font-medium">{formatYearMonth(billing.billing_month)}</span>
                        <span className="mx-2 text-muted-foreground">·</span>
                        <span>{billing.shipper?.name ?? "-"}</span>
                        <span className="mx-2 text-muted-foreground">·</span>
                        <span className="text-muted-foreground">{billing.team_name || "팀 없음"}</span>
                      </div>
                      <Badge variant="outline">지급처 {billingSummaries.length}곳</Badge>
                      <span className="w-28 text-right text-sm font-semibold tabular-nums">
                        {formatKRW(billingPayable)}원
                      </span>
                    </div>
                    {selected.has(billingId) && (
                      <>
                        <PayeeSummaryTable summaries={billingSummaries} />
                        <LineTable lines={billingLines} />
                      </>
                    )}
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function SummaryCard({ label, value, tone }: { label: string; value: string; tone?: "ok" | "bad" }) {
  return (
    <div className="rounded-2xl border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 text-lg font-semibold tabular-nums ${tone === "bad" ? "text-destructive" : ""}`}>
        {value}
      </div>
    </div>
  );
}

function PayeeSummaryTable({ summaries }: { summaries: PayeePaymentSummary[] }) {
  if (summaries.length === 0) {
    return <p className="px-4 pb-2 text-sm text-muted-foreground">지급 가능한 지급처가 없습니다</p>;
  }
  return (
    <div className="px-4 pb-2">
      <div className="mb-1 text-xs font-medium text-muted-foreground">청구서별 지급처</div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>지급처</TableHead>
            <TableHead>입금은행</TableHead>
            <TableHead>계좌</TableHead>
            <TableHead className="text-right">지급금액</TableHead>
            <TableHead className="text-right">마이너스 차감</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {summaries.map((row) => (
            <TableRow key={row.key}>
              <TableCell className="font-medium">{row.payeeName}</TableCell>
              <TableCell className="text-sm text-muted-foreground">{row.bankName || "-"}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {row.accountNumber || "-"}
                {row.accountHolder ? ` (${row.accountHolder})` : ""}
              </TableCell>
              <TableCell className="text-right tabular-nums font-semibold">{formatKRW(row.amount)}원</TableCell>
              <TableCell className="text-right tabular-nums text-sm text-muted-foreground">
                {row.creditAmount < 0 ? `${formatKRW(row.creditAmount)}원` : "-"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function LineTable({ lines }: { lines: PaymentLine[] }) {
  if (lines.length === 0) {
    return <p className="px-4 pb-3 text-sm text-muted-foreground">항목이 없습니다</p>;
  }
  return (
    <div className="px-4 pb-3">
      <div className="mb-1 text-xs font-medium text-muted-foreground">항목 상세</div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>공급자</TableHead>
            <TableHead>입금처</TableHead>
            <TableHead className="text-right">합계</TableHead>
            <TableHead>원본</TableHead>
            <TableHead>검증</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((line) => {
            const error = lineHasError(line);
            return (
              <TableRow key={line.itemId}>
                <TableCell className="font-medium">{line.supplierName}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{line.payeeLabel || "-"}</TableCell>
                <TableCell className="text-right tabular-nums">{formatKRW(line.amount)}</TableCell>
                <TableCell>
                  <InvoiceFileButton path={line.filePath} />
                </TableCell>
                <TableCell>
                  {line.issues.length === 0 ? (
                    <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                      <CheckCircle2 className="size-3.5" />
                      정상
                    </span>
                  ) : (
                    <ul className="space-y-1">
                      {line.issues.map((issue) => (
                        <li
                          key={issue.message}
                          className={`inline-flex items-center gap-1 text-xs ${error && issue.level === "error" ? "text-destructive" : "text-amber-700"}`}
                        >
                          <AlertTriangle className="size-3.5" />
                          {issue.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
