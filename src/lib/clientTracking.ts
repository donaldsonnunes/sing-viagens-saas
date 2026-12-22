"use client";

import type { LeadEventType } from "@/lib/leadIntelligence";

export interface CookieConsentState {
  decided: boolean;
  analytics: boolean;
  marketing: boolean;
  updatedAt: string;
}

export interface AttributionSnapshot {
  firstUtmSource: string;
  firstUtmMedium: string;
  firstUtmCampaign: string;
  firstUtmContent: string;
  lastUtmSource: string;
  lastUtmMedium: string;
  lastUtmCampaign: string;
  gclid: string;
  fbclid: string;
  firstReferrer: string;
}

export interface VisitorGeoSuggestion {
  city: string;
  region: string;
  country: string;
  suggestedOriginIata: string;
}

const VISITOR_ID_KEY = "sing_vid";
const CONSENT_KEY = "sing_cookie_consent";
const ATTRIBUTION_KEY = "sing_attribution";
const GEO_CACHE_KEY = "sing_geo_suggestion";

function readCookie(name: string): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : "";
}

function writeCookie(name: string, value: string, maxAgeDays = 365) {
  if (typeof document === "undefined") return;
  const maxAge = maxAgeDays * 86400;
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax`;
}

export function getOrCreateVisitorId(): string {
  if (typeof window === "undefined") return "";
  try {
    let vid = localStorage.getItem(VISITOR_ID_KEY) || readCookie(VISITOR_ID_KEY);
    if (!vid || vid.length < 8) {
      vid =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? `sv_${crypto.randomUUID()}`
          : `sv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    }
    localStorage.setItem(VISITOR_ID_KEY, vid);
    writeCookie(VISITOR_ID_KEY, vid, 365);
    return vid;
  } catch {
    return "";
  }
}

export function getCookieConsent(): CookieConsentState {
  if (typeof window === "undefined") {
    return { decided: false, analytics: false, marketing: false, updatedAt: "" };
  }
  try {
    const raw = localStorage.getItem(CONSENT_KEY) || readCookie(CONSENT_KEY);
    if (!raw) {
      return { decided: false, analytics: false, marketing: false, updatedAt: "" };
    }
    const parsed = JSON.parse(raw);
    return {
      decided: Boolean(parsed?.decided),
      analytics: Boolean(parsed?.analytics),
      marketing: Boolean(parsed?.marketing),
      updatedAt: String(parsed?.updatedAt || ""),
    };
  } catch {
    return { decided: false, analytics: false, marketing: false, updatedAt: "" };
  }
}

export function saveCookieConsent(consent: {
  analytics: boolean;
  marketing: boolean;
}): CookieConsentState {
  const next: CookieConsentState = {
    decided: true,
    analytics: consent.analytics,
    marketing: consent.marketing,
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    try {
      const serialized = JSON.stringify(next);
      localStorage.setItem(CONSENT_KEY, serialized);
      writeCookie(CONSENT_KEY, serialized, 365);
      window.dispatchEvent(new CustomEvent("sing-consent-change", { detail: next }));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function openCookiePreferencesModal() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("sing-open-cookie-prefs"));
  }
}

export function getAttributionSnapshot(): AttributionSnapshot {
  const empty: AttributionSnapshot = {
    firstUtmSource: "",
    firstUtmMedium: "",
    firstUtmCampaign: "",
    firstUtmContent: "",
    lastUtmSource: "",
    lastUtmMedium: "",
    lastUtmCampaign: "",
    gclid: "",
    fbclid: "",
    firstReferrer: "",
  };
  if (typeof window === "undefined") return empty;
  try {
    const raw = localStorage.getItem(ATTRIBUTION_KEY);
    if (!raw) return empty;
    return { ...empty, ...JSON.parse(raw) };
  } catch {
    return empty;
  }
}

