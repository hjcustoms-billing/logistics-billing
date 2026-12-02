import { Button } from "@/components/ui/button";
import type { BillingDetail } from "@/lib/billing-queries";
import { billingInvoiceFileCount, downloadBillingInvoiceFilesZip } from "@/lib/invoice-files";
import { Paperclip } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export function BillingInvoiceFilesDownloadButton({
  detail,
  variant = "outline",
}: {
  detail: BillingDetail | undefined;
  variant?: "default" | "outline" | "secondary" | "ghost";
}) {
  const [downloading, setDownloading] = useState(false);
  const count = detail ? billingInvoiceFileCount(detail.items) : 0;

  return (
    <Button
      type="button"
      variant={variant}
      disabled={!detail || count === 0 || downloading}
      onClick={async () => {
        if (!detail) return;
        setDownloading(true);
        try {
          const result = await downloadBillingInvoiceFilesZip(detail);
          if (result.failed > 0) {
            toast.warning(`원본 ${result.downloaded}건 다운로드 · ${result.failed}건 실패`, {
              description: result.failures.slice(0, 3).join(" · "),
            });
          } else {
            toast.success(`OCR 원본 ${result.downloaded}건을 ZIP으로 받았습니다`);
          }
        } catch (e) {
          toast.error("원본 일괄 다운로드 실패", {
            description: e instanceof Error ? e.message : String(e),
          });
        } finally {
          setDownloading(false);
        }
      }}
    >
      <Paperclip className="size-4" />
      {downloading ? "원본 받는 중..." : count > 0 ? `OCR 원본 ZIP (${count})` : "OCR 원본 없음"}
    </Button>
  );
}
