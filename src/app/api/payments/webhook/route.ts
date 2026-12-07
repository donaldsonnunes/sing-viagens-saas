import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  fetchDatabaseFromSupabase,
  updateOrderCrmInSupabase,
  updateOrderStatusInSupabase,
} from "@/lib/db";
import { notifyTeamPaymentConfirmed } from "@/lib/alertNotifier";

function verifyMercadoPagoSignature(
  request: Request,
  dataId: string
): boolean {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim();
  if (!secret) return true; // Modo compatibilidade enquanto o segredo não estiver configurado

  const xSignature = request.headers.get("x-signature") || "";
  const xRequestId = request.headers.get("x-request-id") || "";
  if (!xSignature) return false;

  const parts = Object.fromEntries(
    xSignature.split(",").map((kv) => {
      const [k, v] = kv.split("=");
      return [k?.trim(), v?.trim()];
    })
  );
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1) return false;

  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const computed = crypto
    .createHmac("sha256", secret)
    .update(manifest)
    .digest("hex");

  const a = Buffer.from(computed, "utf-8");
  const b = Buffer.from(v1, "utf-8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Webhook do Mercado Pago para baixa automática de PIX / Cartão no CRM de Demandas.
 * Valida assinatura HMAC `x-signature` (quando configurada), consulta a API oficial,
 * muda automaticamente a demanda para PAGAMENTO_REALIZADO + auditoria e alerta a equipe.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const token = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
    const paymentId = body?.data?.id || body?.id;

    if (!token || !paymentId) {
      return NextResponse.json({ received: true, skipped: true });
    }

    if (!verifyMercadoPagoSignature(request, String(paymentId))) {
      return NextResponse.json(
        { received: false, error: "Assinatura x-signature inválida." },
        { status: 401 }
      );
    }

    const res = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(
        String(paymentId)
      )}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      }
    );

    if (!res.ok) {
      return NextResponse.json({ received: true, verified: false });
    }

    const payment = await res.json();
    const orderId = String(payment?.external_reference || "").trim();

    if (orderId && payment?.status === "approved") {
      const nowIso = new Date().toISOString();
      const db = await fetchDatabaseFromSupabase();
      const existingOrder = db.orders.find((o) => o.id === orderId);
      const currentAudit = Array.isArray(existingOrder?.crmAuditLog)
        ? existingOrder!.crmAuditLog
        : [];

      const alreadyPaid =
        existingOrder?.demandStatus === "PAGAMENTO_REALIZADO" ||
        existingOrder?.demandStatus === "PEDIDO_FINALIZADO";

      if (!alreadyPaid) {
        const paidAmount = Number(
          payment?.transaction_amount ??
            existingOrder?.finalAmountBrl ??
            existingOrder?.singTotalPrice ??
            0
        );
        const isCardPayment =
          payment?.payment_type_id === "credit_card" ||
          payment?.payment_type_id === "debit_card" ||
          (payment?.payment_method_id &&
            String(payment.payment_method_id).toLowerCase() !== "pix");
        const paidInstallments = Math.max(
          1,
          Number(payment?.installments || existingOrder?.cardInstallments || 1)
        );

        const nextAudit = [
          ...currentAudit,
          {
            at: nowIso,
            actorEmail: "webhook@mercadopago.com",
            actorName: isCardPayment
              ? "Baixa Automática Cartão (Mercado Pago)"
              : "Baixa Automática PIX (Mercado Pago)",
            action: isCardPayment
              ? "PAGAMENTO_CARTAO_AUTOMATICO"
              : "PAGAMENTO_PIX_AUTOMATICO",
            summary: isCardPayment
              ? `Pagamento Cartão #${paymentId} (${paidInstallments}x • ${paidAmount.toLocaleString(
                  "pt-BR",
                  { style: "currency", currency: "BRL" }
                )}) aprovado automaticamente → Status alterado para Pagamento Realizado.`
              : `Pagamento PIX #${paymentId} confirmado automaticamente (${paidAmount.toLocaleString(
                  "pt-BR",
                  { style: "currency", currency: "BRL" }
                )}) → Status alterado para Pagamento Realizado.`,
          },
        ];

        await updateOrderCrmInSupabase(orderId, {
          status: "CONFIRMADO",
          demandStatus: "PAGAMENTO_REALIZADO",
          ...(isCardPayment
            ? {
                paymentMethod: "CREDIT_CARD",
                cardPaymentId: String(paymentId),
                cardPaidAt: nowIso,
                cardInstallments: paidInstallments,
                cardTotalWithFeeBrl: paidAmount,
                cardProvider: "MERCADOPAGO",
              }
            : {
                paymentMethod: "PIX",
                pixPaymentId: String(paymentId),
                pixPaidAt: nowIso,
                pixProvider: "MERCADOPAGO",
              }),
          lastUpdatedByEmail: "webhook@mercadopago.com",
          crmAuditLog: nextAudit,
        });

        notifyTeamPaymentConfirmed({
          id: orderId,
          pnr: existingOrder?.pnr,
          customerName: existingOrder?.customerName || "Cliente Sing",
          originCity: existingOrder?.originCity || existingOrder?.origin,
          destinationCity:
            existingOrder?.destinationCity || existingOrder?.destination,
          amountBrl: paidAmount,
          provider: isCardPayment
            ? `Mercado Pago Cartão (${paidInstallments}x)`
            : "Mercado Pago PIX",
        }).catch(() => {});
      }
    } else if (
      orderId &&
      (payment?.status === "cancelled" || payment?.status === "rejected")
    ) {
      await updateOrderStatusInSupabase(orderId, "CANCELADO");
    }

    return NextResponse.json({
      received: true,
      orderId,
      paymentStatus: payment?.status,
    });
  } catch (err) {
    console.error("Payment webhook error:", err);
    return NextResponse.json({ received: false }, { status: 500 });
  }
}
