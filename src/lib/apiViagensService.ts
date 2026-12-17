import crypto from "crypto";
import { findAirportByIata, type Airport } from "@/data/airports";
import {
  type AirlineKey,
  type PricingRuleConfig,
  buildSupabaseServerHeaders,
  SUPABASE_URL,
  logExternalApiTestToSupabase,
} from "@/lib/db";
import {
  type FlightOfferResult,
  type FlightSearchParams,
  filterOffersBySeatAvailability,
  getRequiredSeatsCount,
  searchAndCompareFlights,
} from "@/lib/flightEngine";
import {
  filterProvidersUsingRouteIntelligence,
  getRouteIntelligence,
  recordRouteSearchOutcome,
} from "@/lib/routeIntelligence";

/**
 * ============================================================================
 * APIVIAGENS (https://api.apiviagens.com.br) — GATEWAY DE OTIMIZAÇÃO DE CUSTOS
 * ============================================================================
 * Regras oficiais da API consideradas neste serviço:
 * 1. "Cada busca com resultado consome créditos da sua conta; gerar uma reserva é grátis."
 * 2. "Um programa por requisição, via provider: smiles, azul, aadvantage, latam, tarifado, tap, azulpelomundo."
 * 3. "A oferta (offer_id) expira em ~1h." -> Cache ativo de 50 minutos preserva o offer_id válido
 *    para reserva gratuita em POST /v1/airfares/book sem gastar nova busca.
 * 4. Ida e volta consolidada na mesma chamada (return_date / roundtrip_combined) economiza 50%.
 */

export type ApiViagensProvider =
  | "smiles"
  | "azul"
  | "aadvantage"
  | "latam"
  | "tarifado"
  | "tap"
  | "azulpelomundo";

export type SearchOptimizationStrategy =
  | "CASH_FIRST" // 1 crédito: Consulta apenas 'tarifado' primeiro; milhas sob demanda
  | "SMART_ECONOMY" // 2 a 3 créditos (Padrão): 'tarifado' + top 2 programas ideais da rota
  | "ALL_ELIGIBLE" // 4 a 5 créditos: Todos os programas que operam a rota (bloqueia os incompatíveis)
  | "CUSTOM"; // Apenas os providers escolhidos manualmente pelo agente/usuário

export const ALL_APIVIAGENS_PROVIDERS: ApiViagensProvider[] = [
  "tarifado",
  "latam",
  "smiles",
  "azul",
  "tap",
  "aadvantage",
  "azulpelomundo",
];

export const APIVIAGENS_BASE_URL =
  process.env.APIVIAGENS_BASE_URL || "https://api.apiviagens.com.br";

/**
 * Validade do cache:
 * - Ofertas tarifadas (offer_id expira em ~60 min na API): guardamos por 50 min (3.000.000 ms)
 *   garantindo que o POST /v1/airfares/book (grátis) ainda funcione com o offer_id em cache.
 * - Buscas exploratórias de milhas: guardamos por 2 horas (7.200.000 ms).
 */
export const OFFER_CACHE_TTL_MS = 50 * 60 * 1000; // 50 minutos
export const MILES_CACHE_TTL_MS = 120 * 60 * 1000; // 120 minutos
export const CREDITS_PER_PROVIDER_SEARCH = 25; // Retornado por GET /v1/account (25 créditos = R$ 0,25)
export const BRL_PER_CREDIT = 0.01; // 1 crédito = R$ 0,01 (25 créditos = R$ 0,25 por busca com resultado)
export const MAX_CONCURRENT_APIVIAGENS = 5; // Retornado por GET /v1/account (max_concurrent: 5)

// Cache Negativo (15 min): Quando um provider retorna "Sem resultado" ou "timeout" (como no print da Smiles),
// a APIVIAGENS não cobra créditos, mas demora ~15s para dar timeout. Guardar o "Sem resultado" por 15 min
// evita travar a tela do próximo usuário esperando o mesmo timeout e poupa o limite max_concurrent: 5!
export const NEGATIVE_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutos

const globalForNegativeCache = globalThis as unknown as {
  __singApiViagensNegativeCache?: Map<string, number>;
};

const negativeProviderCache =
  globalForNegativeCache.__singApiViagensNegativeCache ||
  (globalForNegativeCache.__singApiViagensNegativeCache = new Map());

export interface RouteProviderSelection {
  routeType: "DOMESTIC_BR" | "SOUTH_AMERICA" | "NORTH_AMERICA" | "EUROPE" | "OTHER_INTL";
  queriedProviders: ApiViagensProvider[];
  skippedProviders: {
    provider: ApiViagensProvider;
    reason: string;
  }[];
  creditsUsedEstimate: number;
  creditsSavedByFilter: number;
}

export interface ApiViagensOptimizationTelemetry {
  cacheKey: string;
  cacheHit: boolean;
  cacheAgeSeconds: number;
  cacheExpiresInSeconds: number;
  liveApiConnected: boolean;
  strategyApplied: SearchOptimizationStrategy;
  roundTripConsolidated: boolean;
  routeClassification: RouteProviderSelection["routeType"];
  queriedProviders: ApiViagensProvider[];
  skippedProviders: { provider: ApiViagensProvider; reason: string }[];
  creditsConsumedThisCall: number;
  creditsSavedThisCall: number;
  totalSessionCreditsConsumed: number;
  totalSessionCreditsSaved: number;
  totalSessionCacheHits: number;
}

export interface PreSearchCalendarDay {
  date: string;
  dayOfWeekLabel: string;
  estimatedLowestSingBRL: number;
  estimatedLowestMiles: number;
  bestProviderHint: ApiViagensProvider;
  isCheapestInWindow: boolean;
  isSelectedDate: boolean;
  source: "CACHE_REAL" | "FIXED_COST_MATRIX";
}

export interface ApiViagensBookingPassenger {
  first_name: string;
  last_name: string;
  age_group: "ADT" | "CHD" | "INF";
  birth_date: string; // AAAA-MM-DD
  gender: "M" | "F";
  cpf: string;
}

export interface ApiViagensBookingContact {
  name: string;
  email: string;
  country_code: string;
  area_code: string;
  number: string;
}

export interface ApiViagensBookRequest {
  offer_id: string;
  passengers: ApiViagensBookingPassenger[];
  contacts: ApiViagensBookingContact[];
}

export interface ApiViagensBookResponse {
  locator: string;
  status: string;
  total: number;
  emission_deadline: string;
  mode: "LIVE_APIVIAGENS" | "SANDBOX_FALLBACK";
  creditsConsumed: 0; // Reserva é sempre grátis na APIVIAGENS
}

interface CacheEntry<T> {
  key: string;
  data: T;
  returnData?: FlightOfferResult[];
  createdAtMs: number;
  expiresAtMs: number;
  providers: ApiViagensProvider[];
  isLiveData?: boolean;
}

// Estado global persistido no processo Node.js (evita perda em HMR no Next.js dev)
const globalForApiViagens = globalThis as unknown as {
  __singApiViagensCacheV2?: Map<string, CacheEntry<FlightOfferResult[]>>;
  __singApiViagensLegIndexV2?: Map<string, CacheEntry<FlightOfferResult[]>>;
  __singApiViagensMonthlyIndex?: Map<string, PreSearchCalendarDay[]>;
  __singApiViagensInFlightV2?: Map<
    string,
    Promise<{ offers: FlightOfferResult[]; returnOffers: FlightOfferResult[] }>
  >;
  __singApiViagensMetrics?: {
    creditsConsumed: number;
    creditsSaved: number;
    cacheHits: number;
    intersectionHits: number;
    requestsCoalesced: number;
  };
};

const searchCache =
  globalForApiViagens.__singApiViagensCacheV2 ||
  (globalForApiViagens.__singApiViagensCacheV2 = new Map());

// Índice Atômico por Trecho Direcional: (origin|destination|date|cabin) -> permite interseção entre buscas diferentes!
const legInventoryIndex =
  globalForApiViagens.__singApiViagensLegIndexV2 ||
  (globalForApiViagens.__singApiViagensLegIndexV2 = new Map());

// Índice Mensal Completo (30/31 dias): (origin|destination|YYYY-MM|cabin) -> armazena o mês inteiro da rota!
const monthlyRouteIndex =
  globalForApiViagens.__singApiViagensMonthlyIndex ||
  (globalForApiViagens.__singApiViagensMonthlyIndex = new Map());

const inFlightRequests =
  globalForApiViagens.__singApiViagensInFlightV2 ||
  (globalForApiViagens.__singApiViagensInFlightV2 = new Map());

const sessionMetrics =
  globalForApiViagens.__singApiViagensMetrics ||
  (globalForApiViagens.__singApiViagensMetrics = {
    creditsConsumed: 0,
    creditsSaved: 0,
    cacheHits: 0,
    intersectionHits: 0,
    requestsCoalesced: 0,
  });

function getApiCredentials(overrideKey?: string, overrideSecret?: string) {
  const apiKey = (overrideKey || process.env.APIVIAGENS_API_KEY || "").trim();
  const apiSecret = (overrideSecret || process.env.APIVIAGENS_API_SECRET || "").trim();
  return {
    apiKey,
    apiSecret,
    isConfigured: Boolean(apiKey && apiSecret),
  };
}

function buildAuthHeaders(apiKey: string, apiSecret: string): Record<string, string> {
  return {
    "X-Api-Key": apiKey,
    "X-Api-Secret": apiSecret,
    Accept: "application/json",
  };
}

function findAirportInfo(iata: string): Airport | undefined {
  return findAirportByIata(iata) || undefined;
}

/**
 * ============================================================================
 * CAMADA 1: ROTEADOR INTELIGENTE DE PROVIDERS POR MALHA AÉREA
 * ============================================================================
 * Evita disparar buscas nos 7 providers quando parte deles não opera ou não
 * possui tabela competitiva na rota pesquisada.
 */
