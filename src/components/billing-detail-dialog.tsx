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
import { errorToMessage } from "@/lib/errors";
import { collectTaxInvoiceFilesInDisplayOrder } from "@/lib/invoice-files";
import { buildOriginalInvoicesPdf, printPdfBytes } from "@/lib/print-billing-invoices";
import { printElement } from "@/lib/print-element";
import { ClipboardCheck, Printer } from "lucide-react";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { toast } from "sonner";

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
  const printRootRef = useRef<HTMLDivElement>(null);
  const [printing, setPrinting] = useState(false);

  const handlePrint = useCallback(async () => {
    const root = printRootRef.current;
    if (!root || !detail) return;
    setPrinting(true);
    const invoiceCount = collectTaxInvoiceFilesInDisplayOrder(detail.items).length;
    const toastId =
      invoiceCount > 0 ? toast.loading("매입계산서 원본을 준비하는 중...") : undefined;
    try {
      const packet =
        invoiceCount > 0
          ? await buildOriginalInvoicesPdf(detail.items, (done, total) => {
              if (toastId == null) return;
              toast.loading(`매입계산서 원본을 준비하는 중... (${done}/${total})`, { id: toastId });
            })
          : null;
      if (toastId != null) toast.dismiss(toastId);
      if (packet && packet.failed.length > 0) {
        toast.warning(`매입계산서 ${packet.prepared}건 준비 · ${packet.failed.length}건 실패`, {
          description: packet.failed.slice(0, 3).join(" · "),
        });
      }
      printElement(root, "물류비용 청구서", {
        onAfterPrint: () => {
          if (packet && packet.prepared > 0) printPdfBytes(packet.bytes, "매입계산서");
        },
      });
    } catch (error) {
      if (toastId != null) toast.dismiss(toastId);
      toast.error("매입계산서 원본을 인쇄에 넣지 못했습니다", {
        description: errorToMessage(error),
      });
      printElement(root, "물류비용 청구서");
    } finally {
      setPrinting(false);
    }
  }, [detail]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="billing-detail-dialog w-[96vw] max-w-[1400px] max-h-[90vh] overflow-x-hidden overflow-y-auto print:max-h-none print:overflow-visible">
        <DialogHeader className="print:hidden">
          <DialogTitle className="flex items-center gap-2">
            <ClipboardCheck className="size-5" />
            작성 내역
          </DialogTitle>
        </DialogHeader>

        {loading || !detail ? (
          <p className="py-8 text-center text-muted-foreground">불러오는 중...</p>
        ) : (
          <div ref={printRootRef} className="billing-print-root space-y-6">
            <div className="billing-print-heading mb-4 hidden print:block">
              <h1 className="text-xl font-bold tracking-tight">물류비용 청구서</h1>
              <p className="mt-2 text-sm">
                대상 월 {formatYearMonth(detail.billing_month) || detail.billing_month}
                {" · "}
                화주 {detail.shipper?.name ?? "-"}
                {" · "}
                팀 {teamNameFromBilling(detail) || "-"}
                {" · "}
                담당자 {detail.manager_name || "-"}
              </p>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm print:hidden">
              <Info label="대상 월" value={detail.billing_month} />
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

            <BillingDetailItemsTable
              items={detail.items}
              shipperName={detail.shipper?.name ?? ""}
              memo={detail.memo ?? ""}
            />
            <div className="print:hidden">{extra}</div>
          </div>
        )}

        <DialogFooter className="print:hidden">
          <div className="flex flex-col items-center gap-0.5">
            <Button type="button" variant="outline" onClick={() => void handlePrint()} disabled={loading || !detail || printing}>
              <Printer className="size-4" />
              {printing ? "준비 중..." : "인쇄"}
            </Button>
            <span className="text-[11px] leading-tight text-muted-foreground">청구서+매입계산서</span>
          </div>
          {footer}
          <Button type="button" variant="outline" onClick={onClose}>
            닫기
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
