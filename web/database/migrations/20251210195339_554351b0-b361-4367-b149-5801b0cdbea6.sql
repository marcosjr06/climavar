-- Create a table to store all user checks
CREATE TABLE public.user_checks (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  client_ip TEXT,
  user_agent TEXT,
  user_text TEXT NOT NULL,
  result_type TEXT,
  llm_response TEXT,
  reference_list JSONB,
  misclassification BOOLEAN
);

-- Enable Row Level Security
ALTER TABLE public.user_checks ENABLE ROW LEVEL SECURITY;

-- Allow anyone to insert checks (anonymous tracking)
CREATE POLICY "Anyone can insert checks"
ON public.user_checks
FOR INSERT
WITH CHECK (true);

-- Only service role can read (for admin/analytics purposes)
CREATE POLICY "Service role can read checks"
ON public.user_checks
FOR SELECT
USING (false);