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
  /headlesschrome|puppeteer|playwright|selenium|phantomjs|webdriver|vercel|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|datadog|checkly|statuscake|newrelic|googlebot|google-inspectiontool|googleother|google-read-aloud|storebot-google|adsbot-google|mediapartners-google|apis-google|feedfetcher-google|bingbot|bingpreview|microsoftpreview|adidxbot|msnbot|applebot|facebookexternalhit|meta-externalagent|twitterbot|linkedinbot|slackbot|discordbot|telegrambot|whatsapp|semrush|ahrefs|mj12bot|dotbot|barkrowler|dataforseobot|serpstatbot|screaming frog|sitebulb|yandex|baiduspider|duckduckbot|gptbot|oai-searchbot|chatgpt-user|perplexitybot|perplexity|claudebot|anthropic-ai|claude-web|cohere-ai|bytespider|petalbot|amazonbot|censys|shodan|zgrab|nuclei|crawler|spider|\bbot\b|curl\/|wget\/|python-requests|python-httpx|aiohttp|axios\/|node-fetch|undici|go-http-client|okhttp|scrapy|libwww-perl|postmanruntime/i;

/**
 * ASNs (Autonomous System Numbers) de provedores de Cloud / Hosting / Datacenters / Proxies
 * injetados pela Vercel no header `x-vercel-ip-as-number`.
 * Indexadores (Google WRS em Council Bluffs, Bing Preview em Glenview, crawlers na AWS Boardman/Ashburn, etc.)
 * originam-se desses ASNs de servidor, nunca de operadoras residenciais/móveis.
 */
export const CLOUD_DATACENTER_ASNS = new Set<string>([
  "15169", // Google LLC / Google Cloud / Google WRS (Council Bluffs IA, The Dalles OR)
  "396982", // Google Cloud Platform
  "8075", // Microsoft Corporation / Azure / Bing Preview (Glenview IL, Boydton VA, Quincy WA)
  "8068", // Microsoft Corp
  "8069", // Microsoft Corp
  "16509", // Amazon.com / AWS (Boardman OR, Ashburn VA, Dublin)
  "14618", // Amazon AES / AWS
  "14061", // DigitalOcean (Santa Clara CA, NYC, FRA)
  "24940", // Hetzner Online
  "16276", // OVH SAS
  "13335", // Cloudflare
  "63949", // Linode / Akamai Connected Cloud
  "20940", // Akamai
  "20473", // Choopa / Vultr
  "9009", // M247 (Scraper Proxies)
  "212238", // Datacamp Limited
  "206092", // Tesonet / Oxylabs (Vilnius LT)
  "54113", // Fastly
  "32934", // Meta / Facebook Crawler
  "31898", // Oracle Cloud
  "45102", // Alibaba Cloud
  "132203", // Tencent Cloud
  "55960", // Huawei Cloud
  "36352", // ColoCrossing
  "46606", // Unified Layer
  "53667", // FranTech / BuyVM
  "12876", // Scaleway
  "51167", // Contabo
  "47583", // Hostinger
  "14907", // Equinix
  "6939", // Hurricane Electric
]);

/**
 * Cidades-sede clássicas de fazendas de servidores e robôs de indexação nos EUA/Europa
 * (ex.: Council Bluffs/IA = Google Datacenter, Boardman/OR = AWS us-west-2, Glenview/IL = Bing Preview,
 * Ashburn/VA = AWS us-east-1, Santa Clara & San Jose/CA = Silicon Valley Cloud, Vilnius/LT = Scraper Farm).
 */
export const DATACENTER_BOT_CITIES = new Set<string>([
  "council bluffs",
  "boardman",
  "the dalles",
  "glenview",
  "ashburn",
  "boydton",
  "quincy",
  "santa clara",
  "san jose",
  "des moines",
  "west des moines",
  "north charleston",
  "lenoir",
  "pryor",
  "new albany",
  "papillion",
  "altoona",
  "hillsboro",
  "cheyenne",
  "vilnius",
  "falkenstein",
  "roubaix",
  "gravelines",
]);

export function isKnownDatacenterBotCity(city?: string | null, country?: string | null): boolean {
  const normCity = normalizeGeoText(city || "");
  if (!normCity) return false;
  const upperCountry = String(country || "").trim().toUpperCase();
  if (upperCountry === "BR") return false;
  return DATACENTER_BOT_CITIES.has(normCity);
}

/**
 * Identifica perfis anônimos sem nenhuma intenção real de viagem (0 buscas, 0 alertas,
 * 0 cliques em WhatsApp, 0 checkouts, sem e-mail/WhatsApp) originados de cidades de datacenters
 * ou containers Linux estrangeiros de 1 único pageview (típicos robôs de indexação/scraping).
 */
export function isLikelyBotVisitorProfile(profile: {
  geo_city?: string | null;
  geo_country?: string | null;
  os_family?: string | null;
  user_email?: string | null;
  customer_whatsapp?: string | null;
  total_pageviews?: number | null;
  total_searches?: number | null;
  total_alerts?: number | null;
  total_whatsapp_clicks?: number | null;
  total_checkout_starts?: number | null;
}): boolean {
  const hasIdentity =
    Boolean(String(profile.user_email || "").trim()) ||
    Boolean(String(profile.customer_whatsapp || "").trim());
  if (hasIdentity) return false;

  const realIntentCount =
    Number(profile.total_searches || 0) +
    Number(profile.total_alerts || 0) +
    Number(profile.total_whatsapp_clicks || 0) +
    Number(profile.total_checkout_starts || 0);
  if (realIntentCount > 0) return false;

  const country = String(profile.geo_country || "BR").trim().toUpperCase();
  if (country === "BR") return false;

  if (isKnownDatacenterBotCity(profile.geo_city, country)) {
    return true;
  }

  // Containers Linux estrangeiros anônimos com apenas 1 pageview passivo e zero interação
  const os = String(profile.os_family || "").toLowerCase();
  const pvs = Number(profile.total_pageviews || 0);
  if (os === "linux" && pvs <= 1) {
    return true;
  }

  return false;
}

/**
 * Detecta tráfego automatizado (bots, crawlers de indexação como Google WRS / Bing Preview,
 * ASNs de cloud datacenters, navegadores headless, testes locais e previews *.vercel.app)
 * para não poluir as estatísticas de leads e GeoIP.
 */
export function isAutomatedOrBotTraffic(
  userAgent: string,
  headers?: Headers | null,
  options?: { isHumanIntentEvent?: boolean }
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

    // Para pageviews passivos (sem busca de voo, alerta, clique em WhatsApp ou login),
    // bloqueia ASNs de Cloud/Datacenters e cidades-sede de fazendas de indexação!
    if (!options?.isHumanIntentEvent) {
      const rawAsn = safeDecodeHeader(headers.get("x-vercel-ip-as-number")).replace(/^AS/i, "");
      if (rawAsn && CLOUD_DATACENTER_ASNS.has(rawAsn)) {
        return { isAutomated: true, reason: `CLOUD_DATACENTER_ASN_${rawAsn}` };
      }

      const city = safeDecodeHeader(headers.get("x-vercel-ip-city"));
      const country = safeDecodeHeader(headers.get("x-vercel-ip-country")).toUpperCase();
      if (isKnownDatacenterBotCity(city, country)) {
        return { isAutomated: true, reason: "DATACENTER_BOT_CITY" };
      }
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
