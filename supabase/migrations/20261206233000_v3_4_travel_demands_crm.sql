-- v3.4.0: CRM de Demandas de Viagens & Emissão Assistida por Milhas
-- Evolui public.orders para suportar o funil completo:
-- SOLICITACAO_PENDENTE -> SOLICITACAO_EM_ANDAMENTO -> PENDENTE_PAGAMENTO -> PAGAMENTO_REALIZADO -> PEDIDO_FINALIZADO (+ CANCELADO)

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS demand_status text NOT NULL DEFAULT 'SOLICITACAO_PENDENTE',
  ADD COLUMN IF NOT EXISTS total_miles_required integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS passengers_count integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS origin_city text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS destination_city text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS miles_seller_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS miles_seller_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS emission_datetime timestamptz NULL,
  ADD COLUMN IF NOT EXISTS final_amount_brl numeric(12,2) NULL,
  ADD COLUMN IF NOT EXISTS pix_key text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pix_beneficiary text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pix_copy_paste text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS crm_notes text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS whatsapp_payment_sent_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'orders_demand_status_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_demand_status_check
      CHECK (
        demand_status IN (
          'SOLICITACAO_PENDENTE',
          'SOLICITACAO_EM_ANDAMENTO',
          'PENDENTE_PAGAMENTO',
          'PAGAMENTO_REALIZADO',
          'PEDIDO_FINALIZADO',
          'CANCELADO'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_demand_status
  ON public.orders (demand_status, created_at DESC);
