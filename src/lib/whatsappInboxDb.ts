import crypto from "crypto";
import { buildSupabaseServerHeaders, SUPABASE_URL } from "@/lib/db";
import {
  normalizeBrazilianPhoneForMeta,
  normalizeBrPhoneCanonicalKey,
} from "@/lib/whatsappCloudApi";

export type WhatsAppMessageDirection = "INBOUND" | "OUTBOUND";
export type WhatsAppMessageSourceChannel =
  | "CUSTOMER_WHATSAPP"
  | "ADMIN_PANEL"
  | "MOBILE_APP_COEXISTENCE"
  | "AUTOMATION_TEMPLATE";

export type WhatsAppDeliveryStatus =
  | "RECEIVED"
  | "SENT"
  | "DELIVERED"
  | "READ"
  | "FAILED";

export interface WhatsAppMessageRecord {
  id: string;
  metaMessageId: string | null;
  phoneDigits: string;
  contactName: string;
  direction: WhatsAppMessageDirection;
  sourceChannel: WhatsAppMessageSourceChannel;
  messageType: string;
  bodyText: string;
  mediaId: string;
  mediaMimeType: string;
  mediaCaption: string;
  templateName: string;
  deliveryStatus: WhatsAppDeliveryStatus;
  errorDetail: string;
  linkedQuoteId: string | null;
  linkedOrderId: string | null;
  sentByAdminEmail: string;
  isReadByTeam: boolean;
  isApprovalIntent: boolean;
  messageTimestamp: string;
  deliveredAt: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface WhatsAppConversationThread {
  canonicalPhoneKey: string;
  phoneDigits: string;
  contactName: string;
  linkedQuoteId: string | null;
  linkedOrderId: string | null;
  lastMessageText: string;
  lastMessageAt: string;
  lastDirection: WhatsAppMessageDirection;
  lastSourceChannel: WhatsAppMessageSourceChannel;
  lastDeliveryStatus: WhatsAppDeliveryStatus;
  unreadCount: number;
  hasApprovalIntent: boolean;
  hasOpen24hWindow: boolean;
  window24hExpiresAt: string | null;
  totalMessages: number;
  messages: WhatsAppMessageRecord[];
}

function mapRowToWhatsAppMessage(r: any): WhatsAppMessageRecord {
  return {
    id: String(r.id || ""),
    metaMessageId: r.meta_message_id || null,
    phoneDigits: String(r.phone_digits || ""),
    contactName: String(r.contact_name || ""),
    direction: r.direction === "OUTBOUND" ? "OUTBOUND" : "INBOUND",
    sourceChannel: (r.source_channel ||
      "CUSTOMER_WHATSAPP") as WhatsAppMessageSourceChannel,
    messageType: String(r.message_type || "TEXT"),
    bodyText: String(r.body_text || ""),
    mediaId: String(r.media_id || ""),
    mediaMimeType: String(r.media_mime_type || ""),
    mediaCaption: String(r.media_caption || ""),
    templateName: String(r.template_name || ""),
    deliveryStatus: (r.delivery_status ||
      "RECEIVED") as WhatsAppDeliveryStatus,
    errorDetail: String(r.error_detail || ""),
    linkedQuoteId: r.linked_quote_id || null,
    linkedOrderId: r.linked_order_id || null,
    sentByAdminEmail: String(r.sent_by_admin_email || ""),
    isReadByTeam: Boolean(r.is_read_by_team),
    isApprovalIntent: Boolean(r.is_approval_intent),
    messageTimestamp: r.message_timestamp || r.created_at,
    deliveredAt: r.delivered_at || null,
    readAt: r.read_at || null,
    createdAt: r.created_at,
  };
}

/**
 * Localiza cliente, cotação assistida (`COT-*`) e demanda (`DEM-*`) correspondentes ao telefone
 * (casando com e sem o 9º dígito brasileiro).
 */
export async function resolveCustomerContextByPhone(rawPhone: string): Promise<{
  contactName: string;
  linkedQuoteId: string | null;
  linkedOrderId: string | null;
}> {
  const canonical = normalizeBrPhoneCanonicalKey(rawPhone);
  if (!canonical) {
    return { contactName: "", linkedQuoteId: null, linkedOrderId: null };
  }

  const headers = buildSupabaseServerHeaders();
  try {
    const [quotesRes, ordersRes, profilesRes] = await Promise.all([
      fetch(
        `${SUPABASE_URL}/rest/v1/assisted_quotes?select=id,customer_name,customer_phone,status,converted_order_id,created_at&order=created_at.desc&limit=200`,
        { headers, cache: "no-store" }
      ),
      fetch(
        `${SUPABASE_URL}/rest/v1/orders?select=id,customer_name,customer_phone,created_at&order=created_at.desc&limit=200`,
        { headers, cache: "no-store" }
      ),
      fetch(
        `${SUPABASE_URL}/rest/v1/visitor_profiles?customer_whatsapp=neq.&select=customer_name,customer_whatsapp&limit=200`,
        { headers, cache: "no-store" }
      ),
    ]);

    const quotes: any[] = quotesRes.ok ? await quotesRes.json() : [];
    const orders: any[] = ordersRes.ok ? await ordersRes.json() : [];
    const profiles: any[] = profilesRes.ok ? await profilesRes.json() : [];

    const matchedQuote = (Array.isArray(quotes) ? quotes : []).find(
      (q) => normalizeBrPhoneCanonicalKey(q?.customer_phone) === canonical
    );
    const matchedOrder = (Array.isArray(orders) ? orders : []).find(
      (o) => normalizeBrPhoneCanonicalKey(o?.customer_phone) === canonical
    );
    const matchedProfile = (Array.isArray(profiles) ? profiles : []).find(
      (p) => normalizeBrPhoneCanonicalKey(p?.customer_whatsapp) === canonical
    );

    const contactName =
      String(
        matchedOrder?.customer_name ||
          matchedQuote?.customer_name ||
          matchedProfile?.customer_name ||
          ""
      ).trim();

    return {
      contactName,
      linkedQuoteId: matchedQuote?.id || null,
      linkedOrderId:
        matchedOrder?.id || matchedQuote?.converted_order_id || null,
    };
  } catch {
    return { contactName: "", linkedQuoteId: null, linkedOrderId: null };
  }
}

export async function recordWhatsAppMessageInSupabase(input: {
  metaMessageId?: string | null;
  phoneDigits: string;
  contactName?: string;
  direction: WhatsAppMessageDirection;
  sourceChannel: WhatsAppMessageSourceChannel;
  messageType?: string;
  bodyText: string;
  mediaId?: string;
  mediaMimeType?: string;
  mediaCaption?: string;
  templateName?: string;
  deliveryStatus?: WhatsAppDeliveryStatus;
  errorDetail?: string;
  linkedQuoteId?: string | null;
  linkedOrderId?: string | null;
  sentByAdminEmail?: string;
  isReadByTeam?: boolean;
  isApprovalIntent?: boolean;
  rawPayload?: Record<string, any>;
  messageTimestamp?: string;
}): Promise<WhatsAppMessageRecord | null> {
  const cleanPhone = normalizeBrazilianPhoneForMeta(input.phoneDigits);
  if (!cleanPhone) return null;

  const nowIso = new Date().toISOString();
  const id = `wam-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const metaId = input.metaMessageId ? String(input.metaMessageId).trim() : null;

  const payload = {
    id,
    meta_message_id: metaId,
    phone_digits: cleanPhone,
    contact_name: String(input.contactName || "").trim(),
    direction: input.direction,
    source_channel: input.sourceChannel,
    message_type: String(input.messageType || "TEXT").toUpperCase(),
    body_text: String(input.bodyText || ""),
    media_id: String(input.mediaId || ""),
    media_mime_type: String(input.mediaMimeType || ""),
    media_caption: String(input.mediaCaption || ""),
    template_name: String(input.templateName || ""),
    delivery_status:
      input.deliveryStatus ||
      (input.direction === "INBOUND" ? "RECEIVED" : "SENT"),
    error_detail: String(input.errorDetail || ""),
    linked_quote_id: input.linkedQuoteId || null,
    linked_order_id: input.linkedOrderId || null,
    sent_by_admin_email: String(input.sentByAdminEmail || "").toLowerCase(),
    is_read_by_team:
      input.isReadByTeam !== undefined
        ? Boolean(input.isReadByTeam)
        : input.direction === "OUTBOUND",
    is_approval_intent: Boolean(input.isApprovalIntent),
    raw_payload: input.rawPayload || {},
    message_timestamp: input.messageTimestamp || nowIso,
    updated_at: nowIso,
  };

  const url = metaId
    ? `${SUPABASE_URL}/rest/v1/whatsapp_messages?on_conflict=meta_message_id`
    : `${SUPABASE_URL}/rest/v1/whatsapp_messages`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: buildSupabaseServerHeaders({
        "Content-Type": "application/json",
        Prefer: metaId
          ? "resolution=merge-duplicates,return=representation"
          : "return=representation",
      }),
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const rows = await res.json().catch(() => []);
    return Array.isArray(rows) && rows[0]
      ? mapRowToWhatsAppMessage(rows[0])
      : null;
  } catch (err) {
    console.error("[WhatsAppInboxDb] Erro ao gravar mensagem:", err);
    return null;
  }
}

const STATUS_RANK: Record<WhatsAppDeliveryStatus, number> = {
  RECEIVED: 1,
  SENT: 2,
  DELIVERED: 3,
  READ: 4,
  FAILED: 5,
};

export async function updateWhatsAppDeliveryStatusInSupabase(params: {
  metaMessageId: string;
  status: WhatsAppDeliveryStatus;
  timestampIso: string;
  errorDetail?: string;
}): Promise<void> {
  const metaId = String(params.metaMessageId || "").trim();
  if (!metaId) return;
  const headers = buildSupabaseServerHeaders();

  try {
    const existingRes = await fetch(
      `${SUPABASE_URL}/rest/v1/whatsapp_messages?meta_message_id=eq.${encodeURIComponent(
        metaId
      )}&select=id,delivery_status,delivered_at,read_at&limit=1`,
      { headers, cache: "no-store" }
    );
    const rows = existingRes.ok ? await existingRes.json() : [];
    const existing = Array.isArray(rows) && rows[0] ? rows[0] : null;
    if (!existing) return;

    const currentStatus = (existing.delivery_status ||
      "SENT") as WhatsAppDeliveryStatus;
    // Evita regredir READ -> DELIVERED quando webhooks chegam fora de ordem
    if (
      params.status !== "FAILED" &&
      STATUS_RANK[currentStatus] > STATUS_RANK[params.status]
    ) {
      return;
    }

    const patch: Record<string, any> = {
      delivery_status: params.status,
      updated_at: new Date().toISOString(),
    };
    if (params.status === "DELIVERED" && !existing.delivered_at) {
      patch.delivered_at = params.timestampIso;
    }
    if (params.status === "READ") {
      patch.read_at = params.timestampIso;
      if (!existing.delivered_at) {
        patch.delivered_at = params.timestampIso;
      }
    }
    if (params.errorDetail) {
      patch.error_detail = params.errorDetail;
    }

    await fetch(
      `${SUPABASE_URL}/rest/v1/whatsapp_messages?id=eq.${encodeURIComponent(
        existing.id
      )}`,
      {
        method: "PATCH",
        headers: buildSupabaseServerHeaders({
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        }),
        body: JSON.stringify(patch),
      }
    );
  } catch (err) {
    console.error("[WhatsAppInboxDb] Erro ao atualizar status:", err);
  }
}

export async function hasOpen24hCustomerWindow(
  rawPhone: string
): Promise<{ isOpen: boolean; expiresAt: string | null }> {
  const canonical = normalizeBrPhoneCanonicalKey(rawPhone);
  if (!canonical) return { isOpen: false, expiresAt: null };

  const headers = buildSupabaseServerHeaders();
  const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/whatsapp_messages?direction=eq.INBOUND&message_timestamp=gte.${encodeURIComponent(
        sinceIso
      )}&select=phone_digits,message_timestamp&order=message_timestamp.desc&limit=100`,
      { headers, cache: "no-store" }
    );
    if (!res.ok) return { isOpen: false, expiresAt: null };
    const rows: any[] = await res.json();
    const match = (Array.isArray(rows) ? rows : []).find(
      (r) => normalizeBrPhoneCanonicalKey(r?.phone_digits) === canonical
    );
    if (!match) return { isOpen: false, expiresAt: null };
    const inMs = new Date(match.message_timestamp).getTime();
    const expMs = inMs + 24 * 60 * 60 * 1000;
    return {
      isOpen: expMs > Date.now(),
      expiresAt: new Date(expMs).toISOString(),
    };
  } catch {
    return { isOpen: false, expiresAt: null };
  }
}

