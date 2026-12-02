ALTER TABLE public.purchase_invoices
  ADD COLUMN IF NOT EXISTS planned_billing_month text;

ALTER TABLE public.purchase_invoices
  ADD COLUMN IF NOT EXISTS planned_sales_amount numeric(14,2);

COMMENT ON COLUMN public.purchase_invoices.planned_billing_month IS '미청구 매입의 청구 예정월 (yyyy-mm)';
COMMENT ON COLUMN public.purchase_invoices.planned_sales_amount IS '미청구 매입의 예정 청구금액';
