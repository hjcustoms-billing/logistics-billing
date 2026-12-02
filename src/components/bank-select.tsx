import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { fetchBanks, type Bank } from "@/lib/bank-queries";
import { upsertLocalBank } from "@/lib/banks-local";
import { errorToMessage } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

type BankSelectProps = {
  value: string;
  onChange: (name: string) => void;
  banks?: Bank[];
  required?: boolean;
  showAdd?: boolean;
  className?: string;
};

export function BankSelect({
  value,
  onChange,
  banks: banksProp,
  required,
  showAdd = true,
  className,
}: BankSelectProps) {
  const qc = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");

  const { data: fetchedBanks = [] } = useQuery({
    queryKey: ["banks", "active"],
    queryFn: () => fetchBanks(true),
    enabled: !banksProp,
  });

  const banks = banksProp ?? fetchedBanks;

  const options = useMemo(() => {
    const names = new Set(banks.map((b) => b.name));
    if (value && !names.has(value)) return [{ id: "__legacy", name: value, code: null }, ...banks];
    return banks;
  }, [banks, value]);

  const addBank = useMutation({
    mutationFn: async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) throw new Error("은행명을 입력하세요");
      return upsertLocalBank({ name: trimmed, is_active: true, sort_order: (banks.length + 1) * 10 });
    },
    onSuccess: (row) => {
      toast.success("은행이 추가되었습니다");
      qc.invalidateQueries({ queryKey: ["banks"] });
      onChange(row.name);
      setNewName("");
      setAddOpen(false);
    },
    onError: (e: unknown) => toast.error("추가 실패", { description: errorToMessage(e) }),
  });

  return (
    <div className={showAdd ? "flex gap-2" : className}>
      <Select value={value || undefined} onValueChange={onChange} required={required}>
        <SelectTrigger className={showAdd ? "flex-1" : className ?? "w-full"}>
          <SelectValue placeholder="은행 선택" />
        </SelectTrigger>
        <SelectContent className="z-[200] max-h-60" position="popper">
          {options.length === 0 ? (
            <div className="px-3 py-4 text-sm text-muted-foreground text-center">
              등록된 은행이 없습니다. 은행 관리에서 엑셀을 업로드하세요.
            </div>
          ) : (
            options.map((b) => (
              <SelectItem key={b.id} value={b.name}>
                {b.name}
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
      {showAdd && (
        <Button type="button" variant="outline" size="icon" onClick={() => setAddOpen(true)} title="은행 추가">
          <Plus className="size-4" />
        </Button>
      )}

      {showAdd && (
        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>은행 추가</DialogTitle>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="new-bank-name">은행명</Label>
              <Input
                id="new-bank-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="예: KDB산업은행"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addBank.mutate(newName);
                  }
                }}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                취소
              </Button>
              <Button type="button" disabled={addBank.isPending} onClick={() => addBank.mutate(newName)}>
                {addBank.isPending ? "추가 중..." : "추가"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
