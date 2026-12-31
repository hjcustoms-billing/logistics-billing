import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BillingDetailDialog } from "@/components/billing-detail-dialog";
import { BillingInvoiceFilesDownloadButton } from "@/components/billing-invoice-files-download-button";
import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { BILLING_STATUSES, formatKRW, formatYearMonth, labelOf, previousMonthYm } from "@/lib/domain";
import { listBillingMonthsFromPast } from "@/lib/billing-month-cutoffs";
import { getBillingMonthCutoffs } from "@/lib/billing-month-cutoffs.functions";
import {
  exportErpAccountingExcel,
  exportPaymentTransferExcel,
  fetchBillingDetail,
  fetchBillingPurchaseIssueMonths,
  fetchBillingsList,
  fetchPaymentTransferRows,
  promoteDueBillingsToPaid,
  teamNameFromBilling,
  updateBillingStatus,
  type BillingListRow,
} from "@/lib/billing-queries";
import { paymentTransferSummary } from "@/lib/payment-transfer-excel";
import { downloadInvoiceZipSources, downloadReviewCompleteZip, fetchInvoiceZipSourcesForBillings } from "@/lib/invoice-files";
import {
  isReviewCompleteAutoDownloadEnabled,
  setReviewCompleteAutoDownloadEnabled,
} from "@/lib/review-complete-setting";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import { compareTeamName } from "@/lib/team-order";
import { cn } from "@/lib/utils";
import { ArrowDown, ArrowUp, ArrowUpDown, CheckCircle2, FileSpreadsheet, Paperclip, Search, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/billings")({
  component: AdminBillingsPage,
});

type StatusFilter = "all" | "rejected" | "review" | "pending_payment" | "paid";
type SortKey = "team" | "manager" | "shipper" | "submitted" | "status";
type SortDir = "asc" | "desc";

const TAB_DESCRIPTIONS: Record<StatusFilter, string> = {
  all: "반려와 검토중 청구서를 한 목록에서 확인하고 검색합니다",
  rejected: "반려된 청구서와 담당자에게 전달한 수정 의견입니다",
  review: "담당자가 제출한 청구서입니다. 검토 완료하면 지급대기로 넘어갑니다",
  pending_payment: "관리자가 검토 완료를 누른 청구서입니다. 지급 취합에 모이고, 매입 익월 말일(휴일이면 전날)에 지급완료가 됩니다",
  paid: "매입 익월 말일(휴일이면 전날)이 지난 청구서입니다",
};

function statusFilterLabel(filter: StatusFilter) {
  if (filter === "all") return "전체";
  return labelOf(BILLING_STATUSES, filter);
}

function billingSearchHaystack(row: BillingListRow) {
  return [
    teamNameFromBilling(row),
    row.manager_name,
    row.shipper?.name,
    labelOf(BILLING_STATUSES, row.status),
    row.status,
    row.review_comment,
  ]
    .filter(Boolean)
    .join(" ");
}

function currentYearMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function purchaseReferenceMonths(
  billing: { id: string; billing_month: string },
  purchaseIssueMonths: Record<string, string[]>,
) {
  const fromInvoices = purchaseIssueMonths[billing.id] ?? [];
  if (fromInvoices.length > 0) return fromInvoices;
  const fallback = billing.billing_month.slice(0, 7);
  return /^\d{4}-\d{2}$/.test(fallback) ? [fallback] : [];
}

const SKIP_AUTO_PAID_KEY = "hj-skip-auto-paid-billing-ids";
const BILLINGS_SORT_KEY = "hj-admin-billings-sort";
const SORT_KEYS: SortKey[] = ["team", "manager", "shipper", "submitted", "status"];

function readBillingsSort(): { key: SortKey; dir: SortDir } {
  const fallback = { key: "submitted" as SortKey, dir: "desc" as SortDir };
  try {
    if (typeof localStorage === "undefined") return fallback;
    const parsed = JSON.parse(localStorage.getItem(BILLINGS_SORT_KEY) ?? "");
    const key = SORT_KEYS.includes(parsed?.key) ? (parsed.key as SortKey) : fallback.key;
    const dir = parsed?.dir === "asc" || parsed?.dir === "desc" ? (parsed.dir as SortDir) : fallback.dir;
    return { key, dir };
  } catch {
    return fallback;
  }
}

