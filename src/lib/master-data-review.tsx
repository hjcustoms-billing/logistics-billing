import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { errorToMessage } from "@/lib/errors";
import { CheckCheck } from "lucide-react";
import { toast } from "sonner";

export type MasterDataTable = "companies" | "bank_accounts";

export type ReviewFields = {
  created_at?: string | null;
  created_by?: string | null;
  reviewed_at?: string | null;
};

export const REVIEW_SELECT = "created_at,created_by,reviewed_at";

export function isPendingReview(row: ReviewFields) {
  return "reviewed_at" in row && !row.reviewed_at;
}

/** 등록자 id → 표시 이름 */
export function useProfileNames(enabled: boolean) {
  return useQuery({
    queryKey: ["profiles", "names"],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id,display_name,email");
      if (error) throw error;
      const map = new Map<string, string>();
      for (const p of (data ?? []) as { id: string; display_name: string | null; email: string | null }[]) {
        map.set(p.id, p.display_name?.trim() || p.email?.split("@")[0] || "알 수 없음");
      }
      return map;
    },
  });
}

export function usePendingReviewCount(table: MasterDataTable, enabled: boolean) {
  return useQuery({
    queryKey: [table, "pending-review-count"],
    enabled,
    queryFn: async () => {
      const { count, error } = await supabase
        .from(table)
        .select("id", { count: "exact", head: true })
        .is("reviewed_at", null);
      if (error) return 0;
      return count ?? 0;
    },
  });
}

export function useMarkReviewed(table: MasterDataTable) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      if (ids.length === 0) return 0;
      const { data: auth } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from(table)
        .update({ reviewed_at: new Date().toISOString(), reviewed_by: auth.user?.id ?? null } as never)
        .in("id", ids)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("확인 처리가 반영되지 않았습니다. 관리자 계정인지 확인해 주세요.");
      return data.length;
    },
    onSuccess: (count) => {
      toast.success(`${count}건을 확인 완료로 바꿨습니다`);
      qc.invalidateQueries({ queryKey: [table] });
    },
    onError: (e: unknown) => toast.error("확인 처리 실패", { description: errorToMessage(e) }),
  });
}

function formatCreatedAt(value: string | null | undefined) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/** 직원이 추가해 관리자 확인 전인 항목 표시 */
export function PendingReviewBadge({
  row,
  names,
}: {
  row: ReviewFields;
  names?: Map<string, string>;
}) {
  if (!isPendingReview(row)) return null;
  const who = row.created_by ? names?.get(row.created_by) : undefined;
  const when = formatCreatedAt(row.created_at);
  const detail = [who, when].filter(Boolean).join(" · ");
  return (
    <Badge
      variant="outline"
      className="ml-2 border-amber-500/50 bg-amber-50 text-[10px] font-medium text-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
      title={detail ? `등록: ${detail}` : undefined}
    >
      확인 대기{detail ? ` · ${detail}` : ""}
    </Badge>
  );
}

export function ReviewButton({
  onClick,
  disabled,
}: {
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button variant="ghost" size="icon" title="확인 완료" disabled={disabled} onClick={onClick}>
      <CheckCheck className="size-4 text-emerald-600" />
    </Button>
  );
}
