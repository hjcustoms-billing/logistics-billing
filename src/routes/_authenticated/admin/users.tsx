import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { APP_ROLES, labelOf } from "@/lib/domain";
import { authErrorMessage } from "@/lib/errors";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import {
  createUserAdmin,
  deleteUserAdmin,
  listUsersAdmin,
  updateUserAdmin,
} from "@/lib/user-admin.functions";
import type { AdminUserRow } from "@/lib/user-admin.functions";
import { toLoginEmail } from "@/lib/login-email";
import { compareTeamName } from "@/lib/team-order";
import { FixedDomainEmailInput } from "@/components/fixed-domain-email-input";
import { Plus, Pencil, Trash2, Shield } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/users")({
  component: AdminUsersPage,
});

function AdminUsersPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: myProfile, isLoading: profileLoading } = useMyProfile();
  const callList = listUsersAdmin;
  const callCreate = createUserAdmin;
  const callUpdate = updateUserAdmin;
  const callDelete = deleteUserAdmin;

  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [newEmailLocal, setNewEmailLocal] = useState("");
  const [editing, setEditing] = useState<AdminUserRow | null>(null);

  const isAdmin = isAdminProfile(myProfile);

  useEffect(() => {
    if (!profileLoading && myProfile && !isAdmin) {
      toast.error("관리자만 접근할 수 있습니다");
      navigate({ to: "/dashboard" });
    }
  }, [profileLoading, myProfile, isAdmin, navigate]);

  const { data: users = [], isFetching } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => callList(),
    enabled: isAdmin,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...users].sort(
      (a, b) =>
        compareTeamName(a.team_name, b.team_name) || a.display_name.localeCompare(b.display_name, "ko"),
    );
    if (!q) return sorted;
    return sorted.filter(
      (u) =>
        u.display_name.toLowerCase().includes(q) ||
        (u.email ?? "").toLowerCase().includes(q) ||
        (u.team_name ?? "").toLowerCase().includes(q),
    );
  }, [users, search]);

  const createMut = useMutation({
    mutationFn: (input: {
      email: string;
      password: string;
      display_name: string;
      role: "admin" | "user";
      team_name: string | null;
    }) => callCreate({ data: input }),
    onSuccess: (result) => {
      if (result.emailConfirmationRequired) {
        toast.success("사용자를 등록했습니다", {
          description: "이메일 인증이 켜져 있으면 확인 메일 후 로그인할 수 있습니다.",
        });
      } else {
        toast.success("사용자를 등록했습니다. 이메일·비밀번호를 전달해 로그인하게 하세요.");
      }
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      setOpen(false);
      setNewEmailLocal("");
    },
    onError: (e: Error) => {
      toast.error("등록 실패", { description: authErrorMessage(e) });
    },
  });

  const updateMut = useMutation({
    mutationFn: (input: {
      id: string;
      display_name: string;
      role: "admin" | "user";
      is_active: boolean;
      team_name: string | null;
    }) => callUpdate({ data: input }),
    onSuccess: () => {
      toast.success("저장되었습니다");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["my-profile"] });
      setEditing(null);
    },
    onError: (e: Error) => toast.error("저장 실패", { description: e.message }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => callDelete({ data: { id } }),
    onSuccess: (result) => {
      toast.success(result.deactivatedOnly ? "비활성화되었습니다 (완전 삭제는 Supabase 서비스 키 필요)" : "삭제되었습니다");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e: Error) => toast.error("삭제 실패", { description: e.message }),
  });

  if (profileLoading || !isAdmin) {
    return (
      <div className="rounded-2xl border bg-card p-12 text-center text-muted-foreground">
        {profileLoading ? "권한 확인 중..." : "접근 권한이 없습니다"}
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="사용자 관리"
        description="직원은 아이디만으로 로그인합니다. 관리자는 대시보드에서 비밀번호를 확인합니다."
        action={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="size-4" />
                사용자 추가
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>사용자 추가</DialogTitle>
              </DialogHeader>
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  createMut.mutate({
                    email: toLoginEmail(newEmailLocal),
                    password: String(fd.get("password")),
                    display_name: String(fd.get("display_name")),
                    role: String(fd.get("role")) as "admin" | "user",
                    team_name: String(fd.get("team_name") ?? "").trim() || null,
                  });
                }}
              >
                <Field label="이름*">
                  <Input name="display_name" required placeholder="홍길동" />
                </Field>
                <Field label="팀명">
                  <Input name="team_name" placeholder="예: 물류1팀" />
                </Field>
                <Field label="로그인 이메일*">
                  <FixedDomainEmailInput
                    value={newEmailLocal}
                    onChange={setNewEmailLocal}
                    required
                    placeholder="hwpark"
                  />
                </Field>
                <Field label="비밀번호*">
                  <Input
                    name="password"
                    type="password"
                    required
                    minLength={8}
                    placeholder="관리자 확인용"
                  />
                </Field>
                <p className="text-xs text-muted-foreground -mt-2">
                  직원 로그인에는 사용하지 않습니다. 관리자 계정은 대시보드에서 이 비밀번호를 입력합니다.
                </p>
                <Field label="역할">
                  <Select name="role" defaultValue="user">
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {APP_ROLES.map((r) => (
                        <SelectItem key={r.value} value={r.value}>
                          {r.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <DialogFooter>
                  <Button type="submit" disabled={createMut.isPending}>
                    {createMut.isPending ? "등록 중..." : "등록"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Input
          className="max-w-sm"
          placeholder="이름·이메일 검색"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <p className="text-sm text-muted-foreground">
          총 {filtered.length}명
          {isFetching && " · 불러오는 중..."}
        </p>
      </div>

      <div className="rounded-2xl border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>이름</TableHead>
              <TableHead>이메일</TableHead>
              <TableHead>팀</TableHead>
              <TableHead>역할</TableHead>
              <TableHead>상태</TableHead>
              <TableHead>최근 로그인</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-12">
                  등록된 사용자가 없습니다
                </TableCell>
              </TableRow>
            )}
            {filtered.map((user) => (
              <TableRow key={user.id}>
                <TableCell className="font-medium">
                  <div className="flex items-center gap-2">
                    {user.role === "admin" && <Shield className="size-4 text-primary" />}
                    {user.display_name}
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{user.email ?? "-"}</TableCell>
                <TableCell>{user.team_name || <span className="text-muted-foreground">-</span>}</TableCell>
                <TableCell>
                  <Badge variant={user.role === "admin" ? "default" : "secondary"}>
                    {labelOf(APP_ROLES, user.role)}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge variant={user.is_active ? "outline" : "destructive"}>
                    {user.is_active ? "활성" : "비활성"}
                  </Badge>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {user.last_sign_in_at ? user.last_sign_in_at.slice(0, 16).replace("T", " ") : "-"}
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      title="수정"
                      onClick={() => setEditing(user)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="삭제"
                      disabled={user.id === myProfile?.id}
                      onClick={() => {
                        if (confirm(`${user.display_name} 계정을 삭제할까요?`)) deleteMut.mutate(user.id);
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

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>사용자 수정</DialogTitle>
          </DialogHeader>
          {editing && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                updateMut.mutate({
                  id: editing.id,
                  display_name: String(fd.get("display_name")),
                  role: String(fd.get("role")) as "admin" | "user",
                  is_active: fd.get("is_active") === "on",
                  team_name: String(fd.get("team_name") ?? "").trim() || null,
                });
              }}
            >
              <Field label="이름*">
                <Input name="display_name" required defaultValue={editing.display_name} />
              </Field>
              <Field label="팀명">
                <Input name="team_name" defaultValue={editing.team_name ?? ""} placeholder="예: 물류1팀" />
              </Field>
              <Field label="이메일">
                <Input value={editing.email ?? ""} disabled />
              </Field>
              <Field label="역할">
                <Select name="role" defaultValue={editing.role}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {APP_ROLES.map((r) => (
                      <SelectItem key={r.value} value={r.value}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <div className="text-sm font-medium">활성 계정</div>
                  <div className="text-xs text-muted-foreground">비활성 시 로그인이 차단됩니다</div>
                </div>
                <Switch name="is_active" defaultChecked={editing.is_active} />
              </div>
              <DialogFooter>
                <Button type="submit" disabled={updateMut.isPending}>
                  {updateMut.isPending ? "저장 중..." : "저장"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
