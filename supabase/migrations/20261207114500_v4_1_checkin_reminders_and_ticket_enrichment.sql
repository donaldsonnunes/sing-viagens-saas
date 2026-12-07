-- v4.1.0 (Onda 3): Lembretes automáticos de check-in (48h/24h) + Bagagem & Escalas no Bilhete VIP PNG

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS baggage_summary text NOT NULL DEFAULT 'Mala de mão 10kg + item pessoal',
  ADD COLUMN IF NOT EXISTS outbound_stops_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS return_stops_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS checkin_reminder_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS return_checkin_reminder_sent_at timestamptz;
