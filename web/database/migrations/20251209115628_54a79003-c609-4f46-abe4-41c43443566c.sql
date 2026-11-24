-- Fix 1: profiles_table_public_exposure
-- Drop existing SELECT policy and create a more explicit one that requires authentication
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;

CREATE POLICY "Authenticated users can view their own profile"
ON public.profiles
FOR SELECT
TO authenticated
USING (auth.uid() = id);

-- Fix 2: hallucination_reports_anonymous_access
-- Drop the SELECT policy since anonymous users should not be able to read reports
-- Reports are write-only for crowdsourcing purposes
DROP POLICY IF EXISTS "Users can view reports" ON public.hallucination_reports;