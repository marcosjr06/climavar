-- Create table for hallucination reports
CREATE TABLE public.hallucination_reports (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_text TEXT NOT NULL,
  llm_response TEXT,
  reference_list JSONB,
  misclassification BOOLEAN,
  user_classification TEXT NOT NULL,
  result_type TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.hallucination_reports ENABLE ROW LEVEL SECURITY;

-- Create policies for user access
CREATE POLICY "Users can insert their own reports" 
ON public.hallucination_reports 
FOR INSERT 
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can view their own reports" 
ON public.hallucination_reports 
FOR SELECT 
USING (auth.uid() = user_id);

-- Create index for better query performance
CREATE INDEX idx_hallucination_reports_user_id ON public.hallucination_reports(user_id);
CREATE INDEX idx_hallucination_reports_created_at ON public.hallucination_reports(created_at DESC);