export function selectOptimalProvidersForRoute(
  originIata: string,
  destinationIata: string,
  strategy: SearchOptimizationStrategy = "SMART_ECONOMY",
  customProviders?: ApiViagensProvider[]
): RouteProviderSelection {
  const orig = findAirportInfo(originIata);
  const dest = findAirportInfo(destinationIata);

  const isOrigBR = !orig || orig.country === "Brasil";
  const isDestBR = !dest || dest.country === "Brasil";

  let routeType: RouteProviderSelection["routeType"] = "OTHER_INTL";
  if (isOrigBR && isDestBR) {
    routeType = "DOMESTIC_BR";
  } else if (
    orig?.country === "Argentina" ||
    dest?.country === "Argentina" ||
    orig?.country === "Chile" ||
    dest?.country === "Chile"
  ) {
    routeType = "SOUTH_AMERICA";
  } else if (orig?.country === "EUA" || dest?.country === "EUA") {
    routeType = "NORTH_AMERICA";
  } else if (
    ["Portugal", "Espanha", "França", "Reino Unido", "Bélgica"].includes(
      orig?.country || ""
    ) ||
    ["Portugal", "Espanha", "França", "Reino Unido", "Bélgica"].includes(
      dest?.country || ""
    )
  ) {
    routeType = "EUROPE";
  }

  // Matriz de elegibilidade real por região geográfica
  const eligibilityMap: Record<
    RouteProviderSelection["routeType"],
    {
      economyTop: ApiViagensProvider[];
      allEligible: ApiViagensProvider[];
      blocked: { provider: ApiViagensProvider; reason: string }[];
    }
  > = {
    DOMESTIC_BR: {
      economyTop: ["tarifado", "latam", "smiles"],
      allEligible: ["tarifado", "latam", "smiles", "azul"],
      blocked: [
        {
          provider: "tap",
          reason: "TAP Miles&Go não opera voos domésticos dentro do Brasil",
        },
        {
          provider: "aadvantage",
          reason: "AAdvantage não emite malha doméstica nacional rentável",
        },
        {
          provider: "azulpelomundo",
          reason: "Azul Pelo Mundo (Interline) é exclusivo para rotas internacionais",
        },
      ],
    },
    SOUTH_AMERICA: {
      economyTop: ["tarifado", "latam", "smiles"],
      allEligible: ["tarifado", "latam", "smiles", "azul"],
      blocked: [
        {
          provider: "tap",
          reason: "Rota sul-americana sem operação TAP (hub Lisboa)",
        },
        {
          provider: "aadvantage",
          reason: "Maior eficiência concentrada em LATAM Pass e Smiles na América do Sul",
        },
        {
          provider: "azulpelomundo",
          reason: "Rota coberta diretamente por LATAM/Smiles com menor taxa",
        },
      ],
    },
    NORTH_AMERICA: {
      economyTop: ["tarifado", "aadvantage", "latam"],
      allEligible: ["tarifado", "aadvantage", "latam", "azul", "smiles", "azulpelomundo"],
      blocked: [
        {
          provider: "tap",
          reason: "Rota Brasil-EUA não utiliza hub europeu TAP",
        },
      ],
    },
    EUROPE: {
      economyTop: ["tarifado", "tap", "latam"],
      allEligible: ["tarifado", "tap", "latam", "smiles", "azulpelomundo", "azul"],
      blocked: [
        {
          provider: "aadvantage",
          reason: "AAdvantage focado em hubs EUA; Europa prioriza TAP/LATAM/Smiles",
        },
      ],
    },
    OTHER_INTL: {
      economyTop: ["tarifado", "latam", "smiles"],
      allEligible: ["tarifado", "latam", "smiles", "tap", "aadvantage", "azulpelomundo"],
      blocked: [
        {
          provider: "azul",
          reason: "Substituído por azulpelomundo para alianças internacionais",
        },
      ],
    },
  };

  const rule = eligibilityMap[routeType];
  let queriedProviders: ApiViagensProvider[] = [];

  if (strategy === "CUSTOM" && Array.isArray(customProviders) && customProviders.length > 0) {
    queriedProviders = customProviders;
  } else if (strategy === "CASH_FIRST") {
    queriedProviders = ["tarifado"];
  } else if (strategy === "SMART_ECONOMY") {
    queriedProviders = rule.economyTop;
  } else {
    queriedProviders = rule.allEligible;
  }

  const skippedProviders: { provider: ApiViagensProvider; reason: string }[] = [];
  for (const p of ALL_APIVIAGENS_PROVIDERS) {
    if (!queriedProviders.includes(p)) {
      const blockedRule = rule.blocked.find((b) => b.provider === p);
      skippedProviders.push({
        provider: p,
        reason:
          blockedRule?.reason ||
          (strategy === "CASH_FIRST"
            ? "Poupado pelo modo Cash-First (cotação de milhas sob demanda)"
            : "Poupado pelo filtro Smart Economy (prioriza top 3 da rota)"),
      });
    }
  }

  const creditsUsedEstimate = queriedProviders.length;
  const creditsSavedByFilter = Math.max(
    0,
    ALL_APIVIAGENS_PROVIDERS.length - creditsUsedEstimate
  );

  return {
    routeType,
    queriedProviders,
    skippedProviders,
    creditsUsedEstimate,
    creditsSavedByFilter,
  };
}

/**
 * ============================================================================
 * CAMADA 2 & 3: CACHE COM TTL DE 50 MINUTOS + DESDUPLICAÇÃO EM VOO (COALESCING)
 * ============================================================================
 */
export function buildNormalizedSearchCacheKey(
  params: FlightSearchParams,
  providers: ApiViagensProvider[]
): string {
  const childrenCount = params.childrenAges.filter((a) => a >= 2).length;
  const infantsCount = params.childrenAges.filter((a) => a < 2).length;
  const rawKey = [
    params.origin.trim().toUpperCase(),
    params.destination.trim().toUpperCase(),
    params.departureDate.trim(),
    params.tripType === "ROUND_TRIP" ? (params.returnDate || "").trim() : "ONEWAY",
    `ADT:${params.adults}`,
    `CHD:${childrenCount}`,
    `INF:${infantsCount}`,
    params.cabinClass,
    [...providers].sort().join(","),
  ].join("|");

  const hash = crypto.createHash("sha256").update(rawKey).digest("hex").slice(0, 16);
  return `apivg_${params.origin}_${params.destination}_${params.departureDate}_${hash}`;
}

function mapProviderToAirlineKey(provider: ApiViagensProvider): AirlineKey {
  switch (provider) {
    case "smiles":
      return "GOL";
    case "azul":
    case "azulpelomundo":
      return "AZUL";
    case "tap":
      return "TAP";
    case "aadvantage":
      return "AMERICAN";
    case "latam":
    case "tarifado":
    default:
      return "LATAM";
  }
}

/**
 * Executa uma chamada HTTP real para um provider na APIVIAGENS (/v1/flights ou /v1/airfares)
 */
async function fetchSingleProviderFromApiViagens(params: {
  searchParams: FlightSearchParams;
  provider: ApiViagensProvider;
  apiKey: string;
  apiSecret: string;
}): Promise<any> {
  const { searchParams, provider, apiKey, apiSecret } = params;
  const children = searchParams.childrenAges.filter((a) => a >= 2).length;
  const infants = searchParams.childrenAges.filter((a) => a < 2).length;

  // Se for tarifado, priorizamos /v1/airfares que já devolve offer_id pronto para reserva combinada
  if (provider === "tarifado") {
    const query = new URLSearchParams({
      origin: searchParams.origin.toUpperCase(),
      destination: searchParams.destination.toUpperCase(),
      departure_date: searchParams.departureDate,
      trip_type:
        searchParams.tripType === "ROUND_TRIP" && searchParams.returnDate
          ? "roundtrip_combined"
          : "oneway",
      adults: String(searchParams.adults),
    });
    if (searchParams.tripType === "ROUND_TRIP" && searchParams.returnDate) {
      query.set("return_date", searchParams.returnDate);
    }
    if (children > 0) query.set("children", String(children));
    if (infants > 0) query.set("infants", String(infants));
    if (searchParams.cabinClass) {
      query.set("cabin", searchParams.cabinClass.toLowerCase());
    }

    const url = `${APIVIAGENS_BASE_URL}/v1/airfares?${query.toString()}`;
    const res = await fetch(url, {
      method: "GET",
      headers: buildAuthHeaders(apiKey, apiSecret),
      cache: "no-store",
    });

    if (!res.ok) {
      throw new Error(`APIVIAGENS /v1/airfares HTTP ${res.status}`);
    }
    return { provider, endpoint: "/v1/airfares", payload: await res.json() };
  }

  // Demais programas: /v1/flights consolidando ida e volta (return_date) em 1 única requisição
  const query = new URLSearchParams({
    origin: searchParams.origin.toUpperCase(),
    destination: searchParams.destination.toUpperCase(),
    departure_date: searchParams.departureDate,
    provider,
    adults: String(searchParams.adults),
  });
  if (searchParams.tripType === "ROUND_TRIP" && searchParams.returnDate) {
    query.set("return_date", searchParams.returnDate);
  }
  if (children > 0) query.set("children", String(children));
  if (infants > 0) query.set("infants", String(infants));
  if (searchParams.cabinClass) {
    query.set("cabin", searchParams.cabinClass.toLowerCase());
  }

  const url = `${APIVIAGENS_BASE_URL}/v1/flights?${query.toString()}`;
  const res = await fetch(url, {
    method: "GET",
    headers: buildAuthHeaders(apiKey, apiSecret),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`APIVIAGENS /v1/flights (${provider}) HTTP ${res.status}`);
  }
  return { provider, endpoint: "/v1/flights", payload: await res.json() };
}

function formatIsoTime(isoDate?: string, refDepartureIso?: string): string {
  if (!isoDate || !isoDate.includes("T")) return isoDate || "08:30";
  const [datePart, timePart] = isoDate.split("T");
  const hhmm = timePart.slice(0, 5);
  if (refDepartureIso && refDepartureIso.includes("T")) {
    const depDatePart = refDepartureIso.split("T")[0];
    if (datePart > depDatePart) {
      return `${hhmm} (+1)`;
    }
  }
  return hhmm;
}

function formatDurationObj(dur: any): string {
  if (!dur) return "03h 05m";
  if (typeof dur === "string") return dur;
  const h = String(Number(dur.hours || 0)).padStart(2, "0");
  const m = String(Number(dur.minutes || 0)).padStart(2, "0");
  return `${h}h ${m}m`;
}

function extractFlightsArrayFromPayload(
  payload: any,
  provider: ApiViagensProvider
): any[] {
  const fromNestedProvider =
    payload?.providers?.[provider]?.list_flights?.departure;
  if (Array.isArray(fromNestedProvider)) return fromNestedProvider;
  if (Array.isArray(payload?.list_flights?.departure)) {
    return payload.list_flights.departure;
  }
  if (Array.isArray(payload?.combined)) return payload.combined;
  if (Array.isArray(payload?.outbound)) return payload.outbound;
  return [];
}

