-- 매출 세금계산서 (화주 청구) 정보 — 물류비 청구서 엑셀 발행일자·공급받는자·발행금액
ALTER TABLE public.billing_items
  ADD COLUMN IF NOT EXISTS sales_invoice_issue_date date,
  ADD COLUMN IF NOT EXISTS sales_invoice_recipient text,
  ADD COLUMN IF NOT EXISTS sales_invoice_amount numeric(14,2);
