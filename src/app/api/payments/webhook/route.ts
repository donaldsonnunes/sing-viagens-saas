import crypto from "crypto";
import { NextResponse } from "next/server";
import { updateOrderStatusInSupabase } from "@/lib/db";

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
 * Webhook do Mercado Pago para confirmação automática de PIX / Cartão.
 * Valida assinatura HMAC `x-signature` (quando configurada) e consulta a API oficial.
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
      await updateOrderStatusInSupabase(orderId, "CONFIRMADO");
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