function extractReturnFlightsArrayFromPayload(
  payload: any,
  provider: ApiViagensProvider
): any[] {
  const nested = payload?.providers?.[provider]?.list_flights;
  if (Array.isArray(nested?.return)) return nested.return;
  if (Array.isArray(nested?.back)) return nested.back;
  if (Array.isArray(nested?.inbound)) return nested.inbound;
  if (Array.isArray(payload?.list_flights?.return)) return payload.list_flights.return;
  if (Array.isArray(payload?.list_flights?.back)) return payload.list_flights.back;
  if (Array.isArray(payload?.list_flights?.inbound)) return payload.list_flights.inbound;
  if (Array.isArray(payload?.inbound)) return payload.inbound;
  if (Array.isArray(payload?.return)) return payload.return;
  return [];
}

function parseApiViagensAvailableSeats(f: any, legObj?: any): number | null {
  const candidates = [
    legObj?.available_seats,
    legObj?.seats_available,
    legObj?.remaining_seats,
    legObj?.availableSeats,
    f?.available_seats,
    f?.seats_available,
    f?.remaining_seats,
    f?.numberOfBookableSeats,
    f?.availableSeats,
    f?.seats,
    f?.raw_pricing?.available_seats,
    f?.raw_pricing?.seats_available,
  ];
  for (const val of candidates) {
    if (val === null || val === undefined || val === "") continue;
    const n = Number(val);
    if (Number.isFinite(n) && n >= 0) {
      return Math.floor(n);
    }
  }
  return null;
}

function buildConnectionsFromSegments(segments: any[]) {
  if (!Array.isArray(segments) || segments.length <= 1) return [];
  const conns = [];
  for (let i = 0; i < segments.length - 1; i++) {
    const segA = segments[i];
    const segB = segments[i + 1];
    const rawStop =
      segA?.destination || segA?.arrival?.airport || segB?.origin || segB?.departure?.airport || "";
    const code = (
      typeof rawStop === "string"
        ? rawStop
        : rawStop && typeof rawStop === "object"
        ? String(rawStop.iata || rawStop.code || rawStop.iataCode || "")
        : ""
    )
      .trim()
      .toUpperCase();
    if (!code) continue;
    const airportInfo = findAirportInfo(code);
    const arrIso = segA?.arrive_at || segA?.arrival?.date;
    const depIso = segB?.depart_at || segB?.departure?.date;
    const arrMs = arrIso ? new Date(arrIso).getTime() : NaN;
    const depMs = depIso ? new Date(depIso).getTime() : NaN;
    const layoverMins =
      !isNaN(arrMs) && !isNaN(depMs) && depMs > arrMs
        ? Math.round((depMs - arrMs) / 60000)
        : 75;
    conns.push({
      airportCode: code,
      city: airportInfo?.city || code,
      airportName: airportInfo?.name || `Aeroporto ${code}`,
      layoverDuration: formatDurationMinutes(layoverMins),
      arrivalAtConnection: formatIsoTime(arrIso),
      departureFromConnection: formatIsoTime(depIso),
      changeAircraft: true,
    });
  }
  return conns;
}

function buildSimulatedSplitOffers(
  searchParams: FlightSearchParams,
  pricingConfig: PricingRuleConfig
): { outboundOffers: FlightOfferResult[]; returnOffers: FlightOfferResult[] } {
  const oneWayOut = searchAndCompareFlights(
    { ...searchParams, tripType: "ONE_WAY" },
    pricingConfig
  ).map((offer, idx) => ({
    ...offer,
    id: `af_out_${offer.operatingAirlineCode.toLowerCase()}_${searchParams.origin}${
      searchParams.destination
    }_${idx + 1}`,
    legDirection: "OUTBOUND" as const,
    priceScope: "PER_LEG" as const,
  }));

  if (searchParams.tripType !== "ROUND_TRIP") {
    return { outboundOffers: oneWayOut, returnOffers: [] };
  }

  const oneWayRet = searchAndCompareFlights(
    {
      ...searchParams,
      origin: searchParams.destination,
      destination: searchParams.origin,
      departureDate: searchParams.returnDate || searchParams.departureDate,
      returnDate: undefined,
      tripType: "ONE_WAY",
    },
    pricingConfig
  ).map((offer, idx) => ({
    ...offer,
    id: `af_ret_${offer.operatingAirlineCode.toLowerCase()}_${searchParams.destination}${
      searchParams.origin
    }_${idx + 1}`,
    legDirection: "RETURN" as const,
    priceScope: "PER_LEG" as const,
  }));

  return { outboundOffers: oneWayOut, returnOffers: oneWayRet };
}

function mapIataAirlineToKey(iataCode?: string, fallback: AirlineKey = "LATAM"): AirlineKey {
  switch ((iataCode || "").trim().toUpperCase()) {
    case "LA":
    case "JJ":
      return "LATAM";
    case "G3":
      return "GOL";
    case "AD":
      return "AZUL";
    case "TP":
      return "TAP";
    case "IB":
      return "IBERIA";
    case "AA":
      return "AMERICAN";
    case "AF":
      return "AIRFRANCE";
    default:
      return fallback;
  }
}

function formatDurationMinutes(minutes?: number): string {
  if (!minutes || !Number.isFinite(minutes)) return "03h 05m";
  const h = String(Math.floor(minutes / 60)).padStart(2, "0");
  const m = String(Math.round(minutes % 60)).padStart(2, "0");
  return `${h}h ${m}m`;
}

/**
 * Normaliza os retornos reais da APIVIAGENS (/v1/flights + /v1/airfares) separando
 * trechos individuais de IDA (`outboundOffers`) e VOLTA (`returnOffers`), com preço
 * POR TRECHO (`priceScope: "PER_LEG"`) e comparativo exato daquele voo.
 */
