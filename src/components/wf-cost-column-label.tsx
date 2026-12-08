import { InvoiceFileButton } from "@/components/invoice-file-button";
import type { ReactNode } from "react";
import { WF_COST_COLUMN_LABEL, formatWfCostAmount } from "@/lib/wf-cost";
import { cn } from "@/lib/utils";

export const WF_COST_TEXT_CLASS = "text-amber-800 dark:text-amber-300";

export function WfCostColumnLabel({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-0.5 leading-tight",
        WF_COST_TEXT_CLASS,
        className,
      )}
    >
      <span className={cn("font-semibold", compact ? "text-[11px] text-balance" : "whitespace-nowrap")}>
        {WF_COST_COLUMN_LABEL}
      </span>
      <span className="text-[11px] font-medium opacity-80">세액 없음</span>
    </div>
  );
}

export function WfCostAmount({
  amount,
  filePath,
  className,
}: {
  amount?: number | null;
  filePath?: string | null;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center justify-center gap-0.5", className)}>
      <span className={cn("tabular-nums", WF_COST_TEXT_CLASS)}>{formatWfCostAmount(amount)}</span>
      {filePath ? (
        <span className="print:hidden">
          <InvoiceFileButton path={filePath} iconOnly label="인보이스/운임내역서" />
        </span>
      ) : null}
    </span>
  );
}

export function WfColumn({ show, children }: { show: boolean; children: ReactNode }) {
  if (!show) return null;
  return children;
}
