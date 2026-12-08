-- v4.7.0: Inteligência de Leads First-Party, GeoIP Vercel, UTMs, Identity Stitching e Enriquecimento de Alertas

CREATE TABLE IF NOT EXISTS public.visitor_profiles (
  visitor_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT '',
  user_email TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT '',
  customer_whatsapp TEXT NOT NULL DEFAULT '',
  geo_city TEXT NOT NULL DEFAULT '',
  geo_region TEXT NOT NULL DEFAULT '',
  geo_country TEXT NOT NULL DEFAULT 'BR',
  suggested_origin_iata TEXT NOT NULL DEFAULT '',
  first_utm_source TEXT NOT NULL DEFAULT '',
  first_utm_medium TEXT NOT NULL DEFAULT '',
  first_utm_campaign TEXT NOT NULL DEFAULT '',
  first_utm_content TEXT NOT NULL DEFAULT '',
  last_utm_source TEXT NOT NULL DEFAULT '',
  last_utm_medium TEXT NOT NULL DEFAULT '',
  last_utm_campaign TEXT NOT NULL DEFAULT '',
  gclid TEXT NOT NULL DEFAULT '',
  fbclid TEXT NOT NULL DEFAULT '',
  first_referrer TEXT NOT NULL DEFAULT '',
  device_type TEXT NOT NULL DEFAULT 'desktop',
  os_family TEXT NOT NULL DEFAULT '',
  total_pageviews INTEGER NOT NULL DEFAULT 0,
  total_searches INTEGER NOT NULL DEFAULT 0,
  total_alerts INTEGER NOT NULL DEFAULT 0,
  total_whatsapp_clicks INTEGER NOT NULL DEFAULT 0,
  total_checkout_starts INTEGER NOT NULL DEFAULT 0,
  searched_business_class BOOLEAN NOT NULL DEFAULT FALSE,
  max_passengers_searched INTEGER NOT NULL DEFAULT 1,
  last_route_searched TEXT NOT NULL DEFAULT '',
  last_event_interest TEXT NOT NULL DEFAULT '',
  last_path TEXT NOT NULL DEFAULT '/',
  lead_score INTEGER NOT NULL DEFAULT 0,
  lead_tier TEXT NOT NULL DEFAULT 'FRIO',
  consent_analytics BOOLEAN NOT NULL DEFAULT FALSE,
  consent_marketing BOOLEAN NOT NULL DEFAULT FALSE,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.lead_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  visitor_id TEXT NOT NULL REFERENCES public.visitor_profiles(visitor_id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  page_path TEXT NOT NULL DEFAULT '/',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  geo_city TEXT NOT NULL DEFAULT '',
  geo_region TEXT NOT NULL DEFAULT '',
  utm_source TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.price_alerts
  ADD COLUMN IF NOT EXISTS visitor_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS geo_city TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS geo_region TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS utm_source TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS utm_medium TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS utm_campaign TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS source_context TEXT NOT NULL DEFAULT 'homepage',
  ADD COLUMN IF NOT EXISTS target_max_price NUMERIC,
  ADD COLUMN IF NOT EXISTS lgpd_whatsapp_optin BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_visitor_profiles_score_seen
  ON public.visitor_profiles (lead_score DESC, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_visitor_profiles_whatsapp
  ON public.visitor_profiles (customer_whatsapp)
  WHERE customer_whatsapp <> '';

CREATE INDEX IF NOT EXISTS idx_visitor_profiles_email
  ON public.visitor_profiles (user_email)
  WHERE user_email <> '';

CREATE INDEX IF NOT EXISTS idx_lead_events_visitor_created
  ON public.lead_events (visitor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lead_events_type_created
  ON public.lead_events (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_price_alerts_visitor_id
  ON public.price_alerts (visitor_id)
  WHERE visitor_id <> '';

-- Proteção RLS estrita: acesso apenas via backend (service_role), sem exposição pública de PII
ALTER TABLE public.visitor_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_events ENABLE ROW LEVEL SECURITY;
