ALTER TABLE public.billing_items
  ADD COLUMN IF NOT EXISTS sales_confirm_status text;

COMMENT ON COLUMN public.billing_items.sales_confirm_status IS
  '청구 확인 결과: completed(청구완료), carried_over(청구 예정), not_applicable(청구대상아님)';

UPDATE public.billing_items
SET sales_confirm_status = 'completed'
WHERE sales_confirmed_at IS NOT NULL
  AND (sales_confirm_status IS NULL OR btrim(sales_confirm_status) = '');
