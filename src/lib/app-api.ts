import { supabase } from "@/integrations/supabase/client";

/** Supabase Edge Function `app-api` 호출. 실패하면 함수가 돌려준 문구로 오류를 던진다. */
export async function callAppApi<T>(action: string, data?: unknown): Promise<T> {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;

  const res = await fetch(`${url}/functions/v1/app-api`, {
    method: "POST",
    headers,
    body: JSON.stringify({ action, data }),
  });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) throw new Error(body?.error || `요청에 실패했습니다 (${res.status})`);
  return body as T;
}
