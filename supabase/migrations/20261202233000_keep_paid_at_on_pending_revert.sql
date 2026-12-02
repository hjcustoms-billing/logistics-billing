-- 지급완료 → 지급대기로 되돌릴 때 paid_at을 유지해 자동 지급완료가 다시 돌지 않게 한다.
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
  ELSIF NEW.status = 'pending_payment' THEN
    NULL;
  ELSE
    NEW.paid_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;
