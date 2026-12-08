-- 대납비용(W/F) 3만원 초과 시 첨부하는 인보이스·운임내역서 경로
ALTER TABLE public.purchase_invoices
  ADD COLUMN IF NOT EXISTS wf_file_url text;
