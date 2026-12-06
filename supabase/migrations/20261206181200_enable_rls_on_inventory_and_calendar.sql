-- Migration: Habilita RLS em flight_leg_inventory e monthly_fare_calendar
ALTER TABLE public.flight_leg_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_fare_calendar ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'flight_leg_inventory'
      AND policyname = 'flight_leg_inventory_app_access'
  ) THEN
    CREATE POLICY "flight_leg_inventory_app_access"
      ON public.flight_leg_inventory
      FOR ALL
      TO anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'monthly_fare_calendar'
      AND policyname = 'monthly_fare_calendar_app_access'
  ) THEN
    CREATE POLICY "monthly_fare_calendar_app_access"
      ON public.monthly_fare_calendar
      FOR ALL
      TO anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

GRANT ALL ON public.flight_leg_inventory TO anon, authenticated;
GRANT ALL ON public.monthly_fare_calendar TO anon, authenticated;