export function captureAttributionFromWindow(): AttributionSnapshot {
  const current = getAttributionSnapshot();
  if (typeof window === "undefined") return current;
  try {
    const params = new URLSearchParams(window.location.search);
    const utmSource = (params.get("utm_source") || "").trim().slice(0, 120);
    const utmMedium = (params.get("utm_medium") || "").trim().slice(0, 120);
    const utmCampaign = (params.get("utm_campaign") || "").trim().slice(0, 160);
    const utmContent = (params.get("utm_content") || "").trim().slice(0, 160);
    const gclid = (params.get("gclid") || "").trim().slice(0, 160);
    const fbclid = (params.get("fbclid") || "").trim().slice(0, 160);

    let referrerHost = "";
    if (document.referrer) {
      try {
        const refUrl = new URL(document.referrer);
        if (!refUrl.hostname.includes("singviagens.com.br") && refUrl.hostname !== window.location.hostname) {
          referrerHost = refUrl.hostname.slice(0, 160);
        }
      } catch {
        // ignore invalid referrer
      }
    }

    const inferredSource =
      utmSource ||
      (gclid ? "google_ads" : fbclid ? "meta_ads" : referrerHost ? referrerHost : "");

    const next: AttributionSnapshot = {
      firstUtmSource: current.firstUtmSource || inferredSource,
      firstUtmMedium: current.firstUtmMedium || utmMedium || (gclid || fbclid ? "cpc" : referrerHost ? "referral" : ""),
      firstUtmCampaign: current.firstUtmCampaign || utmCampaign,
      firstUtmContent: current.firstUtmContent || utmContent,
      lastUtmSource: inferredSource || current.lastUtmSource,
      lastUtmMedium: utmMedium || current.lastUtmMedium,
      lastUtmCampaign: utmCampaign || current.lastUtmCampaign,
      gclid: gclid || current.gclid,
      fbclid: fbclid || current.fbclid,
      firstReferrer: current.firstReferrer || referrerHost,
    };

    localStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(next));
    return next;
  } catch {
    return current;
  }
}

export async function fetchVisitorGeoSuggestion(): Promise<VisitorGeoSuggestion | null> {
  if (typeof window === "undefined") return null;
  try {
    const cached = sessionStorage.getItem(GEO_CACHE_KEY);
    if (cached) {
      return JSON.parse(cached) as VisitorGeoSuggestion;
    }
    const res = await fetch("/api/geo", { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as VisitorGeoSuggestion;
    sessionStorage.setItem(GEO_CACHE_KEY, JSON.stringify(data));
    return data;
  } catch {
    return null;
  }
}

function getCurrentLocalIdentity(): {
  userId?: string;
  userEmail?: string;
  customerName?: string;
  customerWhatsapp?: string;
} {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem("sing_user");
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return {
      userId: parsed?.id || "",
      userEmail: parsed?.email || "",
      customerName: parsed?.name || "",
      customerWhatsapp: parsed?.phone || "",
    };
  } catch {
    return {};
  }
}

function fireExternalPixels(
  eventType: LeadEventType,
  metadata: Record<string, any>,
  consent: CookieConsentState
) {
  if (typeof window === "undefined") return;
  const win = window as any;

  // Google Analytics 4 (apenas se Analytics consentido)
  if (consent.analytics && typeof win.gtag === "function") {
    const gaMap: Record<LeadEventType, string> = {
      PAGE_VIEW: "page_view",
      SHOW_VIEW: "view_item",
      FLIGHT_SEARCH: "search",
      OFFER_CLICK: "select_item",
      WHATSAPP_CLICK: "contact",
      PRICE_ALERT_CREATED: "generate_lead",
      CHECKOUT_START: "begin_checkout",
      IDENTITY_LINKED: "login",
    };
    try {
      win.gtag("event", gaMap[eventType] || "sing_event", {
        ...metadata,
        currency: "BRL",
      });
    } catch {
      // ignore gtag error
    }
  }

  // Meta Pixel (apenas se Marketing consentido)
  if (consent.marketing && typeof win.fbq === "function") {
    try {
      if (eventType === "PAGE_VIEW") {
        win.fbq("track", "PageView");
      } else if (eventType === "SHOW_VIEW") {
        win.fbq("track", "ViewContent", {
          content_name: metadata.showTitle || metadata.pagePath || "Show Sing",
          content_category: "Shows e Festivais",
        });
      } else if (eventType === "FLIGHT_SEARCH") {
        win.fbq("track", "Search", {
          search_string: `${metadata.origin || ""}-${metadata.destination || ""}`,
          content_category: metadata.cabinClass || "ECONOMY",
        });
      } else if (eventType === "PRICE_ALERT_CREATED") {
        win.fbq("track", "Lead", {
          content_name: metadata.showOrEventName || `${metadata.origin}-${metadata.destination}`,
          currency: "BRL",
          value: Number(metadata.targetMaxPrice || 0) || undefined,
        });
      } else if (eventType === "WHATSAPP_CLICK") {
        win.fbq("track", "Contact", {
          content_name: metadata.source || "WhatsApp",
        });
      } else if (eventType === "CHECKOUT_START" || eventType === "OFFER_CLICK") {
        win.fbq("track", "InitiateCheckout", {
          currency: "BRL",
          value: Number(metadata.priceBrl || 0) || undefined,
          content_name: `${metadata.origin || ""}-${metadata.destination || ""}`,
        });
      }
    } catch {
      // ignore fbq error
    }
  }
}

export function isLoggedInAdminClient(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem("sing_user");
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return String(parsed?.role || "").toUpperCase() === "ADMIN";
  } catch {
    return false;
  }
}

