-- ERP 거래처코드 (TR_CD) — 회계 거래처 엑셀 A열
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS erp_vendor_code text;

CREATE INDEX IF NOT EXISTS companies_erp_vendor_code_idx
  ON public.companies(erp_vendor_code)
  WHERE erp_vendor_code IS NOT NULL;

COMMENT ON COLUMN public.companies.erp_vendor_code IS 'ERP 거래처코드 (TR_CD, 최대 10자)';
