import { NextResponse } from "next/server";
import {
  fetchDatabaseFromSupabase,
  updateOrderCrmInSupabase,
  type CrmAuditLogEntry,
} from "@/lib/db";
import {
  extractRecebeAquiWebhookEvent,
  verifyRecebeAquiWebhookToken,
} from "@/lib/recebeAquiGateway";
import { notifyTeamPaymentConfirmed } from "@/lib/alertNotifier";
import { sendPostSalePaymentConfirmedWhatsApp } from "@/lib/postSaleWhatsApp";
import { sendClientPaymentConfirmedEmail } from "@/lib/clientEmailNotifier";

/**
 * POST /api/payments/recebeaqui/webhook
 * Recebe notificações automáticas da RecebeAqui (PIX, Cartão, Boleto),
 * dá baixa automática no CRM (PAGAMENTO_REALIZADO) e dispara avisos ao cliente e equipe.
 */
export async function POST(request: Request) {
  try {
    const receivedToken =
      request.headers.get("x-webhook-token") ||
      request.headers.get("x-recebeaqui-token") ||
      request.headers.get("authorization");
    const expectedToken = process.env.RECEBEAQUI_WEBHOOK_TOKEN?.trim();

    if (!verifyRecebeAquiWebhookToken(receivedToken, expectedToken)) {
      return NextResponse.json({ error: "Token de webhook inválido." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ received: true, ignored: true });
    }

    const parsed = extractRecebeAquiWebhookEvent(body);
    if (!parsed.isPaid) {
      return NextResponse.json({
        received: true,
        ignored: true,
        status: parsed.status,
        event: parsed.event,
      });
    }

    const db = await fetchDatabaseFromSupabase();
    const existingOrder = db.orders.find(
      (o) =>
        (parsed.orderId && o.id === parsed.orderId) ||
        (parsed.paymentId &&
          (o.pixPaymentId === parsed.paymentId || o.cardPaymentId === parsed.paymentId)) ||
        (parsed.checkoutId &&
          (o.pixPaymentId === parsed.checkoutId || o.cardPaymentId === parsed.checkoutId))
    );

    if (!existingOrder) {
      return NextResponse.json({
        received: true,
        matched: false,
        orderId: parsed.orderId || null,
      });
    }

    const alreadyPaid = existingOrder.demandStatus === "PAGAMENTO_REALIZADO" ||
      existingOrder.demandStatus === "PEDIDO_FINALIZADO";

    if (!alreadyPaid) {
      const nowIso = new Date().toISOString();
      const paidAmount =
        parsed.amountBrl > 0
          ? parsed.amountBrl
          : Number(existingOrder.finalAmountBrl ?? existingOrder.singTotalPrice ?? 0);

      const auditEntry: CrmAuditLogEntry = {
        at: nowIso,
        actorEmail: "webhook@recebeaqui.com",
        actorName: "Webhook RecebeAqui",
        action: "PAYMENT_CONFIRMED",
        summary: `Pagamento ${parsed.billingType} confirmado automaticamente pela RecebeAqui (${parsed.paymentId || parsed.checkoutId}) — R$ ${paidAmount.toFixed(2)}`,
      };

      const isCard = parsed.billingType.includes("CARD") || parsed.billingType.includes("CRED");
      await updateOrderCrmInSupabase(existingOrder.id, {
        demandStatus: "PAGAMENTO_REALIZADO",
        status: "CONFIRMADO",
        ...(isCard
          ? {
              cardPaidAt: nowIso,
              cardProvider: "RECEBEAQUI",
              cardPaymentId: parsed.paymentId || parsed.checkoutId || existingOrder.cardPaymentId,
              cardInstallments: parsed.installments,
              cardTotalWithFeeBrl: paidAmount,
            }
          : {
              pixPaidAt: nowIso,
              pixProvider: "RECEBEAQUI",
              pixPaymentId: parsed.paymentId || parsed.checkoutId || existingOrder.pixPaymentId,
            }),
        crmAuditLog: [...(existingOrder.crmAuditLog || []), auditEntry],
      });

      // 1. Alerta interno no Telegram
      notifyTeamPaymentConfirmed({
        id: existingOrder.id,
        pnr: existingOrder.pnr,
        customerName: existingOrder.customerName || "Cliente Sing",
        originCity: existingOrder.originCity || existingOrder.origin,
        destinationCity: existingOrder.destinationCity || existingOrder.destination,
        amountBrl: paidAmount,
        provider: `RecebeAqui ${parsed.billingType}`,
      }).catch(() => {});

      // 2. E-mail automático ao cliente via Resend
      if (existingOrder.userEmail) {
        sendClientPaymentConfirmedEmail({
          orderId: existingOrder.id,
          customerName: existingOrder.customerName || "Cliente Sing",
          customerEmail: existingOrder.userEmail,
          origin: existingOrder.origin,
          originCity: existingOrder.originCity,
          destination: existingOrder.destination,
          destinationCity: existingOrder.destinationCity,
          departureDate: existingOrder.departureDate,
          returnDate: existingOrder.returnDate,
          airline: existingOrder.airline,
          flightCode: existingOrder.flightCode,
          baggageSummary: existingOrder.baggageSummary,
          amountBrl: paidAmount,
          trackingToken: existingOrder.trackingToken,
        }).catch(() => {});
      }

      // 3. Pós-venda WhatsApp automático (Meta Cloud API)
      if (!existingOrder.paymentConfirmedWaSentAt && existingOrder.customerPhone) {
        const waRes = await sendPostSalePaymentConfirmedWhatsApp({
          orderId: existingOrder.id,
          pnr: existingOrder.pnr,
          customerName: existingOrder.customerName || "Cliente Sing",
          customerPhone: existingOrder.customerPhone,
          origin: existingOrder.origin,
          destination: existingOrder.destination,
          originCity: existingOrder.originCity,
          destinationCity: existingOrder.destinationCity,
          baggageSummary: existingOrder.baggageSummary,
          amountBrl: paidAmount,
          trackingToken: existingOrder.trackingToken,
        }).catch(() => null);

        if (waRes?.sent) {
          await updateOrderCrmInSupabase(existingOrder.id, {
            paymentConfirmedWaSentAt: new Date().toISOString(),
          });
        }
      }
    }

    return NextResponse.json({
      received: true,
      matched: true,
      orderId: existingOrder.id,
      status: "PAGAMENTO_REALIZADO",
    });
  } catch (err) {
    console.error("[RecebeAqui Webhook] Erro:", err);
    return NextResponse.json({ error: "Erro interno no webhook RecebeAqui." }, { status: 500 });
  }
}
