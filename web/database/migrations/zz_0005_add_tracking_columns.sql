ALTER TABLE public.user_checks ADD COLUMN referrer_domain text;
ALTER TABLE public.user_checks ADD COLUMN hunch text;
ALTER TABLE public.user_checks ADD COLUMN latency_ms integer;
COMMENT ON COLUMN public.user_checks.referrer_domain IS 'Bare domain of the referring website, if any. Never a full URL.';
COMMENT ON COLUMN public.user_checks.hunch IS 'Visitor expectation before the verdict: probably_true | not_sure | probably_false | skipped. Null when the question was ignored.';
COMMENT ON COLUMN public.user_checks.latency_ms IS 'Milliseconds from text check submission to response received, measured client-side.';