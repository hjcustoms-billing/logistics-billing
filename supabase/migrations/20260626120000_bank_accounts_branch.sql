ALTER TABLE public.bank_accounts ADD COLUMN IF NOT EXISTS branch text;

UPDATE public.bank_accounts
SET branch = bank_name, bank_name = '우리은행'
WHERE payment_type = 'virtual_account'
  AND bank_name IS NOT NULL
  AND bank_name <> '우리은행';
