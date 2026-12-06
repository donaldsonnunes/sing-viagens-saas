-- ============================================================================
-- MIGRATION v3.0: Cupons, Cotações de Grupos, Cache Negativo Distribuído & RLS
-- ============================================================================

-- 1. Tabela de Cupons de Desconto (Etapa 3)
CREATE TABLE IF NOT EXISTS public.coupons (
  id text PRIMARY KEY,
  code text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  discount_type text NOT NULL CHECK (discount_type IN ('PERCENT', 'FIXED')),
  discount_value numeric(10,2) NOT NULL,
  min_order_brl numeric(10,2) NOT NULL DEFAULT 0,
  max_uses integer NOT NULL DEFAULT 100,
  current_uses integer NOT NULL DEFAULT 0,
  expires_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_coupons_code ON public.coupons (upper(code));

INSERT INTO public.coupons (id, code, description, discount_type, discount_value, min_order_brl, max_uses, current_uses, active)
VALUES
  ('cpn-sing-show', 'SINGSHOW50', 'Desconto de boas-vindas R$ 50 para emissão de shows e festivais', 'FIXED', 50, 500, 500, 0, true),
  ('cpn-vip-5', 'VIP5', '5% OFF para clientes cadastrados na Sing Viagens', 'PERCENT', 5, 800, 200, 0, true)
ON CONFLICT (code) DO NOTHING;

-- 2. Tabela de Cotações de Grupos & Excursões (Fase 2)
CREATE TABLE IF NOT EXISTS public.group_quotes (
  id text PRIMARY KEY,
  leader_name text NOT NULL,
  leader_email text NOT NULL,
  leader_whatsapp text NOT NULL,
  event_or_destination text NOT NULL,
  origin_iata char(3) NOT NULL DEFAULT 'GRU',
  destination_iata char(3) NOT NULL DEFAULT 'GIG',
  departure_date text NOT NULL,
  return_date text,
  passengers_count integer NOT NULL DEFAULT 4,
  needs_hotel boolean NOT NULL DEFAULT false,
  split_payment_link boolean NOT NULL DEFAULT true,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'NOVO',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Cache Negativo Distribuído para Provedores (evita timeouts repetidos entre instâncias Serverless)
CREATE TABLE IF NOT EXISTS public.provider_negative_cache (
  cache_key text PRIMARY KEY,
  provider text NOT NULL,
  reason text NOT NULL DEFAULT 'timeout_or_empty',
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_provider_negative_cache_expires
  ON public.provider_negative_cache (expires_at);

-- ============================================================================
-- 4. BLINDAGEM RLS (APLIQUE APÓS CONFIGURAR SUPABASE_SERVICE_ROLE_KEY NO .env / VERCEL)
-- ============================================================================
-- IMPORTANTE: As instruções abaixo removem acesso direto via `anon` key em tabelas
-- privadas. Só execute este bloco depois de configurar `SUPABASE_SERVICE_ROLE_KEY`
-- nas variáveis de ambiente do servidor Next.js (Vercel / .env.local).
--
-- ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.search_history ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.price_alerts ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.external_api_logs ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.group_quotes ENABLE ROW LEVEL SECURITY;
--
-- DROP POLICY IF EXISTS "frequent_passengers_access" ON public.frequent_passengers;
-- REVOKE ALL ON public.users, public.orders, public.frequent_passengers, public.pricing_rules, public.price_alerts, public.external_api_logs FROM anon;
