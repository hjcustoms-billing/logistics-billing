import { BillingDetailItemsTable } from "@/components/billing-detail-items-table";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  formatBillingSubmittedAt,
  formatIssueDate,
  formatKRW,
  labelOf,
  BILLING_STATUSES,
  paymentCompletesOn,
  paymentCompletesOnFromMonth,
  showsBillingSubmittedAt,
} from "@/lib/domain";
import { teamNameFromBilling, type BillingDetail } from "@/lib/billing-queries";
import { ClipboardCheck } from "lucide-react";
import type { ReactNode } from "react";

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium mt-0.5">{value}</div>
    </div>
  );
}

export function BillingDetailDialog({
  open,
  loading,
  detail,
  onClose,
  extra,
  footer,
}: {
  open: boolean;
  loading: boolean;
  detail: BillingDetail | undefined;
  onClose: () => void;
  extra?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="w-[96vw] max-w-[1400px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardCheck className="size-5" />
            작성 내역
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
              <Info label="상태" value={labelOf(BILLING_STATUSES, detail.status)} />
              <Info label="공급가액" value={`${formatKRW(detail.total_supply)}원`} />
              <Info label="부가세" value={`${formatKRW(detail.total_vat)}원`} />
              <Info label="매입 합계" value={`${formatKRW(detail.total_amount)}원`} />
              {showsBillingSubmittedAt(detail.billing_month) ? (
                <Info label="제출일" value={formatBillingSubmittedAt(detail.billing_month, detail.created_at) || "-"} />
              ) : null}
              <Info
                label="지급일자"
                value={
                  detail.status === "paid"
                    ? formatIssueDate(
                        paymentCompletesOn(detail.items.map((item) => item.invoice?.issue_date)) ||
                          paymentCompletesOnFromMonth(detail.billing_month) ||
                          detail.paid_at ||
                          detail.updated_at,
                      ) || "-"
                    : "-"
                }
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

            <BillingDetailItemsTable items={detail.items} />
            {extra}
          </div>
        )}

        <DialogFooter>
          {footer}
          <Button type="button" variant="outline" onClick={onClose}>
            닫기
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
