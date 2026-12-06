-- Migration: Hardening de funções públicas (search_path fixo, SECURITY INVOKER e REVOKE EXECUTE)
ALTER FUNCTION public.enforce_super_admin_role()
  SET search_path = public;

ALTER FUNCTION public.query_flight_intersection(character, character, date, date, text)
  SECURITY INVOKER
  SET search_path = public;

ALTER FUNCTION public.handle_supabase_auth_user()
  SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.handle_supabase_auth_user()
  FROM PUBLIC, anon, authenticated;
