-- v5.0.0 — Módulo de Inteligência Logística para Viagens (Tabelas Aditivas com RLS Estrito)
-- Preserva 100% das 19 tabelas existentes sem alterações destrutivas.

CREATE TABLE IF NOT EXISTS public.ground_providers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  modalities TEXT[] NOT NULL DEFAULT ARRAY['VAN_TRANSFER']::TEXT[],
  regions_served TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  contact_name TEXT NOT NULL DEFAULT '',
  whatsapp TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  default_conditions TEXT NOT NULL DEFAULT '',
  api_adapter_key TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_email TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ground_vehicle_types (
  id TEXT PRIMARY KEY,
  provider_id TEXT REFERENCES public.ground_providers(id) ON DELETE SET NULL,
  modality TEXT NOT NULL, -- REGULAR_BUS | CHARTER_BUS | VAN_TRANSFER | CAR_RENTAL
  name TEXT NOT NULL,
  passenger_capacity INTEGER NOT NULL CHECK (passenger_capacity > 0),
  checked_bags_capacity INTEGER NOT NULL DEFAULT 0 CHECK (checked_bags_capacity >= 0),
  cargo_volume_m3 NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (cargo_volume_m3 >= 0),
  cargo_weight_kg NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (cargo_weight_kg >= 0),
  avg_fuel_km_per_liter NUMERIC(6,2) NOT NULL DEFAULT 10,
  notes TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.logistics_plans (
  id TEXT PRIMARY KEY,
  assisted_quote_id TEXT,
  group_quote_id TEXT,
  order_id TEXT,
  title TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT '',
  customer_whatsapp TEXT NOT NULL DEFAULT '',
  customer_email TEXT NOT NULL DEFAULT '',
  origin_city TEXT NOT NULL,
  origin_address TEXT NOT NULL DEFAULT '',
  origin_lat NUMERIC(10,6),
  origin_lon NUMERIC(10,6),
  event_name TEXT NOT NULL DEFAULT '',
  event_city TEXT NOT NULL,
  event_address TEXT NOT NULL DEFAULT '',
  event_lat NUMERIC(10,6),
  event_lon NUMERIC(10,6),
  trip_type TEXT NOT NULL DEFAULT 'ROUND_TRIP', -- ONE_WAY | ROUND_TRIP
  departure_date TEXT NOT NULL DEFAULT '',
  return_date TEXT NOT NULL DEFAULT '',
  event_arrival_deadline TIMESTAMPTZ,
  connection_buffer_minutes INTEGER NOT NULL DEFAULT 90,
  airport_search_radius_km INTEGER NOT NULL DEFAULT 200,
  passengers_count INTEGER NOT NULL DEFAULT 1 CHECK (passengers_count > 0),
  checked_bags_count INTEGER NOT NULL DEFAULT 0,
  special_bags_count INTEGER NOT NULL DEFAULT 0,
  instruments_payload JSONB NOT NULL DEFAULT '[]'::jsonb,
  flexibility_notes TEXT NOT NULL DEFAULT '',
  ground_margin_percent NUMERIC(5,2) NOT NULL DEFAULT 12.00,
  air_options_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  selected_scenario_id TEXT,
  status TEXT NOT NULL DEFAULT 'RASCUNHO', -- RASCUNHO | EM_COTACAO | PROPOSTA_PRONTA | APROVADO | CANCELADO
  created_by_email TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ground_quotes (
  id TEXT PRIMARY KEY,
  logistics_plan_id TEXT REFERENCES public.logistics_plans(id) ON DELETE CASCADE,
  provider_id TEXT REFERENCES public.ground_providers(id) ON DELETE SET NULL,
  provider_name TEXT NOT NULL DEFAULT '',
  vehicle_type_id TEXT REFERENCES public.ground_vehicle_types(id) ON DELETE SET NULL,
  vehicle_name TEXT NOT NULL DEFAULT '',
  modality TEXT NOT NULL, -- REGULAR_BUS | CHARTER_BUS | VAN_TRANSFER | CAR_RENTAL
  origin_label TEXT NOT NULL,
  destination_label TEXT NOT NULL,
  origin_iata TEXT NOT NULL DEFAULT '',
  destination_iata TEXT NOT NULL DEFAULT '',
  distance_km NUMERIC(10,2) NOT NULL DEFAULT 0,
  duration_minutes INTEGER NOT NULL DEFAULT 0,
  pricing_model TEXT NOT NULL DEFAULT 'FIXED_PACKAGE', -- PER_LEG | PER_DAY | PER_KM | PER_VEHICLE | PER_PASSENGER | FIXED_PACKAGE
  vehicles_quantity INTEGER NOT NULL DEFAULT 1 CHECK (vehicles_quantity > 0),
  days_count INTEGER NOT NULL DEFAULT 1 CHECK (days_count > 0),
  unit_price_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  base_price_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  fuel_cost_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  toll_cost_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  parking_cost_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  taxes_fees_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  deposit_amount_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'BRL',
  includes_fuel BOOLEAN NOT NULL DEFAULT FALSE,
  includes_tolls BOOLEAN NOT NULL DEFAULT FALSE,
  includes_parking BOOLEAN NOT NULL DEFAULT FALSE,
  includes_driver BOOLEAN NOT NULL DEFAULT TRUE,
  includes_round_trip BOOLEAN NOT NULL DEFAULT FALSE,
  total_calculated_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  price_status TEXT NOT NULL DEFAULT 'QUOTED', -- CONFIRMED | QUOTED | ESTIMATED | PENDING
  availability_declared BOOLEAN NOT NULL DEFAULT TRUE,
  valid_until TIMESTAMPTZ,
  source_type TEXT NOT NULL DEFAULT 'MANUAL', -- MANUAL | API_ADAPTER | INTERNAL_RULE
  source_channel TEXT NOT NULL DEFAULT 'WHATSAPP',
  conditions_notes TEXT NOT NULL DEFAULT '',
  revision_number INTEGER NOT NULL DEFAULT 1,
  recorded_by_email TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.logistics_scenarios (
  id TEXT PRIMARY KEY,
  logistics_plan_id TEXT NOT NULL REFERENCES public.logistics_plans(id) ON DELETE CASCADE,
  scenario_code TEXT NOT NULL, -- A | B | C | D | E | F | G
  title TEXT NOT NULL,
  composition_summary TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  legs JSONB NOT NULL DEFAULT '[]'::jsonb,
  cost_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  air_cost_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  ground_cost_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  additional_cost_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  margin_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_cost_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  cost_per_passenger_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_duration_minutes INTEGER NOT NULL DEFAULT 0,
  classification TEXT NOT NULL DEFAULT 'PENDING', -- CONFIRMED | QUOTED | ESTIMATED | PENDING
  is_feasible BOOLEAN NOT NULL DEFAULT FALSE,
  infeasibility_reasons TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  warnings TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_recommended BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.logistics_audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  actor_email TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  previous_value JSONB,
  new_value JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices de performance
CREATE INDEX IF NOT EXISTS idx_logistics_plans_created
  ON public.logistics_plans (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_logistics_plans_assisted_quote
  ON public.logistics_plans (assisted_quote_id)
  WHERE assisted_quote_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ground_quotes_plan
  ON public.ground_quotes (logistics_plan_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ground_quotes_provider
  ON public.ground_quotes (provider_id);
CREATE INDEX IF NOT EXISTS idx_logistics_scenarios_plan_cost
  ON public.logistics_scenarios (logistics_plan_id, is_feasible DESC, total_cost_brl ASC);
CREATE INDEX IF NOT EXISTS idx_logistics_audit_entity
  ON public.logistics_audit_logs (entity_type, entity_id, created_at DESC);

-- RLS Estrito (acesso somente via servidor service_role autenticado por RBAC)
ALTER TABLE public.ground_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ground_vehicle_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.logistics_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ground_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.logistics_scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.logistics_audit_logs ENABLE ROW LEVEL SECURITY;

-- Catálogo inicial de tipos de veículos padrão (idempotente)
INSERT INTO public.ground_vehicle_types (
  id, provider_id, modality, name, passenger_capacity, checked_bags_capacity, cargo_volume_m3, cargo_weight_kg, avg_fuel_km_per_liter, notes
) VALUES
  ('veh-car-sedan', NULL, 'CAR_RENTAL', 'Carro Sedan / Compacto (Aluguel)', 4, 3, 0.45, 180, 12.0, 'Ideal para até 4 pessoas com pouca bagagem; instrumentos grandes exigem SUV ou Van.'),
  ('veh-car-suv7', NULL, 'CAR_RENTAL', 'SUV / Minivan 7 Lugares (Aluguel)', 6, 5, 1.10, 350, 9.5, 'Bom equilíbrio para pequenas equipes técnicas com cases médios.'),
  ('veh-van-15', NULL, 'VAN_TRANSFER', 'Van Executiva 15 Lugares (c/ Motorista)', 15, 15, 3.20, 900, 8.5, 'Padrão para bandas e equipes de 6 a 15 pessoas com malas e instrumentos médios.'),
  ('veh-van-cargo', NULL, 'VAN_TRANSFER', 'Furgão / Van de Carga & Instrumentos', 2, 25, 10.50, 1400, 8.0, 'Veículo complementar para bateria, amplificadores, cases rígidos e PA (Cenário G).'),
  ('veh-micro-28', NULL, 'CHARTER_BUS', 'Micro-ônibus Fretado (28 Lugares)', 28, 30, 7.50, 2200, 5.5, 'Excelente custo-benefício para grupos de 16 a 28 pessoas com bagageiro amplo.'),
  ('veh-bus-46', NULL, 'CHARTER_BUS', 'Ônibus Executivo / Leito Fretado (46 Lugares)', 46, 60, 16.00, 4500, 3.2, 'Bagageiro inferior grande para turnês completas de bandas e grandes equipes.'),
  ('veh-reg-bus', NULL, 'REGULAR_BUS', 'Ônibus Rodoviário Regular (Poltrona Individual)', 44, 44, 12.00, 3000, 3.2, 'Tarifa por passageiro em linha rodoviária regular; instrumentos grandes sujeitos a regra da viação.')
ON CONFLICT (id) DO NOTHING;
