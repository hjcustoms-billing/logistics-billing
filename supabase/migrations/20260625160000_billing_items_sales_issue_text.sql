-- 발행일자: 날짜 또는 "발행예정" 텍스트 저장
ALTER TABLE public.billing_items
  ALTER COLUMN sales_invoice_issue_date TYPE text
  USING sales_invoice_issue_date::text;
