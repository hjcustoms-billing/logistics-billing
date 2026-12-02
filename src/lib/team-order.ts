/** 조직도 순서 (통관 통합 운영사업부 → 통관 요건 물류사업부 → 지사) */
export const TEAM_ORDER = [
  "고객지원1",
  "고객지원2",
  "케미칼",
  "ICT",
  "기계장치1",
  "기계장치2",
  "반도체",
  "수출",
  "3M&FTA",
  "환급",
  "고객지원",
  "의약품1",
  "의약품2",
  "의료기기1",
  "의료기기2",
  "요건지원",
  "인천공항",
  "부산",
] as const;

function normalizeTeamName(name: string) {
  return name
    .replace(/관세법인\s*한주/g, "")
    .replace(/[()\s]/g, "")
    .replace(/지사$/u, "")
    .toUpperCase();
}

const TEAM_RANK = new Map<string, number>(TEAM_ORDER.map((team, idx) => [normalizeTeamName(team), idx]));

export function teamRank(name: string | null | undefined): number {
  const trimmed = name?.trim();
  if (!trimmed) return TEAM_ORDER.length + 1;
  return TEAM_RANK.get(normalizeTeamName(trimmed)) ?? TEAM_ORDER.length;
}

/** 조직도 순서로 비교. 목록에 없는 팀은 뒤에 가나다순, 팀 없음은 맨 뒤 */
export function compareTeamName(a: string | null | undefined, b: string | null | undefined): number {
  const diff = teamRank(a) - teamRank(b);
  if (diff !== 0) return diff;
  return (a ?? "").localeCompare(b ?? "", "ko");
}
