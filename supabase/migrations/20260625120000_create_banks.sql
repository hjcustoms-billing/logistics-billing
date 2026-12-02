-- 은행 마스터 (계좌 등록 시 드롭다운 선택용)
CREATE TABLE public.banks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.banks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.banks TO anon;
GRANT ALL ON public.banks TO service_role;

ALTER TABLE public.banks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth all" ON public.banks FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "anon all" ON public.banks FOR ALL TO anon USING (true) WITH CHECK (true);

CREATE TRIGGER t_banks_u BEFORE UPDATE ON public.banks FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

INSERT INTO public.banks (name, sort_order) VALUES
  ('국민은행', 10),
  ('신한은행', 20),
  ('우리은행', 30),
  ('하나은행', 40),
  ('NH농협은행', 50),
  ('IBK기업은행', 60),
  ('카카오뱅크', 70),
  ('토스뱅크', 80),
  ('SC제일은행', 90),
  ('씨티은행', 100),
  ('대구은행', 110),
  ('부산은행', 120),
  ('경남은행', 130),
  ('광주은행', 140),
  ('전북은행', 150),
  ('제주은행', 160),
  ('수협은행', 170),
  ('우체국', 180)
ON CONFLICT (name) DO NOTHING;
