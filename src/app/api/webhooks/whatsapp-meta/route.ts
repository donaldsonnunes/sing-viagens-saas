import crypto from "crypto";
import { NextResponse } from "next/server";

/**
 * Webhook oficial da Meta WhatsApp Cloud API:
 * - GET: verificação inicial (hub.mode=subscribe & hub.verify_token)
 * - POST: recebimento de eventos de entrega/leitura e respostas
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

  return NextResponse.json({ error: "Verificação do webhook Meta inválida." }, { status: 403 });
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const entryCount = Array.isArray(body?.entry) ? body.entry.length : 0;
    return NextResponse.json({ ok: true, received: entryCount });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
