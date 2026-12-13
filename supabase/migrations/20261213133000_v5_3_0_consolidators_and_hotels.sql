-- v5.3.0 — Consolidadoras B2B (PassHub e outras) + Cotações de Hotéis + Memória Preditiva Completa
-- Migration 100% aditiva. Rollback: rollback_v5_3_0_consolidators_and_hotels.sql

CREATE TABLE IF NOT EXISTS public.travel_consolidators (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  adapter_key TEXT NULL, -- ex.: 'passhub', 'rextur', 'sakura', null (manual)
  verticals JSONB NOT NULL DEFAULT '["AIR","HOTEL","CAR_RENTAL"]'::jsonb,
  portal_url TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '',
  whatsapp TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  default_commission_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT true,
  created_by_email TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.travel_consolidators ENABLE ROW LEVEL SECURITY;

-- Seed inicial: PassHub pronta em modo híbrido (API plugável via PASSHUB_API_KEY)
INSERT INTO public.travel_consolidators (
  id, name, adapter_key, verticals, portal_url, default_commission_percent, notes, active, created_by_email
) VALUES (
  'cons-passhub',
  'PassHub (Consolidadora B2B)',
  'passhub',
  '["AIR","HOTEL","CAR_RENTAL","REGULAR_BUS"]'::jsonb,
  'https://passhub.com.br',
  0,
  'Hub B2B unificado: passagens aéreas (tarifa operadora/consolidadora), hotéis, aluguel de carros (Mobility) e rodoviário (Buser). Operando em modo híbrido até conexão da chave de API.',
  true,
  'system@singviagens.com.br'
) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.hotel_quotes (
  id TEXT PRIMARY KEY,
  logistics_plan_id TEXT NOT NULL REFERENCES public.logistics_plans(id) ON DELETE CASCADE,
  consolidator_id TEXT NULL REFERENCES public.travel_consolidators(id) ON DELETE SET NULL,
  consolidator_name TEXT NOT NULL DEFAULT 'PassHub',
  hotel_name TEXT NOT NULL,
  hotel_address TEXT NOT NULL DEFAULT '',
  distance_to_venue_km NUMERIC(8,2) NOT NULL DEFAULT 0,
  rooms_count INTEGER NOT NULL DEFAULT 1,
  room_type TEXT NOT NULL DEFAULT 'Standard Duplo',
  nights_count INTEGER NOT NULL DEFAULT 1,
  nightly_rate_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  taxes_fees_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  breakfast_included BOOLEAN NOT NULL DEFAULT true,
  free_cancellation BOOLEAN NOT NULL DEFAULT false,
  total_calculated_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  price_status TEXT NOT NULL DEFAULT 'QUOTED', -- CONFIRMED | QUOTED | ESTIMATED | PENDING
  availability_declared BOOLEAN NOT NULL DEFAULT true,
  valid_until TIMESTAMPTZ NULL,
  source_type TEXT NOT NULL DEFAULT 'MANUAL', -- MANUAL | API_ADAPTER
  conditions_notes TEXT NOT NULL DEFAULT '',
  revision_number INTEGER NOT NULL DEFAULT 1,
  recorded_by_email TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.hotel_quotes ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_hotel_quotes_plan ON public.hotel_quotes (logistics_plan_id);
CREATE INDEX IF NOT EXISTS idx_hotel_quotes_consolidator ON public.hotel_quotes (consolidator_id);

-- Amplia memória preditiva por casa de show para aprender também Hotel + Consolidadora + Canal Aéreo
ALTER TABLE public.venue_logistics_history
  ADD COLUMN IF NOT EXISTS hotel_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS hotel_consolidator_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS hotel_nightly_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS air_source_channel TEXT NOT NULL DEFAULT '';
