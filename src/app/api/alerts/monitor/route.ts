import { NextResponse } from "next/server";
import {
  buildSupabaseServerHeaders,
  SUPABASE_URL,
  fetchDatabaseFromSupabase,
} from "@/lib/db";
import { dispatchAlertNotifications } from "@/lib/alertNotifier";
import { fetchRoutePriceHistoryFromEconomilha } from "@/lib/economilhaService";
import {
  isMetaWhatsAppCloudConfigured,
  sendMetaWhatsAppTemplate,
} from "@/lib/whatsappCloudApi";
import { requireAdmin } from "@/lib/authSession";
import { syncMileRatesFromBalcao } from "@/lib/balcaoMilhasSync";

function supabaseHeaders(extra?: Record<string, string>): Record<string, string> {
  return buildSupabaseServerHeaders(extra);
}

interface MonitorTarget {
  key: string;
  originIata: string;
  destinationIata: string;
  targetDepartureDate: string;
  targetMonthOrDate: string;
  alertIds: string[];
  alertsCount: number;
}

interface CrawlerObservationInput {
  originIata: string;
  destinationIata: string;
  targetDepartureDate?: string;
  lowestPrice: number;
  source?: string;
}

async function runAlertSweep(
  mode: "CACHE_SWEEP" | "HYBRID_SWEEP" | "CRAWLER_REPORT",
  crawlerResults: CrawlerObservationInput[] = []
) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const alertsRes = await fetch(
    `${SUPABASE_URL}/rest/v1/price_alerts?select=*&status=neq.CONVERTIDO&limit=200`,
    {
      headers: supabaseHeaders(),
      cache: "no-store",
    }
  );
  const alertRows: any[] = alertsRes.ok ? await alertsRes.json() : [];
  const activeAlerts = Array.isArray(alertRows)
    ? alertRows.filter((r) => {
        const dep = String(r.target_departure_date || "").trim();
        return !dep || dep >= todayIso;
      })
    : [];

  const observations: Array<{
    originIata: string;
    destinationIata: string;
    targetDepartureDate: string;
    lowestPrice: number;
    source: string;
  }> = [];

  if (mode === "CACHE_SWEEP" || mode === "HYBRID_SWEEP") {
    const db = await fetchDatabaseFromSupabase();
    for (const h of db.searchHistory || []) {
      const price = Number(h.lowestSingPrice || 0);
      if (price > 0) {
        observations.push({
          originIata: String(h.origin || "").toUpperCase(),
          destinationIata: String(h.destination || "").toUpperCase(),
          targetDepartureDate: String(h.departureDate || "").trim(),
          lowestPrice: price,
          source: "PORTAL_CACHE",
        });
      }
    }

    // No modo HYBRID_SWEEP (padrão do Cron diário), consulta também o Histórico de Preços
    // do Radar EconoMilha (custo zero de créditos de busca ao vivo) para rotas ativas sem cache recente.
    if (mode === "HYBRID_SWEEP" && activeAlerts.length > 0) {
      const uniqueRoutes = new Map<string, { origin: string; destination: string }>();
      for (const a of activeAlerts) {
        const o = String(a.origin_iata || "").trim().toUpperCase();
        const d = String(a.destination_iata || "").trim().toUpperCase();
        if (o && d && o !== d) {
          uniqueRoutes.set(`${o}|${d}`, { origin: o, destination: d });
        }
      }

      const routeList = Array.from(uniqueRoutes.values()).slice(0, 15);
      await Promise.all(
        routeList.map(async ({ origin, destination }) => {
          try {
            const history = await fetchRoutePriceHistoryFromEconomilha({
              origin,
              destination,
              cabinClass: "ECONOMY",
              pricingConfig: db.pricingConfig,
              allowLiveApi: true,
              lookbackDays: 14,
            });
            if (history.source !== "ECONOMILHA_LIVE") return;
            for (const entry of history.cheapestByDate || []) {
              if (entry.estimatedBrl > 0) {
                observations.push({
                  originIata: origin,
                  destinationIata: destination,
                  targetDepartureDate: entry.departureDate,
                  lowestPrice: entry.estimatedBrl,
                  source: "RADAR_HISTORY",
                });
              }
            }
            if (history.lowestBrl > 0) {
              observations.push({
                originIata: origin,
                destinationIata: destination,
                targetDepartureDate: "",
                lowestPrice: history.lowestBrl,
                source: "RADAR_HISTORY",
              });
            }
          } catch {
            // segue silenciosamente para as demais rotas
          }
        })
      );
    }
  } else {
    for (const item of crawlerResults) {
      const price = Number(item.lowestPrice || 0);
      if (price > 0 && item.originIata && item.destinationIata) {
        observations.push({
          originIata: String(item.originIata).toUpperCase(),
          destinationIata: String(item.destinationIata).toUpperCase(),
          targetDepartureDate: String(item.targetDepartureDate || "").trim(),
          lowestPrice: price,
          source: String(item.source || "CRAWLER").toUpperCase(),
        });
      }
    }
  }

  let updatedCount = 0;
  const triggeredAlerts: Array<{
    id: string;
    customerName: string;
    customerWhatsapp: string;
    customerEmail: string;
    showOrEventName?: string;
    originIata: string;
    destinationIata: string;
    targetDepartureDate?: string;
    targetReturnDate?: string;
    targetMonthOrDate?: string;
    previousLowestPrice: number | null;
    newLowestPrice: number;
  }> = [];

  for (const alert of activeAlerts) {
    const aOrigin = String(alert.origin_iata || "").toUpperCase();
    const aDest = String(alert.destination_iata || "").toUpperCase();
    const aDate = String(alert.target_departure_date || "").trim();

    const matching = observations.filter(
      (obs) =>
        obs.originIata === aOrigin &&
        obs.destinationIata === aDest &&
        (!aDate || !obs.targetDepartureDate || obs.targetDepartureDate === aDate)
    );
    if (matching.length === 0) continue;

    const bestObserved = matching.reduce((min, cur) =>
      cur.lowestPrice < min.lowestPrice ? cur : min
    );

    const prevLowest =
      alert.lowest_seen_price !== null && alert.lowest_seen_price !== undefined
        ? Number(alert.lowest_seen_price)
        : null;
    const prevBaseline =
      alert.baseline_price !== null && alert.baseline_price !== undefined
        ? Number(alert.baseline_price)
        : null;

    const nextBaseline = prevBaseline ?? bestObserved.lowestPrice;
    const nextLowest =
      prevLowest !== null
        ? Math.min(prevLowest, bestObserved.lowestPrice)
        : bestObserved.lowestPrice;

    const dropped =
      (prevLowest !== null && bestObserved.lowestPrice < prevLowest) ||
      (prevBaseline !== null && bestObserved.lowestPrice <= prevBaseline * 0.92);

    await fetch(
      `${SUPABASE_URL}/rest/v1/price_alerts?id=eq.${encodeURIComponent(alert.id)}`,
      {
        method: "PATCH",
        headers: supabaseHeaders({ Prefer: "return=minimal" }),
        body: JSON.stringify({
          last_checked_at: nowIso,
          baseline_price: nextBaseline,
          lowest_seen_price: nextLowest,
          last_check_source: bestObserved.source,
          ...(dropped
            ? {
                alert_triggered: true,
                triggered_at: nowIso,
              }
            : {}),
        }),
      }
    );

    updatedCount += 1;
    if (dropped) {
      triggeredAlerts.push({
        id: alert.id,
        customerName: alert.customer_name,
        customerWhatsapp: alert.customer_whatsapp,
        customerEmail: alert.customer_email || "",
        showOrEventName: alert.show_or_event_name || "",
        originIata: aOrigin,
        destinationIata: aDest,
        targetDepartureDate: aDate,
        targetReturnDate: String(alert.target_return_date || "").trim(),
        targetMonthOrDate: String(alert.target_month_or_date || "").trim(),
        previousLowestPrice: prevLowest,
        newLowestPrice: bestObserved.lowestPrice,
      });
    }
  }

  const notifications = await dispatchAlertNotifications(triggeredAlerts);

  return {
    success: true,
    mode,
    checkedAt: nowIso,
    activeAlertsCount: activeAlerts.length,
    updatedCount,
    triggeredAlerts,
    notifications,
  };
}

