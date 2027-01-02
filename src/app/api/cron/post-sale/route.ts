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
import { findEligiblePostTripNpsOrders } from "@/lib/postSaleAdjustments";
import {
  sendPostSaleCheckinReminderWhatsApp,
  sendPostSalePostTripNpsWhatsApp,
} from "@/lib/postSaleWhatsApp";
import { syncMileRatesFromBalcao } from "@/lib/balcaoMilhasSync";

/**
 * GET /api/cron/post-sale
 * Rotina diária de Pós-Venda Automático via Meta WhatsApp Cloud API Oficial:
 * 1) Dispara lembretes de check-in (<= 48h antes do voo) ainda não enviados.
 * 2) Dispara mensagem de Pós-Viagem (+2 a +14 dias após a volta) com pedido de nota NPS + Cupom de Indicação.
 *
 * Autorização:
 * - Vercel Cron (`Authorization: Bearer $CRON_SECRET` ou header `x-vercel-cron: 1`)
 * - Ou sessão Admin autenticada (CRM / Gerenciamento / Operação) para disparo manual.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization") || "";
  const isVercelCronHeader = request.headers.get("x-vercel-cron") === "1";

  const authorizedByCron =
    (Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`) ||
    (!cronSecret && isVercelCronHeader);

  if (!authorizedByCron) {
    const { errorResponse } = requireAnyAdminModule(request, [
      "crm",
      "gerenciamento",
      "operacao",
    ]);
    if (errorResponse) return errorResponse;
  }

  try {
    const balcaoSync = await syncMileRatesFromBalcao({
      apply: true,
      triggerSource: "CRON_POST_SALE",
    }).catch(() => null);

    const db = await fetchDatabaseFromSupabase();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const siteBase = (
      process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
    ).replace(/\/+$/, "");

    // 1. Lembretes automáticos de Check-in (<= 48h)
    const checkinCandidates = findUpcomingCheckinCandidates(
      db.orders,
      nowMs,
      48
    ).filter((c) => !c.alreadySentAt);

    let checkinsSent = 0;
    for (const c of checkinCandidates) {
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
        checkinsSent += 1;
        const order = db.orders.find((o) => o.id === c.orderId);
        const audit: CrmAuditLogEntry[] = Array.isArray(order?.crmAuditLog)
          ? [...order!.crmAuditLog]
          : [];
        audit.unshift({
          at: nowIso,
          actorEmail: "cron@singviagens.com.br",
          actorName: "Pós-Venda Automático (Meta)",
          action: "AUTO_CHECKIN_SENT",
          summary: `Lembrete automático de check-in (${c.legLabel}) enviado via WhatsApp Oficial.`,
        });
        await updateOrderCrmInSupabase(c.orderId, {
          ...(c.leg === "OUTBOUND"
            ? { checkinReminderSentAt: nowIso }
            : { returnCheckinReminderSentAt: nowIso }),
          crmAuditLog: audit.slice(0, 40),
        });
      }
    }

    // 2. Pós-Viagem (+2 dias após retorno) — NPS + Cupom de Indicação
    const npsEligible = findEligiblePostTripNpsOrders(db.orders, nowMs);
    let npsSent = 0;
    for (const ord of npsEligible) {
      const waRes = await sendPostSalePostTripNpsWhatsApp({
        orderId: ord.id,
        pnr: ord.pnr,
        customerName: ord.customerName || "Viajante",
        customerPhone: ord.customerPhone || "",
        destinationCity: ord.destinationCity || ord.destination,
      });

      if (waRes.sent) {
        npsSent += 1;
        const audit: CrmAuditLogEntry[] = Array.isArray(ord.crmAuditLog)
          ? [...ord.crmAuditLog]
          : [];
        audit.unshift({
          at: nowIso,
          actorEmail: "cron@singviagens.com.br",
          actorName: "Pós-Venda Automático (Meta)",
          action: "AUTO_POST_TRIP_NPS_SENT",
          summary: `Pesquisa pós-viagem + cupom de indicação enviados automaticamente via WhatsApp (${waRes.provider}).`,
        });
        await updateOrderCrmInSupabase(ord.id, {
          postTripNpsSentAt: nowIso,
          crmAuditLog: audit.slice(0, 40),
        });
      }
    }

    return NextResponse.json({
      ok: true,
      executedAt: nowIso,
      checkins: {
        eligible: checkinCandidates.length,
        sent: checkinsSent,
      },
      postTripNps: {
        eligible: npsEligible.length,
        sent: npsSent,
      },
      balcaoMilesSync: balcaoSync
        ? {
            ok: balcaoSync.ok,
            changedCount: balcaoSync.changedCount,
            referenceDate: balcaoSync.referenceDate,
            syncedAt: balcaoSync.syncedAt,
          }
        : null,
    });
  } catch (err) {
    console.error("[Cron Post-Sale] Erro:", err);
    return NextResponse.json(
      { ok: false, error: "Erro na rotina automática de pós-venda." },
      { status: 500 }
    );
  }
}
