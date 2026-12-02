-- Switch 폼 버그로 is_active=false 로 저장된 은행 복구
UPDATE public.banks SET is_active = true WHERE is_active = false;
