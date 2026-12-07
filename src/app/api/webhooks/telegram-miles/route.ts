import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  fetchDatabaseFromSupabase,
  logExternalApiTestToSupabase,
  savePricingToSupabase,
  writeDb,
} from "@/lib/db";
import {
  applyLcmUpdatesToPricingConfig,
  DEFAULT_MILES_SAFETY_BUFFER_BRL,
  formatTelegramSyncReply,
  parseLcmBulletinText,
} from "@/lib/lcmMilesParser";

async function sendTelegramReply(
  chatId: number | string,
  text: string
): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !chatId) return false;
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: "Markdown",
        }),
      }
    );
    return res.ok;
  } catch (err) {
    console.warn("[TelegramMilesBot] Falha ao responder mensagem:", err);
    return false;
  }
}

function isAuthorizedSecret(request: Request): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!expected) return true; // se não configurado, permite apenas se houver validação de usuário ou em setup inicial
  const headerToken =
    request.headers.get("x-telegram-bot-api-secret-token")?.trim() || "";
  if (!headerToken) return false;
  const a = Buffer.from(headerToken, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isAllowedTelegramUser(userId?: number | string): boolean {
  const rawList = process.env.TELEGRAM_ALLOWED_USER_IDS?.trim();
  if (!rawList) return true;
  const allowed = rawList
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (allowed.length === 0) return true;
  return allowed.includes(String(userId || ""));
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "Sing Viagens Telegram Miles Sync Webhook",
    botTokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
    webhookSecretConfigured: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET?.trim()),
    allowedUsersConfigured: Boolean(
      process.env.TELEGRAM_ALLOWED_USER_IDS?.trim()
    ),
    defaultSafetyBufferBrl: Number(
      process.env.MILES_SAFETY_BUFFER_BRL ?? DEFAULT_MILES_SAFETY_BUFFER_BRL
    ),
  });
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  if (!isAuthorizedSecret(request)) {
    return NextResponse.json(
      { error: "UNAUTHORIZED_TELEGRAM_WEBHOOK" },
      { status: 401 }
    );
  }

  try {
    const update = await request.json();
    const message =
      update?.message || update?.channel_post || update?.edited_message;
    if (!message) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const chatId = message?.chat?.id;
    const senderId = message?.from?.id ?? chatId;
    const rawText = String(message?.text || message?.caption || "").trim();

    if (!rawText) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    // Comando auxiliar /start ou /id para o admin descobrir seu Telegram User ID facilmente
    if (rawText.startsWith("/start") || rawText.startsWith("/id")) {
      await sendTelegramReply(
        chatId,
        `✈️ *Bot de Milheiros — Sing Viagens*\n\n` +
          `Seu Telegram User ID: \`${senderId}\`\n\n` +
          `Encaminhe para cá a mensagem diária *"Balcão de Milhas, últimas 24 horas"* do grupo *LCM ALERTAS* e eu atualizo automaticamente os milheiros no site aplicando *+R$ 0,50* de segurança em cada companhia.`
      );
      return NextResponse.json({ ok: true, command: rawText });
    }

    if (!isAllowedTelegramUser(senderId)) {
      await sendTelegramReply(
        chatId,
        `🔒 Acesso não autorizado para o ID \`${senderId}\`. Adicione este ID em \`TELEGRAM_ALLOWED_USER_IDS\` na Vercel para liberar atualizações.`
      );
      return NextResponse.json({ ok: true, unauthorizedSender: senderId });
    }

    const safetyBuffer = Number(
      process.env.MILES_SAFETY_BUFFER_BRL ?? DEFAULT_MILES_SAFETY_BUFFER_BRL
    );
    const parsed = parseLcmBulletinText(rawText, safetyBuffer);

    if (!parsed.ok) {
      await sendTelegramReply(
        chatId,
        `⚠️ Não consegui identificar os valores de milheiro nesta mensagem.\n\nEncaminhe o boletim completo do *LCM ALERTAS* (com linhas *Latam: R$ ...*, *Smiles: R$ ...*, *Azul: R$ ...*, *Tap: R$ ...*).`
      );
      return NextResponse.json({ ok: true, parsed: false });
    }

    const db = await fetchDatabaseFromSupabase();
    const previousCosts = { ...db.pricingConfig.mileCostPerThousand };
    const updatedPricing = applyLcmUpdatesToPricingConfig(
      db.pricingConfig,
      parsed
    );

    db.pricingConfig = updatedPricing;
    await savePricingToSupabase(updatedPricing);
    writeDb(db);

    await logExternalApiTestToSupabase({
      providerName: "TELEGRAM_LCM_MILES_SYNC",
      endpoint: "/api/webhooks/telegram-miles",
      requestPayload: {
        senderId,
        bulletinDate: parsed.bulletinDate,
        safetyBufferBrl: parsed.safetyBufferBrl,
      },
      responsePayload: {
        previousCosts,
        updatedCosts: updatedPricing.mileCostPerThousand,
        matchedCount: parsed.matchedList.length,
        warnings: parsed.warnings,
      },
      httpStatus: 200,
      latencyMs: Date.now() - startedAt,
      notes: `Bot Telegram atualizou ${parsed.matchedList.length} cias (boletim ${
        parsed.bulletinDate || "sem data"
      } +R$ ${parsed.safetyBufferBrl.toFixed(2)})`,
    });

    const replyText = formatTelegramSyncReply(parsed, previousCosts);
    await sendTelegramReply(chatId, replyText);

    return NextResponse.json({
      ok: true,
      updated: true,
      bulletinDate: parsed.bulletinDate,
      safetyBufferBrl: parsed.safetyBufferBrl,
      updatedCosts: updatedPricing.mileCostPerThousand,
    });
  } catch (err) {
    console.error("[TelegramMilesBot] Erro no webhook:", err);
    return NextResponse.json({ ok: true, error: "Erro interno processado" });
  }
}
