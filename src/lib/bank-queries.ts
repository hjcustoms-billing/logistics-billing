import { supabase } from "@/integrations/supabase/client";
import { VIRTUAL_ACCOUNT_BANK } from "@/lib/domain";
import { loadLocalBanks } from "@/lib/banks-local";
import { isMissingBankCodeColumn, isMissingBanksTable } from "@/lib/errors";

export type Bank = {
  id: string;
  name: string;
  code: string | null;
  sort_order: number;
  is_active: boolean;
};

async function fetchRemoteBanks(activeOnly: boolean): Promise<Bank[] | null> {
  let q = supabase.from("banks").select("id,name,code,sort_order,is_active").order("sort_order").order("name");
  if (activeOnly) q = q.eq("is_active", true);
  let { data, error } = await q;

  if (error) {
    if (isMissingBanksTable(error)) return null;
    if (!isMissingBankCodeColumn(error)) return null;
    q = supabase.from("banks").select("id,name,sort_order,is_active").order("sort_order").order("name");
    if (activeOnly) q = q.eq("is_active", true);
    ({ data, error } = await q);
    if (error) return null;
  }

  return (data ?? []).map((b) => ({
    ...(b as Bank),
    code: "code" in b ? (b as Bank).code : null,
  }));
}

function mergeBanks(local: Bank[], remote: Bank[]): Bank[] {
  const map = new Map<string, Bank>();
  for (const b of remote) map.set(b.name, b);
  for (const b of local) {
    const prev = map.get(b.name);
    map.set(b.name, prev ? { ...prev, code: b.code ?? prev.code, sort_order: b.sort_order, is_active: b.is_active } : b);
  }
  return [...map.values()].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "ko"));
}

/** 로컬(엑셀) 저장 우선, Supabase는 있으면 병합 */
export async function fetchBanks(activeOnly = true): Promise<Bank[]> {
  const local = loadLocalBanks();
  const remote = await fetchRemoteBanks(false);
  const merged = remote ? mergeBanks(local, remote) : local;
  if (activeOnly) return merged.filter((b) => b.is_active);
  return merged;
}

/** 지급자료용. 가상계좌(지점코드가 은행명에 들어간 건 포함)는 우리은행 코드로 찾는다. */
export function payeeBankNameForTransfer(paymentType: string | null | undefined, bankName: string | null | undefined) {
  if (paymentType === "virtual_account") return VIRTUAL_ACCOUNT_BANK;
  return bankName?.trim() ?? "";
}

export function lookupBankCode(
  bankName: string,
  banks: { name: string; code: string | null }[],
): string {
  const match = banks.find((bank) => bank.code && accountMatchesBank(bankName, bank.name));
  return match?.code ?? "";
}

/** bank_accounts.bank_name 과 banks.name 매칭 (국민 ↔ 국민은행 등) */
export function accountMatchesBank(accountBankName: string, bankName: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/\s/g, "")
      .replace(/은행|뱅크|bank/gi, "");
  const a = norm(accountBankName);
  const b = norm(bankName);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}
