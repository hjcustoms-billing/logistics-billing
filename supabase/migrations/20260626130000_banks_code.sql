ALTER TABLE public.banks ADD COLUMN IF NOT EXISTS code text;

CREATE UNIQUE INDEX IF NOT EXISTS banks_code_unique ON public.banks (code) WHERE code IS NOT NULL;

-- 기존 시드(코드 없음) 제거 후 은행별 코드 목록 반영
TRUNCATE public.banks;

INSERT INTO public.banks (code, name, sort_order) VALUES
  ('004', '국민', 10),
  ('032', '부산', 20),
  ('027', '씨티', 30),
  ('054', 'HSBC', 40),
  ('039', '경남', 50),
  ('002', '산업', 60),
  ('081', 'KEB하나', 70),
  ('090', '카카오', 80),
  ('034', '광주', 90),
  ('050', '상호저축', 100),
  ('020', '우리', 110),
  ('003', '기업', 120),
  ('045', '새마을금고', 130),
  ('071', '우체국', 140),
  ('011', '농협', 150),
  ('007', '수협', 160),
  ('037', '전북', 170),
  ('031', '대구', 180),
  ('088', '신한', 190),
  ('023', 'SC', 200),
  ('055', '도이치', 210),
  ('048', '신협', 220),
  ('035', '제주', 230);