function normalizeLiveApiViagensToSplitOffers(
  providerResults: { provider: ApiViagensProvider; endpoint: string; payload: any }[],
  searchParams: FlightSearchParams,
  pricingConfig: PricingRuleConfig
): { outboundOffers: FlightOfferResult[]; returnOffers: FlightOfferResult[] } {
  const simulatedSplit = buildSimulatedSplitOffers(searchParams, pricingConfig);
  const baseOut = simulatedSplit.outboundOffers[0];
  const baseRet = simulatedSplit.returnOffers[0] || baseOut;
  const originAirport = findAirportInfo(searchParams.origin) || baseOut.originAirport;
  const destinationAirport =
    findAirportInfo(searchParams.destination) || baseOut.destinationAirport;

  const paidSeatsCount = Math.max(
    1,
    searchParams.adults +
      searchParams.childrenAges.filter((a) => a >= 2).length
  );

  // Extrai menor tarifa comercial do 'tarifado' (/v1/airfares) já normalizada POR TRECHO
  const tarifadoEntry = providerResults.find((r) => r.provider === "tarifado");
  const airfareList: any[] = tarifadoEntry
    ? extractFlightsArrayFromPayload(tarifadoEntry.payload, "tarifado")
    : [];
  const lowestCashOffer = airfareList[0];
  const isTarifadoCombinedRt =
    searchParams.tripType === "ROUND_TRIP" &&
    Array.isArray(lowestCashOffer?.legs) &&
    lowestCashOffer.legs.length >= 2;
  const rawLowestCash = Number(
    lowestCashOffer?.price?.total ||
      lowestCashOffer?.raw_pricing?.money ||
      lowestCashOffer?.raw_pricing?.total ||
      0
  );
  const hasRealTarifadoCash = rawLowestCash > 0;
  const referencePerLegCash =
    hasRealTarifadoCash
      ? Math.round(isTarifadoCombinedRt ? rawLowestCash / 2 : rawLowestCash)
      : baseOut.pricingBreakdown.airlineDirectCashPriceTotal;

  const outboundOffers: FlightOfferResult[] = [];
  const returnOffers: FlightOfferResult[] = [];

  const buildOfferFromRaw = (params: {
    f: any;
    legObj?: any;
    provider: ApiViagensProvider;
    legDirection: "OUTBOUND" | "RETURN";
    idx: number;
    splitHalfPrice?: boolean;
  }): FlightOfferResult => {
    const { f, legObj, provider, legDirection, idx, splitHalfPrice } = params;
    const baseTemplate = legDirection === "RETURN" ? baseRet : baseOut;
    const legOrigin = legDirection === "RETURN" ? destinationAirport : originAirport;
    const legDestination =
      legDirection === "RETURN" ? originAirport : destinationAirport;

    const airfareLeg = legObj || f?.legs?.[0];
    const airfareSeg = airfareLeg?.segments?.[0];
    const firstSegment = f?.complete_path?.[0] || airfareSeg || airfareLeg;
    const segmentsList = Array.isArray(airfareLeg?.segments)
      ? airfareLeg.segments
      : Array.isArray(f?.complete_path)
      ? f.complete_path
      : [];

    const rawIataAirline = String(
      airfareSeg?.airline || f?.airlines?.[0] || firstSegment?.airline_code || ""
    )
      .trim()
      .toUpperCase();
    const airlineKey = mapIataAirlineToKey(
      rawIataAirline,
      mapProviderToAirlineKey(provider)
    );

    const rawMiles =
      provider === "tarifado"
        ? 0
        : Number(
            f?.raw_pricing?.miles ||
              f?.raw_pricing?.points ||
              f?.miles ||
              baseTemplate.pricingBreakdown.totalMilesRequired
          );
    const milesRequired =
      provider === "tarifado"
        ? 0
        : Math.round(splitHalfPrice ? rawMiles / 2 : rawMiles);

    const rawTaxes = Number(
      f?.raw_pricing?.tax_amount ??
        f?.raw_pricing?.taxes ??
        f?.price?.taxes ??
        baseTemplate.pricingBreakdown.boardingTaxesTotal
    );
    const boardingTaxesTotal = Math.round(
      splitHalfPrice ? rawTaxes / 2 : rawTaxes
    );

    const mileRate = pricingConfig.mileCostPerThousand[airlineKey] ?? 22.0;
    const milesMonetaryCost = Math.round((milesRequired / 1000) * mileRate);

    const rawCashVal = Number(
      f?.price?.total ||
        f?.raw_pricing?.money ||
        f?.raw_pricing?.total ||
        referencePerLegCash
    );
    const perLegCashVal = Math.round(
      splitHalfPrice ? rawCashVal / 2 : rawCashVal
    );

    const totalMilesCostWithTaxes =
      provider === "tarifado"
        ? perLegCashVal
        : milesMonetaryCost + boardingTaxesTotal;

    const airlineDirectCashPriceTotal =
      provider === "tarifado"
        ? perLegCashVal
        : Math.max(
            referencePerLegCash,
            Math.round(totalMilesCostWithTaxes * 1.35)
          );

    const grossSpreadDifference = Math.max(
      0,
      airlineDirectCashPriceTotal - totalMilesCostWithTaxes
    );
    const singProfitAmount =
      provider === "tarifado"
        ? 0
        : Math.round(
            grossSpreadDifference *
              (pricingConfig.profitShareOnSavingsPercent / 100)
          );
    const singFinalSalePriceTotal = totalMilesCostWithTaxes + singProfitAmount;

    const rawId =
      f?.offer_id ||
      f?.id ||
      lowestCashOffer?.id ||
      `af_${provider}_${Date.now()}_${idx}`;
    const offerId =
      legDirection === "RETURN" ? `${String(rawId)}_ret` : String(rawId);

    const depIso =
      airfareLeg?.depart_at ||
      f?.main_path?.departure?.date ||
      firstSegment?.departure?.date;
    const arrIso =
      airfareLeg?.arrive_at ||
      f?.main_path?.arrival?.date ||
      firstSegment?.arrival?.date;
    const connections = buildConnectionsFromSegments(segmentsList);
    const stopsCount = Number(
      airfareLeg?.stops ??
        f?.stops_number ??
        f?.stops ??
        Math.max(0, segmentsList.length - 1)
    );
    const airlineNames: Record<AirlineKey, string> = {
      LATAM: "LATAM Airlines",
      GOL: "GOL Linhas Aéreas",
      AZUL: "Azul Linhas Aéreas",
      TAP: "TAP Air Portugal",
      IBERIA: "Iberia",
      AMERICAN: "American Airlines",
      AIRFRANCE: "Air France / KLM",
    };
    const iataAirlineNames: Record<string, string> = {
      LA: "LATAM Airlines",
      JJ: "LATAM Airlines",
      G3: "GOL Linhas Aéreas",
      AD: "Azul Linhas Aéreas",
      TP: "TAP Air Portugal",
      IB: "Iberia",
      AA: "American Airlines",
      AF: "Air France",
      KL: "KLM",
      UA: "United Airlines",
      CM: "Copa Airlines",
      DL: "Delta Air Lines",
      AV: "Avianca",
      AC: "Air Canada",
      LH: "Lufthansa",
      BA: "British Airways",
      AR: "Aerolíneas Argentinas",
      EK: "Emirates",
      QR: "Qatar Airways",
      TK: "Turkish Airlines",
      UX: "Air Europa",
      AZ: "ITA Airways",
      LX: "SWISS",
      AM: "Aeroméxico",
      B6: "JetBlue",
    };
    const companyName =
      (rawIataAirline && iataAirlineNames[rawIataAirline]) ||
      (rawIataAirline ? `Cia ${rawIataAirline}` : airlineNames[airlineKey] || `${airlineKey}`);
    const flightCode =
      airfareSeg?.airline && airfareSeg?.flight_number
        ? `${airfareSeg.airline}${airfareSeg.flight_number}`
        : firstSegment?.airline_code && firstSegment?.flight_number
        ? `${firstSegment.airline_code}${firstSegment.flight_number}`
        : f?.flight_number || `${airlineKey.slice(0, 2)}${3378 + idx}`;

    const durationStr = airfareLeg?.duration_minutes
      ? formatDurationMinutes(airfareLeg.duration_minutes)
      : formatDurationObj(f?.duration);

    const baggageObj = airfareSeg?.baggage;
    const baggageIncluded = baggageObj
      ? baggageObj.included && baggageObj.quantity > 0
        ? `${baggageObj.quantity} Bagagem(ns) Despachada(s) + Mão 10kg`
        : "1 Bagagem de Mão 10kg + Item Pessoal (Sem mala despachada)"
      : baseTemplate.baggageIncluded;

    const availableSeats = parseApiViagensAvailableSeats(f, airfareLeg);

    return {
      ...baseTemplate,
      id: offerId,
      offerId: String(rawId),
      legDirection,
      priceScope: "PER_LEG",
      availableSeats,
      operatingAirlineCode: airlineKey,
      operatingAirlineName: companyName,
      flightNumber: flightCode,
      returnFlightNumber: undefined,
      originAirport: legOrigin,
      destinationAirport: legDestination,
      departureTime: formatIsoTime(depIso),
      arrivalTime: formatIsoTime(arrIso, depIso),
      duration: durationStr,
      stops: stopsCount,
      stopsDescription:
        stopsCount === 0
          ? "Voo Direto"
          : connections.length === 1
          ? `${stopsCount === 1 ? "1 conexão" : `${stopsCount} conexões`} em ${connections[0].city} (${connections[0].airportCode}) • ${connections[0].layoverDuration}`
          : connections.length > 1
          ? `${stopsCount} conexões (${connections.map((c) => c.airportCode).join(", ")}) • ${connections[0].layoverDuration}`
          : `${stopsCount === 1 ? "1 conexão" : `${stopsCount} conexões`} (${formatDurationObj(f?.stops_duration)})`,
      connections,
      baggageIncluded,
      eventRecommendationBadge: "Tarifa Otimizada Sing",
      pricingBreakdown: {
        totalMilesRequired: milesRequired,
        mileCostPerThousandApplied: mileRate,
        milesMonetaryCost,
        boardingTaxesTotal,
        totalMilesCostWithTaxes,
        airlineDirectCashPriceTotal,
        airlineCashPriceSource:
          provider === "tarifado" || hasRealTarifadoCash
            ? "REAL_TARIFADO"
            : "ESTIMATED_FALLBACK",
        grossSpreadDifference,
        profitSharePercentApplied: pricingConfig.profitShareOnSavingsPercent,
        singProfitAmount,
        singFinalSalePriceTotal,
        singPricePerPersonAvg: Math.round(
          singFinalSalePriceTotal / paidSeatsCount
        ),
      },
      airlineDirectComparison: [
        {
          airlineCode: airlineKey,
          airlineName: `${companyName} (Tarifa Comercial Cia)`,
          flightNumber: flightCode,
          directWebsitePriceTotal: airlineDirectCashPriceTotal,
          differenceVsSing:
            airlineDirectCashPriceTotal - singFinalSalePriceTotal,
          isSameOperatedFlight: true,
          baggageNote: "Comparativo direto neste trecho",
        },
      ],
      bestSavingsVsOperatingAirline: Math.max(
        0,
        airlineDirectCashPriceTotal - singFinalSalePriceTotal
      ),
    };
  };

  for (const res of providerResults) {
    const outList = extractFlightsArrayFromPayload(res.payload, res.provider);
    const retList = extractReturnFlightsArrayFromPayload(res.payload, res.provider);

    for (let i = 0; i < Math.min(outList.length, 6); i++) {
      const f = outList[i];
      const hasCombinedTwoLegs =
        res.provider === "tarifado" &&
        searchParams.tripType === "ROUND_TRIP" &&
        Array.isArray(f?.legs) &&
        f.legs.length >= 2;

      outboundOffers.push(
        buildOfferFromRaw({
          f,
          legObj: hasCombinedTwoLegs ? f.legs[0] : undefined,
          provider: res.provider,
          legDirection: "OUTBOUND",
          idx: i,
          splitHalfPrice: hasCombinedTwoLegs,
        })
      );

      if (hasCombinedTwoLegs) {
        returnOffers.push(
          buildOfferFromRaw({
            f,
            legObj: f.legs[1],
            provider: res.provider,
            legDirection: "RETURN",
            idx: i,
            splitHalfPrice: true,
          })
        );
      }
    }

    if (searchParams.tripType === "ROUND_TRIP" && retList.length > 0) {
      for (let i = 0; i < Math.min(retList.length, 6); i++) {
        returnOffers.push(
          buildOfferFromRaw({
            f: retList[i],
            provider: res.provider,
            legDirection: "RETURN",
            idx: i,
            splitHalfPrice: false,
          })
        );
      }
    }
  }

  const filteredOutbound = filterOffersBySeatAvailability(
    outboundOffers,
    paidSeatsCount
  );
  const filteredReturn = filterOffersBySeatAvailability(
    returnOffers,
    paidSeatsCount
  );

  return {
    outboundOffers:
      filteredOutbound.length > 0
        ? filteredOutbound
        : outboundOffers.length > 0
        ? []
        : simulatedSplit.outboundOffers,
    returnOffers:
      searchParams.tripType === "ROUND_TRIP"
        ? filteredReturn.length > 0
          ? filteredReturn
          : returnOffers.length > 0
          ? []
          : simulatedSplit.returnOffers
        : [],
  };
}

/**
 * ============================================================================
 * FUNÇÃO PRINCIPAL DE BUSCA OTIMIZADA (CACHE + COALESCING + FILTRO DE PROVIDERS)
 * ============================================================================
 */
