-- Rollback seguro do Módulo de Inteligência Logística (v5.0.0)
-- Execute apenas se desejar remover integralmente as tabelas aditivas do módulo logístico.
-- Nenhuma tabela original do portal aéreo é afetada.

DROP TABLE IF EXISTS public.logistics_audit_logs CASCADE;
DROP TABLE IF EXISTS public.logistics_scenarios CASCADE;
DROP TABLE IF EXISTS public.ground_quotes CASCADE;
DROP TABLE IF EXISTS public.logistics_plans CASCADE;
DROP TABLE IF EXISTS public.ground_vehicle_types CASCADE;
DROP TABLE IF EXISTS public.ground_providers CASCADE;
