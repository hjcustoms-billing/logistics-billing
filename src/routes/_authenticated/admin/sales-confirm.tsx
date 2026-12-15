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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SalesClaimKindBadges } from "@/components/sales-claim-kind-badges";
import { SalesDatePicker } from "@/components/sales-date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/sales-confirm")({
  component: SalesConfirmPage,
});

function currentYearMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

type StatusFilter = "all" | "pending" | SalesConfirmStatus;
type GroupStatus = SalesConfirmStatus | "mixed" | null;

type MonthLine = {
  id: string;
  teamName: string;
  managerName: string;
  shipperName: string;
  issueDate: string;
  supplierName: string;
  purchaseSupply: number;
  salesDate: string;
  salesAmount: number;
  salesSplits?: SalesSplit[] | null;
  salesPartial?: boolean;
  confirmable: boolean;
  requireSelect: boolean;
  confirmStatus: SalesConfirmStatus | null;
  statusDerived?: boolean;
  fromPriorMonth?: boolean;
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

function isScheduledClaimDate(value: string) {
  return !value || isScheduledSalesDate(value) || value === "발행예정" || value === "청구 예정";
}

/** 기준월보다 뒤 달의 실제 청구일은 아직 확인할 달이 아니므로 청구 예정으로 본다 */
function isLaterMonthClaim(
  line: { salesDate: string; salesSplits?: SalesSplit[] | null },
  month: string,
) {
  const dates = line.salesSplits?.length ? line.salesSplits.map((split) => split.issue_date) : [line.salesDate];
  const real = dates.filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value));
  if (real.length === 0) return false;
  return real.every((value) => value.slice(0, 7) > month);
}

function formatSalesDate(value: string) {
  if (!value) return "-";
  if (value === "청구 예정") return "청구 예정";
  if (isScheduledSalesDate(value) || value === "발행예정") return "발행예정";
  if (hasRealSalesDate(value)) return formatIssueDate(value);
  return value;
}

type LineShare = { salesAmount: number; purchaseShare: number };

type ShipperClaimGroup = {
  key: string;
  shipperName: string;
  salesDate: string;
  salesDates: string[];
  dateAmounts: Record<string, number>;
  salesAmount: number;
  /** 이 묶음에 해당하는 매입 공급가액. 발행예정·청구 예정만 있으면 0 */
  billedPurchase: number;
  teamNames: string[];
  managerNames: string[];
  fromPriorMonth: boolean;
  splitClaim: boolean;
  partialClaim: boolean;
  lines: MonthLine[];
  lineShares: Record<string, LineShare>;
  confirmableIds: string[];
  requiredIds: string[];
  confirmStatus: GroupStatus;
};

function realSalesMonths(line: { salesDate: string; salesSplits?: SalesSplit[] | null }) {
  const dates = line.salesSplits?.length ? line.salesSplits.map((split) => split.issue_date) : [line.salesDate];
  return dates.filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)).map((value) => value.slice(0, 7));
}

function belongsToMonth(
  line: { purchaseIssueDate: string; salesDate: string; salesSplits?: SalesSplit[] | null },
  month: string,
) {
  if (line.purchaseIssueDate.slice(0, 7) === month) return true;
  return realSalesMonths(line).includes(month);
}

function isPriorUnbilledBilledInMonth(
  line: { purchaseIssueDate: string; salesDate: string; salesSplits?: SalesSplit[] | null },
  month: string,
) {
  const purchaseMonth = line.purchaseIssueDate.slice(0, 7);
  return !!purchaseMonth && purchaseMonth < month && realSalesMonths(line).includes(month);
}

function salesDateKey(value: string) {
  if (value === "청구 예정") return "청구 예정";
  if (!value || isScheduledSalesDate(value) || value === "발행예정") return "발행예정";
  return value;
}

function isBilledSalesDate(value: string) {
  return hasRealSalesDate(value);
}

function uniquePush(list: string[], value: string) {
  const text = value.trim();
  if (!text || list.includes(text)) return;
  list.push(text);
}

function groupHasBilledDate(group: Pick<ShipperClaimGroup, "salesDate" | "salesDates">) {
  const dates = group.salesDates?.length ? group.salesDates : [group.salesDate];
  return dates.some((value) => isBilledSalesDate(value));
}

/** 같은 청구건에 매입마다 같은 매출금액이 들어 있으면 한 번만 센다 */
function onceClaimAmount(values: number[]) {
  const unique = [...new Set(values.map((value) => Number(value) || 0).filter((value) => value > 0))];
  return unique.reduce((sum, value) => sum + value, 0);
}

