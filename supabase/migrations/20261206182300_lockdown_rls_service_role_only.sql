-- ============================================================================
-- MIGRATION FINAL DE BLINDAGEM RLS (v3.2 — Backend Service-Role Only)
-- Bloqueia acesso direto via chave `anon`/`authenticated` em todas as tabelas
-- privadas. Somente o servidor Next.js (usando SUPABASE_SERVICE_ROLE_KEY /
-- sb_secret_...) acessa esses dados, com sessões HttpOnly e RBAC server-side.
-- ============================================================================

DROP POLICY IF EXISTS "users_access" ON public.users;
DROP POLICY IF EXISTS "orders_access" ON public.orders;
DROP POLICY IF EXISTS "search_history_access" ON public.search_history;
DROP POLICY IF EXISTS "frequent_passengers_access" ON public.frequent_passengers;
DROP POLICY IF EXISTS "pricing_rules_access" ON public.pricing_rules;
DROP POLICY IF EXISTS "price_alerts_access" ON public.price_alerts;
DROP POLICY IF EXISTS "external_api_logs_access" ON public.external_api_logs;
DROP POLICY IF EXISTS "coupons_access" ON public.coupons;
DROP POLICY IF EXISTS "group_quotes_access" ON public.group_quotes;
DROP POLICY IF EXISTS "provider_negative_cache_access" ON public.provider_negative_cache;
DROP POLICY IF EXISTS "route_airline_intelligence_access" ON public.route_airline_intelligence;
DROP POLICY IF EXISTS "flight_leg_inventory_app_access" ON public.flight_leg_inventory;
DROP POLICY IF EXISTS "monthly_fare_calendar_app_access" ON public.monthly_fare_calendar;

REVOKE ALL ON
  public.users,
  public.orders,
  public.search_history,
  public.frequent_passengers,
  public.pricing_rules,
  public.price_alerts,
  public.external_api_logs,
  public.coupons,
  public.group_quotes,
  public.provider_negative_cache,
  public.route_airline_intelligence,
  public.flight_leg_inventory,
  public.monthly_fare_calendar
FROM anon, authenticated;

DROP POLICY IF EXISTS "featured_shows_access" ON public.featured_shows;
REVOKE INSERT, UPDATE, DELETE ON public.featured_shows FROM anon, authenticated;
GRANT SELECT ON public.featured_shows TO anon, authenticated;

CREATE POLICY "featured_shows_public_read"
  ON public.featured_shows
  FOR SELECT
  TO anon, authenticated
  USING (active = true);
