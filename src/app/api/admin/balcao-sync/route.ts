import { NextResponse } from "next/server";
import { requireAdminModule } from "@/lib/authSession";
import {
  BALCAO_COTACAO_URL,
  getLastBalcaoSyncLog,
  syncMileRatesFromBalcao,
} from "@/lib/balcaoMilhasSync";
import { DEFAULT_MILES_SAFETY_BUFFER_BRL } from "@/lib/lcmMilesParser";

function isAuthorizedCronRequest(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization") || "";
  const isVercelCronHeader = request.headers.get("x-vercel-cron") === "1";

  return (
    (Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`) ||
    (!cronSecret && isVercelCronHeader)
  );
}

/**
 * GET /api/admin/balcao-sync
 * - Sem `?run=sync`: retorna status da última sincronização automática para o painel Admin.
 * - Com `?run=sync` (autorizado via CRON_SECRET, Vercel Cron ou sessão Admin): executa a sincronização imediatamente.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const runParam = url.searchParams.get("run");

  if (runParam === "sync") {
    const byCron = isAuthorizedCronRequest(request);
    let actorEmail = "cron@singviagens.com.br";
    if (!byCron) {
      const { session, errorResponse } = requireAdminModule(
        request,
        "gerenciamento"
      );
      if (errorResponse || !session) return errorResponse!;
      actorEmail = session.email;
    }

    const result = await syncMileRatesFromBalcao({
      apply: true,
      triggerSource: byCron ? "CRON_DIRECT_ENDPOINT" : "ADMIN_GET_TRIGGER",
      actorEmail,
    });
    return NextResponse.json(result, { status: result.ok ? 200 : 502 });
  }

  const { session, errorResponse } = requireAdminModule(
    request,
    "gerenciamento"
  );
  if (errorResponse || !session) return errorResponse!;

  const lastSync = await getLastBalcaoSyncLog();
  const defaultSafetyBufferBrl = Number(
    process.env.MILES_SAFETY_BUFFER_BRL ?? DEFAULT_MILES_SAFETY_BUFFER_BRL
  );

  return NextResponse.json({
    ok: true,
    sourceUrl: BALCAO_COTACAO_URL,
    defaultSafetyBufferBrl: Number.isFinite(defaultSafetyBufferBrl)
      ? defaultSafetyBufferBrl
      : DEFAULT_MILES_SAFETY_BUFFER_BRL,
    autoSyncEnabled: process.env.BALCAO_AUTO_SYNC_DISABLED !== "true",
    recurrenceMode: "AUTO_6H_PLUS_DAILY_CRONS",
    lastSync,
  });
}

/**
 * POST /api/admin/balcao-sync
 * Body: `{ action: "PREVIEW" | "SYNC_NOW", safetyBufferBrl?: number, syncAzulPeloMundo?: boolean }`
 */
export async function POST(request: Request) {
  const { session, errorResponse } = requireAdminModule(
    request,
    "gerenciamento"
  );
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || "PREVIEW").toUpperCase();
    const apply = action === "SYNC_NOW" || action === "APPLY";

    const rawBuffer =
      body?.safetyBufferBrl !== undefined && body?.safetyBufferBrl !== ""
        ? Number(String(body.safetyBufferBrl).replace(",", "."))
        : undefined;
    const safetyBufferBrl =
      typeof rawBuffer === "number" && Number.isFinite(rawBuffer)
        ? rawBuffer
        : undefined;
    const syncAzulPeloMundo = body?.syncAzulPeloMundo !== false;

    const result = await syncMileRatesFromBalcao({
      apply,
      safetyBufferBrl,
      syncAzulPeloMundo,
      triggerSource: apply ? "ADMIN_MANUAL_SYNC" : "ADMIN_PREVIEW",
      actorEmail: session.email,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ...result,
          ok: false,
          error:
            result.error ||
            "Não foi possível consultar a página do Balcão de Milhas.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Erro ao sincronizar milheiros com o Balcão de Milhas.",
      },
      { status: 500 }
    );
  }
}
