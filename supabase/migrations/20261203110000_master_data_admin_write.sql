-- 거래처·계좌: 조회·신규 등록은 로그인 사용자, 수정·삭제는 관리자만.
-- 직원이 추가한 건은 관리자 확인 전까지 '확인 대기'로 남는다.

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.bank_accounts
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

UPDATE public.companies SET reviewed_at = COALESCE(created_at, now()) WHERE reviewed_at IS NULL;
UPDATE public.bank_accounts SET reviewed_at = COALESCE(created_at, now()) WHERE reviewed_at IS NULL;

CREATE INDEX IF NOT EXISTS companies_pending_review_idx ON public.companies(created_at) WHERE reviewed_at IS NULL;
CREATE INDEX IF NOT EXISTS bank_accounts_pending_review_idx ON public.bank_accounts(created_at) WHERE reviewed_at IS NULL;

-- 등록자·확인 여부는 클라이언트 값과 무관하게 서버에서 정한다.
CREATE OR REPLACE FUNCTION public.tg_master_data_insert_review() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    NEW.reviewed_at := COALESCE(NEW.reviewed_at, now());
    RETURN NEW;
  END IF;
  NEW.created_by := auth.uid();
  IF public.is_active_admin() THEN
    NEW.reviewed_at := now();
    NEW.reviewed_by := auth.uid();
  ELSE
    NEW.reviewed_at := NULL;
    NEW.reviewed_by := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS t_companies_insert_review ON public.companies;
CREATE TRIGGER t_companies_insert_review BEFORE INSERT ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.tg_master_data_insert_review();

DROP TRIGGER IF EXISTS t_bank_accounts_insert_review ON public.bank_accounts;
CREATE TRIGGER t_bank_accounts_insert_review BEFORE INSERT ON public.bank_accounts
  FOR EACH ROW EXECUTE FUNCTION public.tg_master_data_insert_review();

DROP POLICY IF EXISTS "auth all" ON public.companies;
DROP POLICY IF EXISTS "anon all" ON public.companies;
DROP POLICY IF EXISTS "companies read" ON public.companies;
DROP POLICY IF EXISTS "companies insert" ON public.companies;
DROP POLICY IF EXISTS "companies update admin" ON public.companies;
DROP POLICY IF EXISTS "companies delete admin" ON public.companies;

CREATE POLICY "companies read" ON public.companies
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "companies insert" ON public.companies
  FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "companies update admin" ON public.companies
  FOR UPDATE TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());
CREATE POLICY "companies delete admin" ON public.companies
  FOR DELETE TO authenticated
  USING (public.is_active_admin());

DROP POLICY IF EXISTS "auth all" ON public.bank_accounts;
DROP POLICY IF EXISTS "anon all" ON public.bank_accounts;
DROP POLICY IF EXISTS "bank_accounts read" ON public.bank_accounts;
DROP POLICY IF EXISTS "bank_accounts insert" ON public.bank_accounts;
DROP POLICY IF EXISTS "bank_accounts update admin" ON public.bank_accounts;
DROP POLICY IF EXISTS "bank_accounts delete admin" ON public.bank_accounts;

CREATE POLICY "bank_accounts read" ON public.bank_accounts
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "bank_accounts insert" ON public.bank_accounts
  FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "bank_accounts update admin" ON public.bank_accounts
  FOR UPDATE TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());
CREATE POLICY "bank_accounts delete admin" ON public.bank_accounts
  FOR DELETE TO authenticated
  USING (public.is_active_admin());

REVOKE INSERT, UPDATE, DELETE ON public.companies FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.bank_accounts FROM anon;
