
-- Remove overly permissive INSERT policy from hallucination_reports (keep the scoped one)
DROP POLICY IF EXISTS "Anyone can insert reports" ON public.hallucination_reports;

-- Remove overly permissive INSERT policy from user_checks (service_role bypasses RLS, so no public insert needed)
DROP POLICY IF EXISTS "Anyone can insert checks" ON public.user_checks;

-- Add CHECK constraints on user_text length for both tables
ALTER TABLE public.hallucination_reports ADD CONSTRAINT hallucination_reports_user_text_length CHECK (char_length(user_text) <= 1000);
ALTER TABLE public.user_checks ADD CONSTRAINT user_checks_user_text_length CHECK (char_length(user_text) <= 300);
