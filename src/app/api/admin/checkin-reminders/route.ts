import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import {
  fetchDatabaseFromSupabase,
  updateOrderCrmInSupabase,
  type CrmAuditLogEntry,
} from "@/lib/db";
import {
  buildCheckinReminderWhatsAppMessage,
  findUpcomingCheckinCandidates,
  getAirlineCheckinUrl,
} from "@/lib/checkinReminders";
import { sendPostSaleCheckinReminderWhatsApp } from "@/lib/postSaleWhatsApp";

async function dispatchWhatsAppWebhookIfConfigured(payload: {
  type: string;
  phone: string;
  message: string;
  orderId: string;
  pnr: string;
}): Promise<boolean> {
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  const webhookToken = process.env.WHATSAPP_WEBHOOK_TOKEN?.trim();
  if (!webhookUrl || !payload.phone) return false;
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (webhookToken) headers.Authorization = `Bearer ${webhookToken}`;
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * GET /api/admin/checkin-reminders
 * - Modo Admin (sessão CRM/Gerenciamento/Operação): lista fila de voos nas próximas 72h (destaque 48h/24h).
 * - Modo Cron (?cron=1 com Bearer $CRON_SECRET): dispara automaticamente lembretes pendentes <= 48h.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const isCron = searchParams.get("cron") === "1";

  if (isCron) {
    const cronSecret = process.env.CRON_SECRET?.trim();
    const authHeader = request.headers.get("authorization") || "";
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized cron." }, { status: 401 });
    }

    const db = await fetchDatabaseFromSupabase();
    const candidates = findUpcomingCheckinCandidates(db.orders, Date.now(), 48).filter(
      (c) => !c.alreadySentAt
    );
    const siteBase = (
      process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
    ).replace(/\/+$/, "");

    let dispatchedCount = 0;
    for (const c of candidates) {
      let sentAny = false;
      for (const pax of c.passengers) {
        if (!pax.phone) continue;
        const msg = buildCheckinReminderWhatsAppMessage({
          passengerName: pax.fullName,
          passengerPhone: pax.phone,
          pnr: c.pnr,
          legLabel: c.legLabel,
          airline: c.airline,
          flightCode: c.flightCode,
          originCity: c.originCity,
          destinationCity: c.destinationCity,
          flightDate: c.flightDate,
          departureTime: c.departureTime,
          arrivalTime: c.arrivalTime,
          baggageSummary: c.baggageSummary,
          stopsLabel: c.stopsLabel,
          hoursUntilFlight: c.hoursUntilFlight,
          trackingUrl: c.trackingToken
            ? `${siteBase}/acompanhar/${c.trackingToken}`
            : undefined,
        });
        const waRes = await sendPostSaleCheckinReminderWhatsApp({
          orderId: c.orderId,
          pnr: c.pnr,
          passengerName: pax.fullName,
          passengerPhone: pax.phone,
          route: `${c.originCity} → ${c.destinationCity}`,
          dateTimeLabel: `${c.flightDate} ${c.departureTime || ""}`.trim(),
          checkinUrl:
            getAirlineCheckinUrl(c.airline) ||
            `${siteBase}/acompanhar/${c.trackingToken || ""}`,
          formattedMessage: msg.formattedMessage,
        });
        if (waRes.sent) sentAny = true;
      }

      if (sentAny) {
        dispatchedCount += 1;
        const nowIso = new Date().toISOString();
        const order = db.orders.find((o) => o.id === c.orderId);
        const audit: CrmAuditLogEntry[] = Array.isArray(order?.crmAuditLog)
          ? [...order!.crmAuditLog]
          : [];
        audit.unshift({
          at: nowIso,
          actorEmail: "cron@singviagens.com.br",
          actorName: "Rotina Automática Check-in",
          action: "CHECKIN_REMINDER_SENT",
          summary: `Lembrete automático de check-in (${c.legLabel}) enviado via WhatsApp.`,
        });
        await updateOrderCrmInSupabase(c.orderId, {
          ...(c.leg === "OUTBOUND"
            ? { checkinReminderSentAt: nowIso }
            : { returnCheckinReminderSentAt: nowIso }),
          crmAuditLog: audit.slice(0, 40),
        });
      }
    }

    return NextResponse.json({
      ok: true,
      mode: "CRON",
      eligibleCount: candidates.length,
      dispatchedCount,
    });
  }

  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse || !session) return errorResponse!;

  const db = await fetchDatabaseFromSupabase();
  const maxHours = Math.min(
    168,
    Math.max(24, Number(searchParams.get("hours") || 72))
  );
  const candidates = findUpcomingCheckinCandidates(db.orders, Date.now(), maxHours);

  return NextResponse.json({
    ok: true,
    reminders: candidates,
    pendingCount: candidates.filter((c) => !c.alreadySentAt).length,
    urgentCount: candidates.filter(
      (c) => !c.alreadySentAt && c.urgency === "URGENT_24H"
    ).length,
  });
}

