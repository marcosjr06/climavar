ALTER TABLE public.user_checks
  ADD COLUMN IF NOT EXISTS client_timezone text NULL,
  ADD COLUMN IF NOT EXISTS client_locale text NULL,
  ADD COLUMN IF NOT EXISTS country_source text NULL;