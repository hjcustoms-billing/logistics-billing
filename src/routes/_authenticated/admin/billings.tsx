import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BillingDetailItemsTable } from "@/components/billing-detail-items-table";
import { BillingInvoiceFilesDownloadButton } from "@/components/billing-invoice-files-download-button";
import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BILLING_STATUSES, formatIssueDate, formatKRW, formatYearMonth, labelOf, previousMonthYm } from "@/lib/domain";
import { listBillingMonthsFromPast } from "@/lib/billing-month-cutoffs";
import { getBillingMonthCutoffs } from "@/lib/billing-month-cutoffs.functions";
import {
  exportBillingExcelById,
  exportErpAccountingExcel,
  exportPaymentTransferExcel,
  fetchBillingDetail,
  fetchBillingPurchaseIssueMonths,
  fetchBillingsList,
  fetchPaymentTransferRows,
  promoteDueBillingsToPaid,
  teamNameFromBilling,
  updateBillingStatus,
  type BillingDetail,
  type BillingListRow,
} from "@/lib/billing-queries";
import { paymentTransferSummary } from "@/lib/payment-transfer-excel";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import { CheckCircle2, ClipboardCheck, Download, FileSpreadsheet } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/billings")({
  component: AdminBillingsPage,
});

type StatusFilter = "rejected" | "review" | "pending_payment" | "paid";

