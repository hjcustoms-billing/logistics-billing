ALTER TABLE public.billings
  ADD COLUMN IF NOT EXISTS team_name text;