let cachedHeadlessGpuFlag: boolean | null = null;

function hasHeadlessSoftwareGpu(): boolean {
  if (cachedHeadlessGpuFlag !== null) return cachedHeadlessGpuFlag;
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      (canvas.getContext("webgl") as WebGLRenderingContext | null) ||
      (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
    if (!gl) {
      cachedHeadlessGpuFlag = false;
      return false;
    }
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || "")
      : "";
    cachedHeadlessGpuFlag = /swiftshader|llvmpipe|mesa offscreen|software rasterizer/i.test(
      renderer
    );
    return cachedHeadlessGpuFlag;
  } catch {
    cachedHeadlessGpuFlag = false;
    return false;
  }
}

export function isAutomatedOrNonProdClient(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const host = String(window.location.hostname || "").toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".vercel.app") ||
      host.endsWith(".local")
    ) {
      return true;
    }
    if (String(window.location.pathname || "").startsWith("/admin")) {
      return true;
    }
    if (
      typeof document !== "undefined" &&
      (document as any).visibilityState === "prerender"
    ) {
      return true;
    }
    if (window.outerWidth === 0 && window.outerHeight === 0) {
      return true;
    }
    if (typeof navigator !== "undefined") {
      if ((navigator as any).webdriver === true) {
        return true;
      }
      if (Array.isArray(navigator.languages) && navigator.languages.length === 0) {
        return true;
      }
      const ua = String(navigator.userAgent || "");
      if (
        !ua ||
        /headlesschrome|puppeteer|playwright|selenium|phantomjs|webdriver|vercel|lighthouse|pagespeed|googlebot|google-inspectiontool|googleother|adsbot-google|storebot-google|bingbot|bingpreview|microsoftpreview|oai-searchbot|chatgpt-user|perplexitybot|claudebot|bytespider|petalbot|amazonbot|barkrowler|semrush|ahrefs|crawler|spider|\bbot\b/i.test(
          ua
        )
      ) {
        return true;
      }
    }
    if (hasHeadlessSoftwareGpu()) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function trackSingEvent(
  eventType: LeadEventType,
  metadata: Record<string, any> = {},
  explicitIdentity?: {
    userId?: string;
    userEmail?: string;
    customerName?: string;
    customerWhatsapp?: string;
  }
): Promise<void> {
  if (typeof window === "undefined") return;
  if (isLoggedInAdminClient() || isAutomatedOrNonProdClient()) return;
  try {
    const consent = getCookieConsent();
    const isTransactional =
      eventType === "PRICE_ALERT_CREATED" ||
      eventType === "CHECKOUT_START" ||
      eventType === "IDENTITY_LINKED";

    // Respeito à LGPD: eventos passivos só são gravados se Analytics foi aceito ou se ainda não recusou explicitamente
    const analyticsBlocked = consent.decided && !consent.analytics;
    if (!isTransactional && analyticsBlocked) {
      return;
    }

    const visitorId = getOrCreateVisitorId();
    if (!visitorId) return;

    const attribution = captureAttributionFromWindow();
    const localIdentity = getCurrentLocalIdentity();
    const identity = {
      userId: explicitIdentity?.userId || localIdentity.userId || "",
      userEmail: explicitIdentity?.userEmail || localIdentity.userEmail || "",
      customerName: explicitIdentity?.customerName || localIdentity.customerName || "",
      customerWhatsapp: explicitIdentity?.customerWhatsapp || localIdentity.customerWhatsapp || "",
    };

    fireExternalPixels(eventType, metadata, consent);

    const payload = {
      visitorId,
      eventType,
      pagePath: window.location.pathname || "/",
      metadata,
      attribution,
      identity,
      consent: {
        analytics: consent.analytics,
        marketing: consent.marketing,
      },
    };

    await fetch("/api/leads/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => null);
  } catch {
    // telemetry never breaks UX
  }
}
