-- Make user_id nullable to allow anonymous reports
ALTER TABLE public.hallucination_reports ALTER COLUMN user_id DROP NOT NULL;

-- Drop the existing INSERT policy that requires authentication
DROP POLICY IF EXISTS "Users can insert their own reports" ON public.hallucination_reports;

-- Create new INSERT policy that allows both authenticated users and anonymous users
CREATE POLICY "Users can insert reports"
ON public.hallucination_reports
FOR INSERT
TO public
WITH CHECK (
  -- Allow if user is authenticated and user_id matches
  (auth.uid() = user_id)
  OR
  -- Allow if user is not authenticated and user_id is null
  (auth.uid() IS NULL AND user_id IS NULL)
);

-- Update the SELECT policy to allow users to see their own reports and anonymous reports
DROP POLICY IF EXISTS "Users can view their own reports" ON public.hallucination_reports;

CREATE POLICY "Users can view reports"
ON public.hallucination_reports
FOR SELECT
TO public
USING (
  -- Allow if user is authenticated and user_id matches
  (auth.uid() = user_id)
  OR
  -- Allow if user is authenticated and viewing anonymous reports
  (auth.uid() IS NOT NULL AND user_id IS NULL)
);