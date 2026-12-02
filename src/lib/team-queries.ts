import { supabase } from "@/integrations/supabase/client";
import { isMissingTeamsTable } from "@/lib/errors";
import { loadLocalTeams } from "@/lib/teams-local";

export type Team = {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
};

async function fetchRemoteTeams(activeOnly: boolean): Promise<Team[] | null> {
  let q = supabase.from("teams").select("id,name,sort_order,is_active").order("sort_order").order("name");
  if (activeOnly) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error) {
    if (isMissingTeamsTable(error)) return null;
    return null;
  }
  return (data ?? []) as Team[];
}

function mergeTeams(local: Team[], remote: Team[]): Team[] {
  const map = new Map<string, Team>();
  for (const t of remote) map.set(t.name, t);
  for (const t of local) map.set(t.name, t);
  return [...map.values()].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "ko"));
}

/** 로컬(브라우저) 저장 우선, Supabase는 있으면 병합 */
export async function fetchTeams(activeOnly = true): Promise<Team[]> {
  const local = loadLocalTeams();
  const remote = await fetchRemoteTeams(false);
  const merged = remote ? mergeTeams(local, remote) : local;
  if (activeOnly) return merged.filter((t) => t.is_active);
  return merged;
}
