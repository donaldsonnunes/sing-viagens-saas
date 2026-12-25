import crypto from "crypto";
import { NextResponse } from "next/server";
import { buildSupabaseServerHeaders, SUPABASE_URL } from "@/lib/db";
import { calculateLeadScore } from "@/lib/leadIntelligence";
import {
  detectQuoteApprovalIntent,
  parseMetaWebhookPayload,
  verifyMetaWebhookSignature,
} from "@/lib/whatsappCloudApi";
import {
  recordWhatsAppMessageInSupabase,
  resolveCustomerContextByPhone,
  updateWhatsAppDeliveryStatusInSupabase,
} from "@/lib/whatsappInboxDb";

/**
 * Webhook oficial da Meta WhatsApp Cloud API + Modo Coexistência (App Celular + API):
 * - GET: verificação inicial (hub.mode=subscribe & hub.verify_token)
 * - POST:
 *   1. Recebimento de mensagens de clientes (`messages`) + criação automática de Lead + detecção de aprovação ("QUERO EMITIR")
 *   2. Sincronização de mensagens enviadas pelo celular WhatsApp Business (`smb_message_echoes` / `history`)
 *   3. Atualização de recibos de entrega e leitura (`statuses`: sent -> delivered -> read -> failed)
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token") || "";
  const challenge = searchParams.get("hub.challenge") || "";
  const expected = process.env.WHATSAPP_CLOUD_VERIFY_TOKEN?.trim() || "";

  if (mode === "subscribe" && expected && token) {
    const a = Buffer.from(token, "utf-8");
    const b = Buffer.from(expected, "utf-8");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return new NextResponse(challenge, {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
  }

  return NextResponse.json(
    { error: "Verificação do webhook Meta inválida." },
    { status: 403 }
  );
}

async function syncInboundMessageWithLeadAndQuote(params: {
  phoneDigits: string;
  contactName: string;
  bodyText: string;
  linkedQuoteId: string | null;
  isApprovalIntent: boolean;
  timestampIso: string;
}) {
  const headers = buildSupabaseServerHeaders();
  const visitorId = `wa_${params.phoneDigits}`;

  // 1) Atualiza ou cria Lead identificado no CRM (visitor_profiles + lead_events)
  try {
    const existingRes = await fetch(
      `${SUPABASE_URL}/rest/v1/visitor_profiles?visitor_id=eq.${encodeURIComponent(
        visitorId
      )}&select=*&limit=1`,
      { headers, cache: "no-store" }
    );
    const rows = existingRes.ok ? await existingRes.json() : [];
    const existing = Array.isArray(rows) && rows[0] ? rows[0] : null;

    const nextWaClicks = Number(existing?.total_whatsapp_clicks || 0) + 1;
    const score = calculateLeadScore({
      customerWhatsapp: params.phoneDigits,
      userEmail: existing?.user_email || "",
      totalPageviews: Number(existing?.total_pageviews || 0),
      totalSearches: Number(existing?.total_searches || 0),
      totalAlerts: Number(existing?.total_alerts || 0),
      totalWhatsappClicks: nextWaClicks,
      totalCheckoutStarts: Number(existing?.total_checkout_starts || 0),
      searchedBusinessClass: Boolean(existing?.searched_business_class),
      maxPassengersSearched: Number(existing?.max_passengers_searched || 1),
      lastEventInterest: existing?.last_event_interest || "",
    });

    await fetch(
      `${SUPABASE_URL}/rest/v1/visitor_profiles?on_conflict=visitor_id`,
      {
        method: "POST",
        headers: buildSupabaseServerHeaders({
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        }),
        body: JSON.stringify({
          visitor_id: visitorId,
          customer_name:
            params.contactName || existing?.customer_name || "Cliente WhatsApp",
          customer_whatsapp: params.phoneDigits,
          first_utm_source:
            existing?.first_utm_source || "whatsapp_oficial_meta",
          last_utm_source: "whatsapp_oficial_meta",
          device_type: existing?.device_type || "mobile",
          os_family: existing?.os_family || "WhatsApp",
          total_whatsapp_clicks: nextWaClicks,
          last_path: "/whatsapp-oficial",
          lead_score: score.score,
          lead_tier: score.tier,
          first_seen_at: existing?.first_seen_at || params.timestampIso,
          last_seen_at: params.timestampIso,
        }),
      }
    );
  } catch {
    // não bloqueia webhook
  }

  // 2) Se o cliente respondeu "QUERO EMITIR" / "QUERO RESERVAR" e possui cotação aberta, promove status para APROVADA!
  if (params.isApprovalIntent && params.linkedQuoteId) {
    try {
      const qRes = await fetch(
        `${SUPABASE_URL}/rest/v1/assisted_quotes?id=eq.${encodeURIComponent(
          params.linkedQuoteId
        )}&select=id,status,internal_notes&limit=1`,
        { headers, cache: "no-store" }
      );
      const qRows = qRes.ok ? await qRes.json() : [];
      const quote = Array.isArray(qRows) && qRows[0] ? qRows[0] : null;
      if (
        quote &&
        (quote.status === "COTADA" || quote.status === "ENVIADA_CLIENTE")
      ) {
        const stamp = new Date(params.timestampIso).toLocaleString("pt-BR");
        const nextNotes = [
          quote.internal_notes || "",
          `[WhatsApp Oficial ${stamp}] Cliente respondeu aprovando: "${params.bodyText.slice(
            0,
            140
          )}"`,
        ]
          .filter(Boolean)
          .join(" | ");

        await fetch(
          `${SUPABASE_URL}/rest/v1/assisted_quotes?id=eq.${encodeURIComponent(
            quote.id
          )}`,
          {
            method: "PATCH",
            headers: buildSupabaseServerHeaders({
              "Content-Type": "application/json",
              Prefer: "return=minimal",
            }),
            body: JSON.stringify({
              status: "APROVADA",
              internal_notes: nextNotes,
              updated_at: new Date().toISOString(),
            }),
          }
        );
      }
    } catch {
      // não bloqueia webhook
    }
  }
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const sigHeader = request.headers.get("x-hub-signature-256");

    if (!verifyMetaWebhookSignature(rawBody, sigHeader)) {
      return NextResponse.json(
        { ok: false, error: "Assinatura X-Hub-Signature-256 inválida." },
        { status: 401 }
      );
    }

    const body = rawBody ? JSON.parse(rawBody) : {};
    const parsed = parseMetaWebhookPayload(body);

    // 1. Grava mensagens recebidas dos clientes
    for (const msg of parsed.inboundMessages) {
      const ctx = await resolveCustomerContextByPhone(msg.fromPhoneDigits);
      const isApproval = detectQuoteApprovalIntent(msg.bodyText);
      const effectiveName = ctx.contactName || msg.contactName;

      await recordWhatsAppMessageInSupabase({
        metaMessageId: msg.metaMessageId,
        phoneDigits: msg.fromPhoneDigits,
        contactName: effectiveName,
        direction: "INBOUND",
        sourceChannel: "CUSTOMER_WHATSAPP",
        messageType: msg.messageType,
        bodyText: msg.bodyText,
        mediaId: msg.mediaId,
        mediaMimeType: msg.mediaMimeType,
        mediaCaption: msg.mediaCaption,
        deliveryStatus: "RECEIVED",
        linkedQuoteId: ctx.linkedQuoteId,
        linkedOrderId: ctx.linkedOrderId,
        isReadByTeam: false,
        isApprovalIntent: isApproval,
        rawPayload: msg.rawMessage,
        messageTimestamp: msg.timestampIso,
      });

      await syncInboundMessageWithLeadAndQuote({
        phoneDigits: msg.fromPhoneDigits,
        contactName: effectiveName,
        bodyText: msg.bodyText,
        linkedQuoteId: ctx.linkedQuoteId,
        isApprovalIntent: isApproval,
        timestampIso: msg.timestampIso,
      });
    }

    // 2. Modo Coexistência: grava espelhos das mensagens enviadas pelo App WhatsApp Business no celular!
    for (const echo of parsed.coexistenceEchoes) {
      const ctx = await resolveCustomerContextByPhone(echo.toPhoneDigits);
      await recordWhatsAppMessageInSupabase({
        metaMessageId: echo.metaMessageId,
        phoneDigits: echo.toPhoneDigits,
        contactName: ctx.contactName,
        direction: "OUTBOUND",
        sourceChannel: "MOBILE_APP_COEXISTENCE",
        messageType: echo.messageType,
        bodyText: echo.bodyText,
        mediaId: echo.mediaId,
        mediaMimeType: echo.mediaMimeType,
        mediaCaption: echo.mediaCaption,
        deliveryStatus: "SENT",
        linkedQuoteId: ctx.linkedQuoteId,
        linkedOrderId: ctx.linkedOrderId,
        isReadByTeam: true,
        rawPayload: echo.rawEcho,
        messageTimestamp: echo.timestampIso,
      });
    }

    // 3. Atualiza status de entrega e leitura (SENT -> DELIVERED -> READ / FAILED)
    for (const st of parsed.statusUpdates) {
      await updateWhatsAppDeliveryStatusInSupabase({
        metaMessageId: st.metaMessageId,
        status: st.status,
        timestampIso: st.timestampIso,
        errorDetail: st.errorDetail,
      });
    }

    return NextResponse.json({
      ok: true,
      processedInbound: parsed.inboundMessages.length,
      processedEchoes: parsed.coexistenceEchoes.length,
      processedStatuses: parsed.statusUpdates.length,
    });
  } catch (err) {
    console.error("[Webhook WhatsApp Meta] Erro no processamento:", err);
    return NextResponse.json({ ok: true });
  }
}