/**
 * POST /api/admin/checkin-reminders
 * Envia (ou abre wa.me 1-clique) o lembrete VIP de check-in para um passageiro e registra envio + auditoria.
 */
export async function POST(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
    const orderId = String(body?.orderId || "").trim();
    const leg: "OUTBOUND" | "RETURN" =
      body?.leg === "RETURN" ? "RETURN" : "OUTBOUND";
    const passengerIndex = Math.max(0, Number(body?.passengerIndex || 0));

    if (!orderId) {
      return NextResponse.json({ error: "orderId obrigatório." }, { status: 400 });
    }

    const db = await fetchDatabaseFromSupabase();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) {
      return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
    }

    const candidates = findUpcomingCheckinCandidates([order], Date.now(), 720);
    const matched =
      candidates.find((c) => c.leg === leg) ||
      candidates[0] || {
        orderId: order.id,
        pnr: order.pnr,
        leg,
        legLabel: leg === "RETURN" ? "Voo de Volta" : "Voo de Ida",
        flightDate: leg === "RETURN" ? order.returnDate || "" : order.departureDate,
        departureTime:
          leg === "RETURN"
            ? order.returnDepartureTime || ""
            : order.outboundDepartureTime || "",
        arrivalTime:
          leg === "RETURN"
            ? order.returnArrivalTime || ""
            : order.outboundArrivalTime || "",
        hoursUntilFlight: 24,
        originCity:
          leg === "RETURN"
            ? order.destinationCity || order.destination
            : order.originCity || order.origin,
        destinationCity:
          leg === "RETURN"
            ? order.originCity || order.origin
            : order.destinationCity || order.destination,
        airline:
          leg === "RETURN" ? order.returnAirline || order.airline : order.airline,
        flightCode:
          leg === "RETURN"
            ? order.returnFlightCode || order.flightCode
            : order.flightCode,
        baggageSummary: order.baggageSummary || "Mala de mão 10kg + item pessoal",
        stopsLabel:
          leg === "RETURN"
            ? order.returnStopsLabel || ""
            : order.outboundStopsLabel || "",
        trackingToken: order.trackingToken,
        passengers: (order.passengersDetails || []).map((p, idx) => ({
          fullName:
            p.fullName ||
            `${p.firstName || ""} ${p.lastName || ""}`.trim() ||
            order.customerName,
          phone: p.phone || order.customerPhone || "",
          typeLabel: p.typeLabel || `Passageiro ${idx + 1}`,
        })),
      };

    const pax = matched.passengers[passengerIndex] || {
      fullName: order.customerName,
      phone: order.customerPhone || "",
    };

    const siteBase = (
      process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
    ).replace(/\/+$/, "");

    const msg = buildCheckinReminderWhatsAppMessage({
      passengerName: pax.fullName,
      passengerPhone: pax.phone,
      pnr: matched.pnr,
      legLabel: matched.legLabel,
      airline: matched.airline,
      flightCode: matched.flightCode,
      originCity: matched.originCity,
      destinationCity: matched.destinationCity,
      flightDate: matched.flightDate,
      departureTime: matched.departureTime,
      arrivalTime: matched.arrivalTime,
      baggageSummary: matched.baggageSummary,
      stopsLabel: matched.stopsLabel,
      hoursUntilFlight: matched.hoursUntilFlight,
      trackingUrl: matched.trackingToken
        ? `${siteBase}/acompanhar/${matched.trackingToken}`
        : undefined,
    });

    const webhookSent = await dispatchWhatsAppWebhookIfConfigured({
      type: "CRM_CHECKIN_REMINDER",
      phone: msg.targetPhone,
      message: msg.formattedMessage,
      orderId: order.id,
      pnr: order.pnr,
    });

    const nowIso = new Date().toISOString();
    const audit: CrmAuditLogEntry[] = Array.isArray(order.crmAuditLog)
      ? [...order.crmAuditLog]
      : [];
    audit.unshift({
      at: nowIso,
      actorEmail: session.email,
      actorName: session.name,
      action: "CHECKIN_REMINDER_SENT",
      summary: `Lembrete de check-in (${matched.legLabel}) gerado/enviado para ${pax.fullName}.`,
    });

    await updateOrderCrmInSupabase(order.id, {
      ...(leg === "OUTBOUND"
        ? { checkinReminderSentAt: nowIso }
        : { returnCheckinReminderSentAt: nowIso }),
      lastUpdatedByEmail: session.email,
      crmAuditLog: audit.slice(0, 40),
    });

    return NextResponse.json({
      ok: true,
      sentAt: nowIso,
      whatsappDispatch: {
        whatsappSent: webhookSent,
        ...msg,
      },
    });
  } catch (err) {
    console.error("[CheckinReminders API] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao gerar lembrete de check-in." },
      { status: 500 }
    );
  }
}
