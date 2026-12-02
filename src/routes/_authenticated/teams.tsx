import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/app-shell";
import { fetchTeams, type Team } from "@/lib/team-queries";
import { deleteLocalTeam, upsertLocalTeam } from "@/lib/teams-local";
import { errorToMessage } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/teams")({
  component: TeamsPage,
});

function TeamsPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Team | null>(null);
  const [open, setOpen] = useState(false);
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    if (open) setIsActive(editing?.is_active ?? true);
  }, [open, editing]);

  const { data: teams = [] } = useQuery({
    queryKey: ["teams", "all"],
    queryFn: () => fetchTeams(false),
  });

  const save = useMutation({
    mutationFn: async (input: { name: string; is_active: boolean; sort_order?: number }) => {
      upsertLocalTeam({
        id: editing?.id,
        name: input.name,
        is_active: input.is_active,
        sort_order: input.sort_order ?? (editing ? editing.sort_order : (teams.length + 1) * 10),
      });
    },
    onSuccess: () => {
      toast.success("저장되었습니다");
      qc.invalidateQueries({ queryKey: ["teams"] });
      setOpen(false);
      setEditing(null);
    },
    onError: (e: unknown) => toast.error("저장 실패", { description: errorToMessage(e) }),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      deleteLocalTeam(id);
    },
    onSuccess: () => {
      toast.success("삭제되었습니다");
      qc.invalidateQueries({ queryKey: ["teams"] });
    },
    onError: (e: unknown) => toast.error("삭제 실패", { description: errorToMessage(e) }),
  });

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") || "").trim();
    if (!name) {
      toast.error("팀명을 입력하세요");
      return;
    }
    save.mutate({
      name,
      is_active: isActive,
      sort_order: Number(fd.get("sort_order") || 0) || undefined,
    });
  }

  return (
    <div>
      <PageHeader
        title="팀 관리"
        description="청구서 작성 시 선택할 팀명을 등록합니다 (이 브라우저에 보관)"
        action={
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
                팀 추가
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editing ? "팀 수정" : "팀 추가"}</DialogTitle>
              </DialogHeader>
              <form onSubmit={onSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label>팀명*</Label>
                  <Input name="name" required defaultValue={editing?.name} placeholder="예: 물류팀" />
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
        }
      />

      <div className="rounded-2xl border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>팀명</TableHead>
              <TableHead className="w-24">순서</TableHead>
              <TableHead className="w-24">상태</TableHead>
              <TableHead className="w-20" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {teams.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-12 text-center text-sm text-muted-foreground">
                  등록된 팀이 없습니다.{" "}
                  <Link to="/teams" className="text-primary underline-offset-4 hover:underline">
                    팀 추가
                  </Link>
                  로 청구서에 사용할 팀명을 등록하세요.
                </TableCell>
              </TableRow>
            )}
            {teams.map((team) => (
              <TableRow key={team.id}>
                <TableCell className="font-medium">{team.name}</TableCell>
                <TableCell className="text-muted-foreground">{team.sort_order}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{team.is_active ? "사용" : "미사용"}</TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setEditing(team);
                        setOpen(true);
                      }}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        if (confirm("삭제하시겠습니까?")) del.mutate(team.id);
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
