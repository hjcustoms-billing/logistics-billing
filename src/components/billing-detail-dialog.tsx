import { BillingDetailItemsTable } from "@/components/billing-detail-items-table";
import { BillingInvoiceFilesDownloadButton } from "@/components/billing-invoice-files-download-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatIssueDate, formatKRW, labelOf, BILLING_STATUSES } from "@/lib/domain";
import { teamNameFromBilling, type BillingDetail } from "@/lib/billing-queries";
import { ClipboardCheck, Download } from "lucide-react";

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
  onExport,
  exporting,
}: {
  open: boolean;
  loading: boolean;
  detail: BillingDetail | undefined;
  onClose: () => void;
  onExport?: () => void;
  exporting?: boolean;
}) {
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
              <Info label="상태" value={labelOf(BILLING_STATUSES, detail.status)} />
              <Info label="공급가액" value={`${formatKRW(detail.total_supply)}원`} />
              <Info label="부가세" value={`${formatKRW(detail.total_vat)}원`} />
              <Info label="매입 합계" value={`${formatKRW(detail.total_amount)}원`} />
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

            <BillingDetailItemsTable items={detail.items} />
          </div>
        )}

        <DialogFooter>
          <BillingInvoiceFilesDownloadButton detail={detail} />
          {onExport && (
            <Button onClick={onExport} disabled={exporting || !detail}>
              <Download className="size-4" />
              {exporting ? "다운로드 중..." : "청구서 엑셀"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