export async function searchFlightsWithApiViagensOptimization(params: {
  searchParams: FlightSearchParams;
  pricingConfig: PricingRuleConfig;
  strategy?: SearchOptimizationStrategy;
  customProviders?: ApiViagensProvider[];
  forceRefresh?: boolean;
  allowLiveCreditSpend?: boolean;
  apiKeyOverride?: string;
  apiSecretOverride?: string;
}): Promise<{
  offers: FlightOfferResult[];
  returnOffers: FlightOfferResult[];
  telemetry: ApiViagensOptimizationTelemetry;
  preSearchCalendar: PreSearchCalendarDay[];
}> {
  const strategy = params.strategy || "SMART_ECONOMY";
  const credentials = getApiCredentials(params.apiKeyOverride, params.apiSecretOverride);
  // Trava de proteção: só consome créditos reais da APIVIAGENS quando allowLiveCreditSpend === true
  const shouldCallLiveApi =
    credentials.isConfigured && Boolean(params.allowLiveCreditSpend);

  // 1. Carrega Inteligência de Rota (Cias que comprovadamente operam/retornam neste trecho)
  await getRouteIntelligence(
    params.searchParams.origin,
    params.searchParams.destination
  );

  // 1B. Filtra os providers ótimos para a rota (evitando chamadas inúteis nos 7 programas)
  const baseRouteSelection = selectOptimalProvidersForRoute(
    params.searchParams.origin,
    params.searchParams.destination,
    strategy,
    params.customProviders
  );

  // Aplica filtro de Inteligência Aprendida (pula provedores sem retorno histórico neste trecho,
  // mantendo 'tarifado' como âncora comercial e respeitando modo Completo/Custom ou forceRefresh)
  const intelFilter =
    strategy !== "ALL_ELIGIBLE" && strategy !== "CUSTOM"
      ? filterProvidersUsingRouteIntelligence<ApiViagensProvider>({
          origin: params.searchParams.origin,
          destination: params.searchParams.destination,
          candidateProviders: baseRouteSelection.queriedProviders,
          gateway: "APIVIAGENS",
          alwaysInclude: ["tarifado"],
          forceReprobe: params.forceRefresh,
        })
      : {
          selected: baseRouteSelection.queriedProviders,
          skippedByIntelligence: [],
          intelligenceApplied: false,
          record: null,
        };

  const routeSelection: RouteProviderSelection = intelFilter.intelligenceApplied
    ? {
        ...baseRouteSelection,
        queriedProviders: intelFilter.selected,
        skippedProviders: [
          ...baseRouteSelection.skippedProviders,
          ...intelFilter.skippedByIntelligence,
        ],
        creditsUsedEstimate: intelFilter.selected.length,
        creditsSavedByFilter: Math.max(
          0,
          ALL_APIVIAGENS_PROVIDERS.length - intelFilter.selected.length
        ),
      }
    : baseRouteSelection;

  // 2. Gera chave única normalizada (garantindo consolidação de ida+volta na mesma chave)
  const cacheKey = buildNormalizedSearchCacheKey(
    params.searchParams,
    routeSelection.queriedProviders
  );

  const nowMs = Date.now();
  const existingCache = searchCache.get(cacheKey);

  // Chave de Interseção Atômica do Trecho de Ida (inclui ocupação ADT/CHD/INF):
  // permite reaproveitar o trecho de ida quando a data de volta muda, sem misturar buscas com nº diferente de passageiros.
  const childrenCount = params.searchParams.childrenAges.filter((a) => a >= 2).length;
  const infantsCount = params.searchParams.childrenAges.filter((a) => a < 2).length;
  const paxSignature = `ADT:${params.searchParams.adults}_CHD:${childrenCount}_INF:${infantsCount}`;
  const outboundLegKey = `leg_${params.searchParams.origin.toUpperCase()}_${params.searchParams.destination.toUpperCase()}_${
    params.searchParams.departureDate
  }_${params.searchParams.cabinClass}_${paxSignature}`;
  const existingLegIntersection = legInventoryIndex.get(outboundLegKey);

  // 3. Verifica Cache Ativo ou Interseção Atômica de Trecho (Memória + Fallback Persistente no Supabase)
  // Se shouldCallLiveApi === true, não aceita cache puramente simulado (isLiveData === false).
  // Também exige que o cache cubra todos os provedores solicitados pela estratégia atual
  // (ex.: alternar de "1 Créd. (Tarifado)" para "Smart" ou "Completo" consulta apenas os provedores faltantes).
  const isEntryFreshAndModeCompatible = (entry?: CacheEntry<any> | null) => {
    if (!entry || entry.expiresAtMs <= nowMs) return false;
    if (shouldCallLiveApi && entry.isLiveData === false) return false;
    return true;
  };

  const isEntryValidForRequest = (entry?: CacheEntry<any> | null) => {
    if (!isEntryFreshAndModeCompatible(entry)) return false;
    return routeSelection.queriedProviders.every((p) =>
      entry!.providers.includes(p)
    );
  };

  let dbIntersection: CacheEntry<FlightOfferResult[]> | null = null;
  let hitEntry =
    (!params.forceRefresh && isEntryValidForRequest(existingCache)
      ? existingCache
      : null) ||
    (!params.forceRefresh && isEntryValidForRequest(existingLegIntersection)
      ? existingLegIntersection
      : null);

  // Se não achou na memória (ex.: cold start serverless), consulta a função SQL query_flight_intersection no Supabase
  if (!hitEntry && !params.forceRefresh) {
    dbIntersection = await fetchFlightIntersectionFromSupabase(
      params.searchParams
    );
    if (isEntryValidForRequest(dbIntersection)) {
      hitEntry = dbIntersection;
      legInventoryIndex.set(outboundLegKey, dbIntersection!);
      searchCache.set(cacheKey, dbIntersection!);
    }
  }

  // Se já existe cache válido de uma estratégia menor (ex.: Smart -> Completo), consulta apenas os provedores faltantes!
  const partialEntry: CacheEntry<FlightOfferResult[]> | null =
    !hitEntry && !params.forceRefresh
      ? (isEntryFreshAndModeCompatible(existingCache) ? existingCache : null) ||
        (isEntryFreshAndModeCompatible(existingLegIntersection)
          ? existingLegIntersection
          : null) ||
        (isEntryFreshAndModeCompatible(dbIntersection) ? dbIntersection : null)
      : null;

  const missingProviders = partialEntry
    ? routeSelection.queriedProviders.filter(
        (p) => !partialEntry.providers.includes(p)
      )
    : routeSelection.queriedProviders;
  const providersToQuery =
    missingProviders.length > 0 ? missingProviders : routeSelection.queriedProviders;

  if (hitEntry) {
    sessionMetrics.cacheHits += 1;
    if (!existingCache && existingLegIntersection) {
      sessionMetrics.intersectionHits += 1;
    }
    const savedCreditsOnHit =
      ALL_APIVIAGENS_PROVIDERS.length * CREDITS_PER_PROVIDER_SEARCH;
    sessionMetrics.creditsSaved += savedCreditsOnHit;

    const telemetry: ApiViagensOptimizationTelemetry = {
      cacheKey,
      cacheHit: true,
      cacheAgeSeconds: Math.round((nowMs - hitEntry.createdAtMs) / 1000),
      cacheExpiresInSeconds: Math.round((hitEntry.expiresAtMs - nowMs) / 1000),
      liveApiConnected: credentials.isConfigured,
      strategyApplied: strategy,
      roundTripConsolidated: params.searchParams.tripType === "ROUND_TRIP",
      routeClassification: routeSelection.routeType,
      queriedProviders:
        hitEntry.providers.length > 0
          ? hitEntry.providers
          : routeSelection.queriedProviders,
      skippedProviders: routeSelection.skippedProviders,
      creditsConsumedThisCall: 0,
      creditsSavedThisCall: savedCreditsOnHit,
      totalSessionCreditsConsumed: sessionMetrics.creditsConsumed,
      totalSessionCreditsSaved: sessionMetrics.creditsSaved,
      totalSessionCacheHits: sessionMetrics.cacheHits,
    };

    const preSearchCalendar = generateZeroCreditDateMatrix(
      params.searchParams,
      hitEntry.data
    );

    const inboundLegKeyForHit =
      params.searchParams.tripType === "ROUND_TRIP" && params.searchParams.returnDate
        ? `leg_${params.searchParams.destination.toUpperCase()}_${params.searchParams.origin.toUpperCase()}_${
            params.searchParams.returnDate
          }_${params.searchParams.cabinClass}_${paxSignature}`
        : null;
    const cachedInboundLeg = inboundLegKeyForHit
      ? legInventoryIndex.get(inboundLegKeyForHit)
      : undefined;
    const resolvedReturnOffers: FlightOfferResult[] =
      params.searchParams.tripType === "ROUND_TRIP"
        ? hitEntry.returnData && hitEntry.returnData.length > 0
          ? hitEntry.returnData
          : cachedInboundLeg && cachedInboundLeg.expiresAtMs > nowMs
          ? cachedInboundLeg.data
          : shouldCallLiveApi || credentials.isConfigured
          ? []
          : buildSimulatedSplitOffers(params.searchParams, params.pricingConfig)
              .returnOffers
        : [];

    return {
      offers: hitEntry.data,
      returnOffers: resolvedReturnOffers,
      telemetry,
      preSearchCalendar,
    };
  }

  // 4. Desduplicação de Requisições Concorrentes (Request Coalescing)
  if (inFlightRequests.has(cacheKey)) {
    sessionMetrics.requestsCoalesced += 1;
    const coalesced = await inFlightRequests.get(cacheKey)!;
    const telemetry: ApiViagensOptimizationTelemetry = {
      cacheKey,
      cacheHit: true,
      cacheAgeSeconds: 0,
      cacheExpiresInSeconds: Math.round(OFFER_CACHE_TTL_MS / 1000),
      liveApiConnected: credentials.isConfigured,
      strategyApplied: strategy,
      roundTripConsolidated: params.searchParams.tripType === "ROUND_TRIP",
      routeClassification: routeSelection.routeType,
      queriedProviders: routeSelection.queriedProviders,
      skippedProviders: routeSelection.skippedProviders,
      creditsConsumedThisCall: 0,
      creditsSavedThisCall: ALL_APIVIAGENS_PROVIDERS.length,
      totalSessionCreditsConsumed: sessionMetrics.creditsConsumed,
      totalSessionCreditsSaved: sessionMetrics.creditsSaved,
      totalSessionCacheHits: sessionMetrics.cacheHits,
    };

    return {
      offers: coalesced.offers,
      returnOffers: coalesced.returnOffers,
      telemetry,
      preSearchCalendar: generateZeroCreditDateMatrix(
        params.searchParams,
        coalesced.offers
      ),
    };
  }

  // 5. Executa a busca (Real na APIVIAGENS apenas quando allowLiveCreditSpend === true, protegendo os créditos de teste)
  const executionPromise = (async (): Promise<{
    offers: FlightOfferResult[];
    returnOffers: FlightOfferResult[];
  }> => {
    let offers: FlightOfferResult[] = [];
    let returnOffers: FlightOfferResult[] = [];
    let actualProviderCalls = providersToQuery.length;

    if (shouldCallLiveApi) {
      try {
        const startLiveMs = Date.now();
        // Filtra providers que deram "Sem resultado" / "timeout" nos últimos 15 min nesta mesma rota/data
        const activeProviders = providersToQuery.filter((p) => {
          const negKey = `neg_${params.searchParams.origin}_${params.searchParams.destination}_${params.searchParams.departureDate}_${p}`;
          const exp = negativeProviderCache.get(negKey);
          return !exp || exp <= Date.now();
        });

        // Respeita o limite max_concurrent: 5 da conta APIVIAGENS
        const cappedProviders = activeProviders.slice(0, MAX_CONCURRENT_APIVIAGENS);
        const settled = await Promise.allSettled(
          cappedProviders.map((provider) =>
            fetchSingleProviderFromApiViagens({
              searchParams: params.searchParams,
              provider,
              apiKey: credentials.apiKey,
              apiSecret: credentials.apiSecret,
            })
          )
        );

        const successfulResults = settled
          .filter(
            (r): r is PromiseFulfilledResult<{
              provider: ApiViagensProvider;
              endpoint: string;
              payload: any;
            }> => r.status === "fulfilled"
          )
          .map((r) => r.value);

        // Registra no Cache Negativo (15 min) qualquer provider que retornou "Sem resultado" ou "timeout"
        for (const r of successfulResults) {
          const list = extractFlightsArrayFromPayload(r.payload, r.provider);
          if (list.length === 0) {
            const negKey = `neg_${params.searchParams.origin}_${params.searchParams.destination}_${params.searchParams.departureDate}_${r.provider}`;
            negativeProviderCache.set(negKey, Date.now() + NEGATIVE_CACHE_TTL_MS);
          }
        }

        if (successfulResults.length > 0) {
          const billableResults = successfulResults.filter(
            (r) => extractFlightsArrayFromPayload(r.payload, r.provider).length > 0
          );
          actualProviderCalls = billableResults.length;
          const liveSplit = normalizeLiveApiViagensToSplitOffers(
            successfulResults,
            params.searchParams,
            params.pricingConfig
          );
          offers = liveSplit.outboundOffers;
          returnOffers = liveSplit.returnOffers;

          // Alimenta a Inteligência de Rotas com quais provedores/cias retornaram voos vs vazios
          const providersWithResults = billableResults.map((r) => ({
            provider: r.provider,
            flightsCount: extractFlightsArrayFromPayload(r.payload, r.provider).length,
          }));
          const providersEmpty = successfulResults
            .filter((r) => extractFlightsArrayFromPayload(r.payload, r.provider).length === 0)
            .map((r) => r.provider);
          const airlinesObserved = Array.from(
            new Set([...offers, ...returnOffers].map((o) => o.operatingAirlineCode))
          );
          void recordRouteSearchOutcome({
            origin: params.searchParams.origin,
            destination: params.searchParams.destination,
            gateway: "APIVIAGENS",
            providersWithResults,
            providersEmpty,
            airlinesObserved,
          });

          await logExternalApiTestToSupabase({
            providerName: "APIVIAGENS_OPTIMIZED_GATEWAY",
            endpoint: "/v1/flights + /v1/airfares",
            requestPayload: {
              searchParams: params.searchParams,
              strategy,
              queriedProviders: cappedProviders,
              skippedProviders: routeSelection.skippedProviders.map((s) => s.provider),
            },
            responsePayload: {
              outboundOffersReturned: offers.length,
              returnOffersReturned: returnOffers.length,
              providerCalls: actualProviderCalls,
              creditsConsumed: actualProviderCalls * CREDITS_PER_PROVIDER_SEARCH,
              creditsSaved:
                (ALL_APIVIAGENS_PROVIDERS.length - actualProviderCalls) *
                CREDITS_PER_PROVIDER_SEARCH,
            },
            httpStatus: 200,
            latencyMs: Date.now() - startLiveMs,
            notes: `APIVIAGENS Live [${strategy}]: ${
              actualProviderCalls * CREDITS_PER_PROVIDER_SEARCH
            } créd. usados / ${
              (ALL_APIVIAGENS_PROVIDERS.length - actualProviderCalls) *
              CREDITS_PER_PROVIDER_SEARCH
            } poupados`,
          });
        }
      } catch (err) {
        console.warn("Fallback para motor Sing local após erro na APIVIAGENS:", err);
      }
    }

    const isLiveDataResult =
      (shouldCallLiveApi && offers.length > 0) ||
      Boolean(partialEntry?.isLiveData);

    // Mescla resultados novos com o cache parcial anterior (ex.: Smart -> Completo consultando só Azul)
    if (partialEntry && partialEntry.data.length > 0) {
      const mergedMap = new Map<string, FlightOfferResult>();
      for (const item of [...partialEntry.data, ...offers]) {
        if (!mergedMap.has(item.id)) {
          mergedMap.set(item.id, item);
        }
      }
      offers = Array.from(mergedMap.values()).sort(
        (a, b) =>
          a.pricingBreakdown.singFinalSalePriceTotal -
          b.pricingBreakdown.singFinalSalePriceTotal
      );
      if (partialEntry.returnData && partialEntry.returnData.length > 0) {
        const mergedRetMap = new Map<string, FlightOfferResult>();
        for (const item of [...partialEntry.returnData, ...returnOffers]) {
          if (!mergedRetMap.has(item.id)) {
            mergedRetMap.set(item.id, item);
          }
        }
        returnOffers = Array.from(mergedRetMap.values()).sort(
          (a, b) =>
            a.pricingBreakdown.singFinalSalePriceTotal -
            b.pricingBreakdown.singFinalSalePriceTotal
        );
      }
    }

    // NUNCA injeta voos simulados (AD8704/LA8084/AA950) quando as credenciais reais estão configuradas!
    if (!shouldCallLiveApi && !credentials.isConfigured) {
      if (offers.length === 0) {
        const simulatedSplit = buildSimulatedSplitOffers(
          params.searchParams,
          params.pricingConfig
        );
        offers = simulatedSplit.outboundOffers;
        returnOffers = simulatedSplit.returnOffers;
      } else if (
        params.searchParams.tripType === "ROUND_TRIP" &&
        returnOffers.length === 0
      ) {
        returnOffers = buildSimulatedSplitOffers(
          params.searchParams,
          params.pricingConfig
        ).returnOffers;
      }
    }

    const mergedProviders = partialEntry
      ? Array.from(new Set([...partialEntry.providers, ...providersToQuery]))
      : routeSelection.queriedProviders;

    const ttl = mergedProviders.includes("tarifado")
      ? OFFER_CACHE_TTL_MS
      : MILES_CACHE_TTL_MS;

    if (offers.length > 0) {
      searchCache.set(cacheKey, {
        key: cacheKey,
        data: offers,
        returnData: returnOffers,
        createdAtMs: Date.now(),
        expiresAtMs: Date.now() + ttl,
        providers: mergedProviders,
        isLiveData: isLiveDataResult,
      });

      // Indexação Atômica por Trecho (Ida e Volta separadas com ofertas reais de cada direção!)
      legInventoryIndex.set(outboundLegKey, {
        key: outboundLegKey,
        data: offers,
        createdAtMs: Date.now(),
        expiresAtMs: Date.now() + ttl,
        providers: mergedProviders,
        isLiveData: isLiveDataResult,
      });
    }

    if (
      params.searchParams.tripType === "ROUND_TRIP" &&
      params.searchParams.returnDate &&
      returnOffers.length > 0
    ) {
      const inboundLegKey = `leg_${params.searchParams.destination.toUpperCase()}_${params.searchParams.origin.toUpperCase()}_${
        params.searchParams.returnDate
      }_${params.searchParams.cabinClass}_${paxSignature}`;
      legInventoryIndex.set(inboundLegKey, {
        key: inboundLegKey,
        data: returnOffers,
        createdAtMs: Date.now(),
        expiresAtMs: Date.now() + ttl,
        providers: mergedProviders,
        isLiveData: isLiveDataResult,
      });
    }

    // Indexa automaticamente os 30 dias do mês (YYYY-MM) para a mesma Origem -> Destino
    indexFullMonthForRoute(params.searchParams, offers);

    // Persiste os trechos atômicos no Supabase APENAS se houver voos reais
    if (offers.length > 0 && isLiveDataResult) {
      void persistLegInventoryToSupabase({
        searchParams: params.searchParams,
        offers,
        returnOffers,
        providers: mergedProviders,
        sourceType: "APIVIAGENS_LIVE",
        ttlMs: ttl,
      });
    }

    const realCreditsSpent = shouldCallLiveApi
      ? actualProviderCalls * CREDITS_PER_PROVIDER_SEARCH
      : 0;
    sessionMetrics.creditsConsumed += realCreditsSpent;
    const incrementalReusedProviders = Math.max(
      0,
      routeSelection.creditsUsedEstimate - providersToQuery.length
    );
    // Se for ROUND_TRIP, consolidar ida+volta na mesma chamada poupou o dobro de requisições!
    const roundTripBonusSaved =
      params.searchParams.tripType === "ROUND_TRIP" ? actualProviderCalls : 0;
    const totalSavedThisCall =
      (routeSelection.creditsSavedByFilter +
        incrementalReusedProviders +
        roundTripBonusSaved) *
      CREDITS_PER_PROVIDER_SEARCH;
    sessionMetrics.creditsSaved += totalSavedThisCall;

    return { offers, returnOffers };
  })();

  inFlightRequests.set(cacheKey, executionPromise);

  try {
    const { offers, returnOffers } = await executionPromise;
    const incrementalReusedProviders = Math.max(
      0,
      routeSelection.creditsUsedEstimate - providersToQuery.length
    );
    const roundTripBonusSaved =
      params.searchParams.tripType === "ROUND_TRIP"
        ? providersToQuery.length
        : 0;
    const creditsSavedThisCall =
      (routeSelection.creditsSavedByFilter +
        incrementalReusedProviders +
        roundTripBonusSaved) *
      CREDITS_PER_PROVIDER_SEARCH;
    const creditsConsumedThisCall = shouldCallLiveApi
      ? providersToQuery.length * CREDITS_PER_PROVIDER_SEARCH
      : 0;

    const telemetry: ApiViagensOptimizationTelemetry = {
      cacheKey,
      cacheHit: false,
      cacheAgeSeconds: 0,
      cacheExpiresInSeconds: Math.round(OFFER_CACHE_TTL_MS / 1000),
      liveApiConnected: credentials.isConfigured,
      strategyApplied: strategy,
      roundTripConsolidated: params.searchParams.tripType === "ROUND_TRIP",
      routeClassification: routeSelection.routeType,
      queriedProviders: routeSelection.queriedProviders,
      skippedProviders: routeSelection.skippedProviders,
      creditsConsumedThisCall,
      creditsSavedThisCall,
      totalSessionCreditsConsumed: sessionMetrics.creditsConsumed,
      totalSessionCreditsSaved: sessionMetrics.creditsSaved,
      totalSessionCacheHits: sessionMetrics.cacheHits,
    };

    return {
      offers,
      returnOffers,
      telemetry,
      preSearchCalendar: generateZeroCreditDateMatrix(params.searchParams, offers),
    };
  } finally {
    inFlightRequests.delete(cacheKey);
  }
}

