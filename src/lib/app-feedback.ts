import { supabase } from "@/integrations/supabase/client";

export type AppFeedbackRow = {
  id: string;
  user_id: string | null;
  message: string;
  created_at: string;
  author_name: string;
};

export async function submitAppFeedback(message: string) {
  const text = message.trim();
  if (!text) throw new Error("의견을 입력하세요");
  const { error } = await supabase.from("app_feedback").insert({ message: text });
  if (error) throw error;
}

export async function listAppFeedback(): Promise<AppFeedbackRow[]> {
  const { data, error } = await supabase
    .from("app_feedback")
    .select("id,user_id,message,created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;

  const rows = (data ?? []) as {
    id: string;
    user_id: string | null;
    message: string;
    created_at: string;
  }[];
  const userIds = [...new Set(rows.map((row) => row.user_id).filter((id): id is string => !!id))];
  const names = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profiles, error: profileError } = await supabase
      .from("profiles")
      .select("id,display_name,email")
      .in("id", userIds);
    if (profileError) throw profileError;
    for (const p of (profiles ?? []) as { id: string; display_name: string | null; email: string | null }[]) {
      names.set(p.id, p.display_name?.trim() || p.email?.split("@")[0] || "알 수 없음");
    }
  }

  return rows.map((row) => ({
    ...row,
    author_name: (row.user_id && names.get(row.user_id)) || "탈퇴한 사용자",
  }));
}
