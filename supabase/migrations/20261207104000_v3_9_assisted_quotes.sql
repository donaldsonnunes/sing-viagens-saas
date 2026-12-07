-- v3.9.0: Módulo de Cotação Assistida via Atendente (Admin) com seleção de Admin originador e conversão p/ CRM de Demandas

CREATE TABLE IF NOT EXISTS public.assisted_quotes (
  id text PRIMARY KEY,
  originated_by_admin_email text NOT NULL,
  originated_by_admin_name text NOT NULL DEFAULT '',
  created_by_admin_email text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'COTADA',
  customer_user_id text,
  customer_name text NOT NULL,
  customer_email text NOT NULL DEFAULT '',
  customer_phone text NOT NULL DEFAULT '',
  customer_cpf text NOT NULL DEFAULT '',
  contact_channel text NOT NULL DEFAULT 'WHATSAPP',
  client_request_notes text NOT NULL DEFAULT '',
  origin text NOT NULL,
  destination text NOT NULL,
  origin_city text NOT NULL DEFAULT '',
  destination_city text NOT NULL DEFAULT '',
  trip_type text NOT NULL DEFAULT 'ROUND_TRIP',
  departure_date text NOT NULL,
  return_date text,
  cabin_class text NOT NULL DEFAULT 'ECONOMY',
  adults integer NOT NULL DEFAULT 1,
  children_ages jsonb NOT NULL DEFAULT '[]'::jsonb,
  passengers_summary text NOT NULL DEFAULT '1 Adulto',
  passengers_details jsonb NOT NULL DEFAULT '[]'::jsonb,
  airline text NOT NULL DEFAULT '',
  flight_code text NOT NULL DEFAULT '',
  outbound_departure_time text NOT NULL DEFAULT '',
  outbound_arrival_time text NOT NULL DEFAULT '',
  return_airline text NOT NULL DEFAULT '',
  return_flight_code text NOT NULL DEFAULT '',
  return_departure_time text NOT NULL DEFAULT '',
  return_arrival_time text NOT NULL DEFAULT '',
  total_miles_required integer NOT NULL DEFAULT 0,
  miles_cost_total numeric(12,2) NOT NULL DEFAULT 0,
  sing_total_price numeric(12,2) NOT NULL DEFAULT 0,
  airline_direct_reference_price numeric(12,2) NOT NULL DEFAULT 0,
  savings_amount numeric(12,2) NOT NULL DEFAULT 0,
  selected_options_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  converted_order_id text,
  converted_at timestamptz,
  sent_to_client_at timestamptz,
  internal_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assisted_quotes_created_at
  ON public.assisted_quotes (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_assisted_quotes_originated_admin
  ON public.assisted_quotes (originated_by_admin_email, status);

CREATE INDEX IF NOT EXISTS idx_assisted_quotes_status
  ON public.assisted_quotes (status);

ALTER TABLE public.assisted_quotes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.assisted_quotes FROM anon, authenticated;
