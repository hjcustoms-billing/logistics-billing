ALTER TABLE public.purchase_invoices
  ADD COLUMN IF NOT EXISTS approval_no text;

COMMENT ON COLUMN public.purchase_invoices.approval_no IS '국세청 세금계산서 승인번호';

DROP INDEX IF EXISTS public.purchase_invoices_approval_no_unique;
