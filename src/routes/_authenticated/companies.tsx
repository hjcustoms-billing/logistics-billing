import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { formatBusinessNo } from "@/lib/domain";
import { errorToMessage, erpVendorCodeColumnError } from "@/lib/errors";
import { parseCompaniesExcelFile } from "@/lib/company-excel";
import { isErpVendorCodeColumnAvailable, upsertCompaniesFromRows } from "@/lib/company-import";
import { fetchCompanyTotalCount, searchCompanies } from "@/lib/company-queries";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import {
  PendingReviewBadge,
  ReviewButton,
  isPendingReview,
  useMarkReviewed,
  usePendingReviewCount,
  useProfileNames,
} from "@/lib/master-data-review";
import { Plus, Pencil, Trash2, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/companies")({
  component: CompaniesPage,
});

const DEFAULT_COMPANY_TYPE = "logistics";

type Company = {
  id: string; name: string; business_no: string | null; erp_vendor_code?: string | null; type: string;
  contact_person: string | null; contact_phone: string | null; contact_email: string | null;
  is_active: boolean;
  created_at?: string | null; created_by?: string | null; reviewed_at?: string | null;
};

function CompaniesPage() {
  const qc = useQueryClient();
  const { data: profile } = useMyProfile();
  const isAdmin = isAdminProfile(profile);
  const [editing, setEditing] = useState<Company | null>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [importing, setImporting] = useState(false);
  const [pendingOnly, setPendingOnly] = useState(false);
  const { data: profileNames } = useProfileNames(isAdmin);
  const { data: pendingCount = 0 } = usePendingReviewCount("companies", isAdmin);
  const markReviewed = useMarkReviewed("companies");

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const { data: totalCount = 0 } = useQuery({
    queryKey: ["companies", "count"],
    queryFn: fetchCompanyTotalCount,
  });

  const { data: erpColumnReady = true } = useQuery({
    queryKey: ["companies", "erp-column"],
    queryFn: isErpVendorCodeColumnAvailable,
  });

  const showPending = isAdmin && pendingOnly;
  const { data: list = [], isFetching } = useQuery({
    queryKey: ["companies", "search", debouncedSearch, showPending],
    queryFn: () =>
      searchCompanies({ q: debouncedSearch, limit: 200, activeOnly: false, pendingReviewOnly: showPending }),
  });

  const save = useMutation({
    mutationFn: async (input: Partial<Company> & { name: string; type: string }) => {
      if (input.erp_vendor_code?.trim()) {
        const ready = await isErpVendorCodeColumnAvailable();
        if (!ready) throw erpVendorCodeColumnError();
      }
      if (editing?.id) {
        if (!isAdmin) throw new Error("등록된 거래처는 관리자만 수정할 수 있습니다");
        const { error } = await supabase.from("companies").update(input as never).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("companies").insert(input as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("저장되었습니다");
      qc.invalidateQueries({ queryKey: ["companies"] });
      setOpen(false); setEditing(null);
    },
    onError: (e: Error) => toast.error("저장 실패", { description: e.message }),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      if (!isAdmin) throw new Error("등록된 거래처는 관리자만 삭제할 수 있습니다");
      const { error } = await supabase.from("companies").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("삭제되었습니다");
      qc.invalidateQueries({ queryKey: ["companies"] });
    },
    onError: (e: Error) => toast.error("삭제 실패", { description: e.message }),
  });

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!isAdmin) {
      toast.error("등록된 거래처 변경은 관리자만 할 수 있습니다");
      return;
    }
    setImporting(true);
    try {
      const rows = await parseCompaniesExcelFile(file);
      if (rows.length === 0) throw new Error("등록할 거래처가 없습니다");
      const { inserted, updated } = await upsertCompaniesFromRows(rows);
      const parts = [];
      if (inserted > 0) parts.push(`신규 ${inserted}건`);
      if (updated > 0) parts.push(`갱신 ${updated}건`);
      toast.success(`회계 거래처 업로드 완료 (${parts.join(", ") || "0건"})`);
      qc.invalidateQueries({ queryKey: ["companies"] });
    } catch (err) {
      toast.error("엑셀 업로드 실패", { description: errorToMessage(err) });
    } finally {
      setImporting(false);
    }
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    save.mutate({
      name: String(fd.get("name")),
      business_no: String(fd.get("business_no") || "").replace(/\D/g, "") || null,
      erp_vendor_code: String(fd.get("erp_vendor_code") || "").trim().slice(0, 10) || null,
      type: editing?.type ?? DEFAULT_COMPANY_TYPE,
      contact_person: String(fd.get("contact_person") || "") || null,
      contact_phone: String(fd.get("contact_phone") || "") || null,
      contact_email: String(fd.get("contact_email") || "") || null,
      is_active: fd.get("is_active") === "on",
    });
  }

  const emptyMessage = totalCount === 0
    ? "등록된 거래처가 없습니다"
    : showPending
      ? "확인 대기 중인 거래처가 없습니다"
      : debouncedSearch.trim()
        ? "검색 결과가 없습니다"
        : "거래처명 또는 사업자등록번호를 검색하세요 (최대 200건씩 표시)";

  return (
    <div>
      <PageHeader
        title="거래처 관리"
        description={
          isAdmin
            ? "화주·매입처를 등록·검색합니다. 직원이 추가한 거래처는 확인 대기로 표시됩니다."
            : "화주·매입처를 검색하고 없는 거래처는 추가할 수 있습니다. 등록된 거래처 수정·삭제는 관리자만 할 수 있습니다."
        }
        action={
          <div className="flex gap-2">
            {isAdmin && <label>
              <input type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImport} disabled={importing} />
              <Button variant="outline" className="h-auto py-2.5" asChild disabled={importing}>
                <span className="flex flex-col items-start gap-0.5">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <Upload className="size-4" />
                    {importing ? "업로드 중..." : "거래처 엑셀업로드"}
                  </span>
                  <span className="text-[11px] font-normal text-muted-foreground pl-6">회계 거래처 등록 (A열 ERP코드)</span>
                </span>
              </Button>
            </label>}
            <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }}>
              <DialogTrigger asChild>
                <Button className="h-auto py-2.5 flex flex-col items-start gap-0.5">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <Plus className="size-4" />
                    수기 추가
                  </span>
                  <span className="text-[11px] font-normal opacity-90 pl-6">수동으로 추가</span>
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>{editing ? "거래처 수정" : "수동으로 추가"}</DialogTitle></DialogHeader>
                <form onSubmit={onSubmit} className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="거래처명*"><Input name="name" required defaultValue={editing?.name} /></Field>
                    <Field label="사업자등록번호">
                      <Input
                        name="business_no"
                        inputMode="numeric"
                        className="tabular-nums"
                        placeholder="000-00-00000"
                        maxLength={12}
                        defaultValue={formatBusinessNo(editing?.business_no)}
                        onChange={(e) => {
                          const next = formatBusinessNo(e.target.value);
                          if (e.target.value !== next) e.target.value = next;
                        }}
                      />
                    </Field>
                    <Field label="ERP 거래처코드"><Input name="erp_vendor_code" placeholder="TR_CD (최대 10자)" maxLength={10} defaultValue={editing?.erp_vendor_code ?? ""} /></Field>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="담당자"><Input name="contact_person" defaultValue={editing?.contact_person ?? ""} /></Field>
                    <Field label="연락처"><Input name="contact_phone" defaultValue={editing?.contact_phone ?? ""} /></Field>
                  </div>
                  <Field label="이메일"><Input name="contact_email" type="email" defaultValue={editing?.contact_email ?? ""} /></Field>
                  <div className="flex items-center gap-2"><Switch name="is_active" defaultChecked={editing?.is_active ?? true} /><span className="text-sm">사용</span></div>
                  <DialogFooter><Button type="submit" disabled={save.isPending}>{save.isPending ? "저장 중..." : "저장"}</Button></DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        }
      />

      {!erpColumnReady && (
        <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-950 dark:text-amber-100">
          ERP 거래처코드(TR_CD) 컬럼이 DB에 없어 엑셀 A열 코드가 저장되지 않습니다. Supabase SQL Editor에서{" "}
          <code className="text-xs">supabase/setup_companies_erp_vendor_code.sql</code> 실행 후 거래처 엑셀을 다시 업로드해 주세요.
        </div>
      )}

      <div className="mb-4 flex items-center gap-3">
        <Input
          placeholder="거래처명 또는 사업자등록번호 검색"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
        {isAdmin && (
          <Button
            variant={pendingOnly ? "default" : "outline"}
            size="sm"
            onClick={() => setPendingOnly((v) => !v)}
          >
            확인 대기 {pendingCount.toLocaleString("ko-KR")}건
          </Button>
        )}
        {showPending && list.some(isPendingReview) && (
          <Button
            variant="outline"
            size="sm"
            disabled={markReviewed.isPending}
            onClick={() => {
              const ids = list.filter(isPendingReview).map((c) => c.id);
              if (confirm(`표시된 ${ids.length}건을 모두 확인 완료로 바꿀까요?`)) markReviewed.mutate(ids);
            }}
          >
            표시된 건 모두 확인
          </Button>
        )}
        <span className="text-sm text-muted-foreground">
          DB 등록 {totalCount.toLocaleString("ko-KR")}건
          {isFetching && " · 검색 중..."}
          {!showPending && !debouncedSearch.trim() && totalCount > 0 && " · 검색하면 목록이 표시됩니다"}
          {(showPending || debouncedSearch.trim()) && ` · 검색 결과 ${list.length}건`}
        </span>
      </div>

      <div className="rounded-2xl border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>거래처명</TableHead><TableHead>사업자등록번호</TableHead><TableHead>ERP코드</TableHead>
              <TableHead>담당자</TableHead><TableHead>연락처</TableHead><TableHead>상태</TableHead><TableHead className="w-20"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-sm text-muted-foreground py-12">
                  {emptyMessage}
                </TableCell>
              </TableRow>
            )}
            {list.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-medium">
                  {c.name}
                  <PendingReviewBadge row={c} names={profileNames} />
                </TableCell>
                <TableCell className="tabular-nums text-muted-foreground">{formatBusinessNo(c.business_no) || "-"}</TableCell>
                <TableCell className="text-sm">{c.erp_vendor_code || "-"}</TableCell>
                <TableCell>{c.contact_person || "-"}</TableCell>
                <TableCell className="text-muted-foreground">{c.contact_phone || "-"}</TableCell>
                <TableCell>{c.is_active ? <Badge>사용</Badge> : <Badge variant="outline">미사용</Badge>}</TableCell>
                <TableCell>
                  {isAdmin && (
                    <div className="flex gap-1">
                      {isPendingReview(c) && (
                        <ReviewButton disabled={markReviewed.isPending} onClick={() => markReviewed.mutate([c.id])} />
                      )}
                      <Button variant="ghost" size="icon" onClick={() => { setEditing(c as Company); setOpen(true); }}><Pencil className="size-4" /></Button>
                      <Button variant="ghost" size="icon" onClick={() => { if (confirm("삭제하시겠습니까?")) del.mutate(c.id); }}><Trash2 className="size-4" /></Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}
