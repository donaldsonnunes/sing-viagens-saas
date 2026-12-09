-- Rollback seguro da v5.1.0 (remove somente as colunas adicionadas em group_quotes)
DROP INDEX IF EXISTS public.idx_group_quotes_logistics_plan_id;
DROP INDEX IF EXISTS public.idx_logistics_plans_group_quote_id;

ALTER TABLE public.group_quotes
  DROP COLUMN IF EXISTS request_type,
  DROP COLUMN IF EXISTS company_name,
  DROP COLUMN IF EXISTS origin_city,
  DROP COLUMN IF EXISTS event_city,
  DROP COLUMN IF EXISTS event_address,
  DROP COLUMN IF EXISTS event_arrival_deadline,
  DROP COLUMN IF EXISTS checked_bags_count,
  DROP COLUMN IF EXISTS special_bags_count,
  DROP COLUMN IF EXISTS instruments_notes,
  DROP COLUMN IF EXISTS needs_ground_transport,
  DROP COLUMN IF EXISTS logistics_plan_id;
