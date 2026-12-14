/**
 * Inteligência de Leads First-Party, Vercel GeoIP, Sugestão de Origem IATA,
 * Análise de Dispositivo e Lead Scoring Determinístico (v4.7.0).
 */

export interface VercelGeoInfo {
  city: string;
  region: string;
  country: string;
  latitude?: string;
  longitude?: string;
  suggestedOriginIata: string;
}

export interface DeviceContext {
  deviceType: "mobile" | "tablet" | "desktop";
  osFamily: string;
}

export type LeadTier = "FRIO" | "MORNO" | "QUENTE" | "VIP";

export interface LeadScoreInput {
  customerWhatsapp?: string;
  userEmail?: string;
  totalPageviews?: number;
  totalSearches?: number;
  totalAlerts?: number;
  totalWhatsappClicks?: number;
  totalCheckoutStarts?: number;
  searchedBusinessClass?: boolean;
  maxPassengersSearched?: number;
  lastEventInterest?: string;
}

export interface LeadScoreResult {
  score: number;
  tier: LeadTier;
  signals: string[];
}

export type LeadEventType =
  | "PAGE_VIEW"
  | "SHOW_VIEW"
  | "FLIGHT_SEARCH"
  | "OFFER_CLICK"
  | "WHATSAPP_CLICK"
  | "PRICE_ALERT_CREATED"
  | "CHECKOUT_START"
  | "IDENTITY_LINKED";

const CITY_TO_IATA: Array<{ match: string; iata: string }> = [
  { match: "sao paulo", iata: "SAO" },
  { match: "guarulhos", iata: "GRU" },
  { match: "campinas", iata: "VCP" },
  { match: "ribeirao preto", iata: "RAO" },
  { match: "sao jose do rio preto", iata: "SJP" },
  { match: "rio de janeiro", iata: "RIO" },
  { match: "niteroi", iata: "RIO" },
  { match: "belo horizonte", iata: "CNF" },
  { match: "contagem", iata: "CNF" },
  { match: "uberlandia", iata: "UDI" },
  { match: "curitiba", iata: "CWB" },
  { match: "foz do iguacu", iata: "IGU" },
  { match: "londrina", iata: "LDB" },
  { match: "maringa", iata: "MGF" },
  { match: "porto alegre", iata: "POA" },
  { match: "gramado", iata: "POA" },
  { match: "caxias do sul", iata: "CXJ" },
  { match: "florianopolis", iata: "FLN" },
  { match: "navegantes", iata: "NVT" },
  { match: "balneario camboriu", iata: "NVT" },
  { match: "blumenau", iata: "NVT" },
  { match: "joinville", iata: "JOI" },
  { match: "brasilia", iata: "BSB" },
  { match: "goiania", iata: "GYN" },
  { match: "vitoria", iata: "VIX" },
  { match: "vila velha", iata: "VIX" },
  { match: "salvador", iata: "SSA" },
  { match: "porto seguro", iata: "BPS" },
  { match: "ilheus", iata: "IOS" },
  { match: "recife", iata: "REC" },
  { match: "olinda", iata: "REC" },
  { match: "fortaleza", iata: "FOR" },
  { match: "natal", iata: "NAT" },
  { match: "maceio", iata: "MCZ" },
  { match: "joao pessoa", iata: "JPA" },
  { match: "aracaju", iata: "AJU" },
  { match: "sao luis", iata: "SLZ" },
  { match: "teresina", iata: "THE" },
  { match: "manaus", iata: "MAO" },
  { match: "belem", iata: "BEL" },
  { match: "cuiaba", iata: "CGB" },
  { match: "campo grande", iata: "CGR" },
  { match: "palmas", iata: "PMW" },
  { match: "porto velho", iata: "PVH" },
  { match: "rio branco", iata: "RBR" },
  { match: "macapa", iata: "MCP" },
  { match: "boa vista", iata: "BVB" },
  { match: "lisboa", iata: "LIS" },
  { match: "lisbon", iata: "LIS" },
  { match: "porto", iata: "OPO" },
  { match: "miami", iata: "MIA" },
  { match: "orlando", iata: "MCO" },
  { match: "new york", iata: "NYC" },
  { match: "london", iata: "LON" },
  { match: "madrid", iata: "MAD" },
  { match: "paris", iata: "PAR" },
  { match: "buenos aires", iata: "BUE" },
  { match: "santiago", iata: "SCL" },
];

