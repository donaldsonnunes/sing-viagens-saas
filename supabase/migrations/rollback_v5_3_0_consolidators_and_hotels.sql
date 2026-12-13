-- Rollback seguro da v5.3.0
ALTER TABLE public.venue_logistics_history
  DROP COLUMN IF EXISTS hotel_name,
  DROP COLUMN IF EXISTS hotel_consolidator_name,
  DROP COLUMN IF EXISTS hotel_nightly_brl,
  DROP COLUMN IF EXISTS air_source_channel;

DROP TABLE IF EXISTS public.hotel_quotes;
DROP TABLE IF EXISTS public.travel_consolidators;