function isSharedClaim(group: ShipperClaimGroup) {
  const amounts = group.lines.map((line) => Number(group.lineShares[line.id]?.salesAmount || 0)).filter((n) => n > 0);
  return !group.splitClaim && amounts.length >= 2 && new Set(amounts).size === 1;
}

function uniqueBilledPurchase(groups: ShipperClaimGroup[]) {
  const seen = new Set<string>();
  let sum = 0;
  for (const group of groups) {
    if (!groupHasBilledDate(group)) continue;
    for (const line of group.lines) {
      if (seen.has(line.id)) continue;
      seen.add(line.id);
      sum += Number(line.purchaseSupply || 0);
    }
  }
  return sum;
}

function splitBundleKey(row: MonthLine): string | null {
  const splits = row.salesSplits;
  if (!splits || splits.length < 2) return null;
  const fingerprint = [...splits]
    .map((split) => {
      const date =
        row.statusDerived && isScheduledClaimDate(split.issue_date) ? "청구 예정" : salesDateKey(split.issue_date);
      return `${date}\t${Number(split.amount || 0)}`;
    })
    .sort()
    .join("|");
  return `${row.shipperName || "-"}\0split:${fingerprint}`;
}

function groupConfirmStatus(lines: MonthLine[]): GroupStatus {
  const statuses = lines.filter((line) => line.confirmable).map((line) => line.confirmStatus);
  if (statuses.length === 0) return null;
  const first = statuses[0];
  return statuses.every((status) => status === first) ? first : "mixed";
}

