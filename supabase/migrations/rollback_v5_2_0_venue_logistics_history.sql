-- Rollback seguro da v5.2.0 (remove somente a memória preditiva por casa de show)
DROP TABLE IF EXISTS public.venue_logistics_history;
