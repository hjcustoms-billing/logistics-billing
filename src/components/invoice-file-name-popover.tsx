import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { invoiceFileDisplayName, openInvoiceFile } from "@/lib/invoice-files";
import { FileText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

/** 파일 아이콘 — 누르면 OCR로 올린 원본 파일명을 보여 준다 */
export function InvoiceFileNamePopover({
  path,
  pendingName,
}: {
  path: string | null | undefined;
  /** 아직 저장소에 올리지 않은(청구서 제출 전) 원본의 파일명 */
  pendingName?: string | null;
}) {
  const [opening, setOpening] = useState(false);
  if (!path && !pendingName) return <span className="text-muted-foreground">-</span>;

  const name = path ? invoiceFileDisplayName(path) : pendingName;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" title="업로드한 파일명 보기" className="size-8">
          <FileText className="size-4 text-primary" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 space-y-2 text-sm" align="center">
        <div className="text-xs text-muted-foreground">업로드한 파일</div>
        <div className="break-all font-medium">{name ?? "파일명 정보 없음 (이전에 올린 파일)"}</div>
        {!path && (
          <div className="text-xs text-muted-foreground">청구서를 제출하면 원본이 저장됩니다.</div>
        )}
        {path && <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full"
          disabled={opening}
          onClick={async () => {
            setOpening(true);
            try {
              await openInvoiceFile(path as string);
            } catch (e) {
              toast.error("원본 파일을 열 수 없습니다", {
                description: e instanceof Error ? e.message : String(e),
              });
            } finally {
              setOpening(false);
            }
          }}
        >
          {opening ? "여는 중..." : "원본 열기"}
        </Button>}
      </PopoverContent>
    </Popover>
  );
}
