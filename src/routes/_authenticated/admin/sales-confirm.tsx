import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/app-shell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { SalesDatePicker } from "@/components/sales-date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatIssueDate, formatKRW, formatYearMonth, localToday, previousMonthYm } from "@/lib/domain";
import { listBillingMonthsFromPast } from "@/lib/billing-month-cutoffs";
import { getBillingMonthCutoffs } from "@/lib/billing-month-cutoffs.functions";
import { compareTeamName } from "@/lib/team-order";
import { isFutureMonthSalesDate } from "@/lib/sales-invoice";
import {
  applySalesConfirmStatus,
  fetchPlannedSalesLines,
  fetchSalesConfirmLines,
  isSalesConfirmResolved,
  isScheduledSalesDate,
  SALES_CONFIRM_STATUSES,
  unconfirmSalesInvoiceItems,
  type SalesConfirmStatus,
} from "@/lib/billing-queries";
import type { SalesSplit } from "@/lib/sales-splits";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/sales-confirm")({
  component: SalesConfirmPage,
});

function currentYearMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

type StatusFilter = "all" | "pending" | SalesConfirmStatus;

type MonthLine = {
  id: string;
  teamName: string;
  managerName: string;
  shipperName: string;
  issueDate: string;
  supplierName: string;
  purchaseTotal: number;
  salesDate: string;
  salesAmount: number;
  salesSplits?: SalesSplit[] | null;
  confirmable: boolean;
  requireSelect: boolean;
  confirmStatus: SalesConfirmStatus | null;
};

const STATUS_ACTIONS: { status: SalesConfirmStatus; label: string }[] = [
  { status: "completed", label: SALES_CONFIRM_STATUSES.completed },
  { status: "carried_over", label: SALES_CONFIRM_STATUSES.carried_over },
  { status: "not_applicable", label: SALES_CONFIRM_STATUSES.not_applicable },
];

const FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "pending", label: "미처리" },
  { value: "completed", label: SALES_CONFIRM_STATUSES.completed },
  { value: "carried_over", label: SALES_CONFIRM_STATUSES.carried_over },
  { value: "not_applicable", label: SALES_CONFIRM_STATUSES.not_applicable },
];

function hasRealSalesDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function formatSalesDate(value: string) {
  if (!value) return "-";
  if (isScheduledSalesDate(value) || value === "발행예정") return "발행예정";
  if (hasRealSalesDate(value)) return formatIssueDate(value);
  return value;
}

function sortMonthLines(a: MonthLine, b: MonthLine) {
  const aDone = a.confirmStatus ? 1 : 0;
  const bDone = b.confirmStatus ? 1 : 0;
  if (aDone !== bDone) return aDone - bDone;
  return (
    compareTeamName(a.teamName, b.teamName) ||
    a.managerName.localeCompare(b.managerName, "ko") ||
    a.shipperName.localeCompare(b.shipperName, "ko") ||
    a.issueDate.localeCompare(b.issueDate) ||
    a.supplierName.localeCompare(b.supplierName, "ko")
  );
}

function mergeRequiredIds(rows: MonthLine[], ids: string[]) {
  const selected = new Set(ids);
  const touchesPending = rows.some((row) => selected.has(row.id) && row.confirmable && !row.confirmStatus);
  if (!touchesPending) return [...new Set(ids)];
  const required = rows
    .filter((row) => row.confirmable && row.requireSelect && !row.confirmStatus)
    .map((row) => row.id);
  return [...new Set([...ids, ...required])];
}

function SalesConfirmPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: myProfile, isLoading: profileLoading } = useMyProfile();
  const isAdmin = isAdminProfile(myProfile);
  const callGetBillingMonthCutoffs = getBillingMonthCutoffs;
  const [month, setMonth] = useState(() => previousMonthYm(currentYearMonth()));
  const monthPickedRef = useRef(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pendingKey, setPendingKey] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<{
    ids: string[];
    status: SalesConfirmStatus | "pending";
  } | null>(null);
  const [confirmSalesDate, setConfirmSalesDate] = useState(localToday);

  useEffect(() => {
    if (!profileLoading && myProfile && !isAdmin) {
      toast.error("관리자만 접근할 수 있습니다");
      navigate({ to: "/dashboard" });
    }
  }, [profileLoading, myProfile, isAdmin, navigate]);

  const { data: confirmLines = [], isFetching: confirmFetching } = useQuery({
    queryKey: ["billings", "sales-confirm"],
    queryFn: fetchSalesConfirmLines,
    enabled: isAdmin,
  });
  const { data: plannedLines = [], isFetching: plannedFetching } = useQuery({
    queryKey: ["purchase_invoices", "planned-sales"],
    queryFn: fetchPlannedSalesLines,
    enabled: isAdmin,
  });

  const { data: billingMonthCutoffs = [] } = useQuery({
    queryKey: ["billing_month_cutoffs", "all"],
    queryFn: () => callGetBillingMonthCutoffs(),
    enabled: isAdmin,
  });

  const monthOptions = useMemo(() => {
    const months = [currentYearMonth()];
    for (const line of confirmLines) if (line.purchaseIssueDate) months.push(line.purchaseIssueDate);
    for (const line of plannedLines) if (line.issueDate) months.push(line.issueDate);
    return listBillingMonthsFromPast(months, billingMonthCutoffs, previousMonthYm(currentYearMonth()), currentYearMonth());
  }, [confirmLines, plannedLines, billingMonthCutoffs]);

  useEffect(() => {
    if (monthOptions.length === 0) return;
    const now = currentYearMonth();
    const oldestPast = monthOptions.find((value) => value < now) ?? monthOptions[0];
    if (!monthPickedRef.current) {
      setMonth(oldestPast);
      return;
    }
    if (!monthOptions.includes(month)) setMonth(oldestPast);
  }, [month, monthOptions]);

  const allRows = useMemo(() => {
    const billingPending = confirmLines
      .filter((line) => !isSalesConfirmResolved(line) && line.purchaseIssueDate.slice(0, 7) === month)
      .filter((line) => isScheduledSalesDate(line.salesDate) || !line.salesDate || (hasRealSalesDate(line.salesDate) && line.salesAmount > 0))
      .map((line) => {
        const salesDate = line.salesDate || "발행예정";
        return {
          id: line.id,
          teamName: line.teamName,
          managerName: line.managerName,
          shipperName: line.shipperName,
          issueDate: line.purchaseIssueDate,
          supplierName: line.supplierName,
          purchaseTotal: line.purchaseTotal,
          salesDate,
          salesAmount: line.salesAmount,
          salesSplits: line.salesSplits,
          confirmable: true,
          requireSelect: !hasRealSalesDate(salesDate),
          confirmStatus: null as SalesConfirmStatus | null,
        };
      });

    const billingProcessed = confirmLines
      .filter((line) => isSalesConfirmResolved(line) && line.purchaseIssueDate.slice(0, 7) === month)
      .map((line) => ({
        id: line.id,
        teamName: line.teamName,
        managerName: line.managerName,
        shipperName: line.shipperName,
        issueDate: line.purchaseIssueDate,
        supplierName: line.supplierName,
        purchaseTotal: line.purchaseTotal,
        salesDate: line.salesDate || "발행예정",
        salesAmount: line.salesAmount,
        salesSplits: line.salesSplits,
        confirmable: true,
        requireSelect: false,
        confirmStatus: line.confirmStatus,
      }));

    const unbilled = plannedLines
      .filter((line) => line.issueDate.slice(0, 7) === month)
      .map((line) => ({
        id: line.id,
        teamName: line.teamName,
        managerName: line.managerName,
        shipperName: line.shipperName,
        issueDate: line.issueDate,
        supplierName: line.supplierName,
        purchaseTotal: line.purchaseTotal,
        salesDate: line.note || "발행예정",
        salesAmount: line.salesAmount,
        confirmable: false,
        requireSelect: false,
        confirmStatus: null as SalesConfirmStatus | null,
      }));

    return [...billingPending, ...billingProcessed, ...unbilled].sort(sortMonthLines);
  }, [confirmLines, plannedLines, month]);

  const filterCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: allRows.length,
      pending: 0,
      completed: 0,
      carried_over: 0,
      not_applicable: 0,
    };
    for (const row of allRows) {
      if (!row.confirmStatus) counts.pending += 1;
      else counts[row.confirmStatus] += 1;
    }
    return counts;
  }, [allRows]);

  const filteredRows = useMemo(() => {
    if (statusFilter === "all") return allRows;
    if (statusFilter === "pending") return allRows.filter((row) => !row.confirmStatus);
    return allRows.filter((row) => row.confirmStatus === statusFilter);
  }, [allRows, statusFilter]);

  const selectionSyncKey = useMemo(
    () =>
      filteredRows
        .map((row) => `${row.id}:${row.confirmable ? 1 : 0}:${row.requireSelect ? 1 : 0}`)
        .join("|"),
    [filteredRows],
  );

  useEffect(() => {
    const required = filteredRows
      .filter((row) => row.confirmable && row.requireSelect && !row.confirmStatus)
      .map((row) => row.id);
    const confirmable = new Set(filteredRows.filter((row) => row.confirmable).map((row) => row.id));
    setSelectedIds((prev) => {
      const next = new Set<string>();
      for (const id of prev) {
        if (confirmable.has(id)) next.add(id);
      }
      for (const id of required) next.add(id);
      if (next.size === prev.size && [...next].every((id) => prev.has(id))) return prev;
      return next;
    });
  }, [month, statusFilter, selectionSyncKey, filteredRows]);

  const applyMut = useMutation({
    mutationFn: async ({
      ids,
      status,
      salesIssueDate,
    }: {
      ids: string[];
      status: SalesConfirmStatus | "pending";
      salesIssueDate?: string;
    }) => {
      if (status === "pending") await unconfirmSalesInvoiceItems(ids);
      else await applySalesConfirmStatus(ids, status, salesIssueDate);
      return { ids, status };
    },
    onMutate: ({ ids, status }) => {
      setPendingKey(`${status}:${ids.join(",")}`);
    },
    onSuccess: ({ ids, status }) => {
      qc.invalidateQueries({ queryKey: ["billings", "sales-confirm"] });
      setSelectedIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      if (status === "pending") {
        toast.success(`${ids.length}건을 미처리로 되돌렸습니다`);
        return;
      }
      toast.success(`${ids.length}건을 ${SALES_CONFIRM_STATUSES[status]} 처리했습니다`, {
        description: "처리 상태 필터에서 결과를 볼 수 있습니다. 잘못 눌렀다면 취소를 누르세요.",
        action: {
          label: "취소",
          onClick: () => {
            void unconfirmSalesInvoiceItems(ids)
              .then(() => {
                toast.success("처리를 취소했습니다");
                qc.invalidateQueries({ queryKey: ["billings", "sales-confirm"] });
              })
              .catch((e: Error) => toast.error("취소 실패", { description: e.message }));
          },
        },
      });
    },
    onError: (e: Error) => toast.error("반영 실패", { description: e.message }),
    onSettled: () => {
      setPendingKey("");
      setConfirmTarget(null);
    },
  });

  function requestApply(ids: string[], status: SalesConfirmStatus | "pending") {
    const merged = status === "pending" ? [...new Set(ids)] : mergeRequiredIds(filteredRows, ids);
    if (merged.length === 0) {
      toast.error("처리할 항목을 선택하세요");
      return;
    }
    setConfirmSalesDate(localToday());
    setConfirmTarget({ ids: merged, status });
  }

  const confirmNeedsSalesDate =
    confirmTarget?.status === "completed" &&
    confirmTarget.ids.some((id) => {
      const row = allRows.find((line) => line.id === id);
      return row ? isScheduledSalesDate(row.salesDate) || !hasRealSalesDate(row.salesDate) : false;
    });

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
        title="청구 확인"
        description="처리 상태로 필터링하고, 여러 건을 선택한 뒤 청구 완료·청구이월·청구대상아님으로 반영합니다. 이미 처리한 건도 상태 변경·미처리 되돌리기가 가능합니다. 발행예정 미처리 건은 처리 시 항상 선택됩니다."
        action={
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground whitespace-nowrap">기준월(매입계산서 기준)</Label>
              <Select
                value={month}
                onValueChange={(value) => {
                  monthPickedRef.current = true;
                  setMonth(value);
                }}
              >
                <SelectTrigger className="w-[160px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {monthOptions.map((value) => (
                    <SelectItem key={value} value={value}>
                      {formatYearMonth(value)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground whitespace-nowrap">처리 상태</Label>
              <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as StatusFilter)}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FILTER_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label} ({filterCounts[option.value]})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {FILTER_OPTIONS.map((option) => (
          <Button
            key={option.value}
            size="sm"
            variant={statusFilter === option.value ? "default" : "outline"}
            onClick={() => setStatusFilter(option.value)}
          >
            {option.label} ({filterCounts[option.value]})
          </Button>
        ))}
      </div>

      <MonthTableSection
        rows={filteredRows}
        loading={confirmFetching || plannedFetching}
        emptyText={`${formatYearMonth(month)} · ${FILTER_OPTIONS.find((option) => option.value === statusFilter)?.label ?? "선택"} 건이 없습니다.`}
        selectedIds={selectedIds}
        pendingKey={pendingKey}
        onSelectedChange={setSelectedIds}
        onApply={requestApply}
      />

      <AlertDialog open={!!confirmTarget} onOpenChange={(open) => !open && setConfirmTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmTarget?.status === "pending"
                ? "미처리로 되돌릴까요?"
                : confirmTarget
                  ? `${SALES_CONFIRM_STATUSES[confirmTarget.status]} 처리할까요?`
                  : "반영할까요?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmTarget?.status === "pending"
                ? `${confirmTarget.ids.length}건을 미처리 상태로 되돌립니다.`
                : `${confirmTarget?.ids.length ?? 0}건을 처리합니다. 미처리 중 매출계산서 일자가 없거나 발행예정인 건은 반드시 함께 포함됩니다.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {confirmNeedsSalesDate && (
            <div className="space-y-1.5">
              <Label htmlFor="confirm-sales-date">청구일자</Label>
              <SalesDatePicker
                value={confirmSalesDate}
                onChange={setConfirmSalesDate}
                onCommit={setConfirmSalesDate}
                inputClassName="h-10"
                buttonClassName="h-10 w-10"
              />
              {isFutureMonthSalesDate(confirmSalesDate) ? (
                <p className="text-xs text-destructive">당월 이후 달은 청구일자로 넣을 수 없습니다. 발행예정으로 두세요.</p>
              ) : (
                <p className="text-xs text-muted-foreground">발행예정이던 항목에 이 날짜가 청구일자로 저장됩니다.</p>
              )}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>돌아가기</AlertDialogCancel>
            <AlertDialogAction
              disabled={
                applyMut.isPending ||
                (confirmNeedsSalesDate &&
                  (!/^\d{4}-\d{2}-\d{2}$/.test(confirmSalesDate) || isFutureMonthSalesDate(confirmSalesDate)))
              }
              onClick={() => {
                if (!confirmTarget) return;
                applyMut.mutate({
                  ...confirmTarget,
                  salesIssueDate: confirmNeedsSalesDate ? confirmSalesDate : undefined,
                });
              }}
            >
              {applyMut.isPending ? "처리 중..." : confirmTarget?.status === "pending" ? "미처리로" : "반영"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function MonthTableSection({
  rows,
  loading,
  emptyText,
  selectedIds,
  pendingKey,
  onSelectedChange,
  onApply,
}: {
  rows: MonthLine[];
  loading: boolean;
  emptyText: string;
  selectedIds: Set<string>;
  pendingKey: string;
  onSelectedChange: (next: Set<string>) => void;
  onApply: (ids: string[], status: SalesConfirmStatus | "pending") => void;
}) {
  const confirmableIds = rows.filter((row) => row.confirmable).map((row) => row.id);
  const requiredIds = rows.filter((row) => row.confirmable && row.requireSelect && !row.confirmStatus).map((row) => row.id);
  const selectedConfirmable = confirmableIds.filter((id) => selectedIds.has(id));
  const selectedProcessed = rows
    .filter((row) => row.confirmable && row.confirmStatus && selectedIds.has(row.id))
    .map((row) => row.id);
  const allSelected = confirmableIds.length > 0 && confirmableIds.every((id) => selectedIds.has(id));
  const purchaseTotal = rows.reduce((sum, row) => sum + row.purchaseTotal, 0);
  const salesTotal = rows.reduce((sum, row) => sum + row.salesAmount, 0);
  const busy = pendingKey !== "";

  function toggleAll(checked: boolean) {
    if (checked) onSelectedChange(new Set(confirmableIds));
    else onSelectedChange(new Set(requiredIds));
  }

  function toggleOne(id: string, checked: boolean, locked: boolean) {
    if (locked && !checked) return;
    const next = new Set(selectedIds);
    if (checked) next.add(id);
    else next.delete(id);
    for (const requiredId of requiredIds) next.add(requiredId);
    onSelectedChange(next);
  }

  if (loading && rows.length === 0) {
    return <Empty>불러오는 중...</Empty>;
  }
  if (rows.length === 0) {
    return <Empty>{emptyText}</Empty>;
  }

  return (
    <section className="rounded-2xl border bg-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <p className="text-sm tabular-nums text-muted-foreground">
          {rows.length.toLocaleString("ko-KR")}건 · 선택 {selectedConfirmable.length.toLocaleString("ko-KR")}건 · 매입{" "}
          {formatKRW(purchaseTotal)} · 청구 {formatKRW(salesTotal)}
          {requiredIds.length > 0 ? ` · 발행예정 ${requiredIds.length}건 필수선택` : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          {STATUS_ACTIONS.map(({ status, label }) => (
            <Button
              key={status}
              size="sm"
              variant={status === "completed" ? "default" : "outline"}
              disabled={busy || selectedConfirmable.length === 0}
              onClick={() => onApply(selectedConfirmable, status)}
            >
              {label}
              {selectedConfirmable.length > 0 ? ` (${selectedConfirmable.length})` : ""}
            </Button>
          ))}
          {selectedProcessed.length > 0 && (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => onApply(selectedProcessed, "pending")}
            >
              미처리로 ({selectedProcessed.length})
            </Button>
          )}
        </div>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-12">
              <Checkbox
                checked={allSelected}
                disabled={confirmableIds.length === 0 || busy}
                onCheckedChange={(value) => toggleAll(value === true)}
                aria-label="전체 선택"
              />
            </TableHead>
            <TableHead>팀</TableHead>
            <TableHead>담당자</TableHead>
            <TableHead>실화주</TableHead>
            <TableHead>작성일</TableHead>
            <TableHead>공급자</TableHead>
            <TableHead className="text-right">매입 합계</TableHead>
            <TableHead>매출계산서 일자</TableHead>
            <TableHead className="text-right">청구금액</TableHead>
            <TableHead className="min-w-[280px]">처리</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const locked = row.confirmable && row.requireSelect && !row.confirmStatus;
            const checked = selectedIds.has(row.id) || locked;
            return (
              <TableRow key={row.id} data-state={checked ? "selected" : undefined}>
                <TableCell>
                  <Checkbox
                    checked={checked}
                    disabled={!row.confirmable || busy || locked}
                    onCheckedChange={(value) => toggleOne(row.id, value === true, locked)}
                    aria-label={locked ? "발행예정 필수 선택" : "선택"}
                  />
                </TableCell>
                <TableCell>{row.teamName || "팀 미등록"}</TableCell>
                <TableCell>{row.managerName || "담당자 미지정"}</TableCell>
                <TableCell className="font-medium">{row.shipperName || "-"}</TableCell>
                <TableCell className="tabular-nums">{row.issueDate ? formatIssueDate(row.issueDate) : "-"}</TableCell>
                <TableCell>{row.supplierName}</TableCell>
                <TableCell className="text-right tabular-nums">{formatKRW(row.purchaseTotal)}</TableCell>
                {row.salesSplits?.length ? (
                  <>
                    <TableCell className="tabular-nums">
                      {row.salesSplits.map((split, i) => (
                        <div key={i}>{formatSalesDate(split.issue_date)}</div>
                      ))}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-medium">
                      {row.salesSplits.map((split, i) => (
                        <div key={i}>{split.amount != null ? formatKRW(split.amount) : "-"}</div>
                      ))}
                    </TableCell>
                  </>
                ) : (
                  <>
                    <TableCell className="tabular-nums">{formatSalesDate(row.salesDate)}</TableCell>
                    <TableCell className="text-right tabular-nums font-medium">{formatKRW(row.salesAmount)}</TableCell>
                  </>
                )}
                <TableCell>
                  {row.confirmable ? (
                    <div className="flex flex-wrap items-center gap-1">
                      {row.confirmStatus && (
                        <Badge variant={row.confirmStatus === "completed" ? "default" : "secondary"}>
                          {SALES_CONFIRM_STATUSES[row.confirmStatus]}
                        </Badge>
                      )}
                      {STATUS_ACTIONS.filter(({ status }) => status !== row.confirmStatus).map(({ status, label }) => (
                        <Button
                          key={status}
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => onApply([row.id], status)}
                        >
                          {label}
                        </Button>
                      ))}
                      {row.confirmStatus && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => onApply([row.id], "pending")}
                        >
                          미처리로
                        </Button>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">청구서 없음</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </section>
  );
}

function Empty({ children }: { children: string }) {
  return <div className="rounded-2xl border bg-card p-12 text-center text-sm text-muted-foreground">{children}</div>;
}
