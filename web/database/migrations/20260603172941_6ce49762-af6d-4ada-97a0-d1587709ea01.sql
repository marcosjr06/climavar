ALTER TABLE public.hallucination_reports
  ADD CONSTRAINT hallucination_reports_llm_response_length
    CHECK (llm_response IS NULL OR char_length(llm_response) <= 5000),
  ADD CONSTRAINT hallucination_reports_reference_list_size
    CHECK (reference_list IS NULL OR char_length(reference_list::text) <= 10000),
  ADD CONSTRAINT hallucination_reports_user_classification_length
    CHECK (char_length(user_classification) <= 50),
  ADD CONSTRAINT hallucination_reports_result_type_length
    CHECK (char_length(result_type) <= 50);