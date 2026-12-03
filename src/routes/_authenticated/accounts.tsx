import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/app-shell";
import { BankSelect } from "@/components/bank-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { parseVirtualAccountsExcelFile, type VirtualAccountExcelRow } from "@/lib/account-excel";
import {
  resolveBankAccountColumns,
  saveVirtualAccountRow,
  upsertVirtualAccountsFromRows,
  virtualAccountRowFromDb,
} from "@/lib/account-import";
import { errorToMessage, isMissingAccountCodeColumn } from "@/lib/errors";
import { formatAccountNumber, VIRTUAL_ACCOUNT_BANK } from "@/lib/domain";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import {
  PendingReviewBadge,
  REVIEW_SELECT,
  ReviewButton,
  isPendingReview,
  useMarkReviewed,
  useProfileNames,
  type ReviewFields,
} from "@/lib/master-data-review";
import { AlertTriangle, Plus, Pencil, Trash2, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/accounts")({
  component: AccountsPage,
});

type VirtualAccount = ReviewFields & {
  id: string;
  bank_name: string;
  branch?: string | null;
  payee_name: string;
  account_code: string | null;
  account_number: string;
  payment_type: string;
};

type DirectAccount = ReviewFields & {
  id: string;
  payee_name: string;
  bank_name: string;
  account_number: string;
  account_holder: string | null;
  payment_type: string;
};

type DisplayRow = VirtualAccountExcelRow & ReviewFields & { id: string; draft?: boolean };

