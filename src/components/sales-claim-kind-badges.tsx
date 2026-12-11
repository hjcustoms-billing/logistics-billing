import { Badge } from "@/components/ui/badge";
import { salesClaimKindLabels } from "@/lib/sales-splits";
import { cn } from "@/lib/utils";

export function SalesClaimKindBadges({
  splitCount,
  partial,
  className,
}: {
  splitCount: number;
  partial?: boolean;
  className?: string;
}) {
  const labels = salesClaimKindLabels(splitCount, !!partial);
  if (labels.length === 0) return null;
  return (
    <span className={cn("inline-flex flex-wrap items-center justify-center gap-1", className)}>
      {labels.map((label) => (
        <Badge
          key={label.key}
          variant="outline"
          className={
            label.key === "partial"
              ? "border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
              : "border-sky-500 bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200"
          }
        >
          {label.text}
        </Badge>
      ))}
    </span>
  );
}
