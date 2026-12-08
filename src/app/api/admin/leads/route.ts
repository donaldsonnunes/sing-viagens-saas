import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import { buildSupabaseServerHeaders, SUPABASE_URL } from "@/lib/db";

/**
 * GET /api/admin/leads
 * Painel de Inteligência de Leads First-Party, GeoIP, UTMs e Timeline de Intenções
 * para o módulo CRM (/admin/crm). Protegido por RBAC (crm / gerenciamento).
 */
export async function GET(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const headers = buildSupabaseServerHeaders();
    const [profilesRes, eventsRes, alertsRes] = await Promise.all([
      fetch(
        `${SUPABASE_URL}/rest/v1/visitor_profiles?select=*&order=lead_score.desc,last_seen_at.desc&limit=200`,
        { headers, cache: "no-store" }
      ),
      fetch(
        `${SUPABASE_URL}/rest/v1/lead_events?select=*&order=created_at.desc&limit=400`,
        { headers, cache: "no-store" }
      ),
      fetch(
        `${SUPABASE_URL}/rest/v1/price_alerts?select=*&order=created_at.desc&limit=100`,
        { headers, cache: "no-store" }
      ),
    ]);

    const profileRows: any[] = profilesRes.ok ? await profilesRes.json() : [];
    const eventRows: any[] = eventsRes.ok ? await eventsRes.json() : [];
    const alertRows: any[] = alertsRes.ok ? await alertsRes.json() : [];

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

      if (p.last_route_searched) {
        routeCounter.set(
          p.last_route_searched,
          (routeCounter.get(p.last_route_searched) || 0) + 1
        );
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

    const summary = {
      totalVisitors: profiles.length,
      identifiedLeads: profiles.filter(
        (p) => Boolean(p.customerWhatsapp) || Boolean(p.userEmail)
      ).length,
      vipLeads: profiles.filter((p) => p.leadTier === "VIP").length,
      hotLeads: profiles.filter((p) => p.leadTier === "QUENTE").length,
      businessClassIntent: profiles.filter((p) => p.searchedBusinessClass).length,
      groupIntent: profiles.filter((p) => p.maxPassengersSearched >= 3).length,
      totalAlerts: Array.isArray(alertRows) ? alertRows.length : 0,
      topCities: topOf(cityCounter),
      topSources: topOf(sourceCounter),
      topRoutes: topOf(routeCounter),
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
