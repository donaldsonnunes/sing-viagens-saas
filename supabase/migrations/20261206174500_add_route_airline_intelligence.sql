-- ============================================================================
-- MIGRATION v3.1: Inteligência de Rotas & Cias Aéreas Aprendidas por Trecho
-- Objetivo: Registrar quais companhias/programas realmente retornam voos em
-- cada trecho (Origem -> Destino) para consultar somente elas nas buscas
-- futuras, reduzindo consumo de créditos na APIVIAGENS e na EconoMilha.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.route_airline_intelligence (
  route_key text PRIMARY KEY, -- Ex: 'FLN-CNF'
  origin char(3) NOT NULL,
  destination char(3) NOT NULL,
  active_airlines text[] NOT NULL DEFAULT '{}',              -- Ex: '{"LATAM","GOL"}'
  active_apiviagens_providers text[] NOT NULL DEFAULT '{}',  -- Ex: '{"tarifado","latam","smiles"}'
  active_economilha_programs text[] NOT NULL DEFAULT '{}',   -- Ex: '{"LATAM","SMILES"}'
  empty_providers text[] NOT NULL DEFAULT '{}',              -- Ex: '{"azul"}'
  provider_stats jsonb NOT NULL DEFAULT '{}'::jsonb,         -- { "LATAM": { hits: 4, misses: 0, lastFlightsCount: 100 } }
  total_searches integer NOT NULL DEFAULT 0,
  confidence text NOT NULL DEFAULT 'LEARNING',               -- 'LEARNING' | 'LEARNED'
  last_trained_at timestamptz NOT NULL DEFAULT now(),
  reprobe_after timestamptz NOT NULL DEFAULT (now() + interval '7 days')
);

CREATE INDEX IF NOT EXISTS idx_route_intelligence_origin_dest
  ON public.route_airline_intelligence (origin, destination);

CREATE INDEX IF NOT EXISTS idx_route_intelligence_trained
  ON public.route_airline_intelligence (last_trained_at DESC);
