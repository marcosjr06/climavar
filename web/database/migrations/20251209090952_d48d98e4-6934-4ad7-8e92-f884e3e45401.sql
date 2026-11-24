-- Drop the existing overly permissive SELECT policy
DROP POLICY IF EXISTS "Users can view reports " ON public.hallucination_reports;

-- Create a more restrictive policy: users can only view their own reports
CREATE POLICY "Users can view their own reports"
ON public.hallucination_reports
FOR SELECT
USING (auth.uid() = user_id);