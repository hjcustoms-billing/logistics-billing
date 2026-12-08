import { Button } from "@/components/ui/button";
import { openInvoiceFile } from "@/lib/invoice-files";
import { Paperclip } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export function InvoiceFileButton({
  path,
  label = "OCR 원본",
  iconOnly = false,
}: {
  path: string | null | undefined;
  label?: string;
  iconOnly?: boolean;
}) {
  const [opening, setOpening] = useState(false);
  if (!path) {
    if (iconOnly) return null;
    return <span className="text-xs text-muted-foreground">없음</span>;
  }

  return (
    <Button
      type="button"
      variant={iconOnly ? "ghost" : "outline"}
      size={iconOnly ? "icon" : "sm"}
      className={iconOnly ? "size-5 shrink-0" : "h-8 px-2"}
      disabled={opening}
      title={label === "OCR 원본" ? "OCR로 올린 매입계산서 원본 보기" : label}
      onClick={async () => {
        setOpening(true);
        try {
          await openInvoiceFile(path);
        } catch (e) {
          toast.error("원본 파일을 열 수 없습니다", {
            description: e instanceof Error ? e.message : String(e),
          });
        } finally {
          setOpening(false);
        }
      }}
    >
      <Paperclip className="size-3.5" />
      {iconOnly ? <span className="sr-only">{opening ? "여는 중..." : label}</span> : opening ? "여는 중..." : label}
    </Button>
  );
}
