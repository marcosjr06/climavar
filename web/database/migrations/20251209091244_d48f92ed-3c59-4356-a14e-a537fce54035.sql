-- Update INSERT policy to allow anyone to insert reports
DROP POLICY IF EXISTS "Users can insert reports " ON public.hallucination_reports;

CREATE POLICY "Anyone can insert reports"
ON public.hallucination_reports
FOR INSERT
WITH CHECK (true);

-- Update SELECT policy to allow anyone to view their own anonymous reports (based on session, we'll just restrict to no one for security)
DROP POLICY IF EXISTS "Users can view their own reports" ON public.hallucination_reports;