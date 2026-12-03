import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { BillingDetailDialog } from "@/components/billing-detail-dialog";
import { AppFeedbackDialog } from "@/components/app-feedback-dialog";
import { fetchBillingDetailOwned, fetchBillingsListForUser, type BillingListRow } from "@/lib/billing-queries";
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
import {
  BILLING_STATUSES,
  formatBillingSubmittedAt,
  formatIssueDate,
  formatKRW,
  formatYearMonth,
  labelOf,
  paymentCompletesOnFromMonth,
  showsBillingSubmittedAt,
} from "@/lib/domain";
import { errorToMessage, isMissingOwnerUserIdColumn } from "@/lib/errors";
import { isBillingEditable, reopenBillingAsDraft } from "@/lib/billing-reopen";
import { loadBillingComposeDraft } from "@/lib/billing-compose-draft";
import { Plus, Trash2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { useEffect, useState } from "react";

export const Route = createFileRoute("/_authenticated/billings")({
  validateSearch: (search: Record<string, unknown>): { open?: string; feedback?: string } => ({
    open: typeof search.open === "string" && search.open.length > 0 ? search.open : undefined,
    feedback: search.feedback === "1" || search.feedback === 1 ? "1" : undefined,
  }),
  component: BillingsPage,
});

function BillingsPage() {
  const qc = useQueryClient();
  const { open: openFromSearch, feedback: feedbackFromSearch } = Route.useSearch();
  const [selectedId, setSelectedId] = useState<string | null>(openFromSearch ?? null);
  const [deleteTarget, setDeleteTarget] = useState<BillingListRow | null>(null);
  const [editTarget, setEditTarget] = useState<BillingListRow | null>(null);
  const navigate = useNavigate();

  const { data: authUser } = useQuery({
    queryKey: ["auth", "user"],
    queryFn: async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      return data.user;
    },
  });

  const { data, isLoading } = useQuery({
    queryKey: ["billings", "mine", authUser?.id],
    queryFn: () => fetchBillingsListForUser(authUser!.id),
    enabled: !!authUser?.id,
  });
  const hasPendingDraft = !!editTarget && !!loadBillingComposeDraft(authUser?.id);

  const { data: detail, isFetching: detailLoading } = useQuery({
    queryKey: ["billings", "detail", selectedId, authUser?.id],
    queryFn: () => fetchBillingDetailOwned(selectedId!, authUser!.id),
    enabled: !!selectedId && !!authUser?.id,
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const target = data?.find((row) => row.id === id);
      if (target && !isBillingEditable(target.status)) throw new Error("관리자가 승인한 청구서는 삭제할 수 없습니다");
      let { error } = await supabase
        .from("billings")
        .delete()
        .eq("id", id)
        .eq("owner_user_id", authUser!.id)
        .in("status", ["draft", "review", "rejected"]);
      if (error && isMissingOwnerUserIdColumn(error)) {
        ({ error } = await supabase.from("billings").delete().eq("id", id).in("status", ["draft", "review", "rejected"]));
      }
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("청구서를 삭제했습니다");
      qc.invalidateQueries({ queryKey: ["billings"] });
    },
    onError: (e) => toast.error("삭제 실패", { description: errorToMessage(e) }),
  });

  const reopen = useMutation({
    mutationFn: (id: string) => reopenBillingAsDraft(id, authUser!.id),
    onSuccess: () => {
      toast.success("청구서를 작성 화면으로 되돌렸습니다", {
        description: "수정한 뒤 다시 제출해야 관리자에게 전달됩니다.",
      });
      qc.invalidateQueries({ queryKey: ["billings"] });
      qc.invalidateQueries({ queryKey: ["billing_items", "used_invoices"] });
      navigate({ to: "/billing-compose" });
    },
    onError: (e) => toast.error("수정 실패", { description: errorToMessage(e) }),
  });

  useEffect(() => {
    if (openFromSearch) setSelectedId(openFromSearch);
  }, [openFromSearch]);

  function openDetail(id: string) {
    setSelectedId(id);
  }

  function closeDetail() {
    setSelectedId(null);
    if (openFromSearch || feedbackFromSearch) {
      void navigate({ to: "/billings", search: { feedback: feedbackFromSearch } });
    }
  }

  function closeFeedback() {
    void navigate({ to: "/billings", search: { open: openFromSearch } });
  }

  return (
    <div>
      <PageHeader
        title="청구 내역"
        description="내가 제출한 물류비용 청구서 목록입니다. 행을 누르면 작성 내역을 볼 수 있습니다. 관리자가 검토 완료한 청구서는 수정·삭제할 수 없습니다."
        action={
          <Button asChild>
            <Link to="/billing-compose">
              <Plus className="size-4" />
              새 청구서 작성
            </Link>
          </Button>
        }
      />
      <div className="rounded-2xl border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>대상 월</TableHead>
              <TableHead>화주</TableHead>
              <TableHead className="text-right">매입 합계</TableHead>
              <TableHead>매출 청구</TableHead>
              <TableHead>제출일자</TableHead>
              <TableHead>상태</TableHead>
              <TableHead>지급일자</TableHead>
              <TableHead className="w-32"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="[&_tr]:border-b [&_tr]:border-black/10 dark:[&_tr]:border-white/15 [&_tr:last-child]:border-b">
            {isLoading && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-sm text-muted-foreground py-12">
                  불러오는 중...
                </TableCell>
              </TableRow>
            )}
            {!isLoading && data?.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-sm text-muted-foreground py-12">
                  작성된 청구서가 없습니다
                </TableCell>
              </TableRow>
            )}
            {data?.map((b) => (
              <BillingRow
                key={b.id}
                billing={b}
                onOpen={() => openDetail(b.id)}
                onEdit={() => setEditTarget(b)}
                onDelete={() => setDeleteTarget(b)}
              />
            ))}
          </TableBody>
        </Table>
      </div>

      <BillingDetailDialog
        open={!!selectedId}
        loading={detailLoading}
        detail={detail}
        onClose={closeDetail}
      />

      <AppFeedbackDialog open={feedbackFromSearch === "1"} onClose={closeFeedback} />

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>청구서를 삭제할까요?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                {deleteTarget && (
                  <div className="rounded-md border bg-muted/30 px-3 py-2 text-foreground">
                    <div className="font-medium">
                      {formatYearMonth(deleteTarget.billing_month)} · {deleteTarget.shipper?.name ?? "-"}
                    </div>
                    <div className="text-xs text-muted-foreground tabular-nums">
                      {showsBillingSubmittedAt(deleteTarget.billing_month)
                        ? `제출일자 ${formatBillingSubmittedAt(deleteTarget.billing_month, deleteTarget.created_at)} · `
                        : null}
                      매입 합계 {formatKRW(deleteTarget.total_amount)}원
                    </div>
                  </div>
                )}
                <p>
                  <span className="font-medium text-destructive">삭제한 청구서는 다시 복구할 수 없습니다.</span> 청구서와
                  청구 항목이 모두 지워지며, 포함된 매입계산서는 청구서에 포함되지 않은 상태로 돌아가 청구서 작성에서 다시 선택할 수 있습니다.
                </p>
                <p>내용만 고치려면 삭제 대신 수정을 사용하세요.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteTarget) del.mutate(deleteTarget.id);
                setDeleteTarget(null);
              }}
            >
              삭제
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!editTarget} onOpenChange={(open) => !open && setEditTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>청구서를 수정할까요?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                {editTarget && (
                  <div className="rounded-md border bg-muted/30 px-3 py-2 text-foreground">
                    <div className="font-medium">
                      {formatYearMonth(editTarget.billing_month)} · {editTarget.shipper?.name ?? "-"}
                    </div>
                    <div className="text-xs text-muted-foreground tabular-nums">
                      {showsBillingSubmittedAt(editTarget.billing_month)
                        ? `제출일자 ${formatBillingSubmittedAt(editTarget.billing_month, editTarget.created_at)} · `
                        : null}
                      매입 합계 {formatKRW(editTarget.total_amount)}원
                    </div>
                  </div>
                )}
                <p>
                  제출이 취소되고 <span className="font-medium text-foreground">청구서 작성 화면(Step 3 청구 확인)</span>으로
                  돌아갑니다. 수정한 뒤 다시 제출해야 관리자에게 전달됩니다.
                </p>
                {hasPendingDraft && (
                  <p className="font-medium text-destructive">작성 중이던 다른 청구서 내용은 이 청구서로 대체됩니다.</p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction
              disabled={reopen.isPending}
              onClick={() => {
                if (editTarget) reopen.mutate(editTarget.id);
                setEditTarget(null);
              }}
            >
              수정하기
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function formatPaidAt(b: BillingListRow) {
  if (b.status !== "paid") return "-";
  return formatIssueDate(paymentCompletesOnFromMonth(b.billing_month) || b.paid_at || b.updated_at) || "-";
}

function salesClaimBadgeVariant(label: BillingListRow["sales_claim_label"]) {
  if (label === "청구완료") return "default" as const;
  if (label === "청구 확인") return "secondary" as const;
  return "outline" as const;
}

function BillingRow({
  billing: b,
  onOpen,
  onEdit,
  onDelete,
}: {
  billing: BillingListRow;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const status = BILLING_STATUSES.find((s) => s.value === b.status);
  const editable = isBillingEditable(b.status);

  return (
    <TableRow
      className="cursor-pointer border-b border-black/10 dark:border-white/15"
      onClick={onOpen}
      title="클릭하여 작성 내역 보기"
    >
      <TableCell className="font-medium">{b.billing_month}</TableCell>
      <TableCell>{b.shipper?.name ?? "-"}</TableCell>
      <TableCell className="text-right tabular-nums font-semibold">{formatKRW(b.total_amount)}</TableCell>
      <TableCell>
        <Badge variant={salesClaimBadgeVariant(b.sales_claim_label)}>{b.sales_claim_label ?? "미청구"}</Badge>
      </TableCell>
      <TableCell className="tabular-nums">{formatBillingSubmittedAt(b.billing_month, b.created_at)}</TableCell>
      <TableCell>
        <Badge
          variant={
            status?.tone === "success"
              ? "default"
              : status?.tone === "danger"
                ? "destructive"
                : status?.tone === "warning"
                  ? "secondary"
                  : "outline"
          }
        >
          {labelOf(BILLING_STATUSES, b.status)}
        </Badge>
        {b.status === "rejected" && b.review_comment && (
          <p className="mt-1 max-w-[220px] text-xs text-destructive">{b.review_comment}</p>
        )}
        {b.item_count === 0 && (
          <Badge variant="destructive" className="ml-1.5">
            항목 없음
          </Badge>
        )}
      </TableCell>
      <TableCell className="tabular-nums">{formatPaidAt(b)}</TableCell>
      <TableCell>
        {editable ? (
          <div className="flex justify-end gap-1">
            <Button
              variant="ghost"
              size="icon"
              title="수정 (청구서 작성으로 돌아가기)"
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
            >
              <Pencil className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="삭제"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ) : null}
      </TableCell>
    </TableRow>
  );
}
