import { Button } from "@/components/ui/button";
import { invoiceFileDisplayName, openInvoiceFile } from "@/lib/invoice-files";
import { OCR_MAX_FILE_BYTES, isOcrSupportedFile } from "@/lib/ocr-upload-files";
import { Paperclip } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

export function WfSupportingFileButton({
  required,
  path,
  pendingName,
  disabled,
  onSelectFile,
}: {
  required: boolean;
  path?: string | null;
  pendingName?: string | null;
  disabled?: boolean;
  onSelectFile: (file: File) => void | Promise<void>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [opening, setOpening] = useState(false);
  if (!required) return null;

  const attachedName = pendingName || (path ? invoiceFileDisplayName(path) : null);
  const attached = Boolean(path || pendingName);

  return (
    <div className="mt-1 flex flex-col items-center gap-1">
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,image/*"
        className="hidden"
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (!isOcrSupportedFile(file)) {
            toast.error("PDF 또는 이미지 파일만 첨부할 수 있습니다");
            return;
          }
          if (file.size > OCR_MAX_FILE_BYTES) {
            toast.error("8MB 이하의 파일만 가능합니다");
            return;
          }
          void onSelectFile(file);
        }}
      />
      <Button
        type="button"
        variant={attached ? "outline" : "destructive"}
        size="sm"
        className="h-7 max-w-[120px] px-2 text-[11px]"
        disabled={disabled}
        title="인보이스 또는 운임내역서"
        onClick={() => inputRef.current?.click()}
      >
        <Paperclip className="size-3.5" />
        {attached ? "다시 첨부" : "첨부 필수"}
      </Button>
      {attachedName ? (
        <button
          type="button"
          className="max-w-[120px] truncate text-[10px] text-muted-foreground underline-offset-2 hover:underline disabled:no-underline"
          title={attachedName}
          disabled={!path || opening}
          onClick={async () => {
            if (!path) return;
            setOpening(true);
            try {
              await openInvoiceFile(path);
            } catch (e) {
              toast.error("첨부 파일을 열 수 없습니다", {
                description: e instanceof Error ? e.message : String(e),
              });
            } finally {
              setOpening(false);
            }
          }}
        >
          {opening ? "여는 중..." : attachedName}
        </button>
      ) : (
        <span className="text-[10px] font-medium text-destructive">인보이스/운임내역서</span>
      )}
    </div>
  );
}
