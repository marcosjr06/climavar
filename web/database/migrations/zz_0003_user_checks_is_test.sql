ALTER TABLE public.user_checks ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS user_checks_is_test_idx ON public.user_checks (is_test);