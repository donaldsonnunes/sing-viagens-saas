-- v3.8.0 (Onda 1): Cadastro de Vendedores de Milhas, Contas a Pagar/Receber, SLA e Log de Auditoria por Operador

CREATE TABLE IF NOT EXISTS public.miles_suppliers (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL DEFAULT '',
  telegram_username text NOT NULL DEFAULT '',
  whatsapp_phone text NOT NULL DEFAULT '',
  pix_key text NOT NULL DEFAULT '',
  pix_key_type text NOT NULL DEFAULT 'CHAVE',
  airlines jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.miles_suppliers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.miles_suppliers FROM anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_miles_suppliers_active
  ON public.miles_suppliers (active, name);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS miles_seller_id text NULL,
  ADD COLUMN IF NOT EXISTS miles_seller_paid boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS miles_seller_paid_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS assigned_operator_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS last_updated_by_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS crm_audit_log jsonb NOT NULL DEFAULT '[]'::jsonb;
