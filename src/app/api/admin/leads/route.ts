import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import { buildSupabaseServerHeaders, SUPABASE_URL } from "@/lib/db";
import {
  isKnownDatacenterBotCity,
  isLikelyBotVisitorProfile,
} from "@/lib/leadIntelligence";
import type {
  AnalyticsActivityCategory,
  AnalyticsActivityRecord,
} from "@/lib/leadAnalyticsFilter";

function toBrazilDateIso(rawIsoOrDate?: string | Date | null): string {
  if (!rawIsoOrDate) return "";
  const d =
    rawIsoOrDate instanceof Date ? rawIsoOrDate : new Date(String(rawIsoOrDate));
  if (Number.isNaN(d.getTime())) {
    return String(rawIsoOrDate).slice(0, 10);
  }
  // Converte para horário de Brasília (UTC-3) para evitar virar o dia após 21h BRT
  const brtMs = d.getTime() - 3 * 60 * 60 * 1000;
  return new Date(brtMs).toISOString().slice(0, 10);
}

function toBrazilTimeLabel(rawIsoOrDate?: string | Date | null): string {
  if (!rawIsoOrDate) return "";
  const d =
    rawIsoOrDate instanceof Date ? rawIsoOrDate : new Date(String(rawIsoOrDate));
  if (Number.isNaN(d.getTime())) return "";
  const brtMs = d.getTime() - 3 * 60 * 60 * 1000;
  return new Date(brtMs).toISOString().slice(11, 16);
}

/**
 * GET /api/admin/leads
 * Painel de Inteligência de Leads First-Party, GeoIP, UTMs, Funil, Série Diária (14d),
 * Histórico de Cotações via Atendente, Gauges e Timeline de Intenções para /admin e /admin/crm.
 */
