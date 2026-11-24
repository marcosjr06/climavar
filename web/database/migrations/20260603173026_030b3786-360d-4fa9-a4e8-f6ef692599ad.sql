ALTER TABLE public.hallucination_reports
  ADD COLUMN IF NOT EXISTS client_ip text;

-- Remove the permissive anon/authenticated insert policy; inserts now go only through the edge function (service_role).
DROP POLICY IF EXISTS "Users can insert reports" ON public.hallucination_reports;