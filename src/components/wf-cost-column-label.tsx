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
  className,
}: {
  amount?: number | null;
  className?: string;
}) {
  return (
    <span className={cn("tabular-nums", WF_COST_TEXT_CLASS, className)}>
      {formatWfCostAmount(amount)}
    </span>
  );
}

export function WfColumn({ show, children }: { show: boolean; children: ReactNode }) {
  if (!show) return null;
  return children;
}
