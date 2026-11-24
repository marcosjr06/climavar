-- Fix: Scope profiles UPDATE policy to authenticated role only
DROP POLICY "Users can update their own profile" ON public.profiles;

CREATE POLICY "Users can update their own profile"
ON public.profiles
FOR UPDATE
TO authenticated
USING (auth.uid() = id);