/**
 * GET /api/alerts/monitor
 * - Sem ?run=cache_sweep: lista os alertas ativos deduplicados por rota + data para o crawler diário.
 * - Com ?run=cache_sweep (Vercel Cron): executa a varredura gratuita com base no cache do portal.
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const runParam = url.searchParams.get("run");
    if (runParam === "hybrid_sweep" || runParam === "cache_sweep") {
      const balcaoSync = await syncMileRatesFromBalcao({
        apply: true,
        triggerSource: "CRON_MORNING_SWEEP",
      }).catch(() => null);
      const result = await runAlertSweep(
        runParam === "hybrid_sweep" ? "HYBRID_SWEEP" : "CACHE_SWEEP"
      );
      return NextResponse.json({
        ...result,
        balcaoMilesSync: balcaoSync
          ? {
              ok: balcaoSync.ok,
              changedCount: balcaoSync.changedCount,
              referenceDate: balcaoSync.referenceDate,
              syncedAt: balcaoSync.syncedAt,
            }
          : null,
      });
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/price_alerts?select=*&status=neq.CONVERTIDO&order=created_at.desc&limit=200`,
      {
        headers: supabaseHeaders(),
        cache: "no-store",
      }
    );

    const rows = res.ok ? await res.json() : [];
    const activeRows = Array.isArray(rows)
      ? rows.filter((r: any) => {
          const dep = String(r.target_departure_date || "").trim();
          if (!dep) return true;
          return dep >= todayIso;
        })
      : [];

    const grouped = new Map<string, MonitorTarget>();
    for (const row of activeRows) {
      const originIata = String(row.origin_iata || "GRU").toUpperCase();
      const destinationIata = String(row.destination_iata || "GIG").toUpperCase();
      const targetDepartureDate = String(row.target_departure_date || "").trim();
      const targetMonthOrDate = String(row.target_month_or_date || "").trim();
      const key = `${originIata}|${destinationIata}|${
        targetDepartureDate || targetMonthOrDate
      }`;

      const existing = grouped.get(key);
      if (existing) {
        existing.alertIds.push(row.id);
        existing.alertsCount += 1;
      } else {
        grouped.set(key, {
          key,
          originIata,
          destinationIata,
          targetDepartureDate,
          targetMonthOrDate,
          alertIds: [row.id],
          alertsCount: 1,
        });
      }
    }

    const targets = Array.from(grouped.values()).sort(
      (a, b) => b.alertsCount - a.alertsCount
    );
    return NextResponse.json({
      today: todayIso,
      whatsappCloudConfigured: isMetaWhatsAppCloudConfigured(),
      activeAlertsCount: activeRows.length,
      uniqueTargetsCount: targets.length,
      targets,
    });
  } catch (err) {
    console.error("Failed to list monitorable alerts:", err);
    return NextResponse.json(
      { error: "Falha ao listar alertas para monitoramento." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/alerts/monitor
 * - mode: "CACHE_SWEEP" -> cruza alertas ativos com buscas já cacheadas no portal (custo zero de API).
 * - mode: "CRAWLER_REPORT" -> recebe resultados do crawler diário e marca alertas com queda de tarifa.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));

    // Disparo de teste oficial via Meta WhatsApp Cloud API (Restrito a ADMIN)
    if (body.action === "SEND_TEST_WHATSAPP") {
      const { errorResponse } = requireAdmin(request);
      if (errorResponse) return errorResponse;

      const targetPhone = String(body.phone || "").trim();
      if (!targetPhone) {
        return NextResponse.json(
          { error: "Informe o número de WhatsApp para o disparo de teste." },
          { status: 400 }
        );
      }

      const testRes = await sendMetaWhatsAppTemplate({
        toPhone: targetPhone,
        templateName: body.templateName ? String(body.templateName).trim() : undefined,
        bodyParameters: [
          String(body.customerName || "Donaldson").trim(),
          String(body.route || "GRU → GIG").trim(),
          String(body.dates || "18/09/2026 a 21/09/2026").trim(),
          String(body.price || "R$ 1.190").trim(),
          String(body.eventName || "Teste Sing Turismo").trim(),
        ],
      });

      return NextResponse.json(testRes, { status: testRes.ok ? 200 : 400 });
    }

    const mode: "CACHE_SWEEP" | "HYBRID_SWEEP" | "CRAWLER_REPORT" =
      body.mode === "CRAWLER_REPORT"
        ? "CRAWLER_REPORT"
        : body.mode === "CACHE_SWEEP"
        ? "CACHE_SWEEP"
        : "HYBRID_SWEEP";
    const results = Array.isArray(body.results) ? body.results : [];
    const summary = await runAlertSweep(mode, results);
    return NextResponse.json(summary);
  } catch (err) {
    console.error("Failed to run alert monitor:", err);
    return NextResponse.json(
      { error: "Erro ao processar monitoramento de alertas." },
      { status: 500 }
    );
  }
}
