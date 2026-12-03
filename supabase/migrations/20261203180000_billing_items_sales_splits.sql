-- 매입 1건을 여러 장의 매출 세금계산서로 나눠 발행한 내역 [{issue_date, amount}]
-- sales_invoice_issue_date·sales_invoice_amount 에는 요약(발행예정 포함 여부·발행 합계)이 함께 저장된다

ALTER TABLE public.billing_items
  ADD COLUMN IF NOT EXISTS sales_invoice_splits jsonb;

NOTIFY pgrst, 'reload schema';
