-- v4.0.0 (Onda 2): PIX Dinâmico com baixa automática + Portal de Acompanhamento sem login (/acompanhar/[token])

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS tracking_token text,
  ADD COLUMN IF NOT EXISTS pix_payment_id text,
  ADD COLUMN IF NOT EXISTS pix_qr_code_base64 text,
  ADD COLUMN IF NOT EXISTS pix_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS pix_paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS pix_provider text NOT NULL DEFAULT '';

UPDATE public.orders
SET tracking_token = 'trk_' || encode(gen_random_bytes(12), 'hex')
WHERE tracking_token IS NULL OR tracking_token = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_tracking_token
  ON public.orders (tracking_token)
  WHERE tracking_token IS NOT NULL;
