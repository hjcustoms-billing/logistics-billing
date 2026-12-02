/** Supabase SQL Editor에 붙여넣어 실행할 banks 테이블 생성 스크립트 */
export const BANKS_SETUP_SQL = `CREATE OR REPLACE FUNCTION public.tg_set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS public.banks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  code text,
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.banks ADD COLUMN IF NOT EXISTS code text;

CREATE UNIQUE INDEX IF NOT EXISTS banks_code_unique ON public.banks (code) WHERE code IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.banks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.banks TO anon;
GRANT ALL ON public.banks TO service_role;

ALTER TABLE public.banks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth all" ON public.banks;
CREATE POLICY "auth all" ON public.banks FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon all" ON public.banks;
CREATE POLICY "anon all" ON public.banks FOR ALL TO anon USING (true) WITH CHECK (true);

DROP TRIGGER IF EXISTS t_banks_u ON public.banks;
CREATE TRIGGER t_banks_u
  BEFORE UPDATE ON public.banks
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_set_updated_at();

INSERT INTO public.banks (code, name, sort_order, is_active) VALUES
  ('004', '국민', 10, true),
  ('032', '부산', 20, true),
  ('027', '씨티', 30, true),
  ('054', 'HSBC', 40, true),
  ('039', '경남', 50, true),
  ('002', '산업', 60, true),
  ('081', 'KEB하나', 70, true),
  ('090', '카카오', 80, true),
  ('034', '광주', 90, true),
  ('050', '상호저축', 100, true),
  ('020', '우리', 110, true),
  ('003', '기업', 120, true),
  ('045', '새마을금고', 130, true),
  ('071', '우체국', 140, true),
  ('011', '농협', 150, true),
  ('007', '수협', 160, true),
  ('037', '전북', 170, true),
  ('031', '대구', 180, true),
  ('088', '신한', 190, true),
  ('023', 'SC', 200, true),
  ('055', '도이치', 210, true),
  ('048', '신협', 220, true),
  ('035', '제주', 230, true)
ON CONFLICT (name) DO UPDATE SET
  code = EXCLUDED.code,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

UPDATE public.banks SET is_active = true WHERE is_active = false;`;

export const SUPABASE_SQL_EDITOR_URL =
  "https://supabase.com/dashboard/project/uebxvwfbgucrapwniehk/sql/new";