function AccountsPage() {
  return (
    <div>
      <PageHeader
        title="계좌 관리"
        description="매입처 직접입금 계좌와 옵스 가상계좌를 등록·관리합니다. 누구나 추가할 수 있고, 등록된 계좌 수정·삭제는 관리자만 할 수 있습니다."
      />
      <Tabs defaultValue="direct" className="space-y-4">
        <TabsList>
          <TabsTrigger value="direct">매입처 직접입금</TabsTrigger>
          <TabsTrigger value="virtual">옵스 가상계좌</TabsTrigger>
        </TabsList>
        <TabsContent value="direct" className="mt-0">
          <DirectAccountsPanel />
        </TabsContent>
        <TabsContent value="virtual" className="mt-0">
          <VirtualAccountsPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function DirectAccountsPanel() {
  const qc = useQueryClient();
  const { data: profile } = useMyProfile();
  const isAdmin = isAdminProfile(profile);
  const [editing, setEditing] = useState<DirectAccount | null>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [pendingOnly, setPendingOnly] = useState(false);
  const { data: profileNames } = useProfileNames(isAdmin);
  const markReviewed = useMarkReviewed("bank_accounts");

  const {
    data: accounts = [],
    isFetching,
    isError,
    error: loadError,
  } = useQuery({
    queryKey: ["bank_accounts", "direct"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bank_accounts")
        .select(`id,payee_name,bank_name,account_number,account_holder,payment_type,${REVIEW_SELECT}`)
        .eq("payment_type", "direct")
        .order("bank_name")
        .order("account_number");
      if (error) throw error;
      return (data ?? []) as DirectAccount[];
    },
  });

  const pendingCount = useMemo(() => accounts.filter(isPendingReview).length, [accounts]);
  const showPending = isAdmin && pendingOnly;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = showPending ? accounts.filter(isPendingReview) : accounts;
    if (!q) return base;
    return base.filter((a) =>
      [a.bank_name, a.account_number, a.account_holder]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [accounts, search, showPending]);

  function resetForm(account?: DirectAccount | null) {
    setEditing(account ?? null);
    setBankName(account?.bank_name ?? "");
    setAccountNumber(account?.account_number ?? "");
    setAccountHolder(account?.account_holder ?? "");
  }

  const save = useMutation({
    mutationFn: async () => {
      const bank_name = bankName.trim();
      const account_number = accountNumber.replace(/\D/g, "");
      const account_holder = accountHolder.trim();
      const payee_name = account_holder;
      if (!bank_name || !account_number || !account_holder) {
        throw new Error("은행·계좌번호·예금주명은 필수입니다");
      }

      if (!editing?.id) {
        const { data: existing, error: findErr } = await supabase
          .from("bank_accounts")
          .select("id")
          .eq("payment_type", "direct")
          .eq("bank_name", bank_name)
          .eq("account_number", account_number)
          .eq("account_holder", account_holder)
          .maybeSingle();
        if (findErr) throw findErr;
        if (existing?.id) throw new Error("같은 은행·계좌번호·예금주의 계좌가 이미 있습니다");
      }

      const row = {
        payee_name,
        bank_name,
        account_number,
        account_holder,
        payment_type: "direct",
        is_active: true,
      };

      if (editing?.id) {
        if (!isAdmin) throw new Error("등록된 계좌는 관리자만 수정할 수 있습니다");
        const { error } = await supabase.from("bank_accounts").update(row as never).eq("id", editing.id);
        if (error) throw error;
        return;
      }

      const { error } = await supabase.from("bank_accounts").insert(row as never);
      if (error) throw error;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["bank_accounts"] });
      toast.success("저장되었습니다");
      setOpen(false);
      resetForm(null);
    },
    onError: (e: unknown) => toast.error("저장 실패", { description: errorToMessage(e) }),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      if (!isAdmin) throw new Error("등록된 계좌는 관리자만 삭제할 수 있습니다");
      const { error } = await supabase.from("bank_accounts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("삭제됨");
      qc.invalidateQueries({ queryKey: ["bank_accounts"] });
    },
    onError: (e: unknown) => toast.error("삭제 실패", { description: errorToMessage(e) }),
  });

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Input
            placeholder="은행·계좌·예금주 검색"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-sm"
          />
          {isAdmin && (
            <PendingFilterButtons
              pendingOnly={pendingOnly}
              pendingCount={pendingCount}
              onToggle={() => setPendingOnly((v) => !v)}
              visiblePendingIds={showPending ? filtered.filter(isPendingReview).map((a) => a.id) : []}
              reviewing={markReviewed.isPending}
              onReviewAll={(ids) => markReviewed.mutate(ids)}
            />
          )}
          <span className="text-sm text-muted-foreground">
            {isFetching ? "불러오는 중..." : `${accounts.length.toLocaleString("ko-KR")}건`}
            {search.trim() ? ` · 표시 ${filtered.length.toLocaleString("ko-KR")}건` : ""}
          </span>
        </div>
        <Dialog
          open={open}
          onOpenChange={(o) => {
            setOpen(o);
            if (!o) resetForm(null);
          }}
        >
          <DialogTrigger asChild>
            <Button
              onClick={() => {
                resetForm(null);
              }}
            >
              <Plus className="size-4" />
              직접입금 추가
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editing ? "직접입금 계좌 수정" : "직접입금 계좌 추가"}</DialogTitle>
            </DialogHeader>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate();
              }}
            >
              <Field label="은행*">
                <BankSelect value={bankName} onChange={setBankName} required showAdd={false} className="w-full" />
              </Field>
              <Field label="계좌번호*">
                <Input
                  value={formatAccountNumber(bankName, accountNumber)}
                  onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))}
                  className="font-mono"
                  inputMode="numeric"
                  required
                  disabled={!bankName}
                  placeholder="계좌번호"
                />
              </Field>
              <Field label="예금주명*">
                <Input
                  value={accountHolder}
                  onChange={(e) => setAccountHolder(e.target.value)}
                  required
                  disabled={!bankName}
                  placeholder="예금주명"
                />
              </Field>
              <DialogFooter>
                <Button type="submit" disabled={save.isPending}>
                  {save.isPending ? "저장 중..." : "저장"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {isError && (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangle className="size-4" />
          <AlertTitle>직접입금 계좌 목록을 불러오지 못했습니다</AlertTitle>
          <AlertDescription>{errorToMessage(loadError)}</AlertDescription>
        </Alert>
      )}

      <div className="rounded-2xl border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>은행</TableHead>
              <TableHead>계좌번호</TableHead>
              <TableHead>예금주명</TableHead>
              <TableHead className="w-20" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-sm text-muted-foreground py-12">
                  {accounts.length === 0
                    ? "직접입금 계좌를 추가하세요"
                    : showPending
                      ? "확인 대기 중인 계좌가 없습니다"
                      : "검색 결과가 없습니다"}
                </TableCell>
              </TableRow>
            )}
            {filtered.map((a) => (
              <TableRow key={a.id}>
                <TableCell>{a.bank_name}</TableCell>
                <TableCell className="text-sm">
                  {formatAccountNumber(a.bank_name, a.account_number)}
                </TableCell>
                <TableCell>
                  {a.account_holder || "-"}
                  <PendingReviewBadge row={a} names={profileNames} />
                </TableCell>
                <TableCell>
                  {isAdmin && (
                    <div className="flex gap-1">
                      {isPendingReview(a) && (
                        <ReviewButton disabled={markReviewed.isPending} onClick={() => markReviewed.mutate([a.id])} />
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          resetForm(a);
                          setOpen(true);
                        }}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          if (confirm("삭제하시겠습니까?")) del.mutate(a.id);
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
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

function VirtualAccountsPanel() {
  const qc = useQueryClient();
  const { data: profile } = useMyProfile();
  const isAdmin = isAdminProfile(profile);
  const [editing, setEditing] = useState<VirtualAccount | null>(null);
  const [open, setOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [search, setSearch] = useState("");
  const [uploadedRows, setUploadedRows] = useState<VirtualAccountExcelRow[]>([]);
  const [dbSaveFailed, setDbSaveFailed] = useState(false);
  const [dbSaveError, setDbSaveError] = useState<string | null>(null);
  const [pendingOnly, setPendingOnly] = useState(false);
  const { data: profileNames } = useProfileNames(isAdmin);
  const markReviewed = useMarkReviewed("bank_accounts");

  const {
    data: accounts = [],
    isFetching,
    isError,
    error: loadError,
  } = useQuery({
    queryKey: ["bank_accounts", "virtual"],
    queryFn: async () => {
      const cols = await resolveBankAccountColumns();
      const selectCols = [
        "id",
        "bank_name",
        cols.branch ? "branch" : null,
        "payee_name",
        cols.account_code ? "account_code" : null,
        "account_number",
        "payment_type",
        REVIEW_SELECT,
      ]
        .filter(Boolean)
        .join(",");

      const result = await supabase
        .from("bank_accounts")
        .select(selectCols)
        .eq("payment_type", "virtual_account")
        .order("payee_name")
        .order("account_number");

      if (result.error && isMissingAccountCodeColumn(result.error)) {
        const fallback = await supabase
          .from("bank_accounts")
          .select(`id,bank_name,payee_name,account_number,payment_type,${REVIEW_SELECT}`)
          .eq("payment_type", "virtual_account")
          .order("payee_name")
          .order("account_number");
        if (fallback.error) throw fallback.error;
        return (fallback.data ?? []).map((a) => ({
          ...(a as VirtualAccount),
          account_code: null,
          branch: null,
        }));
      }

      if (result.error) throw result.error;
      return (result.data ?? []).map((a) => ({
        ...(a as VirtualAccount),
        account_code: "account_code" in a ? (a as VirtualAccount).account_code : null,
        branch: "branch" in a ? (a as VirtualAccount).branch : null,
      }));
    },
  });

  const savedRows: DisplayRow[] = useMemo(
    () =>
      accounts.map((a) => ({
        id: a.id,
        draft: false,
        created_at: a.created_at,
        created_by: a.created_by,
        reviewed_at: a.reviewed_at,
        ...virtualAccountRowFromDb(a),
      })),
    [accounts],
  );

  const displayRows: DisplayRow[] = useMemo(() => {
    if (uploadedRows.length === 0) return savedRows;
    const draftRows = uploadedRows.map((r, i) => ({ id: `upload-${i}`, draft: true as const, ...r }));
    if (dbSaveFailed) return draftRows;
    return [...draftRows, ...savedRows];
  }, [uploadedRows, savedRows, dbSaveFailed]);

  const pendingCount = useMemo(() => savedRows.filter(isPendingReview).length, [savedRows]);
  const showPending = isAdmin && pendingOnly;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = showPending ? displayRows.filter((r) => !r.draft && isPendingReview(r)) : displayRows;
    if (!q) return base;
    return base.filter((r) =>
      [r.branch, r.trade_name, r.code, r.virtual_account_number].some((v) =>
        String(v).toLowerCase().includes(q),
      ),
    );
  }, [displayRows, search, showPending]);

  const save = useMutation({
    mutationFn: async (input: VirtualAccountExcelRow) => {
      if (editing?.id && !isAdmin) throw new Error("등록된 계좌는 관리자만 수정할 수 있습니다");
      await saveVirtualAccountRow(input, editing?.id);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["bank_accounts"] });
      setUploadedRows([]);
      setDbSaveFailed(false);
      setDbSaveError(null);
      toast.success("저장되었습니다");
      setOpen(false);
      setEditing(null);
    },
    onError: (e: unknown) => toast.error("저장 실패", { description: errorToMessage(e) }),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      if (!isAdmin) throw new Error("등록된 계좌는 관리자만 삭제할 수 있습니다");
      const { error } = await supabase.from("bank_accounts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("삭제됨");
      qc.invalidateQueries({ queryKey: ["bank_accounts"] });
    },
    onError: (e: unknown) => toast.error("삭제 실패", { description: errorToMessage(e) }),
  });

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!isAdmin) {
      toast.error("등록된 가상계좌 변경은 관리자만 할 수 있습니다");
      return;
    }
    setImporting(true);
    setDbSaveFailed(false);
    setDbSaveError(null);
    try {
      const parsed = await parseVirtualAccountsExcelFile(file);
      setUploadedRows(parsed);

      try {
        const { inserted, updated, missingColumns } = await upsertVirtualAccountsFromRows(parsed);
        const parts = [];
        if (inserted > 0) parts.push(`신규 ${inserted}건`);
        if (updated > 0) parts.push(`갱신 ${updated}건`);
        toast.success(`가상계좌 엑셀 반영 완료 (${parts.join(", ") || `${parsed.length}건`})`);
        if (missingColumns.length > 0) {
          toast.warning("일부 컬럼은 DB에 저장되지 않았습니다", {
            description: `Supabase SQL Editor에서 setup_bank_accounts_columns.sql 실행 후 다시 업로드해 주세요. (누락: ${missingColumns.join(", ")})`,
          });
        }
        setUploadedRows([]);
        setDbSaveFailed(false);
        setDbSaveError(null);
        await qc.invalidateQueries({ queryKey: ["bank_accounts"] });
      } catch (dbErr) {
        const msg = errorToMessage(dbErr);
        setDbSaveFailed(true);
        setDbSaveError(msg);
        toast.error("DB 저장 실패 — 아래 목록은 미리보기입니다", { description: msg });
      }
    } catch (err) {
      setUploadedRows([]);
      toast.error("엑셀 업로드 실패", { description: errorToMessage(err) });
    } finally {
      setImporting(false);
    }
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const input: VirtualAccountExcelRow = {
      branch: String(fd.get("branch")),
      trade_name: String(fd.get("trade_name")),
      code: String(fd.get("code")),
      virtual_account_number: String(fd.get("virtual_account_number")),
    };
    if (!input.branch || !input.trade_name || !input.virtual_account_number) {
      toast.error("지점·상호·가상계좌번호는 필수입니다");
      return;
    }
    save.mutate(input);
  }

  function openEdit(row: VirtualAccountExcelRow, id: string) {
    setEditing({
      id,
      bank_name: VIRTUAL_ACCOUNT_BANK,
      branch: row.branch,
      payee_name: row.trade_name,
      account_code: row.code || null,
      account_number: row.virtual_account_number,
      payment_type: "virtual_account",
    });
    setOpen(true);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Input
            placeholder="지점·상호·코드·가상계좌번호 검색"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-sm"
          />
          {isAdmin && (
            <PendingFilterButtons
              pendingOnly={pendingOnly}
              pendingCount={pendingCount}
              onToggle={() => setPendingOnly((v) => !v)}
              visiblePendingIds={showPending ? filtered.filter((r) => !r.draft && isPendingReview(r)).map((r) => r.id) : []}
              reviewing={markReviewed.isPending}
              onReviewAll={(ids) => markReviewed.mutate(ids)}
            />
          )}
          <span className="text-sm text-muted-foreground">
            {isFetching
              ? "불러오는 중..."
              : `DB 저장 ${savedRows.length.toLocaleString("ko-KR")}건`}
            {uploadedRows.length > 0
              ? dbSaveFailed
                ? ` · 미저장 미리보기 ${uploadedRows.length.toLocaleString("ko-KR")}건`
                : ` · 엑셀 반영 중 ${uploadedRows.length.toLocaleString("ko-KR")}건`
              : ""}
            {search.trim() ? ` · 표시 ${filtered.length.toLocaleString("ko-KR")}건` : ""}
          </span>
        </div>
        <div className="flex gap-2">
          {isAdmin && <label>
            <input type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImport} disabled={importing} />
            <Button variant="outline" asChild disabled={importing}>
              <span>
                <Upload className="size-4" />
                {importing ? "업로드 중..." : "엑셀업로드"}
              </span>
            </Button>
          </label>}
          <Dialog
            open={open}
            onOpenChange={(o) => {
              setOpen(o);
              if (!o) setEditing(null);
            }}
          >
            <DialogTrigger asChild>
              <Button onClick={() => setEditing(null)}>
                <Plus className="size-4" />
                가상계좌 추가
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editing ? "가상계좌 수정" : "가상계좌 추가"}</DialogTitle>
              </DialogHeader>
              <form onSubmit={onSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="지점*">
                    <Input name="branch" required defaultValue={editing?.branch ?? editing?.bank_name} />
                  </Field>
                  <Field label="상호*">
                    <Input name="trade_name" required defaultValue={editing?.payee_name} />
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="코드">
                    <Input name="code" defaultValue={editing?.account_code ?? ""} />
                  </Field>
                  <Field label="가상계좌번호*">
                    <Input
                      name="virtual_account_number"
                      required
                      defaultValue={editing?.account_number}
                      className="font-mono"
                    />
                  </Field>
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={save.isPending}>
                    {save.isPending ? "저장 중..." : "저장"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {isError && (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangle className="size-4" />
          <AlertTitle>가상계좌 목록을 불러오지 못했습니다</AlertTitle>
          <AlertDescription>{errorToMessage(loadError)}</AlertDescription>
        </Alert>
      )}

      {dbSaveFailed && uploadedRows.length > 0 && (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangle className="size-4" />
          <AlertTitle>DB에 저장되지 않았습니다</AlertTitle>
          <AlertDescription>
            {dbSaveError ?? "저장 오류가 발생했습니다."} 엑셀에서 읽은 {uploadedRows.length.toLocaleString("ko-KR")}
            건은 미리보기로만 표시됩니다. 페이지를 나가면 사라집니다. Supabase SQL Editor에서{" "}
            <code className="text-xs">supabase/setup_bank_accounts_columns.sql</code> 실행 후 다시 업로드하거나 수기로
            저장해 주세요.
          </AlertDescription>
        </Alert>
      )}

      <div className="rounded-2xl border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>지점</TableHead>
              <TableHead>상호</TableHead>
              <TableHead className="w-28">코드</TableHead>
              <TableHead>가상계좌번호</TableHead>
              <TableHead className="w-20" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-12">
                  {displayRows.length === 0
                    ? "가상계좌 엑셀을 업로드하거나 수기로 추가하세요"
                    : showPending
                      ? "확인 대기 중인 계좌가 없습니다"
                      : "검색 결과가 없습니다"}
                </TableCell>
              </TableRow>
            )}
            {filtered.map((r) => (
              <TableRow key={r.id} className={r.draft ? "bg-amber-50/80 dark:bg-amber-950/20" : undefined}>
                <TableCell>
                  {r.branch}
                  {r.draft ? (
                    <span className="ml-2 text-[10px] font-medium text-amber-700 dark:text-amber-400">미저장</span>
                  ) : null}
                </TableCell>
                <TableCell className="font-medium">
                  {r.trade_name}
                  {!r.draft && <PendingReviewBadge row={r} names={profileNames} />}
                </TableCell>
                <TableCell className="text-muted-foreground">{r.code || "-"}</TableCell>
                <TableCell className="text-sm">{r.virtual_account_number}</TableCell>
                <TableCell>
                  {isAdmin && !r.draft && (
                    <div className="flex gap-1">
                      {isPendingReview(r) && (
                        <ReviewButton disabled={markReviewed.isPending} onClick={() => markReviewed.mutate([r.id])} />
                      )}
                      <Button variant="ghost" size="icon" onClick={() => openEdit(r, r.id)}>
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          if (confirm("삭제하시겠습니까?")) del.mutate(r.id);
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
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

function PendingFilterButtons({
  pendingOnly,
  pendingCount,
  onToggle,
  visiblePendingIds,
  reviewing,
  onReviewAll,
}: {
  pendingOnly: boolean;
  pendingCount: number;
  onToggle: () => void;
  visiblePendingIds: string[];
  reviewing: boolean;
  onReviewAll: (ids: string[]) => void;
}) {
  return (
    <>
      <Button variant={pendingOnly ? "default" : "outline"} size="sm" onClick={onToggle}>
        확인 대기 {pendingCount.toLocaleString("ko-KR")}건
      </Button>
      {visiblePendingIds.length > 0 && (
        <Button
          variant="outline"
          size="sm"
          disabled={reviewing}
          onClick={() => {
            if (confirm(`표시된 ${visiblePendingIds.length}건을 모두 확인 완료로 바꿀까요?`)) onReviewAll(visiblePendingIds);
          }}
        >
          표시된 건 모두 확인
        </Button>
      )}
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
