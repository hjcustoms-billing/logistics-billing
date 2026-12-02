import { callAppApi } from "@/lib/app-api";
import type { AppRole } from "@/lib/user-admin.functions";

export function signInWithoutPassword({ data }: { data: { email: string } }) {
  return callAppApi<{ token_hash: string; role: AppRole }>("login", data);
}