/**
 * ============================================================================
 * CAMADA 5: INDEXAÇÃO MENSAL COMPLETA & INTERSEÇÃO DE DATAS (30/31 DIAS)
 * ============================================================================
 * Sempre que uma rota (Origem -> Destino) é pesquisada, armazenamos o mês inteiro
 * (YYYY-MM) indexado por (origin, destination, yearMonth, cabinClass) na memória
 * e sincronizamos com o PostgreSQL/Supabase (monthly_fare_calendar & flight_leg_inventory).
 */
export function indexFullMonthForRoute(
  searchParams: FlightSearchParams,
  referenceOffers: FlightOfferResult[],
  targetYearMonth?: string
): PreSearchCalendarDay[] {
  const yearMonth = targetYearMonth || searchParams.departureDate.slice(0, 7); // Ex: "2026-11"
  const monthKey = `month_${searchParams.origin.toUpperCase()}_${searchParams.destination.toUpperCase()}_${yearMonth}_${
    searchParams.cabinClass
  }`;

  const lowestBasePrice =
    referenceOffers.length > 0
      ? Math.min(
          ...referenceOffers.map((o) => o.pricingBreakdown.singFinalSalePriceTotal)
        )
      : 980;

  const lowestBaseMiles =
    referenceOffers.length > 0
      ? Math.min(...referenceOffers.map((o) => o.pricingBreakdown.totalMilesRequired))
      : 14000;

  const [yearNum, monthNum] = yearMonth.split("-").map(Number);
  const daysInMonth = new Date(yearNum || 2026, monthNum || 11, 0).getDate();
  const weekDays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const dayOfWeekMultipliers = [1.14, 0.98, 0.88, 0.91, 1.03, 1.18, 0.95];

  const existingMonth = monthlyRouteIndex.get(monthKey);
  const fullMonthDays: PreSearchCalendarDay[] = [];
  let minPriceSeen = Number.MAX_SAFE_INTEGER;

  for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
    const isoDate = `${yearMonth}-${String(dayNum).padStart(2, "0")}`;
    const d = new Date(`${isoDate}T12:00:00`);
    const dow = d.getDay();

    // Verifica se este dia específico já tem trecho real cacheado no legInventoryIndex
    const legKey = `leg_${searchParams.origin.toUpperCase()}_${searchParams.destination.toUpperCase()}_${isoDate}_${
      searchParams.cabinClass
    }`;
    const cachedLeg = legInventoryIndex.get(legKey);
    const existingDay = existingMonth?.find(
      (x: PreSearchCalendarDay) => x.date === isoDate
    );

    let estimatedPrice: number;
    let estimatedMiles: number;
    let source: "CACHE_REAL" | "FIXED_COST_MATRIX" = "FIXED_COST_MATRIX";

    if (cachedLeg && cachedLeg.data.length > 0) {
      estimatedPrice = Math.min(
        ...cachedLeg.data.map(
          (o: FlightOfferResult) => o.pricingBreakdown.singFinalSalePriceTotal
        )
      );
      estimatedMiles = Math.min(
        ...cachedLeg.data.map(
          (o: FlightOfferResult) => o.pricingBreakdown.totalMilesRequired
        )
      );
      source = "CACHE_REAL";
    } else if (existingDay && existingDay.source === "CACHE_REAL") {
      estimatedPrice = existingDay.estimatedLowestSingBRL;
      estimatedMiles = existingDay.estimatedLowestMiles;
      source = "CACHE_REAL";
    } else {
      const factor = isoDate === searchParams.departureDate ? 1.0 : dayOfWeekMultipliers[dow];
      estimatedPrice = Math.round(lowestBasePrice * factor);
      estimatedMiles = Math.round((lowestBaseMiles * factor) / 100) * 100;
      if (isoDate === searchParams.departureDate) {
        source = "CACHE_REAL";
      }
    }

    if (estimatedPrice < minPriceSeen) {
      minPriceSeen = estimatedPrice;
    }

    fullMonthDays.push({
      date: isoDate,
      dayOfWeekLabel: weekDays[dow],
      estimatedLowestSingBRL: estimatedPrice,
      estimatedLowestMiles: estimatedMiles,
      bestProviderHint: dow === 2 || dow === 3 ? "smiles" : "latam",
      isCheapestInWindow: false,
      isSelectedDate: isoDate === searchParams.departureDate,
      source,
    });
  }

  const finalizedMonth = fullMonthDays.map((day) => ({
    ...day,
    isCheapestInWindow: day.estimatedLowestSingBRL === minPriceSeen,
  }));

  monthlyRouteIndex.set(monthKey, finalizedMonth);

  // Sincroniza de forma assíncrona (fire-and-forget) com a tabela monthly_fare_calendar no Supabase
  void syncMonthlyIndexToSupabase(searchParams, yearMonth, finalizedMonth);

  return finalizedMonth;
}

