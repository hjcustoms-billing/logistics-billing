import { useState } from "react";
import { ExternalLink, Copy, Check, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BANKS_SETUP_SQL, SUPABASE_SQL_EDITOR_URL } from "@/lib/banks-setup-sql";
import { toast } from "sonner";

type BanksSetupPanelProps = {
  onRetry?: () => void;
  retrying?: boolean;
};

export function BanksSetupPanel({ onRetry, retrying }: BanksSetupPanelProps) {
  const [copied, setCopied] = useState(false);

  async function copySql() {
    try {
      await navigator.clipboard.writeText(BANKS_SETUP_SQL);
      setCopied(true);
      toast.success("SQL이 복사되었습니다");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("복사에 실패했습니다. 아래 SQL을 직접 선택해 복사하세요.");
    }
  }

  return (
    <div className="mb-6 rounded-2xl border border-destructive/30 bg-destructive/5 p-5 space-y-4">
      <div>
        <h3 className="font-semibold text-destructive">banks 테이블이 Supabase에 없습니다</h3>
        <p className="text-sm text-muted-foreground mt-1">
          아래 SQL을 Supabase에서 <strong>한 번만</strong> 실행하면 은행 관리·청구서 작성이 동작합니다.
        </p>
      </div>

      <ol className="text-sm space-y-2 list-decimal list-inside text-muted-foreground">
        <li>
          <a
            href={SUPABASE_SQL_EDITOR_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline underline-offset-2 inline-flex items-center gap-1"
          >
            Supabase SQL Editor 열기
            <ExternalLink className="size-3.5" />
          </a>
          {" "}(Lovable 사용 시 Lovable → Supabase → SQL 메뉴도 동일)
        </li>
        <li>「SQL 복사」 클릭 → SQL Editor에 붙여넣기</li>
        <li><strong>Run</strong> 실행</li>
        <li>이 페이지에서 「다시 불러오기」 클릭</li>
      </ol>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="default" onClick={copySql}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          SQL 복사
        </Button>
        <Button type="button" variant="outline" asChild>
          <a href={SUPABASE_SQL_EDITOR_URL} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="size-4" />
            SQL Editor 열기
          </a>
        </Button>
        {onRetry && (
          <Button type="button" variant="secondary" disabled={retrying} onClick={onRetry}>
            <RefreshCw className={`size-4 ${retrying ? "animate-spin" : ""}`} />
            다시 불러오기
          </Button>
        )}
      </div>

      <pre className="max-h-48 overflow-auto rounded-lg border bg-muted/50 p-3 text-xs leading-relaxed whitespace-pre-wrap">
        {BANKS_SETUP_SQL}
      </pre>
    </div>
  );
}
