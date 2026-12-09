import { NextResponse } from "next/server";
import {
  buildSupabaseServerHeaders,
  SUPABASE_URL,
  FeaturedShowItem,
  PriceAlertLeadItem,
  fetchGroupQuotesFromSupabase,
  insertGroupQuoteToSupabase,
  updateGroupQuoteInSupabase,
  GroupQuoteItem,
} from "@/lib/db";
import { upsertLogisticsPlan } from "@/lib/logistics/logisticsDb";
import { buildLogisticsPlanFromGroupQuote } from "@/lib/logistics/groupRequestBridge";
import { getSessionFromRequest, requireAdmin } from "@/lib/authSession";
import { isSameCityAirports } from "@/data/airports";
import { extractVercelGeoFromHeaders } from "@/lib/leadIntelligence";

function supabaseHeaders(extra?: Record<string, string>): Record<string, string> {
  return buildSupabaseServerHeaders(extra);
}

const DEFAULT_SHOWS: FeaturedShowItem[] = [
  {
    id: "show-1",
    title: "Rock in Rio — Edição Especial",
    artistOrTour: "Palco Mundo & Sunset",
    venueName: "Cidade do Rock (Barra)",
    city: "Rio de Janeiro",
    destinationIata: "GIG",
    eventDateLabel: "Setembro • Fim de Semana Principal",
    suggestedDepartureDate: "2026-09-18",
    suggestedReturnDate: "2026-09-21",
    categoryBadge: "Mega Festival",
    active: true,
  },
  {
    id: "show-2",
    title: "The Town & Grandes Turnês SP",
    artistOrTour: "Allianz Parque & Autódromo de Interlagos",
    venueName: "Interlagos / Allianz Parque",
    city: "São Paulo",
    destinationIata: "GRU",
    eventDateLabel: "Temporada de Shows 2026/2027",
    suggestedDepartureDate: "2026-11-20",
    suggestedReturnDate: "2026-11-23",
    categoryBadge: "Shows Internacionais",
    active: true,
  },
  {
    id: "show-3",
    title: "Rock in Rio Lisboa & Turnês Europa",
    artistOrTour: "Parque Tejo — Lisboa",
    venueName: "Parque Tejo",
    city: "Lisboa",
    destinationIata: "LIS",
    eventDateLabel: "Verão Europeu",
    suggestedDepartureDate: "2027-06-18",
    suggestedReturnDate: "2027-06-25",
    categoryBadge: "Festival Internacional",
    active: true,
  },
  {
    id: "show-4",
    title: "Grandes Shows & Arenas USA",
    artistOrTour: "Hard Rock Stadium & Kaseya Center",
    venueName: "Miami Arena District",
    city: "Miami",
    destinationIata: "MIA",
    eventDateLabel: "Temporada Internacional EUA",
    suggestedDepartureDate: "2027-03-12",
    suggestedReturnDate: "2027-03-18",
    categoryBadge: "Turnê Mundial",
    active: true,
  },
];