async function syncMonthlyIndexToSupabase(
  searchParams: FlightSearchParams,
  yearMonth: string,
  days: PreSearchCalendarDay[]
) {
  try {
    const rows = days.map((d) => ({
      id: `cal_${searchParams.origin.toUpperCase()}_${searchParams.destination.toUpperCase()}_${
        d.date
      }_${searchParams.cabinClass}`,
      origin: searchParams.origin.toUpperCase(),
      destination: searchParams.destination.toUpperCase(),
      year_month: yearMonth,
      flight_date: d.date,
      cabin_class: searchParams.cabinClass,
      lowest_sing_brl: d.estimatedLowestSingBRL,
      lowest_airline_cash_brl: Math.round(d.estimatedLowestSingBRL * 1.25),
      lowest_miles: d.estimatedLowestMiles,
      best_provider: d.bestProviderHint,
      is_api_verified: d.source === "CACHE_REAL",
      updated_at: new Date().toISOString(),
    }));

    await fetch(`${SUPABASE_URL}/rest/v1/monthly_fare_calendar?on_conflict=id`, {
      method: "POST",
      headers: buildSupabaseServerHeaders({
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify(rows),
    });
  } catch {
    // Tabela opcional caso a migration ainda não tenha sido aplicada no banco remoto
  }
}

async function fetchFlightIntersectionFromSupabase(
  searchParams: FlightSearchParams
): Promise<CacheEntry<FlightOfferResult[]> | null> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/query_flight_intersection`,
      {
        method: "POST",
        headers: buildSupabaseServerHeaders(),
        body: JSON.stringify({
          p_origin: searchParams.origin.toUpperCase(),
          p_destination: searchParams.destination.toUpperCase(),
          p_departure_date: searchParams.departureDate,
          p_return_date:
            searchParams.tripType === "ROUND_TRIP" && searchParams.returnDate
              ? searchParams.returnDate
              : null,
          p_cabin_class: searchParams.cabinClass || "ECONOMY",
        }),
        cache: "no-store",
      }
    );

    if (!res.ok) return null;
    const data = await res.json();
    const outboundLegs: any[] = Array.isArray(data?.outbound_cached_legs)
      ? data.outbound_cached_legs
      : [];

    if (outboundLegs.length === 0) return null;

    const expectedAdults = Math.max(1, Number(searchParams.adults) || 1);
    const expectedChildren = searchParams.childrenAges.filter((a) => a >= 2).length;
    const expectedInfants = searchParams.childrenAges.filter((a) => a < 2).length;
    const requiredSeats = getRequiredSeatsCount(
      searchParams.adults,
      searchParams.childrenAges
    );

    const matchesPassengerComposition = (list: FlightOfferResult[]) => {
      if (!Array.isArray(list) || list.length === 0) return false;
      const pb = list[0]?.passengerBreakdown;
      if (!pb) return false;
      return (
        Number(pb.adultsCount) === expectedAdults &&
        Number(pb.childrenCount) === expectedChildren &&
        Number(pb.infantsCount) === expectedInfants
      );
    };

    // Prioriza trechos vindos da APIVIAGENS_LIVE que tenham EXATAMENTE a mesma composição de passageiros
    const paxCompatibleOutbound = outboundLegs.filter((l) =>
      matchesPassengerComposition(l?.offers_payload)
    );
    if (paxCompatibleOutbound.length === 0) return null;

    const targetSourceType = paxCompatibleOutbound.some(
      (l) => l.source_type === "APIVIAGENS_LIVE"
    )
      ? "APIVIAGENS_LIVE"
      : paxCompatibleOutbound[0]?.source_type;
    const matchingLegs = paxCompatibleOutbound.filter(
      (l) => l.source_type === targetSourceType
    );
    const bestLeg = matchingLegs[0] || paxCompatibleOutbound[0];
    const offers: FlightOfferResult[] = filterOffersBySeatAvailability(
      Array.isArray(bestLeg?.offers_payload) ? bestLeg.offers_payload : [],
      requiredSeats
    );

    if (offers.length === 0) return null;

    const returnLegs: any[] = Array.isArray(data?.return_cached_legs)
      ? data.return_cached_legs
      : [];
    const paxCompatibleReturn = returnLegs.filter((l) =>
      matchesPassengerComposition(l?.offers_payload)
    );
    const bestReturnLeg =
      paxCompatibleReturn.find((l) => l.source_type === targetSourceType) ||
      paxCompatibleReturn[0];
    const returnData: FlightOfferResult[] = bestReturnLeg
      ? filterOffersBySeatAvailability(
          Array.isArray(bestReturnLeg?.offers_payload)
            ? bestReturnLeg.offers_payload
            : [],
          requiredSeats
        )
      : [];

    const aggregatedProviders = Array.from(
      new Set(
        matchingLegs
          .map((l) => l.provider as ApiViagensProvider)
          .filter(Boolean)
      )
    );

    const createdAtMs = bestLeg.fetched_at
      ? new Date(bestLeg.fetched_at).getTime()
      : Date.now();
    const expiresAtMs = bestLeg.cache_expires_at
      ? new Date(bestLeg.cache_expires_at).getTime()
      : Date.now() + OFFER_CACHE_TTL_MS;

    return {
      key: String(bestLeg.id),
      data: offers,
      returnData: returnData.length > 0 ? returnData : undefined,
      createdAtMs,
      expiresAtMs,
      providers: aggregatedProviders,
      isLiveData: bestLeg.source_type === "APIVIAGENS_LIVE",
    };
  } catch {
    return null;
  }
}

async function persistLegInventoryToSupabase(params: {
  searchParams: FlightSearchParams;
  offers: FlightOfferResult[];
  returnOffers?: FlightOfferResult[];
  providers: ApiViagensProvider[];
  sourceType: "APIVIAGENS_LIVE" | "SING_HYBRID_ENGINE";
  ttlMs: number;
}) {
  try {
    const { searchParams, offers, returnOffers, providers, sourceType, ttlMs } =
      params;
    if (offers.length === 0) return;

    const orig = searchParams.origin.toUpperCase();
    const dest = searchParams.destination.toUpperCase();
    const cabin = searchParams.cabinClass || "ECONOMY";
    const mainProvider = providers[0] || "latam";
    const chdCount = searchParams.childrenAges.filter((a) => a >= 2).length;
    const infCount = searchParams.childrenAges.filter((a) => a < 2).length;
    const paxTag = `ADT${searchParams.adults}_CHD${chdCount}_INF${infCount}`;

    const nowIso = new Date().toISOString();
    const offerExpiresIso = new Date(Date.now() + OFFER_CACHE_TTL_MS).toISOString();
    const cacheExpiresIso = new Date(Date.now() + ttlMs).toISOString();

    const buildRow = (
      rowOrig: string,
      rowDest: string,
      rowDate: string,
      legOffers: FlightOfferResult[]
    ) => {
      const pathSet = new Set<string>([rowOrig, rowDest]);
      for (const o of legOffers) {
        for (const c of o.connections || []) {
          if (c.airportCode) pathSet.add(c.airportCode.toUpperCase());
        }
      }
      return {
        id: `leg_${rowOrig}_${rowDest}_${rowDate}_${mainProvider}_${cabin}_${paxTag}`,
        origin: rowOrig,
        destination: rowDest,
        flight_date: rowDate,
        year_month: rowDate.slice(0, 7),
        provider: mainProvider,
        cabin_class: cabin,
        lowest_miles: Math.min(
          ...legOffers.map((o) => o.pricingBreakdown.totalMilesRequired)
        ),
        lowest_tax_brl: Math.min(
          ...legOffers.map((o) => o.pricingBreakdown.boardingTaxesTotal)
        ),
        lowest_cash_brl: Math.min(
          ...legOffers.map((o) => o.pricingBreakdown.airlineDirectCashPriceTotal)
        ),
        lowest_sing_brl: Math.min(
          ...legOffers.map((o) => o.pricingBreakdown.singFinalSalePriceTotal)
        ),
        flights_count: legOffers.length,
        path_airports: Array.from(pathSet),
        offers_payload: legOffers,
        source_type: sourceType,
        fetched_at: nowIso,
        offer_expires_at: offerExpiresIso,
        cache_expires_at: cacheExpiresIso,
      };
    };

    const rows: any[] = [
      buildRow(orig, dest, searchParams.departureDate, offers),
    ];

    if (
      searchParams.tripType === "ROUND_TRIP" &&
      searchParams.returnDate &&
      Array.isArray(returnOffers) &&
      returnOffers.length > 0
    ) {
      rows.push(buildRow(dest, orig, searchParams.returnDate, returnOffers));
    }

    await fetch(`${SUPABASE_URL}/rest/v1/flight_leg_inventory?on_conflict=id`, {
      method: "POST",
      headers: buildSupabaseServerHeaders({
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify(rows),
    });
  } catch {
    // Falha silenciosa para não bloquear a resposta ao usuário
  }
}

export function generateZeroCreditDateMatrix(
  searchParams: FlightSearchParams,
  referenceOffers: FlightOfferResult[]
): PreSearchCalendarDay[] {
  const baseDate = new Date(`${searchParams.departureDate}T12:00:00`);
  if (isNaN(baseDate.getTime())) {
    return [];
  }

  // Garante que todos os meses tocados pela janela (-3 a +3 dias) estejam indexados
  const touchedMonths = new Set<string>();
  const targetDates: string[] = [];
  for (let offset = -3; offset <= 3; offset++) {
    const d = new Date(baseDate.getTime() + offset * 24 * 60 * 60 * 1000);
    const isoDate = d.toISOString().slice(0, 10);
    targetDates.push(isoDate);
    touchedMonths.add(isoDate.slice(0, 7));
  }

  const monthDataByYearMonth = new Map<string, PreSearchCalendarDay[]>();
  for (const ym of touchedMonths) {
    monthDataByYearMonth.set(
      ym,
      indexFullMonthForRoute(searchParams, referenceOffers, ym)
    );
  }

  const window7: PreSearchCalendarDay[] = [];
  for (const isoDate of targetDates) {
    const ym = isoDate.slice(0, 7);
    const dayEntry = monthDataByYearMonth
      .get(ym)
      ?.find((d) => d.date === isoDate);
    if (dayEntry) {
      window7.push(dayEntry);
    }
  }

  if (window7.length === 0) {
    return [];
  }

  const minWindowPrice = Math.min(
    ...window7.map((d) => d.estimatedLowestSingBRL)
  );

  return window7.map((d) => ({
    ...d,
    isSelectedDate: d.date === searchParams.departureDate,
    isCheapestInWindow: d.estimatedLowestSingBRL === minWindowPrice,
  }));
}

/**
 * ============================================================================
 * RESERVA GRATUITA (POST /v1/airfares/book) & CONSULTA DE LOCALIZADOR GRATUITA
 * ============================================================================
 * Documentação: "Depois é só POST /v1/airfares/book com esse offer_id.
 * Reserve dentro da validade da oferta (~1h). Gerar uma reserva é grátis."
 */
export async function bookAirfareOnApiViagens(
  payload: ApiViagensBookRequest,
  apiKeyOverride?: string,
  apiSecretOverride?: string
): Promise<ApiViagensBookResponse> {
  const credentials = getApiCredentials(apiKeyOverride, apiSecretOverride);

  if (credentials.isConfigured) {
    const startMs = Date.now();
    const res = await fetch(`${APIVIAGENS_BASE_URL}/v1/airfares/book`, {
      method: "POST",
      headers: {
        ...buildAuthHeaders(credentials.apiKey, credentials.apiSecret),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    await logExternalApiTestToSupabase({
      providerName: "APIVIAGENS_BOOKING_FREE",
      endpoint: "/v1/airfares/book",
      requestPayload: payload,
      responsePayload: data,
      httpStatus: res.status,
      latencyMs: Date.now() - startMs,
      notes: `Reserva PNR gerada com custo ZERO de créditos (offer_id: ${payload.offer_id})`,
    });

    if (!res.ok) {
      throw new Error(data?.message || `Erro ao reservar na APIVIAGENS: HTTP ${res.status}`);
    }

    return {
      locator: data.locator || data.pnr || `SNG${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      status: data.status || "RESERVED",
      total: Number(data.total || 0),
      emission_deadline:
        data.emission_deadline ||
        new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      mode: "LIVE_APIVIAGENS",
      creditsConsumed: 0,
    };
  }

  // Fallback Sandbox caso as chaves ainda não estejam no .env
  const randomLocator = `SNG${Math.floor(100 + Math.random() * 899)}K`;
  return {
    locator: randomLocator,
    status: "RESERVED_HOLD_1H",
    total: 0,
    emission_deadline: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    mode: "SANDBOX_FALLBACK",
    creditsConsumed: 0,
  };
}