const BR_STATE_TO_IATA: Record<string, string> = {
  SP: "SAO",
  RJ: "RIO",
  MG: "CNF",
  ES: "VIX",
  PR: "CWB",
  SC: "FLN",
  RS: "POA",
  DF: "BSB",
  GO: "GYN",
  MT: "CGB",
  MS: "CGR",
  BA: "SSA",
  PE: "REC",
  CE: "FOR",
  RN: "NAT",
  AL: "MCZ",
  PB: "JPA",
  SE: "AJU",
  MA: "SLZ",
  PI: "THE",
  AM: "MAO",
  PA: "BEL",
  TO: "PMW",
  RO: "PVH",
  AC: "RBR",
  AP: "MCP",
  RR: "BVB",
};

function normalizeGeoText(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function safeDecodeHeader(value: string | null): string {
  if (!value) return "";
  try {
    return decodeURIComponent(value).trim();
  } catch {
    return value.trim();
  }
}

export function suggestOriginIataFromGeo(
  city: string,
  region: string,
  country = "BR"
): string {
  const normCity = normalizeGeoText(city);
  if (normCity) {
    for (const entry of CITY_TO_IATA) {
      if (normCity === entry.match || normCity.includes(entry.match)) {
        return entry.iata;
      }
    }
  }
  const upperCountry = String(country || "BR").trim().toUpperCase();
  const upperRegion = String(region || "").trim().toUpperCase();
  if (upperCountry === "BR" && upperRegion && BR_STATE_TO_IATA[upperRegion]) {
    return BR_STATE_TO_IATA[upperRegion];
  }
  if (upperCountry === "PT") return "LIS";
  if (upperCountry === "US") return "MIA";
  if (upperCountry === "AR") return "BUE";
  if (upperCountry === "CL") return "SCL";
  return "";
}

export function extractVercelGeoFromHeaders(headers: Headers): VercelGeoInfo {
  const city = safeDecodeHeader(headers.get("x-vercel-ip-city"));
  const region = safeDecodeHeader(headers.get("x-vercel-ip-country-region")).toUpperCase();
  const country = (safeDecodeHeader(headers.get("x-vercel-ip-country")) || "BR").toUpperCase();
  const latitude = safeDecodeHeader(headers.get("x-vercel-ip-latitude")) || undefined;
  const longitude = safeDecodeHeader(headers.get("x-vercel-ip-longitude")) || undefined;
  const suggestedOriginIata = suggestOriginIataFromGeo(city, region, country);

  return {
    city,
    region,
    country,
    latitude,
    longitude,
    suggestedOriginIata,
  };
}

export function parseUserAgentContext(userAgent: string): DeviceContext {
  const ua = String(userAgent || "");
  const lower = ua.toLowerCase();

  let deviceType: "mobile" | "tablet" | "desktop" = "desktop";
  if (/ipad|tablet|playbook|silk|(android(?!.*mobi))/i.test(ua)) {
    deviceType = "tablet";
  } else if (/iphone|ipod|android.*mobile|windows phone|blackberry|mobile/i.test(ua)) {
    deviceType = "mobile";
  }

  let osFamily = "Outro";
  if (/iphone|ipad|ipod/i.test(ua)) {
    osFamily = "iOS";
  } else if (lower.includes("android")) {
    osFamily = "Android";
  } else if (lower.includes("windows")) {
    osFamily = "Windows";
  } else if (lower.includes("mac os") || lower.includes("macintosh")) {
    osFamily = "macOS";
  } else if (lower.includes("linux")) {
    osFamily = "Linux";
  }

  return { deviceType, osFamily };
}

const BOT_OR_AUTOMATION_UA_REGEX =
  /headlesschrome|puppeteer|playwright|selenium|phantomjs|webdriver|vercel|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|datadog|checkly|statuscake|newrelic|googlebot|bingbot|applebot|facebookexternalhit|meta-externalagent|twitterbot|linkedinbot|slackbot|discordbot|telegrambot|whatsapp|semrush|ahrefs|mj12bot|dotbot|yandex|baiduspider|duckduckbot|gptbot|claudebot|bytespider|petalbot|amazonbot|crawler|spider|\bbot\b|curl\/|wget\/|python-requests|axios\/|node-fetch|undici|go-http-client|postmanruntime/i;

/**
 * Detecta tráfego automatizado (bots, crawlers, navegadores headless como o
 * screenshot pós-deploy da Vercel em San Jose/CA, testes locais e previews *.vercel.app)
 * para não poluir as estatísticas de leads e GeoIP.
 */
export function isAutomatedOrBotTraffic(
  userAgent: string,
  headers?: Headers | null
): { isAutomated: boolean; reason?: string } {
  const ua = String(userAgent || "").trim();
  if (!ua || ua.length < 15) {
    return { isAutomated: true, reason: "EMPTY_OR_SHORT_UA" };
  }
  if (BOT_OR_AUTOMATION_UA_REGEX.test(ua)) {
    return { isAutomated: true, reason: "BOT_OR_HEADLESS_UA" };
  }

  if (headers) {
    const purpose = String(
      headers.get("sec-purpose") || headers.get("purpose") || headers.get("x-purpose") || ""
    ).toLowerCase();
    if (purpose.includes("prefetch") || purpose.includes("preview")) {
      return { isAutomated: true, reason: "PREFETCH_OR_PREVIEW" };
    }

    const host = String(
      headers.get("x-forwarded-host") || headers.get("host") || ""
    )
      .toLowerCase()
      .split(":")[0];
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".vercel.app") ||
      host.endsWith(".local")
    ) {
      return { isAutomated: true, reason: "NON_PROD_HOST" };
    }

    const vercelEnv = String(headers.get("x-vercel-env") || "").toLowerCase();
    if (vercelEnv && vercelEnv !== "production") {
      return { isAutomated: true, reason: "VERCEL_NON_PROD_ENV" };
    }
  }

  return { isAutomated: false };
}

