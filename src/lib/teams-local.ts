import type { Team } from "@/lib/team-queries";
import { createClientId } from "@/lib/utils";

const STORAGE_KEY = "flowwise.teams.v1";

const SEED_TEAMS: Team[] = [
  { id: "local-seed-yak1", name: "의약품1팀", sort_order: 10, is_active: true },
];

function sortTeams(list: Team[]) {
  return [...list].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "ko"));
}

export function loadLocalTeams(): Team[] {
  if (typeof window === "undefined") return [...SEED_TEAMS];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      saveLocalTeams(SEED_TEAMS);
      return [...SEED_TEAMS];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      saveLocalTeams(SEED_TEAMS);
      return [...SEED_TEAMS];
    }
    const teams = sortTeams(
      parsed
        .map((x) => ({
          id: String(x?.id || ""),
          name: String(x?.name || "").trim(),
          sort_order: Number(x?.sort_order) || 0,
          is_active: x?.is_active !== false,
        }))
        .filter((x) => x.id && x.name),
    );
    if (teams.length === 0) {
      saveLocalTeams(SEED_TEAMS);
      return [...SEED_TEAMS];
    }
    return teams;
  } catch {
    saveLocalTeams(SEED_TEAMS);
    return [...SEED_TEAMS];
  }
}

export function saveLocalTeams(teams: Team[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sortTeams(teams)));
}

export function upsertLocalTeam(input: {
  id?: string;
  name: string;
  sort_order?: number;
  is_active: boolean;
}): Team {
  const teams = loadLocalTeams();
  const id = input.id ?? `local-${createClientId()}`;
  const row: Team = {
    id,
    name: input.name.trim(),
    sort_order: input.sort_order ?? (teams.length + 1) * 10,
    is_active: input.is_active,
  };
  const next = teams.filter((t) => t.id !== id && t.name !== row.name);
  next.push(row);
  saveLocalTeams(next);
  return row;
}

export function deleteLocalTeam(id: string) {
  saveLocalTeams(loadLocalTeams().filter((t) => t.id !== id));
}
