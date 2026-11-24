-- Validation for the anonymous, write-only Media Check usage log.
-- The table is intentionally insertable by anon (no sign-in is required to use the
-- tool), so the protection has to be on the SHAPE of what can be written.
--
-- The event rule is NOT VALID: one historic row records a retired 'prior' event.
-- NOT VALID skips the backfill check but still enforces the rule on every new row.

ALTER TABLE public.media_check_events
  ADD CONSTRAINT media_check_events_event_valid
    CHECK (event IN ('check', 'explanation_opened', 'reverse_search', 'caption_handoff')) NOT VALID;

ALTER TABLE public.media_check_events
  ADD CONSTRAINT media_check_events_session_id_len
    CHECK (char_length(session_id) BETWEEN 8 AND 64),
  ADD CONSTRAINT media_check_events_input_mode_valid
    CHECK (input_mode IS NULL OR input_mode IN ('upload', 'direct_link', 'page')),
  ADD CONSTRAINT media_check_events_modality_valid
    CHECK (modality IS NULL OR modality IN ('image', 'video', 'audio')),
  ADD CONSTRAINT media_check_events_verdict_valid
    CHECK (verdict IS NULL OR verdict IN ('authentic', 'uncertain', 'suspect', 'manipulated', 'unavailable')),
  ADD CONSTRAINT media_check_events_prior_valid
    CHECK (prior IS NULL OR prior IN ('thought_real', 'suspicious')),
  ADD CONSTRAINT media_check_events_engine_valid
    CHECK (engine IS NULL OR engine IN ('google', 'tineye', 'yandex', 'vision')),
  ADD CONSTRAINT media_check_events_score_range
    CHECK (score IS NULL OR (score >= 0 AND score <= 1)),
  ADD CONSTRAINT media_check_events_latency_range
    CHECK (latency_ms IS NULL OR (latency_ms >= 0 AND latency_ms <= 600000)),
  ADD CONSTRAINT media_check_events_provider_len
    CHECK (provider IS NULL OR char_length(provider) <= 40),
  ADD CONSTRAINT media_check_events_outcome_len
    CHECK (outcome IS NULL OR char_length(outcome) <= 60),
  ADD CONSTRAINT media_check_events_note_id_len
    CHECK (note_id IS NULL OR char_length(note_id) <= 60);

-- Write-only stays write-only: no reads, updates or deletes for anyone but the
-- backend service role, which bypasses RLS.
REVOKE SELECT, UPDATE, DELETE ON public.media_check_events FROM anon, authenticated;
GRANT INSERT ON public.media_check_events TO anon, authenticated;
GRANT ALL ON public.media_check_events TO service_role;