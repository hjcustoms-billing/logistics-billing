import { useQuery } from "@tanstack/react-query";
import { getMyProfile } from "@/lib/user-admin.functions";

export function useMyProfile() {
  const call = getMyProfile;
  return useQuery({
    queryKey: ["my-profile"],
    queryFn: () => call(),
    staleTime: 60_000,
  });
}

export function isAdminProfile(profile: { role: string; is_active: boolean } | null | undefined) {
  return profile?.role === "admin" && profile.is_active;
}