export async function GET(request: Request) {
  try {
    const session = getSessionFromRequest(request);
    const isAdmin = session?.role === "ADMIN";

    const [showsRes, alertsRes, groupQuotes] = await Promise.all([
      fetch(
        `${SUPABASE_URL}/rest/v1/featured_shows?select=*&order=created_at.asc`,
        {
          headers: supabaseHeaders(),
          cache: "no-store",
        }
      ),
      isAdmin
        ? fetch(
            `${SUPABASE_URL}/rest/v1/price_alerts?select=*&order=created_at.desc&limit=50`,
            {
              headers: supabaseHeaders(),
              cache: "no-store",
            }
          )
        : Promise.resolve(null),
      isAdmin ? fetchGroupQuotesFromSupabase() : Promise.resolve([]),
    ]);

    const showRows = showsRes.ok ? await showsRes.json() : [];
    const alertRows = alertsRes && alertsRes.ok ? await alertsRes.json() : [];

    const shows: FeaturedShowItem[] =
      showsRes.ok && Array.isArray(showRows)
        ? showRows.map((s: any) => ({
            id: s.id,
            title: s.title,
            artistOrTour: s.artist_or_tour,
            venueName: s.venue_name,
            city: s.city,
            destinationIata: s.destination_iata,
            eventDateLabel: s.event_date_label,
            suggestedDepartureDate: s.suggested_departure_date,
            suggestedReturnDate: s.suggested_return_date,
            categoryBadge: s.category_badge || "Show & Evento",
            imageUrl: s.image_url || "",
            active: s.active !== false,
            createdAt: s.created_at,
          }))
        : [];

    const alerts: PriceAlertLeadItem[] = Array.isArray(alertRows)
      ? alertRows.map((a: any) => ({
          id: a.id,
          customerName: a.customer_name,
          customerWhatsapp: a.customer_whatsapp,
          customerEmail: a.customer_email || "",
          showOrEventName: a.show_or_event_name,
          originIata: a.origin_iata,
          destinationIata: a.destination_iata,
          targetMonthOrDate: a.target_month_or_date,
          targetDepartureDate: a.target_departure_date || "",
          targetReturnDate: a.target_return_date || "",
          lastCheckedAt: a.last_checked_at || undefined,
          lowestSeenPrice:
            a.lowest_seen_price !== null && a.lowest_seen_price !== undefined
              ? Number(a.lowest_seen_price)
              : null,
          baselinePrice:
            a.baseline_price !== null && a.baseline_price !== undefined
              ? Number(a.baseline_price)
              : null,
          alertTriggered: Boolean(a.alert_triggered),
          triggeredAt: a.triggered_at || undefined,
          lastCheckSource: a.last_check_source || "",
          status: a.status || "NOVO",
          createdAt: a.created_at,
        }))
      : [];

    return NextResponse.json({ shows, alerts, groupQuotes });
  } catch (err) {
    console.error("Failed to fetch portal shows/alerts:", err);
    return NextResponse.json({ shows: [], alerts: [], groupQuotes: [] });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    // 1. Criar Alerta de Preço / Lead de Show
    if (body.action === "CREATE_PRICE_ALERT") {
      const originIata = String(body.originIata || "GRU").trim().toUpperCase().slice(0, 3);
      const destinationIata = String(body.destinationIata || "GIG")
        .trim()
        .toUpperCase()
        .slice(0, 3);
      if (isSameCityAirports(originIata, destinationIata)) {
        return NextResponse.json(
          {
            error:
              "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes.",
          },
          { status: 400 }
        );
      }
      const targetDepartureDate = String(body.targetDepartureDate || "").trim();
      const targetReturnDate = String(body.targetReturnDate || "").trim();
      if (targetDepartureDate && targetReturnDate && targetReturnDate < targetDepartureDate) {
        return NextResponse.json(
          { error: "A data de volta não pode ser anterior à data de ida." },
          { status: 400 }
        );
      }
      const geo = extractVercelGeoFromHeaders(request.headers);
      const parsedTargetPrice =
        body.targetMaxPrice !== undefined &&
        body.targetMaxPrice !== null &&
        Number.isFinite(Number(body.targetMaxPrice)) &&
        Number(body.targetMaxPrice) > 0
          ? Number(body.targetMaxPrice)
          : null;

      const newAlert = {
        id: `alert-${Date.now()}`,
        customer_name: body.customerName || "Fã Sing Viagens",
        customer_whatsapp: body.customerWhatsapp || "",
        customer_email: body.customerEmail || "",
        show_or_event_name: body.showOrEventName || "Show / Festival",
        origin_iata: originIata,
        destination_iata: destinationIata,
        target_month_or_date: body.targetMonthOrDate || "2026/2027",
        target_departure_date: targetDepartureDate,
        target_return_date: targetReturnDate,
        visitor_id: String(body.visitorId || "").trim().slice(0, 80),
        geo_city: geo.city || "",
        geo_region: geo.region || "",
        utm_source: String(body.utmSource || "").trim().slice(0, 120),
        utm_medium: String(body.utmMedium || "").trim().slice(0, 120),
        utm_campaign: String(body.utmCampaign || "").trim().slice(0, 160),
        source_context: String(body.sourceContext || "homepage").trim().slice(0, 60),
        target_max_price: parsedTargetPrice,
        lgpd_whatsapp_optin: body.lgpdWhatsappOptin !== false,
        alert_triggered: false,
        last_check_source: "",
        status: "NOVO",
        created_at: new Date().toISOString(),
      };

      await fetch(`${SUPABASE_URL}/rest/v1/price_alerts`, {
        method: "POST",
        headers: supabaseHeaders({ Prefer: "return=minimal" }),
        body: JSON.stringify(newAlert),
      });

      return NextResponse.json({ success: true, alert: newAlert });
    }

    // 1B. Criar Cotação de Grupo / Banda / Corporativo + Plano Logístico automático (v5.1.0)
    if (body.action === "CREATE_GROUP_QUOTE") {
      const groupOrigin = String(body.originIata || "").trim().toUpperCase().slice(0, 3);
      const groupDest = String(body.destinationIata || "").trim().toUpperCase().slice(0, 3);
      const originCity = String(body.originCity || "").trim();
      const eventCity = String(body.eventCity || "").trim();

      if (!groupOrigin && !originCity) {
        return NextResponse.json(
          { error: "Informe a cidade (ou aeroporto) de saída do grupo." },
          { status: 400 }
        );
      }
      if (!groupDest && !eventCity) {
        return NextResponse.json(
          { error: "Informe a cidade do evento / destino." },
          { status: 400 }
        );
      }
      if (groupOrigin.length === 3 && groupDest.length === 3 && isSameCityAirports(groupOrigin, groupDest)) {
        return NextResponse.json(
          {
            error:
              "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes.",
          },
          { status: 400 }
        );
      }

      const rawType = String(body.requestType || "GRUPO").toUpperCase();
      const requestType = (["GRUPO", "BANDA", "CORPORATIVO", "EXCURSAO"].includes(rawType)
        ? rawType
        : "GRUPO") as NonNullable<GroupQuoteItem["requestType"]>;
      const deadlineRaw = String(body.eventArrivalDeadline || "").trim();

      const nowMs = Date.now();
      const quote: GroupQuoteItem = {
        id: `grp-${nowMs}`,
        leaderName: String(body.leaderName || "Líder de Grupo").trim(),
        leaderEmail: String(body.leaderEmail || "").trim().toLowerCase(),
        leaderWhatsapp: String(body.leaderWhatsapp || "").trim(),
        eventOrDestination: String(body.eventOrDestination || eventCity || "Show / Festival").trim(),
        // Colunas legadas NOT NULL: usa IATA informado ou código neutro "---"
        originIata: groupOrigin.length === 3 ? groupOrigin : "---",
        destinationIata: groupDest.length === 3 ? groupDest : "---",
        departureDate: String(body.departureDate || "").trim(),
        returnDate: body.returnDate ? String(body.returnDate).trim() : undefined,
        passengersCount: Math.max(2, Math.min(500, Number(body.passengersCount || 4))),
        needsHotel: Boolean(body.needsHotel),
        splitPaymentLink: body.splitPaymentLink !== false,
        notes: String(body.notes || "").trim().slice(0, 2000),
        status: "NOVO",
        createdAt: new Date(nowMs).toISOString(),
        requestType,
        companyName: String(body.companyName || "").trim().slice(0, 160),
        originCity,
        eventCity,
        eventAddress: String(body.eventAddress || "").trim().slice(0, 240),
        eventArrivalDeadline: deadlineRaw
          ? deadlineRaw.length === 16
            ? `${deadlineRaw}:00-03:00`
            : deadlineRaw
          : null,
        checkedBagsCount: Math.max(0, Number(body.checkedBagsCount ?? 0)),
        specialBagsCount: Math.max(0, Number(body.specialBagsCount ?? 0)),
        instrumentsNotes: String(body.instrumentsNotes || "").trim().slice(0, 1000),
        needsGroundTransport: Boolean(body.needsGroundTransport),
        logisticsPlanId: null,
      };

      await insertGroupQuoteToSupabase(quote);

      // Gera o Plano Logístico em RASCUNHO já vinculado (aparece na caixa de entrada do /admin/logistica)
      const planId = `log-${nowMs}`;
      try {
        const plan = buildLogisticsPlanFromGroupQuote(quote, planId);
        const saved = await upsertLogisticsPlan(plan);
        if (saved.ok) {
          quote.logisticsPlanId = planId;
          await updateGroupQuoteInSupabase(quote.id, { logisticsPlanId: planId });
        } else {
          console.warn("[GroupQuote] Plano logístico não criado:", saved.error);
        }
      } catch (err) {
        console.warn("[GroupQuote] Falha ao criar plano logístico:", err);
      }

      return NextResponse.json({ success: true, quote: { id: quote.id } });
    }

    // 2. Atualizar Status de Lead/Alerta no Admin (Restrito a ADMIN)
    if (body.action === "UPDATE_ALERT_STATUS" && body.alertId) {
      const { errorResponse } = requireAdmin(request);
      if (errorResponse) return errorResponse;
      await fetch(
        `${SUPABASE_URL}/rest/v1/price_alerts?id=eq.${encodeURIComponent(body.alertId)}`,
        {
          method: "PATCH",
          headers: supabaseHeaders({ Prefer: "return=minimal" }),
          body: JSON.stringify({ status: body.status || "ATENDIDO" }),
        }
      );
      return NextResponse.json({ success: true });
    }

    // 3. Cadastrar novo Show em Destaque pelo Admin (Restrito a ADMIN)
    if (body.action === "CREATE_FEATURED_SHOW") {
      const { errorResponse } = requireAdmin(request);
      if (errorResponse) return errorResponse;
      const newShow = {
        id: `show-${Date.now()}`,
        title: body.title || "Novo Show / Festival",
        artist_or_tour: body.artistOrTour || "Turnê Oficial",
        venue_name: body.venueName || "Arena Principal",
        city: body.city || "São Paulo",
        destination_iata: (body.destinationIata || "GRU").toUpperCase(),
        event_date_label: body.eventDateLabel || "Próxima Temporada",
        suggested_departure_date: body.suggestedDepartureDate || "2026-12-10",
        suggested_return_date: body.suggestedReturnDate || "2026-12-14",
        category_badge: body.categoryBadge || "Show em Destaque",
        image_url: String(body.imageUrl || "").trim(),
        active: true,
        created_at: new Date().toISOString(),
      };

      const createRes = await fetch(`${SUPABASE_URL}/rest/v1/featured_shows`, {
        method: "POST",
        headers: supabaseHeaders({ Prefer: "return=minimal" }),
        body: JSON.stringify(newShow),
      });
      if (!createRes.ok) {
        return NextResponse.json(
          { error: `Falha ao salvar show no banco (HTTP ${createRes.status}).` },
          { status: 500 }
        );
      }

      return NextResponse.json({ success: true, show: newShow });
    }

    // 3B. Editar Show em Destaque pelo Admin (Restrito a ADMIN)
    if (body.action === "UPDATE_FEATURED_SHOW" && body.showId) {
      const { errorResponse } = requireAdmin(request);
      if (errorResponse) return errorResponse;
      const patchPayload = {
        title: String(body.title || "Show / Festival").trim(),
        artist_or_tour: String(body.artistOrTour || "Turnê Oficial").trim(),
        venue_name: String(body.venueName || "Arena Principal").trim(),
        city: String(body.city || "São Paulo").trim(),
        destination_iata: String(body.destinationIata || "GRU")
          .trim()
          .toUpperCase()
          .slice(0, 3),
        event_date_label: String(body.eventDateLabel || "Próxima Temporada").trim(),
        suggested_departure_date: String(
          body.suggestedDepartureDate || "2026-12-10"
        ).trim(),
        suggested_return_date: String(
          body.suggestedReturnDate || "2026-12-14"
        ).trim(),
        category_badge: String(body.categoryBadge || "Show em Destaque").trim(),
        image_url: String(body.imageUrl || "").trim(),
      };

      const updRes = await fetch(
        `${SUPABASE_URL}/rest/v1/featured_shows?id=eq.${encodeURIComponent(body.showId)}`,
        {
          method: "PATCH",
          headers: supabaseHeaders({ Prefer: "return=minimal" }),
          body: JSON.stringify(patchPayload),
        }
      );
      if (!updRes.ok) {
        return NextResponse.json(
          { error: `Falha ao atualizar show (HTTP ${updRes.status}).` },
          { status: 500 }
        );
      }
      return NextResponse.json({ success: true });
    }

    // 3C. Excluir Show em Destaque pelo Admin (Restrito a ADMIN)
    if (body.action === "DELETE_FEATURED_SHOW" && body.showId) {
      const { errorResponse } = requireAdmin(request);
      if (errorResponse) return errorResponse;
      const delRes = await fetch(
        `${SUPABASE_URL}/rest/v1/featured_shows?id=eq.${encodeURIComponent(body.showId)}`,
        {
          method: "DELETE",
          headers: supabaseHeaders({ Prefer: "return=minimal" }),
        }
      );
      if (!delRes.ok) {
        return NextResponse.json(
          { error: `Falha ao excluir show (HTTP ${delRes.status}).` },
          { status: 500 }
        );
      }
      return NextResponse.json({ success: true });
    }

    // 4. Ativar/Desativar Show em Destaque pelo Admin (Restrito a ADMIN)
    if (body.action === "TOGGLE_SHOW_ACTIVE" && body.showId) {
      const { errorResponse } = requireAdmin(request);
      if (errorResponse) return errorResponse;
      const togRes = await fetch(
        `${SUPABASE_URL}/rest/v1/featured_shows?id=eq.${encodeURIComponent(body.showId)}`,
        {
          method: "PATCH",
          headers: supabaseHeaders({ Prefer: "return=minimal" }),
          body: JSON.stringify({ active: Boolean(body.active) }),
        }
      );
      if (!togRes.ok) {
        return NextResponse.json(
          { error: `Falha ao alterar status do show (HTTP ${togRes.status}).` },
          { status: 500 }
        );
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err) {
    console.error("Error in /api/portal:", err);
    return NextResponse.json({ error: "Erro interno." }, { status: 500 });
  }
}
