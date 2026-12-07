-- Sing Viagens SaaS v3.3.0: Partner API Keys (SHA-256), API-Origin Flags & Secure Onboarding

CREATE TABLE IF NOT EXISTS public.api_keys (
  id text PRIMARY KEY,
  name text NOT NULL,
  key_prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  scopes text[] NOT NULL DEFAULT ARRAY['users:write', 'passengers:write', 'flights:search'],
  rate_limit_per_min integer NOT NULL DEFAULT 60,
  active boolean NOT NULL DEFAULT true,
  created_by text NOT NULL DEFAULT '',
  last_used_at timestamptz,
  usage_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_keys_active
  ON public.api_keys (active)
  WHERE active = true;

ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.api_keys FROM anon, authenticated;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS created_via_api boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS external_source text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS api_onboarding_token text,
  ADD COLUMN IF NOT EXISTS api_onboarding_expires_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_users_onboarding_token
  ON public.users (api_onboarding_token)
  WHERE api_onboarding_token IS NOT NULL;

ALTER TABLE public.frequent_passengers
  ADD COLUMN IF NOT EXISTS created_via_api boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS external_source text NOT NULL DEFAULT '';

ALTER TABLE public.search_history
  ADD COLUMN IF NOT EXISTS created_via_api boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS external_source text NOT NULL DEFAULT '';