export function calculateLeadScore(input: LeadScoreInput): LeadScoreResult {
  let score = 0;
  const signals: string[] = [];

  const hasWhatsapp = String(input.customerWhatsapp || "").replace(/\D/g, "").length >= 10;
  const hasEmail = String(input.userEmail || "").includes("@");

  if (hasWhatsapp) {
    score += 25;
    signals.push("WhatsApp identificado");
  } else if (hasEmail) {
    score += 18;
    signals.push("E-mail identificado");
  }

  if ((input.totalCheckoutStarts || 0) > 0) {
    score += 25;
    signals.push("Iniciou checkout");
  }

  if ((input.totalAlerts || 0) > 0) {
    score += 20;
    signals.push("Alerta de tarifa ativo");
  }

  if ((input.totalWhatsappClicks || 0) > 0) {
    score += 15;
    signals.push("Clicou no WhatsApp");
  }

  if (input.searchedBusinessClass) {
    score += 20;
    signals.push("Interesse Classe Executiva");
  }

  if ((input.maxPassengersSearched || 1) >= 3) {
    score += 15;
    signals.push(`Grupo (${input.maxPassengersSearched} pax)`);
  }

  const searches = input.totalSearches || 0;
  if (searches >= 4) {
    score += 15;
    signals.push(`${searches} buscas realizadas`);
  } else if (searches >= 2) {
    score += 10;
    signals.push(`${searches} buscas realizadas`);
  } else if (searches === 1) {
    score += 5;
  }

  if (String(input.lastEventInterest || "").trim().length >= 3) {
    score += 10;
    signals.push("Interesse em Show/Evento");
  }

  if ((input.totalPageviews || 0) >= 3) {
    score += 5;
  }

  const capped = Math.min(100, Math.max(0, score));
  let tier: LeadTier = "FRIO";
  if (capped >= 75) {
    tier = "VIP";
  } else if (capped >= 50) {
    tier = "QUENTE";
  } else if (capped >= 25) {
    tier = "MORNO";
  }

  return { score: capped, tier, signals };
}