export async function GET(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const headers = buildSupabaseServerHeaders();
    const [
      profilesRes,
      eventsRes,
      alertsRes,
      assistedQuotesRes,
      assistedSearchHistoryRes,
    ] = await Promise.all([
      fetch(
        `${SUPABASE_URL}/rest/v1/visitor_profiles?select=*&order=lead_score.desc,last_seen_at.desc&limit=300`,
        { headers, cache: "no-store" }
      ),
      fetch(
        `${SUPABASE_URL}/rest/v1/lead_events?select=*&order=created_at.desc&limit=800`,
        { headers, cache: "no-store" }
      ),
      fetch(
        `${SUPABASE_URL}/rest/v1/price_alerts?select=*&order=created_at.desc&limit=200`,
        { headers, cache: "no-store" }
      ),
      fetch(
        `${SUPABASE_URL}/rest/v1/assisted_quotes?select=id,origin,destination,customer_name,contact_channel,created_at,status&order=created_at.desc&limit=400`,
        { headers, cache: "no-store" }
      ),
      fetch(
        `${SUPABASE_URL}/rest/v1/search_history?external_source=eq.ASSISTED_QUOTE&select=id,origin,destination,created_at&order=created_at.desc&limit=400`,
        { headers, cache: "no-store" }
      ),
    ]);

    const profileRowsRaw: any[] = profilesRes.ok ? await profilesRes.json() : [];
    const eventRowsRaw: any[] = eventsRes.ok ? await eventsRes.json() : [];
    const alertRows: any[] = alertsRes.ok ? await alertsRes.json() : [];
    const assistedQuoteRows: any[] = assistedQuotesRes.ok
      ? await assistedQuotesRes.json()
      : [];
    const assistedSearchRows: any[] = assistedSearchHistoryRes.ok
      ? await assistedSearchHistoryRes.json()
      : [];

    // Desconsidera robôs de indexação / crawlers de datacenters nas estatísticas
    const botVisitorIds = new Set<string>();
    const profileRows: any[] = [];
    for (const p of Array.isArray(profileRowsRaw) ? profileRowsRaw : []) {
      if (isLikelyBotVisitorProfile(p)) {
        if (p?.visitor_id) botVisitorIds.add(String(p.visitor_id));
      } else {
        profileRows.push(p);
      }
    }
    const eventRows: any[] = (Array.isArray(eventRowsRaw) ? eventRowsRaw : []).filter(
      (ev) => {
        const vid = String(ev?.visitor_id || "");
        if (vid && botVisitorIds.has(vid)) return false;
        if (
          ev?.event_type === "PAGE_VIEW" &&
          isKnownDatacenterBotCity(ev?.geo_city, "")
        ) {
          return false;
        }
        return true;
      }
    );

    const eventsByVisitor = new Map<string, any[]>();
    for (const ev of Array.isArray(eventRows) ? eventRows : []) {
      const vid = String(ev.visitor_id || "");
      if (!vid) continue;
      const list = eventsByVisitor.get(vid) || [];
      if (list.length < 15) {
        list.push({
          id: ev.id,
          eventType: ev.event_type,
          pagePath: ev.page_path || "/",
          metadata: ev.metadata || {},
          geoCity: ev.geo_city || "",
          geoRegion: ev.geo_region || "",
          utmSource: ev.utm_source || "",
          utmCampaign: ev.utm_campaign || "",
          createdAt: ev.created_at,
        });
        eventsByVisitor.set(vid, list);
      }
    }

    const alertsByVisitor = new Map<string, any[]>();
    for (const al of Array.isArray(alertRows) ? alertRows : []) {
      const vid = String(al.visitor_id || "");
      if (!vid) continue;
      const list = alertsByVisitor.get(vid) || [];
      list.push(al);
      alertsByVisitor.set(vid, list);
    }

    const cityCounter = new Map<string, number>();
    const sourceCounter = new Map<string, number>();
    const routeCounter = new Map<string, number>();
    const osCounter = new Map<string, number>();
    const deviceBreakdown = { mobile: 0, desktop: 0, tablet: 0 };
    const tierDistribution = { VIP: 0, QUENTE: 0, MORNO: 0, FRIO: 0 };

    const profiles = (Array.isArray(profileRows) ? profileRows : []).map((p) => {
      const cityLabel =
        p.geo_city && p.geo_region
          ? `${p.geo_city} (${p.geo_region})`
          : p.geo_city || p.geo_region || "";
      if (cityLabel) {
        cityCounter.set(cityLabel, (cityCounter.get(cityLabel) || 0) + 1);
      }
      const sourceLabel =
        p.first_utm_source || p.last_utm_source || p.first_referrer || "Direto / Orgânico";
      sourceCounter.set(sourceLabel, (sourceCounter.get(sourceLabel) || 0) + 1);

      const visitorHasSearchEvents = (eventsByVisitor.get(p.visitor_id) || []).some(
        (ev) => ev.eventType === "FLIGHT_SEARCH"
      );
      if (p.last_route_searched && !visitorHasSearchEvents) {
        routeCounter.set(
          p.last_route_searched,
          (routeCounter.get(p.last_route_searched) || 0) + 1
        );
      }

      const dev = String(p.device_type || "desktop").toLowerCase();
      if (dev === "mobile") deviceBreakdown.mobile += 1;
      else if (dev === "tablet") deviceBreakdown.tablet += 1;
      else deviceBreakdown.desktop += 1;

      const os = String(p.os_family || "Outro");
      osCounter.set(os, (osCounter.get(os) || 0) + 1);

      const tier = (p.lead_tier || "FRIO") as keyof typeof tierDistribution;
      if (tier in tierDistribution) {
        tierDistribution[tier] += 1;
      } else {
        tierDistribution.FRIO += 1;
      }

      const linkedAlerts = alertsByVisitor.get(p.visitor_id) || [];

      return {
        visitorId: p.visitor_id,
        userId: p.user_id || "",
        userEmail: p.user_email || "",
        customerName: p.customer_name || "",
        customerWhatsapp: p.customer_whatsapp || "",
        geoCity: p.geo_city || "",
        geoRegion: p.geo_region || "",
        geoCountry: p.geo_country || "BR",
        suggestedOriginIata: p.suggested_origin_iata || "",
        firstUtmSource: p.first_utm_source || "",
        firstUtmMedium: p.first_utm_medium || "",
        firstUtmCampaign: p.first_utm_campaign || "",
        lastUtmSource: p.last_utm_source || "",
        lastUtmCampaign: p.last_utm_campaign || "",
        gclid: p.gclid || "",
        fbclid: p.fbclid || "",
        firstReferrer: p.first_referrer || "",
        deviceType: p.device_type || "desktop",
        osFamily: p.os_family || "",
        totalPageviews: Number(p.total_pageviews || 0),
        totalSearches: Number(p.total_searches || 0),
        totalAlerts: Number(p.total_alerts || 0),
        totalWhatsappClicks: Number(p.total_whatsapp_clicks || 0),
        totalCheckoutStarts: Number(p.total_checkout_starts || 0),
        searchedBusinessClass: Boolean(p.searched_business_class),
        maxPassengersSearched: Number(p.max_passengers_searched || 1),
        lastRouteSearched: p.last_route_searched || "",
        lastEventInterest: p.last_event_interest || "",
        lastPath: p.last_path || "/",
        leadScore: Number(p.lead_score || 0),
        leadTier: p.lead_tier || "FRIO",
        consentAnalytics: Boolean(p.consent_analytics),
        consentMarketing: Boolean(p.consent_marketing),
        firstSeenAt: p.first_seen_at,
        lastSeenAt: p.last_seen_at,
        recentEvents: eventsByVisitor.get(p.visitor_id) || [],
        alertsCount: linkedAlerts.length,
      };
    });

    const topOf = (m: Map<string, number>, limit = 6) =>
      Array.from(m.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([label, count]) => ({ label, count }));

    // Série diária dos últimos 14 dias (em horário de Brasília BRT)
    const dailyMap = new Map<
      string,
      {
        date: string;
        label: string;
        pageviews: number;
        searches: number;
        assistedQuotes: number;
        alerts: number;
        whatsappClicks: number;
        checkoutStarts: number;
      }
    >();
    const todayBrtIso = toBrazilDateIso(new Date());
    const baseBrtMs = new Date(`${todayBrtIso}T12:00:00Z`).getTime();
    for (let i = 13; i >= 0; i--) {
      const iso = new Date(baseBrtMs - i * 86400000).toISOString().slice(0, 10);
      const dd = iso.slice(8, 10);
      const mm = iso.slice(5, 7);
      dailyMap.set(iso, {
        date: iso,
        label: `${dd}/${mm}`,
        pageviews: 0,
        searches: 0,
        assistedQuotes: 0,
        alerts: 0,
        whatsappClicks: 0,
        checkoutStarts: 0,
      });
    }
    const profileByVisitorId = new Map(
      profiles.map((p) => [String(p.visitorId || ""), p])
    );
    const activityRecords: AnalyticsActivityRecord[] = [];

    for (const ev of Array.isArray(eventRows) ? eventRows : []) {
      const iso = toBrazilDateIso(ev.created_at);
      const vid = String(ev?.visitor_id || "");
      const prof = vid ? profileByVisitorId.get(vid) : undefined;
      let evRouteKey = "";

      if (ev.event_type === "FLIGHT_SEARCH") {
        const orig = String(ev?.metadata?.origin || "").trim().toUpperCase();
        const dest = String(ev?.metadata?.destination || "").trim().toUpperCase();
        if (orig && dest) {
          evRouteKey = `${orig}-${dest}`;
          routeCounter.set(evRouteKey, (routeCounter.get(evRouteKey) || 0) + 1);
        }
      } else {
        const orig = String(
          ev?.metadata?.origin || ev?.metadata?.originIata || ""
        )
          .trim()
          .toUpperCase();
        const dest = String(
          ev?.metadata?.destination || ev?.metadata?.destinationIata || ""
        )
          .trim()
          .toUpperCase();
        if (orig && dest) {
          evRouteKey = `${orig}-${dest}`;
        } else if (prof?.lastRouteSearched) {
          evRouteKey = prof.lastRouteSearched;
        }
      }

      const bucket = dailyMap.get(iso);
      if (!bucket) continue;

      let category: AnalyticsActivityCategory | null = null;
      if (ev.event_type === "PAGE_VIEW" || ev.event_type === "SHOW_VIEW") {
        bucket.pageviews += 1;
        category = "PAGEVIEW";
      } else if (ev.event_type === "FLIGHT_SEARCH") {
        bucket.searches += 1;
        category = "SEARCH";
      } else if (ev.event_type === "PRICE_ALERT_CREATED") {
        bucket.alerts += 1;
        category = "ALERT";
      } else if (ev.event_type === "WHATSAPP_CLICK") {
        bucket.whatsappClicks += 1;
        category = "WHATSAPP";
      } else if (
        ev.event_type === "CHECKOUT_START" ||
        ev.event_type === "OFFER_CLICK"
      ) {
        bucket.checkoutStarts += 1;
        category = "CHECKOUT";
      }

      if (category) {
        const evCity =
          ev.geo_city && ev.geo_region
            ? `${ev.geo_city} (${ev.geo_region})`
            : ev.geo_city ||
              (prof?.geoCity && prof?.geoRegion
                ? `${prof.geoCity} (${prof.geoRegion})`
                : prof?.geoCity || "");
        const evSource =
          ev.utm_source ||
          prof?.firstUtmSource ||
          prof?.lastUtmSource ||
          prof?.firstReferrer ||
          "Direto / Orgânico";
        const actor =
          prof?.customerName ||
          prof?.userEmail ||
          prof?.customerWhatsapp ||
          "Visitante do Site";

        activityRecords.push({
          id: `ev-${ev.id}`,
          date: iso,
          dateLabel: bucket.label,
          timeLabel: toBrazilTimeLabel(ev.created_at),
          category,
          cityLabel: evCity,
          sourceLabel: evSource,
          routeKey: evRouteKey,
          actorLabel: actor,
          visitorId: vid || undefined,
        });
      }
    }

    // Contabiliza histórico de Cotações via Atendente (cotações registradas COT-* + pesquisas feitas em /admin/cotacoes sem duplicar mesma rota/dia)
    const registeredQuoteDayRouteKeys = new Set<string>();
    let totalAssistedQuotesCount = 0;

    for (const aq of Array.isArray(assistedQuoteRows) ? assistedQuoteRows : []) {
      const iso = toBrazilDateIso(aq?.created_at);
      const orig = String(aq?.origin || "").trim().toUpperCase();
      const dest = String(aq?.destination || "").trim().toUpperCase();
      const rKey = orig && dest ? `${orig}-${dest}` : "";
      totalAssistedQuotesCount += 1;
      if (rKey) {
        routeCounter.set(rKey, (routeCounter.get(rKey) || 0) + 1);
        if (iso) {
          registeredQuoteDayRouteKeys.add(`${iso}:${rKey}`);
        }
      }
      const bucket = dailyMap.get(iso);
      if (bucket) {
        bucket.assistedQuotes += 1;
        const channel = String(aq?.contact_channel || "WHATSAPP").toUpperCase();
        const custName = String(aq?.customer_name || "").trim();
        activityRecords.push({
          id: `aq-${aq.id}`,
          date: iso,
          dateLabel: bucket.label,
          timeLabel: toBrazilTimeLabel(aq.created_at),
          category: "ASSISTED_QUOTE",
          cityLabel: "",
          sourceLabel: `Atendente (${channel})`,
          routeKey: rKey,
          actorLabel: custName ? `${custName} • ${aq.id}` : String(aq.id),
          quoteId: String(aq.id),
        });
      }
    }

    const seenUnregisteredDayRoutes = new Set<string>();
    for (const sh of Array.isArray(assistedSearchRows) ? assistedSearchRows : []) {
      const iso = toBrazilDateIso(sh?.created_at);
      const orig = String(sh?.origin || "").trim().toUpperCase();
      const dest = String(sh?.destination || "").trim().toUpperCase();
      if (!orig || !dest || !iso) continue;
      const rKey = `${orig}-${dest}`;
      const dayRouteKey = `${iso}:${rKey}`;
      // Se já gerou cotação registrada COT-* nessa rota/dia ou já contou a pesquisa dessa rota no dia, não duplica
      if (
        registeredQuoteDayRouteKeys.has(dayRouteKey) ||
        seenUnregisteredDayRoutes.has(dayRouteKey)
      ) {
        continue;
      }
      seenUnregisteredDayRoutes.add(dayRouteKey);
      totalAssistedQuotesCount += 1;
      routeCounter.set(rKey, (routeCounter.get(rKey) || 0) + 1);
      const bucket = dailyMap.get(iso);
      if (bucket) {
        bucket.assistedQuotes += 1;
        activityRecords.push({
          id: `ash-${sh.id}`,
          date: iso,
          dateLabel: bucket.label,
          timeLabel: toBrazilTimeLabel(sh.created_at),
          category: "ASSISTED_QUOTE",
          cityLabel: "",
          sourceLabel: "Pesquisa Atendente",
          routeKey: rKey,
          actorLabel: "Simulação em Cotações Atendente",
        });
      }
    }

    activityRecords.sort((a, b) =>
      `${b.date}T${b.timeLabel}`.localeCompare(`${a.date}T${a.timeLabel}`)
    );

    const totalVisitors = profiles.length;
    const identifiedLeads = profiles.filter(
      (p) => Boolean(p.customerWhatsapp) || Boolean(p.userEmail)
    ).length;
    const vipLeads = tierDistribution.VIP;
    const hotLeads = tierDistribution.QUENTE;
    const avgLeadScore =
      totalVisitors > 0
        ? Math.round(
            profiles.reduce((sum, p) => sum + p.leadScore, 0) / totalVisitors
          )
        : 0;
    const identificationRatePct =
      totalVisitors > 0 ? Math.round((identifiedLeads / totalVisitors) * 100) : 0;
    const hotVipRatePct =
      totalVisitors > 0 ? Math.round(((vipLeads + hotLeads) / totalVisitors) * 100) : 0;
    const analyticsConsented = profiles.filter((p) => p.consentAnalytics).length;
    const marketingConsented = profiles.filter((p) => p.consentMarketing).length;
    const lgpdAnalyticsRatePct =
      totalVisitors > 0 ? Math.round((analyticsConsented / totalVisitors) * 100) : 0;
    const lgpdMarketingRatePct =
      totalVisitors > 0 ? Math.round((marketingConsented / totalVisitors) * 100) : 0;

    const visitorsWithSearch = profiles.filter((p) => p.totalSearches > 0).length;
    const visitorsWithAlert = profiles.filter((p) => p.totalAlerts > 0).length;
    const visitorsWithWhatsapp = profiles.filter((p) => p.totalWhatsappClicks > 0).length;
    const visitorsWithCheckout = profiles.filter((p) => p.totalCheckoutStarts > 0).length;

    const funnel = [
      { key: "visitors", label: "Visitantes", count: totalVisitors, pct: totalVisitors > 0 ? 100 : 0 },
      {
        key: "searches",
        label: "Pesquisaram Voo",
        count: visitorsWithSearch,
        pct: totalVisitors > 0 ? Math.round((visitorsWithSearch / totalVisitors) * 100) : 0,
      },
      {
        key: "alerts",
        label: "Ativaram Alerta",
        count: visitorsWithAlert,
        pct: totalVisitors > 0 ? Math.round((visitorsWithAlert / totalVisitors) * 100) : 0,
      },
      {
        key: "whatsapp",
        label: "Clicaram WhatsApp",
        count: visitorsWithWhatsapp,
        pct: totalVisitors > 0 ? Math.round((visitorsWithWhatsapp / totalVisitors) * 100) : 0,
      },
      {
        key: "checkout",
        label: "Oferta / Checkout",
        count: visitorsWithCheckout,
        pct: totalVisitors > 0 ? Math.round((visitorsWithCheckout / totalVisitors) * 100) : 0,
      },
    ];

    const alertSourceBreakdown = {
      homepage: 0,
      search_results: 0,
      other: 0,
    };
    for (const al of Array.isArray(alertRows) ? alertRows : []) {
      const ctx = String(al.source_context || "homepage").toLowerCase();
      if (ctx === "search_results") alertSourceBreakdown.search_results += 1;
      else if (ctx === "homepage") alertSourceBreakdown.homepage += 1;
      else alertSourceBreakdown.other += 1;
    }

    const summary = {
      totalVisitors,
      identifiedLeads,
      vipLeads,
      hotLeads,
      avgLeadScore,
      identificationRatePct,
      hotVipRatePct,
      lgpdAnalyticsRatePct,
      lgpdMarketingRatePct,
      businessClassIntent: profiles.filter((p) => p.searchedBusinessClass).length,
      groupIntent: profiles.filter((p) => p.maxPassengersSearched >= 3).length,
      totalAlerts: Array.isArray(alertRows) ? alertRows.length : 0,
      totalAssistedQuotes: totalAssistedQuotesCount,
      tierDistribution,
      funnel,
      deviceBreakdown,
      osBreakdown: topOf(osCounter, 5),
      alertSourceBreakdown,
      dailyTrend: Array.from(dailyMap.values()),
      topCities: topOf(cityCounter),
      topSources: topOf(sourceCounter),
      topRoutes: topOf(routeCounter),
      activityRecords,
    };

    const alerts = (Array.isArray(alertRows) ? alertRows : []).map((a) => ({
      id: a.id,
      customerName: a.customer_name || "",
      customerWhatsapp: a.customer_whatsapp || "",
      customerEmail: a.customer_email || "",
      showOrEventName: a.show_or_event_name || "",
      originIata: a.origin_iata || "",
      destinationIata: a.destination_iata || "",
      targetDepartureDate: a.target_departure_date || "",
      targetReturnDate: a.target_return_date || "",
      targetMonthOrDate: a.target_month_or_date || "",
      geoCity: a.geo_city || "",
      geoRegion: a.geo_region || "",
      utmSource: a.utm_source || "",
      utmCampaign: a.utm_campaign || "",
      sourceContext: a.source_context || "homepage",
      targetMaxPrice:
        a.target_max_price !== null && a.target_max_price !== undefined
          ? Number(a.target_max_price)
          : null,
      lowestSeenPrice:
        a.lowest_seen_price !== null && a.lowest_seen_price !== undefined
          ? Number(a.lowest_seen_price)
          : null,
      alertTriggered: Boolean(a.alert_triggered),
      status: a.status || "NOVO",
      createdAt: a.created_at,
    }));

    return NextResponse.json({
      ok: true,
      summary,
      profiles,
      alerts,
    });
  } catch (err) {
    console.error("Failed to load CRM leads intelligence:", err);
    return NextResponse.json(
      { ok: false, error: "Falha ao carregar inteligência de leads." },
      { status: 500 }
    );
  }
}
