import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type CreateUserBody = {
  email?: string;
  password?: string;
  display_name?: string;
  role?: "admin" | "user";
};

function adminEmailsFromEnv(): Set<string> {
  const raw = Deno.env.get("ADMIN_EMAILS") ?? "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

async function assertAdminCaller(
  admin: ReturnType<typeof createClient>,
  userId: string,
  email: string | null,
) {
  const { data: profile } = await admin
    .from("profiles")
    .select("role,is_active")
    .eq("id", userId)
    .maybeSingle();

  if (profile?.role === "admin" && profile.is_active) return;

  if (Deno.env.get("BOOTSTRAP_ADMIN") === "true") return;

  const emailLower = email?.trim().toLowerCase();
  if (emailLower && adminEmailsFromEnv().has(emailLower)) return;

  throw new Error("관리자 권한이 필요합니다");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return new Response(JSON.stringify({ error: "Supabase 환경 변수가 설정되지 않았습니다" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "로그인이 필요합니다" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const callerToken = authHeader.slice(7).trim();
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${callerToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: callerData, error: callerError } = await callerClient.auth.getUser(callerToken);
    if (callerError || !callerData.user?.id) {
      return new Response(JSON.stringify({ error: "로그인이 필요합니다" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    await assertAdminCaller(admin, callerData.user.id, callerData.user.email ?? null);

    const body = (await req.json()) as CreateUserBody;
    const email = body.email?.trim();
    const password = body.password;
    const display_name = body.display_name?.trim();
    const role = body.role === "admin" ? "admin" : "user";

    if (!email || !password || !display_name) {
      return new Response(JSON.stringify({ error: "이메일, 비밀번호, 이름이 필요합니다" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const createRes = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        password_check: false,
        user_metadata: { full_name: display_name, name: display_name },
      }),
    });

    const created = (await createRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (!createRes.ok) {
      const msg =
        (typeof created.msg === "string" && created.msg) ||
        (typeof created.message === "string" && created.message) ||
        (typeof created.error_description === "string" && created.error_description) ||
        "사용자 생성에 실패했습니다";
      return new Response(JSON.stringify({ error: msg }), {
        status: createRes.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = typeof created.id === "string" ? created.id : null;
    if (!userId) {
      return new Response(JSON.stringify({ error: "사용자 생성에 실패했습니다" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { error: profileError } = await admin.from("profiles").upsert(
      {
        id: userId,
        email,
        display_name,
        role,
        is_active: true,
      },
      { onConflict: "id" },
    );

    if (profileError) {
      return new Response(JSON.stringify({ error: profileError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ id: userId }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "사용자 생성에 실패했습니다";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
