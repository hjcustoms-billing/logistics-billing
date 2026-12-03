-- 청구서 제출 후 사용자가 남기는 프로그램 의견 (선택)

CREATE TABLE IF NOT EXISTS public.app_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS app_feedback_created_at_idx ON public.app_feedback (created_at DESC);

CREATE OR REPLACE FUNCTION public.tg_app_feedback_insert() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.user_id := auth.uid();
  NEW.message := btrim(COALESCE(NEW.message, ''));
  IF NEW.message = '' THEN
    RAISE EXCEPTION '의견을 입력하세요';
  END IF;
  IF char_length(NEW.message) > 2000 THEN
    RAISE EXCEPTION '의견은 2000자까지 입력할 수 있습니다';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS t_app_feedback_insert ON public.app_feedback;
CREATE TRIGGER t_app_feedback_insert
  BEFORE INSERT ON public.app_feedback
  FOR EACH ROW EXECUTE FUNCTION public.tg_app_feedback_insert();

ALTER TABLE public.app_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_feedback insert own" ON public.app_feedback;
CREATE POLICY "app_feedback insert own" ON public.app_feedback
  FOR INSERT TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "app_feedback admin read" ON public.app_feedback;
CREATE POLICY "app_feedback admin read" ON public.app_feedback
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

GRANT SELECT, INSERT ON public.app_feedback TO authenticated;
GRANT ALL ON public.app_feedback TO service_role;
REVOKE INSERT, UPDATE, DELETE ON public.app_feedback FROM anon;
