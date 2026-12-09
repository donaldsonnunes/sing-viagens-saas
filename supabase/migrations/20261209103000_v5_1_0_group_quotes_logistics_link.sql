-- v5.1.0 — Vincula solicitações de Grupos/Corporativo (group_quotes) ao Módulo de Logística
-- Migration 100% aditiva (apenas novas colunas opcionais). Rollback: rollback_v5_1_0_group_quotes_logistics_link.sql

ALTER TABLE public.group_quotes
  ADD COLUMN IF NOT EXISTS request_type TEXT NOT NULL DEFAULT 'GRUPO',
  ADD COLUMN IF NOT EXISTS company_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS origin_city TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS event_city TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS event_address TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS event_arrival_deadline TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS checked_bags_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS special_bags_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS instruments_notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS needs_ground_transport BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS logistics_plan_id TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_group_quotes_logistics_plan_id
  ON public.group_quotes (logistics_plan_id);

CREATE INDEX IF NOT EXISTS idx_logistics_plans_group_quote_id
  ON public.logistics_plans (group_quote_id);
