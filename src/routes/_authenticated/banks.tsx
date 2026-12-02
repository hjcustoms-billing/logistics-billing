import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/app-shell";
import { fetchBanks, type Bank } from "@/lib/bank-queries";
import { parseBanksExcelFile } from "@/lib/bank-excel";
import { upsertBanksFromRows } from "@/lib/bank-import";
import {
  deleteLocalBank,
  upsertLocalBank,
  upsertLocalBanksFromExcel,
} from "@/lib/banks-local";
import { errorToMessage } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Pencil, Trash2, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/banks")({
  component: BanksPage,
});

function BanksPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Bank | null>(null);
  const [open, setOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    if (open) setIsActive(editing?.is_active ?? true);
  }, [open, editing]);

  const { data: banks = [] } = useQuery({
    queryKey: ["banks", "all"],
    queryFn: () => fetchBanks(false),
  });

  const save = useMutation({
    mutationFn: async (input: { name: string; code?: string | null; is_active: boolean; sort_order?: number }) => {
      upsertLocalBank({
        id: editing?.id,
        name: input.name,
        code: input.code,
        sort_order: input.sort_order ?? (editing ? editing.sort_order : (banks.length + 1) * 10),
        is_active: input.is_active,
      });
    },
    onSuccess: () => {
      toast.success("저장되었습니다");
      qc.invalidateQueries({ queryKey: ["banks"] });
      setOpen(false);
      setEditing(null);
    },
    onError: (e: unknown) => toast.error("저장 실패", { description: errorToMessage(e) }),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      deleteLocalBank(id);
    },
    onSuccess: () => {
      toast.success("삭제됨");
      qc.invalidateQueries({ queryKey: ["banks"] });
    },
    onError: (e: unknown) => toast.error("삭제 실패", { description: errorToMessage(e) }),
  });

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    save.mutate({
      name: String(fd.get("name")),
      code: String(fd.get("code") || "") || null,
      is_active: isActive,
      sort_order: Number(fd.get("sort_order") || 0) || undefined,
    });
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true);
    try {
      const parsed = await parseBanksExcelFile(file);
      const saved = upsertLocalBanksFromExcel(parsed);
      await qc.invalidateQueries({ queryKey: ["banks"] });
      toast.success(`은행 엑셀 저장 완료 (${saved.length}건)`);

      // Supabase 테이블이 있으면 백그라운드 동기화 (실패해도 무시)
      upsertBanksFromRows(parsed).catch(() => {});
    } catch (err) {
      toast.error("엑셀 업로드 실패", { description: errorToMessage(err) });
    } finally {
      setImporting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="은행 관리"
        description="코드·은행명 엑셀을 업로드하면 바로 저장됩니다 (이 브라우저에 보관)"
        action={
          <div className="flex gap-2">
            <Button variant="outline" disabled={importing} asChild>
              <label className="cursor-pointer">
                <Upload className="size-4" />
                {importing ? "업로드 중..." : "엑셀 업로드"}
                <input type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImport} />
              </label>
            </Button>
            <Dialog
              open={open}
              onOpenChange={(o) => {
                setOpen(o);
                if (!o) setEditing(null);
              }}
            >
              <DialogTrigger asChild>
                <Button>
                  <Plus className="size-4" />
                  은행 추가
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{editing ? "은행 수정" : "은행 추가"}</DialogTitle>
                </DialogHeader>
                <form onSubmit={onSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>은행코드</Label>
                    <Input name="code" placeholder="예: 004" defaultValue={editing?.code ?? ""} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>은행명*</Label>
                    <Input name="name" required defaultValue={editing?.name} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>정렬 순서</Label>
                    <Input
                      name="sort_order"
                      type="number"
                      defaultValue={editing?.sort_order ?? ""}
                      placeholder="숫자가 작을수록 위에 표시"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch checked={isActive} onCheckedChange={setIsActive} />
                    <span className="text-sm">사용</span>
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
        }
      />

      <div className="rounded-2xl border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-24">코드</TableHead>
              <TableHead>은행명</TableHead>
              <TableHead className="w-24">순서</TableHead>
              <TableHead className="w-24">상태</TableHead>
              <TableHead className="w-20" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {banks.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-12">
                  은행별 코드 엑셀을 업로드하거나 수기로 추가하세요
                </TableCell>
              </TableRow>
            )}
            {banks.map((b) => (
              <TableRow key={b.id}>
                <TableCell className="text-sm text-muted-foreground">{b.code || "-"}</TableCell>
                <TableCell className="font-medium">{b.name}</TableCell>
                <TableCell className="text-muted-foreground">{b.sort_order}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{b.is_active ? "사용" : "미사용"}</TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setEditing(b);
                        setOpen(true);
                      }}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        if (confirm("삭제하시겠습니까?")) del.mutate(b.id);
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
