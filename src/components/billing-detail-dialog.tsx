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
  formatYearMonth,
  labelOf,
  BILLING_STATUSES,
  paymentCompletesOn,
  paymentCompletesOnFromMonth,
  showsBillingSubmittedAt,
} from "@/lib/domain";
import { teamNameFromBilling, type BillingDetail } from "@/lib/billing-queries";
import { ClipboardCheck, Printer } from "lucide-react";
import { type ReactNode, useCallback } from "react";

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium mt-0.5">{value}</div>
    </div>
  );
}

function printBillingDetail() {
  const root = document.documentElement;
  root.classList.add("printing-billing");
  const done = () => {
    root.classList.remove("printing-billing");
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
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
  const handlePrint = useCallback(() => {
    printBillingDetail();
  }, []);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="billing-detail-dialog w-[96vw] max-w-[1400px] max-h-[90vh] overflow-y-auto print:max-h-none print:overflow-visible">
        <DialogHeader className="print:hidden">
          <DialogTitle className="flex items-center gap-2">
            <ClipboardCheck className="size-5" />
            작성 내역
          </DialogTitle>
        </DialogHeader>

        {loading || !detail ? (
          <p className="py-8 text-center text-muted-foreground">불러오는 중...</p>
        ) : (
          <div className="billing-print-root space-y-6">
            <div className="mb-4 hidden print:block">
              <h1 className="text-xl font-bold tracking-tight">물류비용 청구서</h1>
              <div className="mt-2 grid grid-cols-4 gap-2 text-sm">
                <div>
                  <span className="text-muted-foreground">청구월 </span>
                  {formatYearMonth(detail.billing_month) || detail.billing_month}
                </div>
                <div>
                  <span className="text-muted-foreground">화주 </span>
                  {detail.shipper?.name ?? "-"}
                </div>
                <div>
                  <span className="text-muted-foreground">팀 </span>
                  {teamNameFromBilling(detail) || "-"}
                </div>
                <div>
                  <span className="text-muted-foreground">담당자 </span>
                  {detail.manager_name || "-"}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm print:hidden">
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
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm print:hidden">
                <div className="text-xs font-medium text-destructive">반려 의견</div>
                <p className="mt-1 whitespace-pre-wrap">{detail.review_comment}</p>
              </div>
            )}

            <BillingDetailItemsTable items={detail.items} shipperName={detail.shipper?.name ?? ""} />
            <div className="print:hidden">{extra}</div>
          </div>
        )}

        <DialogFooter className="print:hidden">
          <Button type="button" variant="outline" onClick={handlePrint} disabled={loading || !detail}>
            <Printer className="size-4" />
            인쇄
          </Button>
          {footer}
          <Button type="button" variant="outline" onClick={onClose}>
            닫기
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
