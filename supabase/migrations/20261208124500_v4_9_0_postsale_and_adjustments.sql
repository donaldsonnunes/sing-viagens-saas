-- v4.9.0: Pós-Venda Automático (Meta WhatsApp Cloud API) + Pós-Emissão (Remarcação, Alteração de Malha & Reembolso Parcial)

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS post_sale_events JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS client_extra_fee_brl NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS client_refund_brl NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS supplier_adjustment_brl NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_confirmed_wa_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ticket_issued_wa_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS post_trip_nps_sent_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_orders_post_trip_nps
  ON public.orders (demand_status, post_trip_nps_sent_at)
  WHERE post_trip_nps_sent_at IS NULL;
