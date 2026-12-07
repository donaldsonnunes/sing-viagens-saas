import { NextResponse } from "next/server";
import { requireAdminModule } from "@/lib/authSession";
import {
  fetchDatabaseFromSupabase,
  logExternalApiTestToSupabase,
  savePricingToSupabase,
  writeDb,
} from "@/lib/db";
import {
  applyLcmUpdatesToPricingConfig,
  DEFAULT_MILES_SAFETY_BUFFER_BRL,
  parseLcmBulletinText,
} from "@/lib/lcmMilesParser";

function resolveWebhookUrl(request: Request): string {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || process.env.SITE_URL?.trim();
  if (configured) {
    return `${configured.replace(/\/+$/, "")}/api/webhooks/telegram-miles`;
  }
  try {
    const url = new URL(request.url);
    return `${url.protocol}//${url.host}/api/webhooks/telegram-miles`;
  } catch {
    return "https://www.singviagens.com.br/api/webhooks/telegram-miles";
  }
}

export async function GET(request: Request) {
  const { session, errorResponse } = requireAdminModule(request, "gerenciamento");
  if (errorResponse || !session) return errorResponse!;

  return NextResponse.json({
    ok: true,
    defaultSafetyBufferBrl: Number(
      process.env.MILES_SAFETY_BUFFER_BRL ?? DEFAULT_MILES_SAFETY_BUFFER_BRL
    ),
    telegramBot: {
      botTokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
      webhookSecretConfigured: Boolean(
        process.env.TELEGRAM_WEBHOOK_SECRET?.trim()
      ),
      allowedUsersConfigured: Boolean(
        process.env.TELEGRAM_ALLOWED_USER_IDS?.trim()
      ),
      webhookUrl: resolveWebhookUrl(request),
    },
  });
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const { session, errorResponse } = requireAdminModule(request, "gerenciamento");
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
    const action = String(body?.action || "PREVIEW").toUpperCase();

    // Ação de 1 clique para registrar o webhook no Telegram usando TELEGRAM_BOT_TOKEN
    if (action === "REGISTER_TELEGRAM_WEBHOOK") {
      const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
      if (!botToken) {
        return NextResponse.json(
          {
            error:
              "Variável TELEGRAM_BOT_TOKEN não configurada no servidor/Vercel. Crie o bot no @BotFather e adicione TELEGRAM_BOT_TOKEN nas variáveis de ambiente.",
          },
          { status: 400 }
        );
      }

      const webhookUrl = resolveWebhookUrl(request);
      if (webhookUrl.includes("localhost") || webhookUrl.includes("127.0.0.1")) {
        return NextResponse.json(
          {
            error:
              "O Telegram exige HTTPS público para registrar webhook. Clique neste botão acessando o painel de produção (https://www.singviagens.com.br/admin).",
          },
          { status: 400 }
        );
      }

      const secretToken = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
      const tgPayload: Record<string, unknown> = {
        url: webhookUrl,
        allowed_updates: ["message", "channel_post"],
      };
      if (secretToken) {
        tgPayload.secret_token = secretToken;
      }

      const tgRes = await fetch(
        `https://api.telegram.org/bot${botToken}/setWebhook`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(tgPayload),
        }
      );
      const tgData = await tgRes.json().catch(() => ({}));
      if (!tgRes.ok || !tgData?.ok) {
        return NextResponse.json(
          {
            error:
              tgData?.description ||
              `Falha ao registrar webhook no Telegram (HTTP ${tgRes.status}).`,
          },
          { status: 502 }
        );
      }

      return NextResponse.json({
        ok: true,
        webhookUrl,
        telegramDescription: tgData.description || "Webhook ativado com sucesso!",
      });
    }

    const rawText = String(body?.text || "").trim();
    const safetyBuffer =
      body?.safetyBufferBrl !== undefined && body?.safetyBufferBrl !== ""
        ? Number(body.safetyBufferBrl)
        : Number(
            process.env.MILES_SAFETY_BUFFER_BRL ??
              DEFAULT_MILES_SAFETY_BUFFER_BRL
          );

    if (!rawText) {
      return NextResponse.json(
        { error: "Cole o texto do boletim do Telegram (LCM ALERTAS) para importar." },
        { status: 400 }
      );
    }

    const parsed = parseLcmBulletinText(rawText, safetyBuffer);
    const db = await fetchDatabaseFromSupabase();
    const previousCosts = { ...db.pricingConfig.mileCostPerThousand };

    if (action === "PREVIEW") {
      return NextResponse.json({
        ok: parsed.ok,
        parsed,
        previousCosts,
      });
    }

    if (action === "APPLY") {
      if (!parsed.ok) {
        return NextResponse.json(
          {
            error:
              parsed.warnings[0] ||
              "Nenhuma companhia aérea reconhecida no texto colado.",
            parsed,
          },
          { status: 400 }
        );
      }

      const updatedPricing = applyLcmUpdatesToPricingConfig(
        db.pricingConfig,
        parsed
      );
      db.pricingConfig = updatedPricing;
      await savePricingToSupabase(updatedPricing);
      writeDb(db);

      await logExternalApiTestToSupabase({
        providerName: "ADMIN_LCM_MILES_IMPORT",
        endpoint: "/api/admin/miles-import",
        requestPayload: {
          adminEmail: session.email,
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
        notes: `Importador LCM (/admin): ${parsed.matchedList.length} cias atualizadas (+R$ ${parsed.safetyBufferBrl.toFixed(
          2
        )})`,
      });

      return NextResponse.json({
        ok: true,
        parsed,
        previousCosts,
        pricingConfig: updatedPricing,
      });
    }

    return NextResponse.json(
      { error: "Ação inválida. Use PREVIEW, APPLY ou REGISTER_TELEGRAM_WEBHOOK." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[Admin Miles Import] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao processar importação de milheiros." },
      { status: 500 }
    );
  }
}
