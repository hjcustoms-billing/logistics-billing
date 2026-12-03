import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NumericBillingMonthInput, NumericYmdInput } from "@/components/numeric-date-input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatYearMonth } from "@/lib/domain";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import {
  deleteBillingMonthCutoff,
  listBillingMonthCutoffs,
  upsertBillingMonthCutoff,
} from "@/lib/billing-month-cutoffs.functions";
import {
  cutoffAtFromCutoffDate,
  type BillingMonthCutoffRow,
} from "@/lib/billing-month-cutoffs";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/billing-cutoffs")({
  component: AdminBillingCutoffsPage,
});

type RowDraft = {
  billing_month: string;
  cutoff_date: string;
  is_closed: "YES" | "NO";
};

function AdminBillingCutoffsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const callList = listBillingMonthCutoffs;
  const callUpsert = upsertBillingMonthCutoff;
  const callDelete = deleteBillingMonthCutoff;
  const { data: myProfile, isLoading: profileLoading } = useMyProfile();
  const isAdmin = isAdminProfile(myProfile);

  useEffect(() => {
    if (!profileLoading && myProfile && !isAdmin) {
      toast.error("관리자만 접근할 수 있습니다");
      navigate({ to: "/dashboard" });
    }
  }, [profileLoading, myProfile, isAdmin, navigate]);

  const { data: rows = [], isLoading, isFetching } = useQuery({
    queryKey: ["billing_month_cutoffs", "all"],
    queryFn: () => callList(),
    enabled: isAdmin,
    staleTime: 30_000,
  });

  const rowByMonth = useMemo(() => {
    const map: Record<string, BillingMonthCutoffRow> = {};
    for (const r of rows) map[r.billing_month] = r;
    return map;
  }, [rows]);

  const displayMonths = useMemo(
    () => [...rows].map((r) => r.billing_month).sort((a, b) => a.localeCompare(b)),
    [rows],
  );

  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [newRow, setNewRow] = useState<RowDraft>({ billing_month: "", cutoff_date: "", is_closed: "NO" });

  useEffect(() => {
    setDrafts((prev) => {
      const next: Record<string, RowDraft> = {};
      for (const m of displayMonths) {
        const r = rowByMonth[m];
        const fromDb: RowDraft = {
          billing_month: m,
          cutoff_date: r?.cutoff_date ?? "",
          is_closed: r?.is_closed ? "YES" : "NO",
        };
        const existing = prev[m];
        if (
          existing &&
          (existing.cutoff_date !== fromDb.cutoff_date || existing.is_closed !== fromDb.is_closed)
        ) {
          next[m] = existing;
        } else {
          next[m] = fromDb;
        }
      }
      return next;
    });
  }, [displayMonths, rowByMonth]);

  const upsertMut = useMutation({
    mutationFn: async (draft: RowDraft) => {
      const cutoffDate = draft.cutoff_date.trim();
      if (cutoffDate && !cutoffAtFromCutoffDate(cutoffDate)) {
        throw new Error("청구마감일은 YYYYMMDD 8자리로 입력하세요");
      }
      return callUpsert({
        data: {
          billing_month: draft.billing_month,
          cutoff_date: cutoffDate,
          is_closed: draft.is_closed === "YES",
        },
      });
    },
    onSuccess: (result) => {
      toast.success("저장되었습니다");
      if (result?.row) {
        qc.setQueryData<BillingMonthCutoffRow[]>(["billing_month_cutoffs", "all"], (old = []) => {
          const idx = old.findIndex((r) => r.billing_month === result.row.billing_month);
          if (idx >= 0) {
            const next = [...old];
            next[idx] = result.row as BillingMonthCutoffRow;
            return next.sort((a, b) => a.billing_month.localeCompare(b.billing_month));
          }
          return [...old, result.row as BillingMonthCutoffRow].sort((a, b) =>
            a.billing_month.localeCompare(b.billing_month),
          );
        });
      }
      void qc.invalidateQueries({ queryKey: ["billing_month_cutoffs"] });
    },
    onError: (e: Error) => toast.error("저장 실패", { description: e.message }),
  });

  const deleteMut = useMutation({
    mutationFn: async (billing_month: string) => {
      await callDelete({ data: { billing_month } });
      return billing_month;
    },
    onSuccess: (billing_month) => {
      toast.success("삭제했습니다");
      qc.setQueryData<BillingMonthCutoffRow[]>(["billing_month_cutoffs", "all"], (old = []) =>
        old.filter((r) => r.billing_month !== billing_month),
      );
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[billing_month];
        return next;
      });
      void qc.invalidateQueries({ queryKey: ["billing_month_cutoffs"] });
    },
    onError: (e: Error) => toast.error("해제 실패", { description: e.message }),
  });

  if (profileLoading || !isAdmin) {
    return (
      <div className="rounded-2xl border bg-card p-12 text-center text-muted-foreground">
        {profileLoading ? "권한 확인 중..." : "접근 권한이 없습니다"}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="대상 월 마감" description="마감된 대상 월은 청구서 작성 Step 1에서 선택지에서 숨김 처리됩니다." />

      <div className="rounded-2xl border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[120px]">대상 월</TableHead>
              <TableHead className="w-[140px]">청구마감일</TableHead>
              <TableHead className="w-[110px]">마감 여부</TableHead>
              <TableHead className="w-[110px]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={4} className="py-12 text-center text-muted-foreground">
                  불러오는 중...
                </TableCell>
              </TableRow>
            )}
            {!isLoading &&
              displayMonths
                .map((m) => {
                  const r = rowByMonth[m];
                  const closed = Boolean(r?.is_closed);
                  const draft = drafts[m] ?? { billing_month: m, cutoff_date: "", is_closed: "NO" };
                  const hasRow = Boolean(r);
                  return (
                    <TableRow key={m}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          {m}
                          {hasRow && (
                            <Badge variant={closed ? "secondary" : "outline"} className="font-normal">
                              {closed ? "마감" : "오픈"}
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">{formatYearMonth(m)}</div>
                      </TableCell>
                      <TableCell>
                        <NumericYmdInput
                          value={draft.cutoff_date}
                          onChange={(cutoff_date) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [m]: { ...draft, cutoff_date },
                            }))
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Select
                          value={draft.is_closed}
                          onValueChange={(v) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [m]: { ...draft, is_closed: v as "YES" | "NO" },
                            }))
                          }
                        >
                          <SelectTrigger className="h-9 w-[90px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="NO">NO</SelectItem>
                            <SelectItem value="YES">YES</SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="outline"
                            onClick={() => deleteMut.mutate(m)}
                            disabled={!hasRow || deleteMut.isPending || upsertMut.isPending}
                          >
                            삭제
                          </Button>
                          <Button
                            onClick={() => upsertMut.mutate(draft)}
                            disabled={upsertMut.isPending || deleteMut.isPending}
                          >
                            저장
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}

            {!isLoading && (
              <TableRow className="bg-muted/20">
                <TableCell>
                  <NumericBillingMonthInput
                    value={newRow.billing_month}
                    onChange={(billing_month) => setNewRow((p) => ({ ...p, billing_month }))}
                  />
                </TableCell>
                <TableCell>
                  <NumericYmdInput
                    value={newRow.cutoff_date}
                    onChange={(cutoff_date) => setNewRow((p) => ({ ...p, cutoff_date }))}
                  />
                </TableCell>
                <TableCell>
                  <Select value={newRow.is_closed} onValueChange={(v) => setNewRow((p) => ({ ...p, is_closed: v as any }))}>
                    <SelectTrigger className="h-9 w-[90px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NO">NO</SelectItem>
                      <SelectItem value="YES">YES</SelectItem>
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <div className="flex justify-end">
                    <Button
                      onClick={() => {
                        const ym = newRow.billing_month.trim();
                        if (!/^\d{4}-\d{2}$/.test(ym)) {
                          return toast.error("대상 월은 YYYYMM 6자리로 입력하세요");
                        }
                        if (drafts[ym]) return toast.error("이미 존재하는 대상 월입니다");
                        const row: RowDraft = { ...newRow, billing_month: ym };
                        upsertMut.mutate(row);
                        setNewRow({ billing_month: "", cutoff_date: "", is_closed: "NO" });
                      }}
                    >
                      추가
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {isFetching && !isLoading && (
        <p className="text-xs text-muted-foreground">목록을 새로고침하는 중...</p>
      )}
    </div>
  );
}