function writeBillingsSort(key: SortKey, dir: SortDir) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(BILLINGS_SORT_KEY, JSON.stringify({ key, dir }));
  } catch {
    // 저장 실패해도 화면 정렬은 유지
  }
}

function readSkipAutoPaidIds() {
  try {
    const raw = localStorage.getItem(SKIP_AUTO_PAID_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id: unknown) => typeof id === "string") : []);
  } catch {
    return new Set<string>();
  }
}

function addSkipAutoPaidId(id: string) {
  const next = readSkipAutoPaidIds();
  next.add(id);
  localStorage.setItem(SKIP_AUTO_PAID_KEY, JSON.stringify([...next]));
}

function removeSkipAutoPaidId(id: string) {
  const next = readSkipAutoPaidIds();
  next.delete(id);
  localStorage.setItem(SKIP_AUTO_PAID_KEY, JSON.stringify([...next]));
}

function statusBadgeVariant(status: string) {
  const tone = BILLING_STATUSES.find((s) => s.value === status)?.tone;
  if (tone === "success") return "default" as const;
  if (tone === "danger") return "destructive" as const;
  if (tone === "warning") return "secondary" as const;
  return "outline" as const;
}

function AdminBillingsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: myProfile, isLoading: profileLoading } = useMyProfile();
  const isAdmin = isAdminProfile(myProfile);

  const callGetBillingMonthCutoffs = getBillingMonthCutoffs;
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [billingMonth, setBillingMonth] = useState(() => previousMonthYm(currentYearMonth()));
  const monthPickedRef = useRef(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectComment, setRejectComment] = useState("");
  const [bulkExporting, setBulkExporting] = useState(false);
  const [invoiceZipDownloading, setInvoiceZipDownloading] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>(() => readBillingsSort().key);
  const [sortDir, setSortDir] = useState<SortDir>(() => readBillingsSort().dir);
  const [autoDownloadOnComplete, setAutoDownloadOnComplete] = useState(isReviewCompleteAutoDownloadEnabled);

  useEffect(() => {
    if (!profileLoading && myProfile && !isAdmin) {
      toast.error("관리자만 접근할 수 있습니다");
      navigate({ to: "/dashboard" });
    }
  }, [profileLoading, myProfile, isAdmin, navigate]);

  useEffect(() => {
    if (!selectedId) {
      setRejecting(false);
      setRejectComment("");
    }
  }, [selectedId]);

  const { data: billings = [], isFetching } = useQuery({
    queryKey: ["billings", "admin"],
    queryFn: fetchBillingsList,
    enabled: isAdmin,
  });

  const { data: paymentRows = [] } = useQuery({
    queryKey: ["billings", "payment-transfer-rows"],
    queryFn: fetchPaymentTransferRows,
    enabled: isAdmin && statusFilter === "pending_payment",
  });

  const { data: detail, isFetching: detailLoading } = useQuery({
    queryKey: ["billings", "detail", selectedId],
    queryFn: () => fetchBillingDetail(selectedId!),
    enabled: isAdmin && !!selectedId,
  });

  const { data: billingMonthCutoffs = [] } = useQuery({
    queryKey: ["billing_month_cutoffs", "all"],
    queryFn: () => callGetBillingMonthCutoffs(),
    enabled: isAdmin,
  });
  const { data: purchaseIssueMonths = {} } = useQuery({
    queryKey: ["billings", "purchase-issue-months"],
    queryFn: fetchBillingPurchaseIssueMonths,
    enabled: isAdmin,
  });

  const monthOptions = useMemo(() => {
    const months = billings.flatMap((billing) => purchaseReferenceMonths(billing, purchaseIssueMonths));
    return listBillingMonthsFromPast(
      months,
      billingMonthCutoffs,
      previousMonthYm(currentYearMonth()),
      currentYearMonth(),
    );
  }, [billings, billingMonthCutoffs, purchaseIssueMonths]);

  useEffect(() => {
    if (monthOptions.length === 0) return;
    const now = currentYearMonth();
    const oldestPast = monthOptions.find((month) => month < now) ?? monthOptions[0];
    if (!monthPickedRef.current) {
      setBillingMonth(oldestPast);
      return;
    }
    if (!monthOptions.includes(billingMonth)) setBillingMonth(oldestPast);
  }, [billingMonth, monthOptions]);

  const monthBillings = useMemo(
    () => billings.filter((billing) => purchaseReferenceMonths(billing, purchaseIssueMonths).includes(billingMonth)),
    [billings, billingMonth, purchaseIssueMonths],
  );

  const filtered = useMemo(() => {
    const byStatus =
      statusFilter === "all"
        ? monthBillings.filter((b) => b.status === "rejected" || b.status === "review")
        : monthBillings.filter((b) => b.status === statusFilter);
    const q = search.trim().toLowerCase();
    if (!q) return byStatus;
    return byStatus.filter((row) => billingSearchHaystack(row).toLowerCase().includes(q));
  }, [monthBillings, statusFilter, search]);

  const sorted = useMemo(() => {
    const rows = [...filtered];
    const dir = sortDir === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "team") {
        cmp = compareTeamName(teamNameFromBilling(a), teamNameFromBilling(b));
      } else if (sortKey === "manager") {
        cmp = (a.manager_name || "").localeCompare(b.manager_name || "", "ko");
      } else if (sortKey === "shipper") {
        cmp = (a.shipper?.name ?? "").localeCompare(b.shipper?.name ?? "", "ko");
      } else if (sortKey === "submitted") {
        cmp = a.created_at.localeCompare(b.created_at);
      } else {
        cmp = labelOf(BILLING_STATUSES, a.status).localeCompare(labelOf(BILLING_STATUSES, b.status), "ko");
      }
      if (cmp !== 0) return cmp * dir;
      const submitted = b.created_at.localeCompare(a.created_at);
      return submitted !== 0 ? submitted : a.id.localeCompare(b.id);
    });
    return rows;
  }, [filtered, sortKey, sortDir]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((current) => {
        const next = current === "asc" ? "desc" : "asc";
        writeBillingsSort(key, next);
        return next;
      });
      return;
    }
    const nextDir: SortDir = key === "submitted" ? "desc" : "asc";
    setSortKey(key);
    setSortDir(nextDir);
    writeBillingsSort(key, nextDir);
  }

  const counts = useMemo(() => {
    const c = { rejected: 0, review: 0, pending_payment: 0, paid: 0 };
    for (const b of monthBillings) {
      if (b.status === "rejected") c.rejected++;
      else if (b.status === "review") c.review++;
      else if (b.status === "pending_payment") c.pending_payment++;
      else if (b.status === "paid") c.paid++;
    }
    return c;
  }, [monthBillings]);

  useEffect(() => {
    if (!isAdmin || billings.length === 0) return;
    let cancelled = false;
    const skip = readSkipAutoPaidIds();
    promoteDueBillingsToPaid(billings.filter((row) => !skip.has(row.id)))
      .then((count) => {
        if (!cancelled && count > 0) qc.invalidateQueries({ queryKey: ["billings"] });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAdmin, billings, qc]);

  const paymentSummary = useMemo(() => paymentTransferSummary(paymentRows), [paymentRows]);

  const statusMut = useMutation({
    mutationFn: ({
      id,
      status,
      reviewComment,
    }: {
      id: string;
      status: string;
      reviewComment?: string;
      completeReview?: boolean;
    }) => updateBillingStatus(id, status, reviewComment),
    onSuccess: (_data, vars) => {
      if (vars.completeReview) removeSkipAutoPaidId(vars.id);
      else if (vars.status === "pending_payment" || vars.status === "review") addSkipAutoPaidId(vars.id);
      toast.success(
        vars.status === "rejected"
          ? "반려했습니다. 담당자가 의견을 보고 수정할 수 있습니다"
          : vars.status === "review"
            ? "검토중으로 되돌렸습니다"
            : vars.completeReview
              ? "검토를 완료했습니다. 지급대기로 넘겼습니다"
              : vars.status === "pending_payment"
                ? "지급대기로 되돌렸습니다"
                : "상태를 변경했습니다",
      );
      setSelectedId(null);
      qc.invalidateQueries({ queryKey: ["billings"] });
      qc.invalidateQueries({ queryKey: ["billings", "payment-transfer-rows"] });
      if (vars.completeReview && isReviewCompleteAutoDownloadEnabled()) {
        const toastId = toast.loading("청구서와 매입계산서를 이 컴퓨터에 저장하는 중...");
        void fetchBillingDetail(vars.id)
          .then((packet) => downloadReviewCompleteZip(packet))
          .then((result) => {
            if (result.failed > 0) {
              toast.warning(`청구서 저장 · 매입계산서 ${result.downloaded}건 · ${result.failed}건 실패`, {
                id: toastId,
                description: result.failures.slice(0, 3).join(" · "),
              });
            } else {
              toast.success("청구서와 매입계산서를 이 컴퓨터에 저장했습니다", { id: toastId });
            }
          })
          .catch((error) => {
            toast.error("지급대기로 넘겼지만 파일 저장은 실패했습니다", {
              id: toastId,
              description: error instanceof Error ? error.message : String(error),
            });
          });
      }
    },
    onError: (e: Error) => toast.error("상태 변경 실패", { description: e.message }),
  });

  async function handlePaymentTransferExport() {
    setBulkExporting(true);
    try {
      const count = await exportPaymentTransferExcel();
      toast.success(`지급자료 ${count.toLocaleString("ko-KR")}건 다운로드`);
      qc.invalidateQueries({ queryKey: ["billings", "payment-transfer-rows"] });
    } catch (e) {
      toast.error("지급자료 만들기 실패", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setBulkExporting(false);
    }
  }

  async function handleInvoiceZipExport() {
    if (filtered.length === 0) return;
    setInvoiceZipDownloading(true);
    try {
      const sources = await fetchInvoiceZipSourcesForBillings(filtered);
      const result = await downloadInvoiceZipSources(
        sources,
        `매입계산서_${billingMonth}_${statusFilterLabel(statusFilter)}.zip`,
      );
      if (result.failed > 0) {
        toast.warning(`매입계산서 ${result.downloaded}건 다운로드 · ${result.failed}건 실패`, {
          description: result.failures.slice(0, 3).join(" · "),
        });
      } else {
        toast.success(`매입계산서 ${result.downloaded}건을 ZIP으로 받았습니다`);
      }
    } catch (e) {
      toast.error("매입계산서 일괄 다운로드 실패", {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setInvoiceZipDownloading(false);
    }
  }

  async function handleErpExport() {
    setBulkExporting(true);
    try {
      const count = await exportErpAccountingExcel("paid");
      toast.success(`자동전표처리 엑셀 ${count.toLocaleString("ko-KR")}건 다운로드`);
    } catch (e) {
      toast.error("ERP 엑셀 실패", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setBulkExporting(false);
    }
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
        title="청구서 검토"
        description={TAB_DESCRIPTIONS[statusFilter]}
        action={
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground whitespace-nowrap">기준월(매입계산서 기준)</Label>
            <Select
              value={billingMonth}
              onValueChange={(month) => {
                monthPickedRef.current = true;
                setBillingMonth(month);
              }}
            >
              <SelectTrigger className="w-[160px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {monthOptions.map((month) => (
                  <SelectItem key={month} value={month}>
                    {formatYearMonth(month)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
          <TabsList className="h-auto flex-wrap justify-start">
            <TabsTrigger value="all">전체 ({counts.rejected + counts.review})</TabsTrigger>
            <TabsTrigger value="rejected">반려 ({counts.rejected})</TabsTrigger>
            <TabsTrigger value="review">검토중 ({counts.review})</TabsTrigger>
            <TabsTrigger value="pending_payment">지급대기 ({counts.pending_payment})</TabsTrigger>
            <TabsTrigger value="paid">지급완료 ({counts.paid})</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="팀·담당자·화주·상태로 검색"
            className="pl-9"
            aria-label="청구서 검색"
          />
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border bg-card p-4">
        <div>
          <div className="text-sm font-semibold">검토 완료 시 이 컴퓨터에 자동 저장</div>
          <p className="text-sm text-muted-foreground mt-1">
            이 브라우저에서 검토 완료하면 청구서와 매입계산서가 다운로드됩니다. 다른 사람 PC로는 보낼 수
            없으니, 파일을 받을 컴퓨터에서만 켜 주세요.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Switch
            checked={autoDownloadOnComplete}
            onCheckedChange={(checked) => {
              setAutoDownloadOnComplete(checked);
              setReviewCompleteAutoDownloadEnabled(checked);
            }}
            aria-label="검토 완료 시 이 컴퓨터에 자동 저장"
          />
          <span className="text-sm font-medium">{autoDownloadOnComplete ? "켜짐" : "꺼짐"}</span>
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border bg-card p-4">
        <div>
          <div className="text-sm font-semibold">매입계산서 원본</div>
          <p className="text-sm text-muted-foreground mt-1">
            {formatYearMonth(billingMonth)} {statusFilterLabel(statusFilter)} {filtered.length}건에
            첨부된 매입계산서를 ZIP으로 받습니다
          </p>
        </div>
        <Button onClick={() => void handleInvoiceZipExport()} disabled={invoiceZipDownloading || filtered.length === 0}>
          <Paperclip className="size-4" />
          {invoiceZipDownloading ? "받는 중..." : "매입계산서 일괄 다운로드"}
        </Button>
      </div>

      {statusFilter === "pending_payment" && (
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border bg-card p-4">
          <div>
            <div className="text-sm font-semibold">월별 지급자료</div>
            <p className="text-sm text-muted-foreground mt-1 tabular-nums">
              지급대기 {filtered.length}건 · 지급처 {paymentSummary.count.toLocaleString("ko-KR")}건 · 합계{" "}
              {formatKRW(paymentSummary.total)}원
            </p>
          </div>
          <Button onClick={handlePaymentTransferExport} disabled={bulkExporting || paymentSummary.count === 0}>
            <FileSpreadsheet className="size-4" />
            {bulkExporting ? "생성 중..." : "지급자료 다운로드"}
          </Button>
        </div>
      )}

      {statusFilter === "paid" && (
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border bg-card p-4">
          <div>
            <div className="text-sm font-semibold">ERP 자동전표처리(일반)</div>
            <p className="text-sm text-muted-foreground mt-1">
              지급완료 {filtered.length}건 · 자동전표처리(일반) 양식으로 내보냅니다
            </p>
          </div>
          <Button onClick={handleErpExport} disabled={bulkExporting || filtered.length === 0}>
            <FileSpreadsheet className="size-4" />
            {bulkExporting ? "생성 중..." : "자동전표처리 엑셀 다운로드"}
          </Button>
        </div>
      )}

      <div className="rounded-2xl border bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <SortableHead label="팀" column="team" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <SortableHead label="담당자" column="manager" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <SortableHead label="화주" column="shipper" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <SortableHead label="제출일" column="submitted" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <SortableHead label="상태" column="status" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isFetching && (
                <TableRow>
                  <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                    불러오는 중...
                  </TableCell>
                </TableRow>
              )}
              {!isFetching && filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                    {search.trim()
                      ? "검색 결과가 없습니다"
                      : `${formatYearMonth(billingMonth)} ${
                          statusFilter === "all"
                            ? "청구서가 없습니다"
                            : statusFilter === "rejected"
                              ? "반려된 청구서가 없습니다"
                              : statusFilter === "review"
                                ? "검토 대기 중인 청구서가 없습니다"
                                : statusFilter === "pending_payment"
                                  ? "지급대기 청구서가 없습니다"
                                  : "지급완료 청구서가 없습니다"
                        }`}
                  </TableCell>
                </TableRow>
              )}
              {sorted.map((b) => (
                <BillingRow
                  key={b.id}
                  billing={b}
                  onView={() => setSelectedId(b.id)}
                />
              ))}
            </TableBody>
          </Table>
        </div>

      <BillingDetailDialog
        open={!!selectedId}
        loading={detailLoading}
        detail={detail}
        onClose={() => setSelectedId(null)}
        extra={
          detail?.status === "review" && rejecting ? (
            <div className="space-y-1.5">
              <Label className="text-sm font-medium">반려 의견</Label>
              <Textarea
                value={rejectComment}
                onChange={(e) => setRejectComment(e.target.value)}
                rows={3}
                placeholder="담당자가 수정할 내용을 적어 주세요"
              />
            </div>
          ) : null
        }
        footer={
          <>
            <BillingInvoiceFilesDownloadButton detail={detail} />
            {detail?.status === "review" && !rejecting && (
              <Button
                variant="outline"
                onClick={() => setRejecting(true)}
                disabled={statusMut.isPending || detailLoading}
              >
                반려
              </Button>
            )}
            {detail?.status === "review" && rejecting && (
              <Button
                variant="destructive"
                disabled={statusMut.isPending || detailLoading || !rejectComment.trim()}
                onClick={() => {
                  if (!selectedId) return;
                  statusMut.mutate({
                    id: selectedId,
                    status: "rejected",
                    reviewComment: rejectComment.trim(),
                  });
                }}
              >
                {statusMut.isPending ? "처리 중..." : "의견 저장 후 반려"}
              </Button>
            )}
            {detail?.status === "paid" && (
              <Button
                variant="outline"
                onClick={() => {
                  if (!selectedId) return;
                  statusMut.mutate({ id: selectedId, status: "pending_payment" });
                }}
                disabled={statusMut.isPending || detailLoading}
              >
                <Undo2 className="size-4" />
                {statusMut.isPending ? "처리 중..." : "지급대기로 변경"}
              </Button>
            )}
            {detail?.status === "pending_payment" && (
              <Button
                variant="outline"
                onClick={() => {
                  if (!selectedId) return;
                  statusMut.mutate({ id: selectedId, status: "review" });
                }}
                disabled={statusMut.isPending || detailLoading}
              >
                <Undo2 className="size-4" />
                {statusMut.isPending ? "처리 중..." : "검토중으로 변경"}
              </Button>
            )}
            {detail?.status === "review" && !rejecting && (
              <Button
                onClick={() => {
                  if (!selectedId) return;
                  statusMut.mutate({
                    id: selectedId,
                    status: "pending_payment",
                    completeReview: true,
                  });
                }}
                disabled={statusMut.isPending || detailLoading}
              >
                <CheckCircle2 className="size-4" />
                {statusMut.isPending ? "처리 중..." : "검토 완료"}
              </Button>
            )}
          </>
        }
      />
    </div>
  );
}

function SortableHead({
  label,
  column,
  sortKey,
  sortDir,
  onSort,
}: {
  label: string;
  column: SortKey;
  sortKey: SortKey;
  sortDir: SortDir;
  onSort: (key: SortKey) => void;
}) {
  const active = sortKey === column;
  const Icon = !active ? ArrowUpDown : sortDir === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        className={cn(
          "-ml-1 inline-flex items-center gap-1 rounded-md px-1 py-0.5 hover:bg-muted hover:text-foreground",
          active && "text-foreground",
        )}
        onClick={() => onSort(column)}
        title={active ? (sortDir === "asc" ? "내림차순으로 정렬" : "오름차순으로 정렬") : `${label} 오름차순으로 정렬`}
      >
        {label}
        <Icon className={cn("size-3.5", active ? "opacity-100" : "opacity-50")} />
      </button>
    </TableHead>
  );
}

function BillingRow({
  billing: b,
  onView,
}: {
  billing: BillingListRow;
  onView: () => void;
}) {
  return (
    <TableRow className="cursor-pointer" onClick={onView}>
      <TableCell>{teamNameFromBilling(b) || "-"}</TableCell>
      <TableCell>{b.manager_name || "-"}</TableCell>
      <TableCell className="font-medium">{b.shipper?.name ?? "-"}</TableCell>
      <TableCell className="tabular-nums text-muted-foreground">{b.created_at.slice(0, 10)}</TableCell>
      <TableCell>
        <Badge variant={statusBadgeVariant(b.status)}>{labelOf(BILLING_STATUSES, b.status)}</Badge>
        {b.status === "rejected" && b.review_comment && (
          <p className="mt-1 max-w-[240px] text-xs text-destructive">{b.review_comment}</p>
        )}
      </TableCell>
    </TableRow>
  );
}

