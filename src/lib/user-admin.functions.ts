import { callAppApi } from "@/lib/app-api";

export type AppRole = "admin" | "user";

export type UserProfile = {
  id: string;
  email: string | null;
  display_name: string;
  role: AppRole;
  is_active: boolean;
  team_name?: string | null;
  created_at: string;
  updated_at: string;
};

export type AdminUserRow = UserProfile & {
  last_sign_in_at: string | null;
};

export function getMyProfile() {
  return callAppApi<UserProfile>("my-profile");
}

export function listUsersAdmin() {
  return callAppApi<AdminUserRow[]>("users-list");
}

export function createUserAdmin({
  data,
}: {
  data: { email: string; password: string; display_name: string; role: AppRole; team_name?: string | null };
}) {
  return callAppApi<{ id: string; emailConfirmationRequired: boolean }>("users-create", data);
}

export function updateUserAdmin({
  data,
}: {
  data: { id: string; display_name: string; role: AppRole; is_active: boolean; team_name?: string | null };
}) {
  return callAppApi<{ ok: true }>("users-update", data);
}

export function deleteUserAdmin({ data }: { data: { id: string } }) {
  return callAppApi<{ deactivatedOnly: boolean }>("users-delete", data);
}
