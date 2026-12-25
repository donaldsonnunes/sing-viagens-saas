-- v5.5.0 — WhatsApp Oficial Meta Cloud API + Modo Coexistência (App Celular + API) + Caixa de Entrada Unificada
-- Rollback: rollback_v5_5_0_whatsapp_official_coexistence_inbox.sql

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id TEXT PRIMARY KEY,
  meta_message_id TEXT UNIQUE NULL,
  phone_digits TEXT NOT NULL,
  contact_name TEXT NOT NULL DEFAULT '',
  direction TEXT NOT NULL DEFAULT 'INBOUND', -- INBOUND | OUTBOUND
  source_channel TEXT NOT NULL DEFAULT 'CUSTOMER_WHATSAPP', -- CUSTOMER_WHATSAPP | ADMIN_PANEL | MOBILE_APP_COEXISTENCE | AUTOMATION_TEMPLATE
  message_type TEXT NOT NULL DEFAULT 'TEXT', -- TEXT | IMAGE | DOCUMENT | AUDIO | VIDEO | TEMPLATE | INTERACTIVE | OTHER
  body_text TEXT NOT NULL DEFAULT '',
  media_id TEXT NOT NULL DEFAULT '',
  media_mime_type TEXT NOT NULL DEFAULT '',
  media_caption TEXT NOT NULL DEFAULT '',
  template_name TEXT NOT NULL DEFAULT '',
  delivery_status TEXT NOT NULL DEFAULT 'RECEIVED', -- RECEIVED | SENT | DELIVERED | READ | FAILED
  error_detail TEXT NOT NULL DEFAULT '',
  linked_quote_id TEXT NULL,
  linked_order_id TEXT NULL,
  sent_by_admin_email TEXT NOT NULL DEFAULT '',
  is_read_by_team BOOLEAN NOT NULL DEFAULT false,
  is_approval_intent BOOLEAN NOT NULL DEFAULT false,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  message_timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivered_at TIMESTAMPTZ NULL,
  read_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.whatsapp_messages FROM anon, authenticated;
GRANT ALL ON public.whatsapp_messages TO service_role;

DROP POLICY IF EXISTS "whatsapp_messages_service_role_only" ON public.whatsapp_messages;
CREATE POLICY "whatsapp_messages_service_role_only"
  ON public.whatsapp_messages
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_phone_ts
  ON public.whatsapp_messages (phone_digits, message_timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_ts_desc
  ON public.whatsapp_messages (message_timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_unread
  ON public.whatsapp_messages (is_read_by_team, message_timestamp DESC)
  WHERE direction = 'INBOUND' AND is_read_by_team = false;

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_quote
  ON public.whatsapp_messages (linked_quote_id)
  WHERE linked_quote_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_order
  ON public.whatsapp_messages (linked_order_id)
  WHERE linked_order_id IS NOT NULL;
