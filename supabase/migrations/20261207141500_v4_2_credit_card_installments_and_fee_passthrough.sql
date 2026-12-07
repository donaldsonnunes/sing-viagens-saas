-- v4.2.0: Link de Pagamento Cartão de Crédito (1x-12x) com repasse automático de taxa (gross-up) e baixa automática

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS card_checkout_url text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS card_payment_id text,
  ADD COLUMN IF NOT EXISTS card_installments integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS card_fee_percent numeric(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS card_total_with_fee_brl numeric(12,2),
  ADD COLUMN IF NOT EXISTS card_provider text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS card_paid_at timestamptz;
