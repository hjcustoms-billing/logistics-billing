import { WF_COST_COLUMN_LABEL } from "@/lib/wf-cost";
import { cn } from "@/lib/utils";

export function WfCostColumnLabel({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-0.5 leading-tight text-amber-800 dark:text-amber-300",
        className,
      )}
    >
      <span className="whitespace-nowrap font-semibold">{WF_COST_COLUMN_LABEL}</span>
      <span className="whitespace-nowrap text-[11px] font-medium opacity-80">세액 없음</span>
    </div>
  );
}
