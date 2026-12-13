-- v5.2.0 — Inteligência Preditiva por Casa de Show / Local de Evento
-- Memória de logísticas usadas por casa (venue). Migration 100% aditiva.
-- Rollback: rollback_v5_2_0_venue_logistics_history.sql

CREATE TABLE IF NOT EXISTS public.venue_logistics_history (
  id TEXT PRIMARY KEY,
  venue_key TEXT NOT NULL,
  venue_name TEXT NOT NULL DEFAULT '',
  event_city TEXT NOT NULL DEFAULT '',
  event_lat NUMERIC(10,6) NULL,
  event_lon NUMERIC(10,6) NULL,
  logistics_plan_id TEXT NULL,
  scenario_id TEXT NULL,
  scenario_code TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL DEFAULT 'PROPOSED', -- PROPOSED | APPROVED | CANCELLED
  passengers_count INTEGER NOT NULL DEFAULT 1,
  origin_city TEXT NOT NULL DEFAULT '',
  destination_iata TEXT NOT NULL DEFAULT '',
  ground_provider_name TEXT NOT NULL DEFAULT '',
  ground_vehicle_name TEXT NOT NULL DEFAULT '',
  ground_modality TEXT NOT NULL DEFAULT '',
  ground_origin_label TEXT NOT NULL DEFAULT '',
  ground_distance_km NUMERIC(10,1) NOT NULL DEFAULT 0,
  ground_duration_minutes INTEGER NOT NULL DEFAULT 0,
  air_cost_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  ground_cost_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_cost_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  cost_per_pax_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  classification TEXT NOT NULL DEFAULT 'PENDING',
  recorded_by_email TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.venue_logistics_history ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_venue_hist_venue_key ON public.venue_logistics_history (venue_key);
CREATE INDEX IF NOT EXISTS idx_venue_hist_event_city ON public.venue_logistics_history (event_city);
CREATE INDEX IF NOT EXISTS idx_venue_hist_plan ON public.venue_logistics_history (logistics_plan_id);
CREATE INDEX IF NOT EXISTS idx_venue_hist_created ON public.venue_logistics_history (created_at DESC);
