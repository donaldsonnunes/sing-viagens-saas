import { NextResponse } from "next/server";
import { buildSupabaseServerHeaders, SUPABASE_URL } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/authSession";
import {
  calculateLeadScore,
  extractVercelGeoFromHeaders,
  isAutomatedOrBotTraffic,
  parseUserAgentContext,
  type LeadEventType,
} from "@/lib/leadIntelligence";

const ALLOWED_EVENTS = new Set<LeadEventType>([
  "PAGE_VIEW",
  "SHOW_VIEW",
  "FLIGHT_SEARCH",
  "OFFER_CLICK",
  "WHATSAPP_CLICK",
  "PRICE_ALERT_CREATED",
  "CHECKOUT_START",
  "IDENTITY_LINKED",
]);

function cleanStr(v: unknown, max = 160): string {
  return String(v ?? "").trim().slice(0, max);
}

/**
 * POST /api/leads/track
 * Recebe eventos first-party de navegação, buscas, cliques e identificação,
 * enriquece automaticamente com Vercel GeoIP + Dispositivo + Lead Scoring
 * e executa Identity Stitching em public.visitor_profiles + public.lead_events.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const visitorId = cleanStr(body?.visitorId, 80);
    const rawEventType = cleanStr(body?.eventType, 40) as LeadEventType;

    if (!visitorId || !ALLOWED_EVENTS.has(rawEventType)) {
      return NextResponse.json({ ok: false, error: "Evento inválido." }, { status: 400 });
    }

    const pagePath = cleanStr(body?.pagePath || "/", 220);
    const metadata =
      body?.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)
        ? body.metadata
        : {};
    const attribution =
      body?.attribution && typeof body.attribution === "object" ? body.attribution : {};
    const clientIdentity =
      body?.identity && typeof body.identity === "object" ? body.identity : {};
    const consent = body?.consent && typeof body.consent === "object" ? body.consent : {};

    const session = getSessionFromRequest(request);
    if (session?.role === "ADMIN") {
      return NextResponse.json({ ok: true, skipped: "ADMIN_SESSION" });
    }
    if (pagePath.startsWith("/admin")) {
      return NextResponse.json({ ok: true, skipped: "ADMIN_PATH" });
    }
    const userAgent = request.headers.get("user-agent") || "";
    const isHumanIntentEvent =
      rawEventType === "FLIGHT_SEARCH" ||
      rawEventType === "PRICE_ALERT_CREATED" ||
      rawEventType === "WHATSAPP_CLICK" ||
      rawEventType === "CHECKOUT_START" ||
      rawEventType === "OFFER_CLICK" ||
      rawEventType === "IDENTITY_LINKED" ||
      Boolean(
        session?.email ||
          cleanStr(clientIdentity.userEmail, 160) ||
          cleanStr(clientIdentity.customerWhatsapp, 40)
      );
    const botCheck = isAutomatedOrBotTraffic(userAgent, request.headers, {
      isHumanIntentEvent,
    });
    if (botCheck.isAutomated) {
      return NextResponse.json({ ok: true, skipped: botCheck.reason || "AUTOMATED_TRAFFIC" });
    }
    const geo = extractVercelGeoFromHeaders(request.headers);
    const device = parseUserAgentContext(userAgent);

    const headers = buildSupabaseServerHeaders();

    // 1. Buscar perfil existente (se houver) para merge seguro (Identity Stitching)
    const existingRes = await fetch(
      `${SUPABASE_URL}/rest/v1/visitor_profiles?visitor_id=eq.${encodeURIComponent(visitorId)}&select=*&limit=1`,
      { headers, cache: "no-store" }
    );
    const existingRows = existingRes.ok ? await existingRes.json() : [];
    const existing = Array.isArray(existingRows) && existingRows.length > 0 ? existingRows[0] : null;

    const mergedUserId =
      cleanStr(session?.userId, 80) ||
      cleanStr(clientIdentity.userId, 80) ||
      cleanStr(existing?.user_id, 80);
    const mergedEmail = (
      cleanStr(session?.email, 160) ||
      cleanStr(clientIdentity.userEmail, 160) ||
      cleanStr(existing?.user_email, 160)
    ).toLowerCase();

    // Se o e-mail vinculado pertencer a um ADMIN (ex.: retorno OAuth antes do cookie), ignora telemetria
    if (mergedEmail) {
      const adminCheckRes = await fetch(
        `${SUPABASE_URL}/rest/v1/users?email=eq.${encodeURIComponent(mergedEmail)}&role=eq.ADMIN&select=id&limit=1`,
        { headers, cache: "no-store" }
      );
      if (adminCheckRes.ok) {
        const adminRows = await adminCheckRes.json();
        if (Array.isArray(adminRows) && adminRows.length > 0) {
          return NextResponse.json({ ok: true, skipped: "ADMIN_EMAIL" });
        }
      }
    }
    const mergedName =
      cleanStr(clientIdentity.customerName, 120) ||
      cleanStr(session?.name, 120) ||
      cleanStr(existing?.customer_name, 120);
    const mergedWhatsapp =
      cleanStr(clientIdentity.customerWhatsapp, 40) ||
      cleanStr(existing?.customer_whatsapp, 40);

    const nextPageviews =
      Number(existing?.total_pageviews || 0) +
      (rawEventType === "PAGE_VIEW" || rawEventType === "SHOW_VIEW" ? 1 : 0);
    const nextSearches =
      Number(existing?.total_searches || 0) + (rawEventType === "FLIGHT_SEARCH" ? 1 : 0);
    const nextAlerts =
      Number(existing?.total_alerts || 0) + (rawEventType === "PRICE_ALERT_CREATED" ? 1 : 0);
    const nextWhatsappClicks =
      Number(existing?.total_whatsapp_clicks || 0) + (rawEventType === "WHATSAPP_CLICK" ? 1 : 0);
    const nextCheckoutStarts =
      Number(existing?.total_checkout_starts || 0) +
      (rawEventType === "CHECKOUT_START" || rawEventType === "OFFER_CLICK" ? 1 : 0);

    const cabinMeta = cleanStr(metadata.cabinClass, 30).toUpperCase();
    const searchedBusiness =
      Boolean(existing?.searched_business_class) || cabinMeta === "BUSINESS";

    const paxCountMeta = Number(metadata.passengersCount || 0);
    const maxPassengers = Math.max(
      1,
      Number(existing?.max_passengers_searched || 1),
      Number.isFinite(paxCountMeta) ? Math.min(20, Math.floor(paxCountMeta)) : 1
    );

    const routeOrigin = cleanStr(metadata.origin, 10).toUpperCase();
    const routeDest = cleanStr(metadata.destination, 10).toUpperCase();
    const lastRoute =
      routeOrigin && routeDest
        ? `${routeOrigin}-${routeDest}`
        : cleanStr(existing?.last_route_searched, 30);

    const eventInterestMeta = cleanStr(
      metadata.showOrEventName || metadata.showTitle || "",
      140
    );
    const lastEventInterest =
      eventInterestMeta ||
      (rawEventType === "SHOW_VIEW" && pagePath.startsWith("/shows/")
        ? pagePath.replace("/shows/", "").replace(/-/g, " ").slice(0, 140)
        : cleanStr(existing?.last_event_interest, 140));

    const scoreResult = calculateLeadScore({
      customerWhatsapp: mergedWhatsapp,
      userEmail: mergedEmail,
      totalPageviews: nextPageviews,
      totalSearches: nextSearches,
      totalAlerts: nextAlerts,
      totalWhatsappClicks: nextWhatsappClicks,
      totalCheckoutStarts: nextCheckoutStarts,
      searchedBusinessClass: searchedBusiness,
      maxPassengersSearched: maxPassengers,
      lastEventInterest,
    });

    const nowIso = new Date().toISOString();
    const profilePayload = {
      visitor_id: visitorId,
      user_id: mergedUserId,
      user_email: mergedEmail,
      customer_name: mergedName,
      customer_whatsapp: mergedWhatsapp,
      geo_city: geo.city || cleanStr(existing?.geo_city, 100),
      geo_region: geo.region || cleanStr(existing?.geo_region, 20),
      geo_country: geo.country || cleanStr(existing?.geo_country, 10) || "BR",
      suggested_origin_iata:
        geo.suggestedOriginIata || cleanStr(existing?.suggested_origin_iata, 10),
      first_utm_source:
        cleanStr(existing?.first_utm_source, 120) || cleanStr(attribution.firstUtmSource, 120),
      first_utm_medium:
        cleanStr(existing?.first_utm_medium, 120) || cleanStr(attribution.firstUtmMedium, 120),
      first_utm_campaign:
        cleanStr(existing?.first_utm_campaign, 160) || cleanStr(attribution.firstUtmCampaign, 160),
      first_utm_content:
        cleanStr(existing?.first_utm_content, 160) || cleanStr(attribution.firstUtmContent, 160),
      last_utm_source:
        cleanStr(attribution.lastUtmSource, 120) || cleanStr(existing?.last_utm_source, 120),
      last_utm_medium:
        cleanStr(attribution.lastUtmMedium, 120) || cleanStr(existing?.last_utm_medium, 120),
      last_utm_campaign:
        cleanStr(attribution.lastUtmCampaign, 160) || cleanStr(existing?.last_utm_campaign, 160),
      gclid: cleanStr(attribution.gclid, 160) || cleanStr(existing?.gclid, 160),
      fbclid: cleanStr(attribution.fbclid, 160) || cleanStr(existing?.fbclid, 160),
      first_referrer:
        cleanStr(existing?.first_referrer, 160) || cleanStr(attribution.firstReferrer, 160),
      device_type: device.deviceType,
      os_family: device.osFamily,
      total_pageviews: nextPageviews,
      total_searches: nextSearches,
      total_alerts: nextAlerts,
      total_whatsapp_clicks: nextWhatsappClicks,
      total_checkout_starts: nextCheckoutStarts,
      searched_business_class: searchedBusiness,
      max_passengers_searched: maxPassengers,
      last_route_searched: lastRoute,
      last_event_interest: lastEventInterest,
      last_path: pagePath,
      lead_score: scoreResult.score,
      lead_tier: scoreResult.tier,
      consent_analytics: Boolean(consent.analytics ?? existing?.consent_analytics ?? false),
      consent_marketing: Boolean(consent.marketing ?? existing?.consent_marketing ?? false),
      first_seen_at: existing?.first_seen_at || nowIso,
      last_seen_at: nowIso,
    };

    // Upsert visitor_profiles
    await fetch(`${SUPABASE_URL}/rest/v1/visitor_profiles?on_conflict=visitor_id`, {
      method: "POST",
      headers: buildSupabaseServerHeaders({
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify(profilePayload),
    });

    // Append event row
    await fetch(`${SUPABASE_URL}/rest/v1/lead_events`, {
      method: "POST",
      headers: buildSupabaseServerHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        visitor_id: visitorId,
        event_type: rawEventType,
        page_path: pagePath,
        metadata,
        geo_city: geo.city || cleanStr(existing?.geo_city, 100),
        geo_region: geo.region || cleanStr(existing?.geo_region, 20),
        utm_source: cleanStr(attribution.lastUtmSource || attribution.firstUtmSource, 120),
        utm_campaign: cleanStr(attribution.lastUtmCampaign || attribution.firstUtmCampaign, 160),
        created_at: nowIso,
      }),
    });

    return NextResponse.json({
      ok: true,
      leadScore: scoreResult.score,
      leadTier: scoreResult.tier,
    });
  } catch (err) {
    console.error("Failed to track lead event:", err);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
