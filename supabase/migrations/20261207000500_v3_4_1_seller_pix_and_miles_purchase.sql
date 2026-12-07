-- v3.4.1: Chave PIX do Vendedor das Milhas e Valor de Compra das Milhas
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS miles_seller_pix_key text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS miles_purchase_amount_brl numeric(12,2) NULL;
