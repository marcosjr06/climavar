
ALTER TABLE public.user_checks
  ALTER COLUMN misclassification TYPE integer USING CASE WHEN misclassification = true THEN 1 WHEN misclassification = false THEN 0 ELSE NULL END;

ALTER TABLE public.hallucination_reports
  ALTER COLUMN misclassification TYPE integer USING CASE WHEN misclassification = true THEN 1 WHEN misclassification = false THEN 0 ELSE NULL END;
