-- 관리자 지급 처리(상태가 paid가 된) 시각
ALTER TABLE public.billings
  ADD COLUMN IF NOT EXISTS paid_at timestamptz;

COMMENT ON COLUMN public.billings.paid_at IS
  '지급 처리일자. 청구서 상태가 paid로 바뀐 시각.';

UPDATE public.billings
SET paid_at = updated_at
WHERE status = 'paid' AND paid_at IS NULL;

CREATE OR REPLACE FUNCTION public.tg_billings_paid_at() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'paid' THEN
    IF OLD.status IS DISTINCT FROM 'paid' THEN
      NEW.paid_at := COALESCE(NEW.paid_at, now());
    ELSIF NEW.paid_at IS NULL THEN
      NEW.paid_at := now();
    END IF;
  ELSE
    NEW.paid_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS t_billings_paid_at ON public.billings;
CREATE TRIGGER t_billings_paid_at
  BEFORE UPDATE ON public.billings
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_billings_paid_at();