/**
 * Consulta gratuita de status de reserva (GET /v1/airfares/booking/{locator})
 */
export async function getBookingStatusOnApiViagens(
  locator: string,
  apiKeyOverride?: string,
  apiSecretOverride?: string
) {
  const credentials = getApiCredentials(apiKeyOverride, apiSecretOverride);
  if (credentials.isConfigured) {
    const res = await fetch(
      `${APIVIAGENS_BASE_URL}/v1/airfares/booking/${encodeURIComponent(locator)}`,
      {
        method: "GET",
        headers: buildAuthHeaders(credentials.apiKey, credentials.apiSecret),
        cache: "no-store",
      }
    );
    if (!res.ok) {
      throw new Error(`Erro ao consultar localizador ${locator}: HTTP ${res.status}`);
    }
    return await res.json();
  }

  return {
    locator,
    status: "CONFIRMED_SANDBOX",
    checked_at: new Date().toISOString(),
    credits_charged: 0,
  };
}

/**
 * Consulta gratuita de saldo da conta (GET /v1/account) + Métricas de Economia do Cache
 */
export async function getApiViagensAccountAndSavingsSummary(
  apiKeyOverride?: string,
  apiSecretOverride?: string
) {
  const credentials = getApiCredentials(apiKeyOverride, apiSecretOverride);
  let accountData: any = null;

  if (credentials.isConfigured) {
    try {
      const res = await fetch(`${APIVIAGENS_BASE_URL}/v1/account`, {
        method: "GET",
        headers: buildAuthHeaders(credentials.apiKey, credentials.apiSecret),
        cache: "no-store",
      });
      if (res.ok) {
        accountData = await res.json();
      }
    } catch (err) {
      console.warn("Não foi possível consultar /v1/account:", err);
    }
  }

  return {
    liveApiConfigured: credentials.isConfigured,
    baseUrl: APIVIAGENS_BASE_URL,
    accountBalance: accountData,
    optimizationMetrics: {
      activeCachedRoutesCount: searchCache.size,
      inFlightCoalescedCount: sessionMetrics.requestsCoalesced,
      totalCreditsConsumed: sessionMetrics.creditsConsumed,
      totalCreditsSaved: sessionMetrics.creditsSaved,
      totalCacheHits: sessionMetrics.cacheHits,
      savingsRatioPercent:
        sessionMetrics.creditsConsumed + sessionMetrics.creditsSaved > 0
          ? Math.round(
              (sessionMetrics.creditsSaved /
                (sessionMetrics.creditsConsumed + sessionMetrics.creditsSaved)) *
                1000
            ) / 10
          : 0,
    },
  };
}