function buildShipperClaimGroups(rows: MonthLine[]): ShipperClaimGroup[] {
  const parts: { row: MonthLine; salesDate: string; salesAmount: number; bundleKey: string | null }[] = [];
  for (const row of rows) {
    const splits = row.salesSplits?.length ? row.salesSplits : null;
    const bundleKey = splitBundleKey(row);
    if (splits) {
      splits.forEach((split) => {
        const splitDate =
          row.statusDerived && isScheduledClaimDate(split.issue_date) ? "청구 예정" : salesDateKey(split.issue_date);
        parts.push({ row, salesDate: splitDate, salesAmount: Number(split.amount || 0), bundleKey });
      });
    } else {
      parts.push({
        row,
        salesDate: salesDateKey(row.salesDate),
        salesAmount: row.salesAmount,
        bundleKey: null,
      });
    }
  }

  const groups = new Map<string, ShipperClaimGroup>();
  for (const part of parts) {
    const shipperName = part.row.shipperName || "-";
    const key = part.bundleKey ?? `${shipperName}\0${part.salesDate}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        shipperName,
        salesDate: part.salesDate,
        salesDates: [],
        dateAmounts: {},
        salesAmount: 0,
        billedPurchase: 0,
        teamNames: [],
        managerNames: [],
        fromPriorMonth: false,
        splitClaim: false,
        partialClaim: false,
        lines: [],
        lineShares: {},
        confirmableIds: [],
        requiredIds: [],
        confirmStatus: null,
      };
      groups.set(key, group);
    }
    uniquePush(group.salesDates, part.salesDate);
    if (part.bundleKey) {
      if (group.dateAmounts[part.salesDate] == null) {
        group.dateAmounts[part.salesDate] = part.salesAmount;
        group.salesAmount += part.salesAmount;
      }
    } else {
      group.dateAmounts[part.salesDate] = (group.dateAmounts[part.salesDate] || 0) + part.salesAmount;
      group.salesAmount += part.salesAmount;
    }
    uniquePush(group.teamNames, part.row.teamName);
    uniquePush(group.managerNames, part.row.managerName);
    if (part.row.fromPriorMonth) group.fromPriorMonth = true;
    if ((part.row.salesSplits?.length ?? 0) >= 2) group.splitClaim = true;
    if (part.row.salesPartial) group.partialClaim = true;
    const share = group.lineShares[part.row.id];
    if (share) {
      share.salesAmount += part.salesAmount;
    } else {
      group.lineShares[part.row.id] = {
        salesAmount: part.salesAmount,
        purchaseShare: part.row.purchaseSupply,
      };
    }
    if (!group.lines.some((line) => line.id === part.row.id)) {
      group.lines.push(part.row);
    }
    if (part.row.confirmable) uniquePush(group.confirmableIds, part.row.id);
    if (part.row.confirmable && part.row.requireSelect && !part.row.confirmStatus) {
      uniquePush(group.requiredIds, part.row.id);
    }
  }

  return [...groups.values()]
    .map((group) => {
      const lines = [...group.lines].sort(sortMonthLines);
      const salesDates = [...group.salesDates].sort((a, b) => a.localeCompare(b, "ko"));
      const fromLines = onceClaimAmount(lines.map((line) => Number(group.lineShares[line.id]?.salesAmount || 0)));
      const fromDates = salesDates.reduce((sum, date) => sum + Number(group.dateAmounts[date] || 0), 0);
      const salesAmount = group.splitClaim ? fromDates : fromLines;
      const dateAmounts = group.splitClaim
        ? group.dateAmounts
        : Object.fromEntries(salesDates.map((date) => [date, fromLines]));
      return {
        ...group,
        salesDate: salesDates[0] ?? group.salesDate,
        salesDates,
        dateAmounts,
        salesAmount,
        billedPurchase: salesDates.some((value) => isBilledSalesDate(value))
          ? lines.reduce((sum, line) => sum + Number(line.purchaseSupply || 0), 0)
          : 0,
        confirmStatus: groupConfirmStatus(lines),
        lines,
      };
    })
    .sort(
      (a, b) =>
        a.shipperName.localeCompare(b.shipperName, "ko") || a.salesDate.localeCompare(b.salesDate, "ko"),
    );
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
  const [search, setSearch] = useState("");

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
    for (const line of confirmLines) {
      if (line.purchaseIssueDate) months.push(line.purchaseIssueDate);
      months.push(...realSalesMonths(line));
    }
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
    const thisMonth = month === currentYearMonth();
    const billingPending = confirmLines
      .filter((line) => !isSalesConfirmResolved(line) && belongsToMonth(line, month))
      .filter((line) => isScheduledSalesDate(line.salesDate) || !line.salesDate || hasRealSalesDate(line.salesDate))
      .map((line) => {
        const scheduled = isScheduledClaimDate(line.salesDate);
        const asPlanned = thisMonth && scheduled && line.purchaseIssueDate.slice(0, 7) === month;
        const laterMonthClaim = isLaterMonthClaim(line, month);
        const asScheduled = asPlanned || laterMonthClaim;
        const salesDate = asPlanned ? "청구 예정" : line.salesDate || "발행예정";
        return {
          id: line.id,
          teamName: line.teamName,
          managerName: line.managerName,
          shipperName: line.shipperName,
          issueDate: line.purchaseIssueDate,
          supplierName: line.supplierName,
          purchaseSupply: line.purchaseSupply,
          salesDate,
          salesAmount: line.salesAmount,
          salesSplits: line.salesSplits,
          salesPartial: line.salesPartial,
          confirmable: true,
          requireSelect: scheduled && !asScheduled,
          confirmStatus: asScheduled ? ("carried_over" as SalesConfirmStatus) : null,
          statusDerived: asScheduled,
          fromPriorMonth: isPriorUnbilledBilledInMonth(line, month),
        };
      });

    const billingProcessed = confirmLines
      .filter((line) => isSalesConfirmResolved(line) && belongsToMonth(line, month))
      .map((line) => ({
        id: line.id,
        teamName: line.teamName,
        managerName: line.managerName,
        shipperName: line.shipperName,
        issueDate: line.purchaseIssueDate,
        supplierName: line.supplierName,
        purchaseSupply: line.purchaseSupply,
        salesDate: line.salesDate || "발행예정",
        salesAmount: line.salesAmount,
        salesSplits: line.salesSplits,
        salesPartial: line.salesPartial,
        confirmable: true,
        requireSelect: false,
        confirmStatus: line.confirmStatus,
        fromPriorMonth: isPriorUnbilledBilledInMonth(line, month),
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
        purchaseSupply: line.purchaseSupply,
        salesDate: line.note || "발행예정",
        salesAmount: line.salesAmount,
        salesSplits: null,
        salesPartial: false,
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
    const byStatus =
      statusFilter === "all"
        ? allRows
        : statusFilter === "pending"
          ? allRows.filter((row) => !row.confirmStatus)
          : allRows.filter((row) => row.confirmStatus === statusFilter);
    const q = search.trim().toLowerCase();
    if (!q) return byStatus;
    return byStatus.filter((row) =>
      [
        row.shipperName,
        row.teamName,
        row.managerName,
        row.supplierName,
        formatSalesDate(row.salesDate),
        ...(row.salesSplits ?? []).map((split) => formatSalesDate(split.issue_date)),
        (row.salesSplits?.length ?? 0) >= 2 ? "다건 청구" : "",
        row.salesPartial ? "일부 청구" : "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [allRows, statusFilter, search]);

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
      return row ? isScheduledClaimDate(row.salesDate) : false;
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
        description="화주별로 매출 청구일자·청구금액·공급가액을 맞춰 봅니다. 매출 발행금액은 매입과 비교하지 않습니다. 나머지 매출이 남아 있으면 일부 청구, 매출이 여러 장이면 다건 청구로 표시됩니다."
        action={
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground whitespace-nowrap">기준월(매입·매출 청구)</Label>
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
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground whitespace-nowrap">검색</Label>
              <div className="relative w-[240px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="화주·담당자·공급자 검색"
                  className="pl-9"
                  aria-label="청구 확인 검색"
                />
              </div>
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

function statusLabel(status: GroupStatus) {
  if (status === "mixed") return "상태 다름";
  if (!status) return null;
  return SALES_CONFIRM_STATUSES[status];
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
  const groups = useMemo(() => buildShipperClaimGroups(rows), [rows]);
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set());
  const confirmableIds = rows.filter((row) => row.confirmable).map((row) => row.id);
  const requiredIds = rows.filter((row) => row.confirmable && row.requireSelect && !row.confirmStatus).map((row) => row.id);
  const selectedConfirmable = confirmableIds.filter((id) => selectedIds.has(id));
  const selectedProcessed = rows
    .filter((row) => row.confirmable && row.confirmStatus && !row.statusDerived && selectedIds.has(row.id))
    .map((row) => row.id);
  const allSelected = confirmableIds.length > 0 && confirmableIds.every((id) => selectedIds.has(id));
  const billedPurchaseTotal = uniqueBilledPurchase(groups);
  const salesTotal = groups.reduce((sum, group) => sum + group.salesAmount, 0);
  const busy = pendingKey !== "";

  function toggleAll(checked: boolean) {
    if (checked) onSelectedChange(new Set(confirmableIds));
    else onSelectedChange(new Set(requiredIds));
  }

  function toggleIds(ids: string[], checked: boolean, lockedIds: string[]) {
    if (!checked && ids.every((id) => lockedIds.includes(id))) return;
    const next = new Set(selectedIds);
    for (const id of ids) {
      if (checked) next.add(id);
      else if (!lockedIds.includes(id)) next.delete(id);
    }
    for (const requiredId of requiredIds) next.add(requiredId);
    onSelectedChange(next);
  }

  function toggleOpen(key: string) {
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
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
          화주 청구 {groups.length.toLocaleString("ko-KR")}건 · 매입 {rows.length.toLocaleString("ko-KR")}건 · 선택{" "}
          {selectedConfirmable.length.toLocaleString("ko-KR")}건 · 청구 {formatKRW(salesTotal)} · 공급가액{" "}
          {formatKRW(billedPurchaseTotal)}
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
            <TableHead className="w-10" />
            <TableHead className="w-12">
              <Checkbox
                checked={allSelected}
                disabled={confirmableIds.length === 0 || busy}
                onCheckedChange={(value) => toggleAll(value === true)}
                aria-label="전체 선택"
              />
            </TableHead>
            <TableHead>화주</TableHead>
            <TableHead>매출 청구일자</TableHead>
            <TableHead className="text-right">청구금액</TableHead>
            <TableHead className="text-right">공급가액</TableHead>
            <TableHead>팀 / 담당자</TableHead>
            <TableHead className="min-w-[280px]">처리</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((group) => {
            const open = openKeys.has(group.key);
            const lockedIds = group.requiredIds;
            const groupChecked =
              group.confirmableIds.length > 0 && group.confirmableIds.every((id) => selectedIds.has(id) || lockedIds.includes(id));
            const groupLabel = statusLabel(group.confirmStatus);
            const canRevert = group.lines.some((line) => line.confirmable && line.confirmStatus && !line.statusDerived);
            const sharedClaim = isSharedClaim(group);
            return (
              <Fragment key={group.key}>
                <TableRow className="bg-muted/30" data-state={groupChecked ? "selected" : undefined}>
                  <TableCell>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      onClick={() => toggleOpen(group.key)}
                      aria-label={open ? "매입 내역 접기" : "매입 내역 펼치기"}
                    >
                      {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                    </Button>
                  </TableCell>
                  <TableCell>
                    <Checkbox
                      checked={groupChecked}
                      disabled={group.confirmableIds.length === 0 || busy}
                      onCheckedChange={(value) => toggleIds(group.confirmableIds, value === true, lockedIds)}
                      aria-label={`${group.shipperName} 선택`}
                    />
                  </TableCell>
                  <TableCell className="font-medium">
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {group.shipperName}
                      {group.fromPriorMonth ? <Badge variant="outline">전월 미청구</Badge> : null}
                      <SalesClaimKindBadges splitCount={group.splitClaim ? 2 : 1} partial={group.partialClaim} />
                    </span>
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {group.salesDates.length > 1 ? (
                      <div className="flex flex-col gap-0.5">
                        {group.salesDates.map((date) => (
                          <div key={date}>{formatSalesDate(date)}</div>
                        ))}
                      </div>
                    ) : (
                      formatSalesDate(group.salesDate)
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-semibold">
                    {group.salesDates.length > 1 ? (
                      <div className="flex flex-col gap-0.5">
                        {group.salesDates.map((date) => (
                          <div key={date}>{formatKRW(group.dateAmounts[date] || 0)}</div>
                        ))}
                      </div>
                    ) : (
                      formatKRW(group.salesAmount)
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-semibold">
                    {groupHasBilledDate(group) ? formatKRW(group.billedPurchase) : "-"}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {[group.teamNames.join(", ") || "팀 미등록", group.managerNames.join(", ") || "담당자 미지정"].join(" · ")}
                    <span className="ml-1">· 매입 {group.lines.length}건</span>
                  </TableCell>
                  <TableCell>
                    {group.confirmableIds.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1">
                        {groupLabel && (
                          <Badge variant={group.confirmStatus === "completed" ? "default" : "secondary"}>{groupLabel}</Badge>
                        )}
                        {STATUS_ACTIONS.filter(({ status }) => status !== group.confirmStatus).map(({ status, label }) => (
                          <Button
                            key={status}
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => onApply(group.confirmableIds, status)}
                          >
                            {label}
                          </Button>
                        ))}
                        {canRevert && group.confirmStatus && group.confirmStatus !== "mixed" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => onApply(group.confirmableIds, "pending")}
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
                {open
                  ? group.lines.map((row) => {
                      const locked = row.confirmable && row.requireSelect && !row.confirmStatus;
                      const checked = selectedIds.has(row.id) || locked;
                      const share = group.lineShares[row.id];
                      const billed = groupHasBilledDate(group);
                      return (
                        <TableRow key={`${group.key}-${row.id}`} className="bg-background" data-state={checked ? "selected" : undefined}>
                          <TableCell />
                          <TableCell>
                            <Checkbox
                              checked={checked}
                              disabled={!row.confirmable || busy || locked}
                              onCheckedChange={(value) => toggleIds([row.id], value === true, locked ? [row.id] : [])}
                              aria-label={locked ? "발행예정 필수 선택" : "선택"}
                            />
                          </TableCell>
                          <TableCell colSpan={2} className="text-sm text-muted-foreground">
                            {row.supplierName}
                            <span className="ml-2 tabular-nums">
                              {row.issueDate ? formatIssueDate(row.issueDate) : "-"}
                            </span>
                            {row.fromPriorMonth ? (
                              <Badge variant="outline" className="ml-2">
                                전월 미청구
                              </Badge>
                            ) : null}
                            <SalesClaimKindBadges
                              className="ml-2"
                              splitCount={row.salesSplits?.length ?? 1}
                              partial={row.salesPartial}
                            />
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-sm">
                            {share && !sharedClaim ? formatKRW(share.salesAmount) : "-"}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-sm">
                            {billed && share ? formatKRW(share.purchaseShare) : "-"}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {[row.teamName || "팀 미등록", row.managerName || "담당자 미지정"].join(" · ")}
                          </TableCell>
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
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">청구서 없음</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  : null}
              </Fragment>
            );
          })}
        </TableBody>
        <TableFooter className="sticky bottom-0">
          <TableRow>
            <TableCell colSpan={4} className="text-sm">
              합계 · 화주 청구 {groups.length.toLocaleString("ko-KR")}건 · 매입 {rows.length.toLocaleString("ko-KR")}건
            </TableCell>
            <TableCell className="text-right tabular-nums font-semibold">{formatKRW(salesTotal)}</TableCell>
            <TableCell className="text-right tabular-nums font-semibold">{formatKRW(billedPurchaseTotal)}</TableCell>
            <TableCell colSpan={2} />
          </TableRow>
        </TableFooter>
      </Table>
    </section>
  );
}

function Empty({ children }: { children: string }) {
  return <div className="rounded-2xl border bg-card p-12 text-center text-sm text-muted-foreground">{children}</div>;
}
