import { supabase } from "@/integrations/supabase/client";

/** 매입처 직접입금 계좌 — 없으면 bank_accounts에 등록 후 id 반환 */
export async function ensureDirectPayeeAccount(input: {
  supplierId: string | null;
  supplierName: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}): Promise<string> {
  const bank_name = input.bankName.trim();
  const account_number = input.accountNumber.trim();
  const account_holder = input.accountHolder.trim();
  if (!bank_name || !account_number || !account_holder) {
    throw new Error("은행·계좌번호·예금주명을 모두 입력하세요");
  }

  let q = supabase
    .from("bank_accounts")
    .select("id")
    .eq("payment_type", "direct")
    .eq("bank_name", bank_name)
    .eq("account_number", account_number)
    .eq("account_holder", account_holder);

  if (input.supplierId) q = q.eq("company_id", input.supplierId);

  const { data: existing, error: findErr } = await q.maybeSingle();
  if (findErr) throw findErr;
  if (existing?.id) return existing.id;

  const { data, error } = await supabase
    .from("bank_accounts")
    .insert({
      payee_name: input.supplierName.trim() || account_holder,
      bank_name,
      account_number,
      account_holder,
      payment_type: "direct",
      company_id: input.supplierId,
      is_active: true,
    } as never)
    .select("id")
    .single();

  if (error) throw error;
  return (data as { id: string }).id;
}