export async function listWhatsAppConversationThreads(
  limitMessages = 500
): Promise<{
  threads: WhatsAppConversationThread[];
  totalUnreadMessages: number;
}> {
  const headers = buildSupabaseServerHeaders();
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/whatsapp_messages?select=*&order=message_timestamp.desc&limit=${Math.max(
        50,
        Math.min(1000, limitMessages)
      )}`,
      { headers, cache: "no-store" }
    );
    if (!res.ok) return { threads: [], totalUnreadMessages: 0 };
    const rawRows: any[] = await res.json();
    const messages = (Array.isArray(rawRows) ? rawRows : []).map(
      mapRowToWhatsAppMessage
    );

    const grouped = new Map<string, WhatsAppMessageRecord[]>();
    for (const m of messages) {
      const key = normalizeBrPhoneCanonicalKey(m.phoneDigits) || m.phoneDigits;
      if (!key) continue;
      const arr = grouped.get(key) || [];
      arr.push(m);
      grouped.set(key, arr);
    }

    let totalUnreadMessages = 0;
    const nowMs = Date.now();
    const threads: WhatsAppConversationThread[] = [];

    for (const [key, descMsgs] of grouped.entries()) {
      // Ordena cronologicamente (antigas -> recentes) para renderizar o chat
      const ascMsgs = [...descMsgs].sort(
        (a, b) =>
          new Date(a.messageTimestamp).getTime() -
          new Date(b.messageTimestamp).getTime()
      );
      const latest = ascMsgs[ascMsgs.length - 1];
      const latestNamed = [...ascMsgs]
        .reverse()
        .find((x) => Boolean(x.contactName));
      const latestQuote = [...ascMsgs]
        .reverse()
        .find((x) => Boolean(x.linkedQuoteId));
      const latestOrder = [...ascMsgs]
        .reverse()
        .find((x) => Boolean(x.linkedOrderId));
      const latestInbound = [...ascMsgs]
        .reverse()
        .find((x) => x.direction === "INBOUND");

      const unread = ascMsgs.filter(
        (x) => x.direction === "INBOUND" && !x.isReadByTeam
      ).length;
      totalUnreadMessages += unread;

      const lastInboundMs = latestInbound
        ? new Date(latestInbound.messageTimestamp).getTime()
        : 0;
      const windowExpiresMs = lastInboundMs
        ? lastInboundMs + 24 * 60 * 60 * 1000
        : 0;
      const hasOpen24h = windowExpiresMs > nowMs;

      // Prefere formato de 13 dígitos se presente na thread
      const bestPhone =
        descMsgs.find((x) => x.phoneDigits.length === 13)?.phoneDigits ||
        latest.phoneDigits;

      threads.push({
        canonicalPhoneKey: key,
        phoneDigits: bestPhone,
        contactName: latestNamed?.contactName || "",
        linkedQuoteId: latestQuote?.linkedQuoteId || null,
        linkedOrderId: latestOrder?.linkedOrderId || null,
        lastMessageText: latest.bodyText,
        lastMessageAt: latest.messageTimestamp,
        lastDirection: latest.direction,
        lastSourceChannel: latest.sourceChannel,
        lastDeliveryStatus: latest.deliveryStatus,
        unreadCount: unread,
        hasApprovalIntent: ascMsgs.some((x) => x.isApprovalIntent),
        hasOpen24hWindow: hasOpen24h,
        window24hExpiresAt:
          hasOpen24h && windowExpiresMs
            ? new Date(windowExpiresMs).toISOString()
            : null,
        totalMessages: ascMsgs.length,
        messages: ascMsgs,
      });
    }

    threads.sort(
      (a, b) =>
        new Date(b.lastMessageAt).getTime() -
        new Date(a.lastMessageAt).getTime()
    );

    return { threads, totalUnreadMessages };
  } catch (err) {
    console.error("[WhatsAppInboxDb] Erro ao listar conversas:", err);
    return { threads: [], totalUnreadMessages: 0 };
  }
}

export async function markThreadReadByTeamInSupabase(
  rawPhone: string
): Promise<string[]> {
  const canonical = normalizeBrPhoneCanonicalKey(rawPhone);
  if (!canonical) return [];
  const headers = buildSupabaseServerHeaders();

  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/whatsapp_messages?direction=eq.INBOUND&is_read_by_team=eq.false&select=id,meta_message_id,phone_digits&limit=100`,
      { headers, cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows: any[] = await res.json();
    const matching = (Array.isArray(rows) ? rows : []).filter(
      (r) => normalizeBrPhoneCanonicalKey(r?.phone_digits) === canonical
    );
    if (matching.length === 0) return [];

    await Promise.all(
      matching.map((m) =>
        fetch(
          `${SUPABASE_URL}/rest/v1/whatsapp_messages?id=eq.${encodeURIComponent(
            m.id
          )}`,
          {
            method: "PATCH",
            headers: buildSupabaseServerHeaders({
              "Content-Type": "application/json",
              Prefer: "return=minimal",
            }),
            body: JSON.stringify({
              is_read_by_team: true,
              updated_at: new Date().toISOString(),
            }),
          }
        )
      )
    );

    return matching
      .map((m) => String(m.meta_message_id || "").trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}
