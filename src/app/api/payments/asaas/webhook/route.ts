import { NextResponse } from "next/server";
import { verifyAsaasWebhookToken } from "@/lib/asaasGateway";
import {
  fetchDatabaseFromSupabase,
  updateOrderCrmInSupabase,
  type CrmAuditLogEntry,
} from "@/lib/db";
import { notifyTeamPaymentConfirmed } from "@/lib/alertNotifier";
import { sendPostSalePaymentConfirmedWhatsApp } from "@/lib/postSaleWhatsApp";
import { sendClientPaymentConfirmedEmail } from "@/lib/clientEmailNotifier";

/**
 * POST /api/payments/asaas/webhook
 * Recebe eventos oficiais do Asaas (PAYMENT_RECEIVED / PAYMENT_CONFIRMED),
 * valida `asaas-access-token`, muda automaticamente a demanda no CRM para
 * PAGAMENTO_REALIZADO, grava no log de auditoria e alerta a equipe no Telegram/WhatsApp.
 */
export async function POST(request: Request) {
  try {
    const receivedToken = request.headers.get("asaas-access-token");
    const expectedToken = process.env.ASAAS_WEBHOOK_TOKEN?.trim();

    if (!verifyAsaasWebhookToken(receivedToken, expectedToken)) {
      return NextResponse.json(
        { received: false, error: "Header asaas-access-token inválido." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const event = String(body?.event || "").trim().toUpperCase();
    const payment = body?.payment || {};
    const orderId = String(payment?.externalReference || "").trim();
    const paymentId = String(payment?.id || "").trim();

    if (!event || !orderId) {
      return NextResponse.json({ received: true, skipped: true });
    }

    if (event === "PAYMENT_RECEIVED" || event === "PAYMENT_CONFIRMED") {
      const db = await fetchDatabaseFromSupabase();
      const existingOrder = db.orders.find((o) => o.id === orderId);
      if (!existingOrder) {
        return NextResponse.json({
          received: true,
          orderId,
          found: false,
        });
      }

      const alreadyPaid =
        existingOrder.demandStatus === "PAGAMENTO_REALIZADO" ||
        existingOrder.demandStatus === "PEDIDO_FINALIZADO";

      if (!alreadyPaid) {
        const nowIso = new Date().toISOString();
        const paidAmount = Number(
          payment?.value ??
            existingOrder.finalAmountBrl ??
            existingOrder.singTotalPrice ??
            0
        );
        const billingType = String(payment?.billingType || "PIX").toUpperCase();
        const isCard = billingType === "CREDIT_CARD";

        const currentAudit: CrmAuditLogEntry[] = Array.isArray(
          existingOrder.crmAuditLog
        )
          ? [...existingOrder.crmAuditLog]
          : [];

        currentAudit.unshift({
          at: nowIso,
          actorEmail: "webhook@asaas.com",
          actorName: isCard
            ? "Baixa Automática Cartão (Asaas)"
            : "Baixa Automática PIX (Asaas)",
          action: "PAGAMENTO_ASAAS_AUTOMATICO",
          summary: `Pagamento ${billingType} Asaas #${paymentId} recebido automaticamente (${paidAmount.toLocaleString(
            "pt-BR",
            { style: "currency", currency: "BRL" }
          )}) → Status alterado para Pagamento Realizado.`,
        });

        await updateOrderCrmInSupabase(orderId, {
          status: "CONFIRMADO",
          demandStatus: "PAGAMENTO_REALIZADO",
          ...(isCard
            ? {
                paymentMethod: "CREDIT_CARD",
                cardPaymentId: paymentId,
                cardPaidAt: nowIso,
                cardProvider: "ASAAS",
              }
            : {
                paymentMethod: "PIX",
                pixPaymentId: paymentId,
                pixPaidAt: nowIso,
                pixProvider: "ASAAS",
              }),
          lastUpdatedByEmail: "webhook@asaas.com",
          crmAuditLog: currentAudit.slice(0, 40),
        });

        notifyTeamPaymentConfirmed({
          id: orderId,
          pnr: existingOrder.pnr,
          customerName: existingOrder.customerName || "Cliente Sing",
          originCity: existingOrder.originCity || existingOrder.origin,
          destinationCity:
            existingOrder.destinationCity || existingOrder.destination,
          amountBrl: paidAmount,
          provider: `Asaas ${billingType}`,
        }).catch(() => {});

        // E-mail automático de pagamento confirmado para o cliente via Resend
        if (existingOrder.userEmail) {
          sendClientPaymentConfirmedEmail({
            orderId,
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

        // Pós-Venda Automático via Meta Cloud API: confirmação de pagamento ao cliente
        if (!existingOrder.paymentConfirmedWaSentAt && existingOrder.customerPhone) {
          const waRes = await sendPostSalePaymentConfirmedWhatsApp({
            orderId,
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
            await updateOrderCrmInSupabase(orderId, {
              paymentConfirmedWaSentAt: new Date().toISOString(),
            });
          }
        }
      }

      return NextResponse.json({
        received: true,
        event,
        orderId,
        paymentId,
        processed: true,
      });
    }

    return NextResponse.json({
      received: true,
      event,
      orderId,
      ignoredEvent: true,
    });
  } catch (err) {
    console.error("[Asaas Webhook] Erro:", err);
    return NextResponse.json({ received: false }, { status: 500 });
  }
}
