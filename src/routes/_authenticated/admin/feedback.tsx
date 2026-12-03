import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/app-shell";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isAdminProfile, useMyProfile } from "@/lib/user-admin-queries";
import { listAppFeedback } from "@/lib/app-feedback";
import { errorToMessage } from "@/lib/errors";
import { useEffect } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/feedback")({
  component: AdminFeedbackPage,
});

function formatWhen(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" });
}

function AdminFeedbackPage() {
  const navigate = useNavigate();
  const { data: myProfile, isLoading: profileLoading } = useMyProfile();
  const isAdmin = isAdminProfile(myProfile);

  useEffect(() => {
    if (!profileLoading && myProfile && !isAdmin) {
      toast.error("관리자만 접근할 수 있습니다");
      navigate({ to: "/dashboard" });
    }
  }, [profileLoading, myProfile, isAdmin, navigate]);

  const { data: rows = [], isLoading, isError, error } = useQuery({
    queryKey: ["app_feedback"],
    queryFn: listAppFeedback,
    enabled: isAdmin,
  });

  if (profileLoading || !isAdmin) {
    return (
      <div>
        <PageHeader title="사용 의견" />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="사용 의견"
        description="청구서 제출 후 직원들이 남긴 불편·기능 요청입니다. 의견 작성은 필수가 아닙니다."
      />
      <div className="rounded-2xl border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-48">작성 시각</TableHead>
              <TableHead className="w-40">작성자</TableHead>
              <TableHead>의견</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={3} className="py-12 text-center text-sm text-muted-foreground">
                  불러오는 중...
                </TableCell>
              </TableRow>
            )}
            {isError && (
              <TableRow>
                <TableCell colSpan={3} className="py-12 text-center text-sm text-destructive">
                  {errorToMessage(error)}
                </TableCell>
              </TableRow>
            )}
            {!isLoading && !isError && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} className="py-12 text-center text-sm text-muted-foreground">
                  아직 남겨진 의견이 없습니다
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="tabular-nums whitespace-nowrap">{formatWhen(row.created_at)}</TableCell>
                <TableCell className="whitespace-nowrap">{row.author_name}</TableCell>
                <TableCell className="whitespace-pre-wrap">{row.message}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
