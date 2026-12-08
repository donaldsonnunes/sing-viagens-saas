-- v4.5.4: Armazena a data de volta escolhida pelo viajante no Alerta de Tarifas WhatsApp
ALTER TABLE public.price_alerts
  ADD COLUMN IF NOT EXISTS target_return_date TEXT NOT NULL DEFAULT '';
