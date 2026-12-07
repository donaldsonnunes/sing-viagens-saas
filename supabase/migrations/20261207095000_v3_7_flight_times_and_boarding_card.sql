-- v3.7.0: Horários completos dos voos de Ida e Volta para bilhete visual PNG e envio via WhatsApp
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS outbound_departure_time text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS outbound_arrival_time text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS return_departure_time text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS return_arrival_time text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS return_airline text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS return_flight_code text NOT NULL DEFAULT '';
