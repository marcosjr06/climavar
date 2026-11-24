CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

ALTER TABLE public.user_checks
  ADD COLUMN IF NOT EXISTS country_code char(2) NULL,
  ADD COLUMN IF NOT EXISTS ip_hash text NULL,
  ADD COLUMN IF NOT EXISTS source text NULL,
  ADD COLUMN IF NOT EXISTS partner_id text NULL,
  ADD COLUMN IF NOT EXISTS campaign_tag text NULL,
  ADD COLUMN IF NOT EXISTS language_requested text NULL,
  ADD COLUMN IF NOT EXISTS language_served text NULL,
  ADD COLUMN IF NOT EXISTS model_used text NULL,
  ADD COLUMN IF NOT EXISTS references_count integer NULL,
  ADD COLUMN IF NOT EXISTS refused boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS refusal_reason text NULL,
  ADD COLUMN IF NOT EXISTS embedding extensions.vector(384) NULL;

CREATE INDEX IF NOT EXISTS user_checks_country_code_idx ON public.user_checks (country_code);
CREATE INDEX IF NOT EXISTS user_checks_campaign_tag_idx ON public.user_checks (campaign_tag);
CREATE INDEX IF NOT EXISTS user_checks_source_idx ON public.user_checks (source);
CREATE INDEX IF NOT EXISTS user_checks_created_at_idx ON public.user_checks (created_at);
CREATE INDEX IF NOT EXISTS user_checks_ip_hash_created_idx ON public.user_checks (ip_hash, created_at);
CREATE INDEX IF NOT EXISTS user_checks_embedding_idx ON public.user_checks
  USING ivfflat (embedding extensions.vector_cosine_ops) WITH (lists = 100);

GRANT ALL ON public.user_checks TO service_role;