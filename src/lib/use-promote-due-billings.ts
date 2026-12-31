import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { fetchBillingsList, promoteDueBillingsToPaid } from "@/lib/billing-queries";
import { msUntilNextSeoulMidnight } from "@/lib/domain";
import { readSkipAutoPaidIds } from "@/lib/skip-auto-paid";

/** 지급대기를 말일 다음 한국 0시에 지급완료로 넘긴다. 화면을 연 뒤에도 자정에 다시 확인한다. */
export function usePromoteDueBillings(enabled: boolean) {
  const qc = useQueryClient();
  const { data: billings = [] } = useQuery({
    queryKey: ["billings", "admin"],
    queryFn: fetchBillingsList,
    enabled,
  });

  useEffect(() => {
    if (!enabled || billings.length === 0) return;
    let cancelled = false;
    const skip = readSkipAutoPaidIds();
    promoteDueBillingsToPaid(billings.filter((row) => !skip.has(row.id)))
      .then((count) => {
        if (!cancelled && count > 0) qc.invalidateQueries({ queryKey: ["billings"] });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [enabled, billings, qc]);

  useEffect(() => {
    if (!enabled) return;
    const id = window.setTimeout(() => {
      qc.invalidateQueries({ queryKey: ["billings"] });
    }, msUntilNextSeoulMidnight());
    return () => window.clearTimeout(id);
  }, [enabled, qc]);
}
