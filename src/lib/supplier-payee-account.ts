import { supabase } from "@/integrations/supabase/client";
import { accountMatchesBank } from "@/lib/bank-queries";

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

type ExistingAccount = {
  id: string;
  company_id: string | null;
  account_number: string;
  bank_name: string;
};

const inflight = new Map<string, Promise<string>>();

async function findExistingDirectAccount(input: {
  supplierId: string | null;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}): Promise<string | null> {
  const wanted = digitsOnly(input.accountNumber);
  const { data, error } = await supabase
    .from("bank_accounts")
    .select("id,company_id,account_number,bank_name")
    .eq("payment_type", "direct")
    .eq("account_holder", input.accountHolder);
  if (error) throw error;

  const matches = ((data ?? []) as ExistingAccount[]).filter(
    (row) => digitsOnly(row.account_number) === wanted,
  );
  if (matches.length === 0) return null;

  const sameBank = matches.filter(
    (row) => row.bank_name === input.bankName || accountMatchesBank(row.bank_name, input.bankName),
  );
  const pool = sameBank.length > 0 ? sameBank : matches;
  const preferred = input.supplierId
    ? pool.find((row) => row.company_id === input.supplierId) ?? pool[0]
    : pool[0];
  return preferred?.id ?? null;
}

async function ensureDirectPayeeAccountOnce(input: {
  supplierId: string | null;
  supplierName: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}): Promise<string> {
  const existing = await findExistingDirectAccount(input);
  if (existing) return existing;

  const { data, error } = await supabase
    .from("bank_accounts")
    .insert({
      payee_name: input.supplierName.trim() || input.accountHolder,
      bank_name: input.bankName,
      account_number: input.accountNumber,
      account_holder: input.accountHolder,
      payment_type: "direct",
      company_id: input.supplierId,
      is_active: true,
    } as never)
    .select("id");

  const insertedId = ((data ?? []) as { id: string }[])[0]?.id;
  if (!error && insertedId) return insertedId;

  const raced = await findExistingDirectAccount(input);
  if (raced) return raced;
  if (error) throw error;
  throw new Error("매입처 계좌를 저장하지 못했습니다");
}

/** 매입처 직접입금 계좌 — 없으면 bank_accounts에 등록 후 id 반환 */
export async function ensureDirectPayeeAccount(input: {
  supplierId: string | null;
  supplierName: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}): Promise<string> {
  const bankName = input.bankName.trim();
  const accountHolder = input.accountHolder.trim();
  const accountNumber = digitsOnly(input.accountNumber) || input.accountNumber.trim();
  if (!bankName || !accountNumber || !accountHolder) {
    throw new Error("은행·계좌번호·예금주명을 모두 입력하세요");
  }

  const key = `${bankName}|${accountNumber}|${accountHolder}`;
  const running = inflight.get(key);
  if (running) return running;

  const promise = ensureDirectPayeeAccountOnce({
    supplierId: input.supplierId,
    supplierName: input.supplierName,
    bankName,
    accountNumber,
    accountHolder,
  });
  inflight.set(key, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(key);
  }
}