const TAB_DESCRIPTIONS: Record<StatusFilter, string> = {
  rejected: "반려된 청구서와 담당자에게 전달한 수정 의견입니다",
  review: "담당자가 제출한 청구서를 검토하고, 완료하거나 반려합니다",
  pending_payment: "관리자 검토가 끝난 청구서입니다. 매입계산서 익월 말일 다음 날 지급완료가 됩니다",
  paid: "매입계산서 익월 말일이 지난 청구서입니다",
};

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
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("review");
  const [billingMonth, setBillingMonth] = useState(() => previousMonthYm(currentYearMonth()));
  const monthPickedRef = useRef(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [bulkExporting, setBulkExporting] = useState(false);

  useEffect(() => {
    if (!profileLoading && myProfile && !isAdmin) {
      toast.error("관리자만 접근할 수 있습니다");
      navigate({ to: "/dashboard" });
    }
  }, [profileLoading, myProfile, isAdmin, navigate]);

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

  const filtered = useMemo(
    () => monthBillings.filter((b) => b.status === statusFilter),
    [monthBillings, statusFilter],
  );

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
    promoteDueBillingsToPaid(billings)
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
      toast.success(
        vars.status === "rejected"
          ? "반려했습니다. 담당자가 의견을 보고 수정할 수 있습니다"
          : vars.completeReview
            ? "검토를 완료했습니다. 지급대기로 넘겼습니다"
            : "상태를 변경했습니다",
      );
      setSelectedId(null);
      qc.invalidateQueries({ queryKey: ["billings"] });
      qc.invalidateQueries({ queryKey: ["billings", "payment-transfer-rows"] });
    },
    onError: (e: Error) => toast.error("상태 변경 실패", { description: e.message }),
  });

  async function handleExport(id: string) {
    setExportingId(id);
    try {
      await exportBillingExcelById(id);
      toast.success("청구서 엑셀을 다운로드했습니다");
    } catch (e) {
      toast.error("엑셀 다운로드 실패", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setExportingId(null);
    }
  }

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

      <Tabs value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)} className="mb-4">
        <TabsList>
          <TabsTrigger value="rejected">반려 ({counts.rejected})</TabsTrigger>
          <TabsTrigger value="review">검토중 ({counts.review})</TabsTrigger>
          <TabsTrigger value="pending_payment">지급대기 ({counts.pending_payment})</TabsTrigger>
          <TabsTrigger value="paid">지급완료 ({counts.paid})</TabsTrigger>
        </TabsList>
      </Tabs>

      {statusFilter === "pending_payment" && (
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border bg-card p-4">
          <div>
            <div className="text-sm font-semibold">월별 지급자료</div>
            <p className="text-sm text-muted-foreground mt-1 tabular-nums">
              지급대기 {filtered.length}건 · 청구 완료 지급처 {paymentSummary.count.toLocaleString("ko-KR")}건 · 합계{" "}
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
                <TableHead>팀</TableHead>
                <TableHead>담당자</TableHead>
                <TableHead>화주</TableHead>
                <TableHead>제출일</TableHead>
                <TableHead>상태</TableHead>
                <TableHead className="w-28 text-center">다운로드</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isFetching && (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                    불러오는 중...
                  </TableCell>
                </TableRow>
              )}
              {!isFetching && filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                    {formatYearMonth(billingMonth)}{" "}
                    {statusFilter === "rejected"
                      ? "반려된 청구서가 없습니다"
                      : statusFilter === "review"
                        ? "검토 대기 중인 청구서가 없습니다"
                        : statusFilter === "pending_payment"
                          ? "지급대기 청구서가 없습니다"
                          : "지급완료 청구서가 없습니다"}
                  </TableCell>
                </TableRow>
              )}
              {filtered.map((b) => (
                <BillingRow
                  key={b.id}
                  billing={b}
                  exporting={exportingId === b.id}
                  onView={() => setSelectedId(b.id)}
                  onExport={() => handleExport(b.id)}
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
        onStatusChange={(status, reviewComment) => {
          if (!selectedId) return;
          statusMut.mutate({
            id: selectedId,
            status,
            reviewComment,
            completeReview: status === "pending_payment" && detail?.status === "review",
          });
        }}
        onExport={() => selectedId && handleExport(selectedId)}
        exporting={exportingId === selectedId}
        statusPending={statusMut.isPending}
      />
    </div>
  );
}

function BillingRow({
  billing: b,
  exporting,
  onView,
  onExport,
}: {
  billing: BillingListRow;
  exporting: boolean;
  onView: () => void;
  onExport: () => void;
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
      <TableCell className="text-center">
        <Button
          variant="outline"
          size="sm"
          disabled={exporting}
          onClick={(e) => {
            e.stopPropagation();
            onExport();
          }}
        >
          <Download className="size-4" />
          {exporting ? "받는 중" : "다운로드"}
        </Button>
      </TableCell>
    </TableRow>
  );
}

function BillingDetailDialog({
  open,
  loading,
  detail,
  onClose,
  onStatusChange,
  onExport,
  exporting,
  statusPending,
}: {
  open: boolean;
  loading: boolean;
  detail: BillingDetail | undefined;
  onClose: () => void;
  onStatusChange: (status: string, reviewComment?: string) => void;
  onExport: () => void;
  exporting: boolean;
  statusPending: boolean;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [rejectComment, setRejectComment] = useState("");

  useEffect(() => {
    if (!open) {
      setRejecting(false);
      setRejectComment("");
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardCheck className="size-5" />
            청구서 상세
          </DialogTitle>
        </DialogHeader>

        {loading || !detail ? (
          <p className="py-8 text-center text-muted-foreground">불러오는 중...</p>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
              <Info label="청구월" value={detail.billing_month} />
              <Info label="화주" value={detail.shipper?.name ?? "-"} />
              <Info label="팀" value={teamNameFromBilling(detail) || "-"} />
              <Info label="담당자" value={detail.manager_name || "-"} />
              <Info label="공급가액" value={`${formatKRW(detail.total_supply)}원`} />
              <Info label="부가세" value={`${formatKRW(detail.total_vat)}원`} />
              <Info label="합계" value={`${formatKRW(detail.total_amount)}원`} />
              <Info label="제출일" value={detail.created_at.slice(0, 10)} />
              <Info
                label="지급일자"
                value={detail.status === "paid" ? formatIssueDate(detail.paid_at || detail.updated_at) || "-" : "-"}
              />
            </div>

            {detail.memo && (
              <div className="rounded-lg border bg-muted/30 px-4 py-3 text-sm">
                <span className="text-muted-foreground">비고 </span>
                {detail.memo}
              </div>
            )}

            {detail.review_comment && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
                <div className="text-xs font-medium text-destructive">반려 의견</div>
                <p className="mt-1 whitespace-pre-wrap">{detail.review_comment}</p>
              </div>
            )}

            {detail.status === "review" && rejecting && (
              <div className="space-y-1.5">
                <Label className="text-sm font-medium">반려 의견</Label>
                <Textarea
                  value={rejectComment}
                  onChange={(e) => setRejectComment(e.target.value)}
                  rows={3}
                  placeholder="담당자가 수정할 내용을 적어 주세요"
                />
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs text-muted-foreground px-1">
                매입계산서 작성일 기준으로 건별 금액을 표시합니다. OCR 원본은 오른쪽에서 확인할 수 있습니다.
              </p>
              <BillingDetailItemsTable items={detail.items} />
            </div>
          </div>
        )}

        <DialogFooter>
          <BillingInvoiceFilesDownloadButton detail={detail} />
          <Button variant="outline" onClick={onExport} disabled={exporting || !detail}>
            <Download className="size-4" />
            {exporting ? "다운로드 중..." : "청구서 엑셀"}
          </Button>
          {detail?.status === "review" && !rejecting && (
            <Button variant="outline" onClick={() => setRejecting(true)} disabled={statusPending || loading}>
              반려
            </Button>
          )}
          {detail?.status === "review" && rejecting && (
            <Button
              variant="destructive"
              disabled={statusPending || loading || !rejectComment.trim()}
              onClick={() => onStatusChange("rejected", rejectComment.trim())}
            >
              {statusPending ? "처리 중..." : "의견 저장 후 반려"}
            </Button>
          )}
          {detail?.status === "review" && !rejecting && (
            <Button onClick={() => onStatusChange("pending_payment")} disabled={statusPending || loading}>
              <CheckCircle2 className="size-4" />
              {statusPending ? "처리 중..." : "검토 완료"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium mt-0.5">{value}</div>
    </div>
  );
}
