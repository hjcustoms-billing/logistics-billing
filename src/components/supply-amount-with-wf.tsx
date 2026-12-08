import { formatKRW } from "@/lib/domain";
import { cn } from "@/lib/utils";

/** 공급가액 옆에 사용자가 넣은 대납비용을 보여 준다. */
export function SupplyAmountWithWf({
  amount,
  wfAmount,
  className,
}: {
  amount: number;
  wfAmount?: number | null;
  className?: string;
}) {
  const wf = Number(wfAmount || 0);
  return (
    <div className={cn("inline-flex flex-wrap items-baseline justify-center gap-x-1.5 gap-y-0.5", className)}>
      <span className="tabular-nums">{formatKRW(amount)}</span>
      {wf > 0 ? (
        <span className="text-[11px] font-medium tabular-nums text-amber-800 dark:text-amber-300">
          대납 {formatKRW(wf)}
        </span>
      ) : null}
    </div>
  );
}
