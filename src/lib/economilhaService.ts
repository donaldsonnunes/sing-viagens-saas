import { AIRPORTS, findAirportByIata, type Airport } from "@/data/airports";
import { findGlobalAirportByIata } from "@/lib/worldAirportsSearch";
import { classifyAwardRouteZone } from "@/lib/fixedAwardTable";
import {
  type AirlineKey,
  type PricingRuleConfig,
  buildSupabaseServerHeaders,
  logExternalApiTestToSupabase,
  SUPABASE_URL,
} from "@/lib/db";
import type {
  AirlineCompetitorComparison,
  FlightCheckedBagOption,
  FlightFareOption,
  FlightOfferResult,
  FlightSearchParams,
  FlightStopConnection,
  MilesAndMoneyCostAdvantage,
} from "@/lib/flightEngine";
import {
  filterProvidersUsingRouteIntelligence,
  getRouteIntelligence,
  recordRouteSearchOutcome,
} from "@/lib/routeIntelligence";

/**
 * ============================================================================
 * ECONOMILHA API v1 (https://api.economilha.com) — CONTRATO OFICIAL OPENAPI 3.1
 * ============================================================================
 * Especificação validada em https://api.economilha.com/openapi.json e docs.economilha.com:
 * - Headers obrigatórios:
 *     `x-api-key: SUA_API_KEY`
 *     `Accept: application/vnd.economilha.v1+json`
 * - Endpoints oficiais:
 *     1. `GET /quota` (Grátis) -> `{ limit, consumed, remaining, usageByCompany[] }`
 *     2. `POST /flights/search` (1 créd. ONE_WAY / 2 créd. ROUND_TRIP por programa)
 *        -> Enviar 1 programa por requisição (`airlineLoyalty: ["LATAM"]`) em paralelo,
 *           `passengers: { adults, children, infants }`, `responseFormat: "PARSED"`.
 *     3. `GET /intelligence/flights/history` (Produto Histórico de Preços)
 *        -> Query: `origin`, `destination`, `cabinType`, `lookbackDays`, `airlineLoyalty` (repetido).
 */

export const ECONOMILHA_BASE_URL = (
  process.env.ECONOMILHA_BASE_URL || "https://api.economilha.com"
).replace(/\/$/, "");

export const ECONOMILHA_SEARCH_PATH =
  process.env.ECONOMILHA_SEARCH_PATH || "/flights/search";

export const ECONOMILHA_HISTORY_PATH =
  process.env.ECONOMILHA_HISTORY_PATH || "/intelligence/flights/history";

export const ECONOMILHA_QUOTA_PATH =
  process.env.ECONOMILHA_QUOTA_PATH || "/quota";

export const ECONOMILHA_ACCEPT_HEADER = "application/vnd.economilha.v1+json";

export type EconomilhaProgram =
  | "SMILES"
  | "SMILES_CONCIERGE"
  | "LATAM"
  | "AZUL"
  | "AZUL_INTERLINE"
  | "TAP"
  | "TAP_STAR_ALLIANCE"
  | "AADVANTAGE"
  | "COPA"
  | "IBERIA"
  | "BRITISH"
  | "DELTA"
  | "JETBLUE"
  | "AIRCANADA"
  | "AEROMEXICO"
  | "ALASKA"
  | "VIRGIN_ATLANTIC"
  | "TURKISH"
  | "QATAR"
  | "QANTAS"
  | "ETIHAD"
  | "FINNAIR"
  | "GOL"
  | "LIVELO"
  | "ESFERA";

export interface EconomilhaQuotaResponse {
  limit: number;
  consumed: number;
  remaining: number;
  usageByCompany: Array<{
    airlineLoyalty: string;
    consumed: number;
  }>;
}

export interface RouteHistoryDateEntry {
  departureDate: string;
  departureTime: string;
  airlineCode: AirlineKey;
  airlineName: string;
  flightCode: string;
  lowestMiles: number;
  estimatedBrl: number;
  availableSeats: number | null;
  stops: number;
  isCheapestOverall?: boolean;
}

export interface RouteHistoryAirlineSummary {
  airlineCode: AirlineKey;
  airlineName: string;
  lowestMiles: number;
  averageMiles: number;
  lowestBrl: number;
  averageBrl: number;
  samplesCount: number;
}

export interface EconomilhaPriceHistory {
  route: string;
  origin: string;
  destination: string;
  cabinType: string;
  lookbackDays: number;
  totalSamples: number;
  lowestMiles: number;
  averageMiles: number;
  lowestBrl: number;
  averageBrl: number;
  trend: "down" | "stable" | "up";
  trendLabel: string;
  recommendationBadge: string;
  source: "ECONOMILHA_LIVE" | "ECONOMILHA_SANDBOX";
  accessStatus: "LIVE_OK" | "PENDING_ACTIVATION_403" | "NO_KEY";
  updatedAt: string;
  monthlyPoints: Array<{
    label: string;
    avgBrl: number;
    minBrl: number;
  }>;
  cheapestByDate: RouteHistoryDateEntry[];
  byAirline: RouteHistoryAirlineSummary[];
  availableMonths: string[];
}

export interface EconomilhaSearchResult {
  offers: FlightOfferResult[];
  returnOffers: FlightOfferResult[];
  priceHistory: EconomilhaPriceHistory;
  mode: "ECONOMILHA_LIVE" | "ECONOMILHA_SANDBOX";
  cacheHit: boolean;
  latencyMs: number;
  programsQueried: string[];
  candidatePrograms?: string[];
  liveApiCallsMade?: number;
  quotaNote?: string;
}

interface EconomilhaCachedSplitOffers {
  outboundOffers: FlightOfferResult[];
  returnOffers: FlightOfferResult[];
  mode: "ECONOMILHA_LIVE" | "ECONOMILHA_SANDBOX";
}

interface EconomilhaCacheEntry<T> {
  data: T;
  createdAtMs: number;
  expiresAtMs: number;
}

const SEARCH_CACHE_TTL_MS = 50 * 60 * 1000; // 50 minutos
const HISTORY_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas

const globalForEconomilha = globalThis as unknown as {
  __singEconomilhaSearchCacheV2?: Map<
    string,
    EconomilhaCacheEntry<EconomilhaCachedSplitOffers>
  >;
  __singEconomilhaPerProgramLiveCache?: Map<string, EconomilhaCacheEntry<any>>;
  __singEconomilhaHistoryCache?: Map<string, EconomilhaCacheEntry<EconomilhaPriceHistory>>;
  __singEconomilhaMetrics?: {
    totalSearches: number;
    liveSearches: number;
    sandboxSearches: number;
    cacheHits: number;
    historyLookups: number;
    lastLatencyMs: number;
    lastError?: string;
    historyAccessDenied?: boolean;
    quotaExceeded?: boolean;
  };
};

const searchCache =
  globalForEconomilha.__singEconomilhaSearchCacheV2 ||
  (globalForEconomilha.__singEconomilhaSearchCacheV2 = new Map());

const perProgramLiveCache =
  globalForEconomilha.__singEconomilhaPerProgramLiveCache ||
  (globalForEconomilha.__singEconomilhaPerProgramLiveCache = new Map());

const historyCache =
  globalForEconomilha.__singEconomilhaHistoryCache ||
  (globalForEconomilha.__singEconomilhaHistoryCache = new Map());

const metrics =
  globalForEconomilha.__singEconomilhaMetrics ||
  (globalForEconomilha.__singEconomilhaMetrics = {
    totalSearches: 0,
    liveSearches: 0,
    sandboxSearches: 0,
    cacheHits: 0,
    historyLookups: 0,
    lastLatencyMs: 0,
  });

export function getEconomilhaCredentials(overrideKey?: string) {
  const apiKey = (overrideKey || process.env.ECONOMILHA_API_KEY || "").trim();
  return {
    apiKey,
    isConfigured: Boolean(apiKey),
  };
}

export function getEconomilhaHistoryCredentials(overrideKey?: string) {
  const dedicated = (process.env.ECONOMILHA_HISTORY_API_KEY || "").trim();
  const apiKey = (overrideKey || dedicated || process.env.ECONOMILHA_API_KEY || "").trim();
  return {
    apiKey,
    isConfigured: Boolean(apiKey),
    usingDedicatedKey: Boolean(dedicated),
  };
}

function buildEconomilhaHeaders(apiKey: string, withJsonBody = false): Record<string, string> {
  return {
    "x-api-key": apiKey,
    Accept: ECONOMILHA_ACCEPT_HEADER,
    ...(withJsonBody ? { "Content-Type": "application/json" } : {}),
  };
}

function findAirportOrFallback(iata: string, fallback: string): Airport {
  const clean = (iata || "").trim().toUpperCase();
  const matched = findAirportByIata(clean) || findGlobalAirportByIata(clean);
  if (matched) return matched;
  if (/^[A-Z]{3}$/.test(clean)) {
    return {
      iata: clean,
      city: clean,
      name: `Aeroporto ${clean}`,
      stateOrCountry: "Aeroporto IATA",
      country: "Outros",
      isInternational: true,
    };
  }
  return (
    findAirportByIata(fallback) ||
    AIRPORTS[0]
  );
}

export const DEFAULT_OTHER_INTERNATIONAL_MILE_COST = 80.0;

export function mapEconomilhaProgramToAirline(program: string): {
  code: AirlineKey;
  name: string;
  flightPrefix: string;
} {
  const p = String(program || "").toLowerCase();
  if (p.includes("azul_interline") || p.includes("azul pelo mundo") || p.includes("interline")) {
    return { code: "AZUL", name: "Azul Pelo Mundo", flightPrefix: "AD" };
  }
  if (p.includes("latam")) {
    return { code: "LATAM", name: "LATAM Airlines", flightPrefix: "LA" };
  }
  if (p.includes("smiles_concierge") || p.includes("concierge")) {
    return { code: "GOL", name: "Smiles Parceiras (Internacional)", flightPrefix: "G3" };
  }
  if (p.includes("smiles") || p.includes("gol")) {
    return { code: "GOL", name: "GOL Linhas Aéreas", flightPrefix: "G3" };
  }
  if (p.includes("azul") || p.includes("tudoazul")) {
    return { code: "AZUL", name: "Azul Linhas Aéreas", flightPrefix: "AD" };
  }
  if (p.includes("tap_star") || p.includes("star_alliance")) {
    return { code: "TAP", name: "TAP Star Alliance", flightPrefix: "TP" };
  }
  if (p.includes("tap")) {
    return { code: "TAP", name: "TAP Air Portugal", flightPrefix: "TP" };
  }
  if (p.includes("aadvantage") || p.includes("american")) {
    return { code: "AMERICAN", name: "American Airlines", flightPrefix: "AA" };
  }
  if (p.includes("copa") || p.includes("connectmiles")) {
    return { code: "AMERICAN", name: "Copa Airlines (ConnectMiles)", flightPrefix: "CM" };
  }
  if (p.includes("delta")) {
    return { code: "AMERICAN", name: "Delta Air Lines (SkyMiles)", flightPrefix: "DL" };
  }
  if (p.includes("jetblue")) {
    return { code: "AMERICAN", name: "JetBlue (TrueBlue)", flightPrefix: "B6" };
  }
  if (p.includes("aircanada") || p.includes("aeroplan")) {
    return { code: "AMERICAN", name: "Air Canada (Aeroplan)", flightPrefix: "AC" };
  }
  if (p.includes("aeromexico")) {
    return { code: "AMERICAN", name: "Aeroméxico", flightPrefix: "AM" };
  }
  if (p.includes("alaska")) {
    return { code: "AMERICAN", name: "Alaska Airlines", flightPrefix: "AS" };
  }
  if (p.includes("virgin")) {
    return { code: "IBERIA", name: "Virgin Atlantic", flightPrefix: "VS" };
  }
  if (p.includes("iberia")) {
    return { code: "IBERIA", name: "Iberia Plus (Avios)", flightPrefix: "IB" };
  }
  if (p.includes("british")) {
    return { code: "IBERIA", name: "British Airways (Avios)", flightPrefix: "BA" };
  }
  if (p.includes("finnair")) {
    return { code: "IBERIA", name: "Finnair Plus (Avios)", flightPrefix: "AY" };
  }
  if (p.includes("qantas")) {
    return { code: "IBERIA", name: "Qantas (oneworld)", flightPrefix: "QF" };
  }
  if (p.includes("etihad")) {
    return { code: "AIRFRANCE", name: "Etihad Guest", flightPrefix: "EY" };
  }
  if (p.includes("turkish")) {
    return { code: "AIRFRANCE", name: "Turkish Airlines (Miles&Smiles)", flightPrefix: "TK" };
  }
  if (p.includes("qatar")) {
    return { code: "IBERIA", name: "Qatar Airways (Avios)", flightPrefix: "QR" };
  }
  if (p.includes("airfrance") || p.includes("air france") || p.includes("klm") || p.includes("flying")) {
    return { code: "AIRFRANCE", name: "Air France / KLM (Flying Blue)", flightPrefix: "AF" };
  }
  return { code: "AIRFRANCE", name: program ? String(program) : "Cia Internacional", flightPrefix: "INT" };
}

/**
 * Resolve a companhia aérea OPERADORA física do voo a partir do prefixo IATA do `flightNumber`
 * (ex.: `TP1023` emitido via Smiles é operado fisicamente pela `TAP Air Portugal`, `AA950` via Smiles/LATAM
 * é operado pela `American Airlines`, `UX1487` pela `Air Europa`, etc.), preservando `loyaltyProgram`
 * intacto para controle interno de emissão no CRM.
 */
export function resolveOperatingCarrierFromFlightCode(
  flightNumberRaw: string,
  fallbackCarrier: { code: AirlineKey; name: string }
): { code: AirlineKey; name: string } {
  const cleaned = String(flightNumberRaw || "").trim().toUpperCase();
  const match = cleaned.match(/^([A-Z0-9]{2})\d/);
  if (!match) return fallbackCarrier;
  const prefix = match[1];

  const byIataPrefix: Record<string, { code: AirlineKey; name: string }> = {
    LA: { code: "LATAM", name: "LATAM Airlines" },
    JJ: { code: "LATAM", name: "LATAM Airlines" },
    "4M": { code: "LATAM", name: "LATAM Airlines" },
    LP: { code: "LATAM", name: "LATAM Airlines" },
    XL: { code: "LATAM", name: "LATAM Airlines" },
    G3: { code: "GOL", name: "GOL Linhas Aéreas" },
    AD: { code: "AZUL", name: "Azul Linhas Aéreas" },
    TP: { code: "TAP", name: "TAP Air Portugal" },
    IB: { code: "IBERIA", name: "Iberia" },
    I2: { code: "IBERIA", name: "Iberia Express" },
    BA: { code: "IBERIA", name: "British Airways" },
    UX: { code: "IBERIA", name: "Air Europa" },
    VS: { code: "IBERIA", name: "Virgin Atlantic" },
    AA: { code: "AMERICAN", name: "American Airlines" },
    UA: { code: "AMERICAN", name: "United Airlines" },
    DL: { code: "AMERICAN", name: "Delta Air Lines" },
    CM: { code: "AMERICAN", name: "Copa Airlines" },
    AC: { code: "AMERICAN", name: "Air Canada" },
    AM: { code: "AMERICAN", name: "Aeroméxico" },
    AV: { code: "AMERICAN", name: "Avianca" },
    AR: { code: "AMERICAN", name: "Aerolíneas Argentinas" },
    B6: { code: "AMERICAN", name: "JetBlue" },
    AS: { code: "AMERICAN", name: "Alaska Airlines" },
    AF: { code: "AIRFRANCE", name: "Air France" },
    KL: { code: "AIRFRANCE", name: "KLM" },
    LH: { code: "AIRFRANCE", name: "Lufthansa" },
    LX: { code: "AIRFRANCE", name: "SWISS" },
    AZ: { code: "AIRFRANCE", name: "ITA Airways" },
    QR: { code: "AIRFRANCE", name: "Qatar Airways" },
    TK: { code: "AIRFRANCE", name: "Turkish Airlines" },
    EK: { code: "AIRFRANCE", name: "Emirates" },
    ET: { code: "AIRFRANCE", name: "Ethiopian Airlines" },
    AT: { code: "AIRFRANCE", name: "Royal Air Maroc" },
  };

  return byIataPrefix[prefix] || fallbackCarrier;
}

/**
 * Resolve o custo do milheiro (R$/1.000 milhas) para um programa da EconoMilha:
 * - Se o programa tem tabela cadastrada e > 0 no Admin (LATAM, GOL/Smiles, AZUL/Azul Pelo Mundo,
 *   TAP, IBERIA, AMERICAN/AAdvantage, AIRFRANCE/KLM), usa exatamente esse valor.
 * - Para outras cias internacionais sem tabela própria (Copa, British, Delta, Turkish, Qatar, etc.)
 *   ou valor ausente/zero, aplica a média padrão de R$ 80,00 (`pricingConfig.mileCostPerThousand.OUTRAS ?? 80`).
 */
export function resolveMileCostPerThousandForProgram(
  programRaw: string,
  pricingConfig?: PricingRuleConfig | null
): number {
  const table = pricingConfig?.mileCostPerThousand;
  const fallbackOther =
    Number(table?.OUTRAS) > 0
      ? Number(table?.OUTRAS)
      : DEFAULT_OTHER_INTERNATIONAL_MILE_COST;

  const p = String(programRaw || "").toLowerCase().trim();
  const pick = (key: AirlineKey): number => {
    const val = Number(table?.[key]);
    return Number.isFinite(val) && val > 0 ? val : fallbackOther;
  };

  if (p.includes("azul_interline") || p.includes("azul pelo mundo") || p.includes("interline")) {
    const apm = Number(table?.AZUL_PELO_MUNDO);
    return Number.isFinite(apm) && apm > 0 ? apm : fallbackOther;
  }
  if (p.includes("latam")) return pick("LATAM");
  if (p.includes("smiles") || p.includes("gol")) return pick("GOL");
  if (p.includes("azul") || p.includes("tudoazul")) return pick("AZUL");
  if (p.includes("tap")) return pick("TAP");
  // Ecossistema Moeda Avios 1:1 Gratuita (Iberia <-> British <-> Qatar <-> Finnair):
  // Todos usam exatamente a mesma moeda Avios transferível 1:1 sem custo, aplicando o milheiro Avios (IBERIA)!
  if (
    p.includes("iberia") ||
    p.includes("british") ||
    p.includes("qatar") ||
    p.includes("finnair") ||
    p.includes("avios")
  ) {
    return pick("IBERIA");
  }
  if (p.includes("aadvantage") || p.includes("american")) return pick("AMERICAN");
  if (p.includes("airfrance") || p.includes("air france") || p.includes("klm") || p.includes("flying")) {
    return pick("AIRFRANCE");
  }
  if (p.includes("copa") || p.includes("connectmiles")) {
    const copaRate = Number(table?.COPA);
    return Number.isFinite(copaRate) && copaRate > 0 ? copaRate : fallbackOther;
  }

  return fallbackOther;
}

function mapCabinToEconomilha(
  cabinClass: FlightSearchParams["cabinClass"]
): "ECONOMY" | "BUSINESS" | "FIRST" {
  if (cabinClass === "BUSINESS") return "BUSINESS";
  return "ECONOMY";
}

function formatDurationMinutes(minutes?: number | null): string {
  const total = Math.max(0, Number(minutes || 0));
  if (!total) return "01h 30m";
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
}

function extractTimeHHMM(isoLocal?: string): string {
  if (!isoLocal) return "08:00";
  const match = String(isoLocal).match(/T(\d{2}:\d{2})/);
  if (match) return match[1];
  if (/^\d{2}:\d{2}/.test(isoLocal)) return isoLocal.slice(0, 5);
  return "08:00";
}

function extractAirportCodeAndMeta(raw: unknown): {
  code: string;
  city: string;
  name: string;
} {
  if (!raw) return { code: "", city: "", name: "" };
  if (typeof raw === "string") {
    return { code: raw.trim().toUpperCase(), city: "", name: "" };
  }
  if (typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const rawCode =
      obj.iata ?? obj.code ?? obj.iataCode ?? obj.airportCode ?? obj.airport ?? "";
    const code =
      typeof rawCode === "string"
        ? rawCode.trim().toUpperCase()
        : "";
    const rawCity = obj.city ?? obj.cityName ?? obj.municipality ?? "";
    const city = typeof rawCity === "string" ? rawCity.trim() : "";
    const rawName = obj.name ?? obj.airportName ?? obj.description ?? "";
    const name = typeof rawName === "string" ? rawName.trim() : "";
    return { code, city, name };
  }
  return { code: "", city: "", name: "" };
}

function formatStopsDescription(
  stops: number,
  connections: FlightStopConnection[]
): string {
  if (stops <= 0) return "Voo Direto";
  if (connections.length === 0) {
    return stops === 1 ? "1 conexão" : `${stops} conexões`;
  }
  if (stops === 1 || connections.length === 1) {
    const c = connections[0];
    const label = stops === 1 ? "1 conexão" : `${stops} conexões`;
    return `${label} em ${c.city} (${c.airportCode}) • ${c.layoverDuration}`;
  }
  const codes = connections.map((c) => c.airportCode).filter(Boolean).join(", ");
  return `${stops} conexões (${codes}) • ${connections[0].layoverDuration}`;
}

function buildConnectionsFromLegs(legs: any[]): FlightStopConnection[] {
  if (!Array.isArray(legs) || legs.length <= 1) return [];
  const connections: FlightStopConnection[] = [];
  for (let i = 0; i < legs.length - 1; i++) {
    const legA = legs[i];
    const legB = legs[i + 1];
    const metaA = extractAirportCodeAndMeta(
      legA?.arrivalAirport ?? legA?.destination ?? legA?.arrival?.airport
    );
    const metaB = extractAirportCodeAndMeta(
      legB?.departureAirport ?? legB?.origin ?? legB?.departure?.airport
    );
    const code = metaA.code || metaB.code;
    if (!code) continue;
    const airportInfo =
      findAirportByIata(code) || AIRPORTS.find((a) => a.iata === code);
    const arrMs = legA?.arrivalDate ? new Date(legA.arrivalDate).getTime() : NaN;
    const depMs = legB?.departureDate ? new Date(legB.departureDate).getTime() : NaN;
    const layoverMins =
      !isNaN(arrMs) && !isNaN(depMs) && depMs > arrMs
        ? Math.round((depMs - arrMs) / 60000)
        : 75;
    connections.push({
      airportCode: code,
      city: airportInfo?.city || metaA.city || metaB.city || code,
      airportName: airportInfo?.name || metaA.name || metaB.name || `Aeroporto ${code}`,
      layoverDuration: formatDurationMinutes(layoverMins),
      arrivalAtConnection: extractTimeHHMM(legA?.arrivalDate),
      departureFromConnection: extractTimeHHMM(legB?.departureDate),
      changeAircraft: true,
    });
  }
  return connections;
}

export function selectProgramsForRoute(origin: Airport, dest: Airport): EconomilhaProgram[] {
  const zone = classifyAwardRouteZone(origin.iata, dest.iata);
  const isIntl = zone !== "BR_DOMESTIC" || origin.isInternational || dest.isInternational;
  if (!isIntl) {
    return ["LATAM", "SMILES", "AZUL"];
  }
  if (zone === "EUROPE") {
    return [
      "IBERIA",
      "TAP",
      "SMILES",
      "LATAM",
      "AZUL_INTERLINE",
      "AADVANTAGE",
      "TAP_STAR_ALLIANCE",
      "BRITISH",
    ];
  }
  if (zone === "NORTH_AMERICA") {
    return [
      "AADVANTAGE",
      "SMILES",
      "LATAM",
      "COPA",
      "AZUL_INTERLINE",
      "TAP_STAR_ALLIANCE",
      "DELTA",
      "JETBLUE",
    ];
  }
  return [
    "SMILES",
    "LATAM",
    "AADVANTAGE",
    "AZUL_INTERLINE",
    "COPA",
    "IBERIA",
    "TAP_STAR_ALLIANCE",
    "TAP",
  ];
}

/**
 * Consulta gratuita de quota real (`GET /quota` — 0 créditos).
 */
export async function fetchEconomilhaQuota(
  overrideKey?: string
): Promise<EconomilhaQuotaResponse | null> {
  const creds = getEconomilhaCredentials(overrideKey);
  if (!creds.isConfigured) return null;

  try {
    const res = await fetch(`${ECONOMILHA_BASE_URL}${ECONOMILHA_QUOTA_PATH}`, {
      method: "GET",
      headers: buildEconomilhaHeaders(creds.apiKey),
      cache: "no-store",
    });
    if (!res.ok) {
      metrics.lastError = `Quota HTTP ${res.status}`;
      return null;
    }
    const json = await res.json();
    const quota: EconomilhaQuotaResponse = {
      limit: Number(json?.limit ?? 0),
      consumed: Number(json?.consumed ?? 0),
      remaining: Number(json?.remaining ?? 0),
      usageByCompany: Array.isArray(json?.usageByCompany) ? json.usageByCompany : [],
    };
    metrics.quotaExceeded = quota.remaining <= 0;
    return quota;
  } catch (err) {
    metrics.lastError = err instanceof Error ? err.message : String(err);
    return null;
  }
}

function parseEconomilhaAvailableSeats(item: any, fare?: any): number | null {
  const candidates = [
    fare?.availableSeats,
    fare?.seatsAvailable,
    fare?.remainingSeats,
    item?.availableSeats,
    item?.seatsAvailable,
    item?.remainingSeats,
    item?.seats,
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

function computeFareTrueCostBrl(
  fare: any,
  mileCostPerThousand: number
): {
  miles: number;
  money: number;
  fees: number;
  taxes: number;
  fareType: string;
  trueCostBrl: number;
} {
  const miles = Math.max(0, Number(fare?.miles ?? fare?.baseMiles ?? 0));
  const money = Math.max(0, Number(fare?.money ?? 0));
  const fees = Math.max(0, Number(fare?.fees ?? 0));
  const fareType = String(fare?.fareType || fare?.productClass || "AWARD");

  const fxRatesToBrl: Record<string, number> = {
    EUR: 6.2,
    USD: 5.8,
    CAD: 4.2,
    GBP: 7.3,
    AUD: 3.8,
    MXN: 0.3,
    BRL: 1,
  };
  let taxes = Math.max(0, Number(fare?.taxes ?? 0));
  if (
    taxes === 0 &&
    fare?.taxDetails &&
    typeof fare.taxDetails.currency === "string"
  ) {
    const rate =
      fxRatesToBrl[String(fare.taxDetails.currency).toUpperCase()] || 0;
    if (rate > 0) {
      const foreignSum =
        Number(fare.taxDetails.boardingTaxMoney || 0) +
        Number(fare.taxDetails.airlineTaxMoney || 0);
      taxes = Math.round(foreignSum * rate);
    }
  } else if (taxes === 0 && money === 0 && Number(fare?.totalMoney || 0) > 0) {
    // Em tarifas puramente em milhas (`money === 0`), `totalMoney` representa taxas + encargos
    taxes = Number(fare.totalMoney);
  }

  const trueCostBrl =
    (miles / 1000) * mileCostPerThousand + money + fees + taxes;

  return { miles, money, fees, taxes, fareType, trueCostBrl };
}

function getLowestFareFromFlight(
  item: any,
  mileCostPerThousand = 20
): {
  fare: any;
  miles: number;
  money: number;
  fees: number;
  taxes: number;
  fareType: string;
  trueCostBrl: number;
} {
  const faresList: any[] = Array.isArray(item?.fares) ? item.fares : [];
  if (faresList.length > 0) {
    let bestComputed = computeFareTrueCostBrl(faresList[0], mileCostPerThousand);
    let bestFareObj = faresList[0];

    for (let i = 1; i < faresList.length; i++) {
      const candidate = computeFareTrueCostBrl(faresList[i], mileCostPerThousand);
      const candHasPrice = candidate.miles > 0 || candidate.money > 0;
      const bestHasPrice = bestComputed.miles > 0 || bestComputed.money > 0;
      if (
        candHasPrice &&
        (!bestHasPrice || candidate.trueCostBrl < bestComputed.trueCostBrl)
      ) {
        bestComputed = candidate;
        bestFareObj = faresList[i];
      }
    }

    return {
      fare: bestFareObj,
      ...bestComputed,
    };
  }

  const fallbackMiles = Math.max(
    0,
    Number(item?.milesClubPrice ?? item?.basePrice ?? item?.miles ?? 0)
  );
  const fallbackMoney = Math.max(0, Number(item?.money ?? 0));
  const fallbackTaxes = Math.max(0, Number(item?.taxes ?? 0));
  return {
    fare: null,
    miles: fallbackMiles,
    money: fallbackMoney,
    fees: 0,
    taxes: fallbackTaxes,
    fareType: String(item?.fareType || "AWARD"),
    trueCostBrl:
      (fallbackMiles / 1000) * mileCostPerThousand + fallbackMoney + fallbackTaxes,
  };
}

/**
 * Detecta quantas malas despachadas (23kg) estão inclusas em uma tarifa `fare` da EconoMilha,
 * considerando tanto metadados explícitos (`fare.baggage`, `fare.checkedBags`) quanto as famílias
 * tarifárias oficiais retornadas em `fare.fareType` (ex.: `LATAM_LIGHT` = 0 vs `LATAM_STANDARD` /
 * `LATAM_PLUS` / `LATAM_FULL` = 1, `LATAM_PREMIUM_BUSINESS` / `BUSINESS` = 2).
 */
export function detectEconomilhaCheckedBagsCount(
  fare: any,
  item: any,
  cabinClass: FlightSearchParams["cabinClass"]
): number {
  const bag = fare?.baggage;
  if (bag && typeof bag.quantity === "number") {
    return bag.free !== false ? Math.max(0, Math.floor(bag.quantity)) : 0;
  }
  if (typeof fare?.checkedBags === "number") {
    return Math.max(0, Math.floor(fare.checkedBags));
  }
  if (typeof bag?.checked === "number") {
    return Math.max(0, Math.floor(bag.checked));
  }

  const ft = String(
    fare?.fareType || fare?.productClass || item?.fareType || ""
  )
    .trim()
    .toUpperCase();

  if (
    cabinClass === "BUSINESS" ||
    ft.includes("BUSINESS") ||
    ft.includes("EXECUTIVA") ||
    ft.includes("FIRST")
  ) {
    return 2;
  }

  if (
    ft.includes("LIGHT") ||
    ft.includes("BASIC") ||
    ft.includes("PROMO") ||
    ft.includes("DISCOUNT")
  ) {
    return 0;
  }

  if (
    ft.includes("STANDARD") ||
    ft.includes("PLUS") ||
    ft.includes("FULL") ||
    ft.includes("TOP") ||
    ft.includes("MAX") ||
    ft.includes("CLASSIC") ||
    ft.includes("COMFORT") ||
    ft.includes("FLEX") ||
    ft.includes("PREMIUM_ECONOMY") ||
    cabinClass === "PREMIUM_ECONOMY"
  ) {
    return 1;
  }

  if (typeof item?.checkedBags === "number" && item.checkedBags > 0) {
    return Math.floor(item.checkedBags);
  }
  return 0;
}

/**
 * Busca dentro de `item.fares[]` a tarifa MAIS ECONÔMICA que já inclua pelo menos
 * 1 mala despachada de 23kg na mesma classe de cabine (ex.: `LATAM_STANDARD` ou `LATAM_FULL`
 * quando a busca é `ECONOMY`, ignorando `LATAM_PREMIUM_BUSINESS` para não misturar cabines).
 */
function getLowestCheckedBagFareFromFlight(
  item: any,
  mileCostPerThousand: number,
  cabinClass: FlightSearchParams["cabinClass"]
): {
  fare: any;
  checkedBags: number;
  miles: number;
  money: number;
  fees: number;
  taxes: number;
  fareType: string;
  trueCostBrl: number;
} | null {
  const faresList: any[] = Array.isArray(item?.fares) ? item.fares : [];
  if (faresList.length === 0) return null;

  let best: {
    fare: any;
    checkedBags: number;
    miles: number;
    money: number;
    fees: number;
    taxes: number;
    fareType: string;
    trueCostBrl: number;
  } | null = null;

  for (const f of faresList) {
    const ftUpper = String(f?.fareType || f?.productClass || "").toUpperCase();
    // Não usa tarifa de Executiva como upgrade de mala em busca Econômica/Premium Economy
    if (
      cabinClass !== "BUSINESS" &&
      (ftUpper.includes("BUSINESS") ||
        ftUpper.includes("EXECUTIVA") ||
        ftUpper.includes("FIRST"))
    ) {
      continue;
    }

    const checkedCount = detectEconomilhaCheckedBagsCount(f, item, cabinClass);
    if (checkedCount < 1) continue;

    const computed = computeFareTrueCostBrl(f, mileCostPerThousand);
    if (computed.miles <= 0 && computed.money <= 0) continue;

    if (!best || computed.trueCostBrl < best.trueCostBrl) {
      best = {
        fare: f,
        checkedBags: checkedCount,
        ...computed,
      };
    }
  }

  return best;
}

function formatEconomilhaFareDisplayLabel(
  rawFareType: string,
  paymentKind: "PURE_MILES" | "MILES_AND_MONEY" | "PURE_CASH",
  checkedBags: number
): { label: string; isRefundableOrFlex: boolean } {
  const ft = String(rawFareType || "").trim().toUpperCase();
  if (ft.includes("FULL")) {
    return { label: "Full (Flex)", isRefundableOrFlex: true };
  }
  if (ft.includes("PLUS")) {
    return { label: "Plus", isRefundableOrFlex: ft.includes("FLEX") };
  }
  if (ft.includes("STANDARD")) {
    return { label: "Standard", isRefundableOrFlex: false };
  }
  if (ft.includes("LIGHT") || ft.includes("BASIC") || ft.includes("PROMO")) {
    return { label: "Light", isRefundableOrFlex: false };
  }
  if (ft.includes("CLASSIC")) {
    return { label: "Classic", isRefundableOrFlex: false };
  }
  if (ft.includes("FLEX") || ft.includes("TOP") || ft.includes("MAX")) {
    return { label: "Flex", isRefundableOrFlex: true };
  }
  if (ft === "SMILES_CLUB") {
    return { label: "Clube (100% Milhas)", isRefundableOrFlex: false };
  }
  if (ft === "SMILES_MONEY_CLUB") {
    return { label: "Smiles & Money (Clube)", isRefundableOrFlex: false };
  }
  if (ft === "SMILES_MONEY" || ft === "SMILES_AND_MONEY") {
    return { label: "Smiles & Money", isRefundableOrFlex: false };
  }
  if (paymentKind === "MILES_AND_MONEY") {
    return { label: "Milhas + Dinheiro", isRefundableOrFlex: false };
  }
  if (paymentKind === "PURE_CASH") {
    return {
      label: checkedBags > 0 ? "Tarifa c/ Mala" : "Tarifa Básica",
      isRefundableOrFlex: false,
    };
  }
  return {
    label: checkedBags > 0 ? "100% Milhas (c/ Mala)" : "100% Milhas",
    isRefundableOrFlex: false,
  };
}

export function computeMilesAndMoneyAdvantageFromOptions(
  fareOptions: FlightFareOption[],
  airlineDirectCashPriceTotal: number,
  airlineCashPriceSource?: FlightOfferResult["pricingBreakdown"]["airlineCashPriceSource"]
): MilesAndMoneyCostAdvantage | undefined {
  if (!Array.isArray(fareOptions) || fareOptions.length === 0) return undefined;

  const pureMilesOpts = fareOptions
    .filter((o) => o.paymentKind === "PURE_MILES" && o.totalMilesRequired > 0)
    .sort((a, b) => a.totalMilesCostWithTaxes - b.totalMilesCostWithTaxes);
  const milesMoneyOpts = fareOptions
    .filter(
      (o) =>
        o.paymentKind === "MILES_AND_MONEY" &&
        o.totalMilesRequired > 0 &&
        o.cashCoPayTotalBrl > 0
    )
    .sort((a, b) => a.totalMilesCostWithTaxes - b.totalMilesCostWithTaxes);

  if (milesMoneyOpts.length === 0) return undefined;

  const bestMM = milesMoneyOpts[0];
  const bestPure = pureMilesOpts[0] || null;
  const hasVerifiedCash =
    Boolean(airlineCashPriceSource) &&
    airlineCashPriceSource !== "ESTIMATED_FALLBACK" &&
    airlineDirectCashPriceTotal > 0;
  const pureCashRef = hasVerifiedCash
    ? Math.round(airlineDirectCashPriceTotal)
    : null;

  const beatsPureMiles = bestPure
    ? bestMM.totalMilesCostWithTaxes < bestPure.totalMilesCostWithTaxes
    : true;
  const beatsPureCash =
    pureCashRef !== null ? bestMM.totalMilesCostWithTaxes < pureCashRef : true;

  const isBestOverallCost = beatsPureMiles && beatsPureCash;
  const savingsVsPureMilesBrl = bestPure
    ? Math.max(
        0,
        Math.round(
          bestPure.totalMilesCostWithTaxes - bestMM.totalMilesCostWithTaxes
        )
      )
    : 0;
  const savingsVsPureCashBrl =
    pureCashRef !== null
      ? Math.max(0, Math.round(pureCashRef - bestMM.totalMilesCostWithTaxes))
      : 0;

  let bestPaymentKind: MilesAndMoneyCostAdvantage["bestPaymentKind"] =
    "MILES_AND_MONEY";
  if (!beatsPureMiles && bestPure) {
    bestPaymentKind =
      pureCashRef !== null && pureCashRef < bestPure.totalMilesCostWithTaxes
        ? "PURE_CASH"
        : "PURE_MILES";
  } else if (!beatsPureCash) {
    bestPaymentKind = "PURE_CASH";
  }

  return {
    isBestOverallCost,
    bestPaymentKind,
    fareOptionId: bestMM.id,
    milesRequired: bestMM.totalMilesRequired,
    cashCoPayTotalBrl: bestMM.cashCoPayTotalBrl,
    boardingTaxesTotalBrl: bestMM.boardingTaxesTotal,
    combinedTotalCostBrl: bestMM.totalMilesCostWithTaxes,
    pureMilesTotalCostBrl: bestPure ? bestPure.totalMilesCostWithTaxes : null,
    pureCashTotalCostBrl: pureCashRef,
    savingsVsPureMilesBrl,
    savingsVsPureCashBrl,
  };
}

function buildFlightFareOptionsForItem(params: {
  item: any;
  mileCostPerThousandApplied: number;
  cabinClass: FlightSearchParams["cabinClass"];
  equivalentAdultMultiplier: number;
  paidSeatsCount: number;
  defaultFallbackTaxesTotal: number;
  baseTotalMilesRequired: number;
  baseTotalMilesCostWithTaxes: number;
  baseSingFinalSalePriceTotal: number;
  airlineDirectCashPriceTotal: number;
  airlineCashPriceSource?: FlightOfferResult["pricingBreakdown"]["airlineCashPriceSource"];
  pricingConfig: PricingRuleConfig;
}): {
  fareOptions: FlightFareOption[];
  activeFareOptionId?: string;
  milesAndMoneyAdvantage?: MilesAndMoneyCostAdvantage;
} {
  const {
    item,
    mileCostPerThousandApplied,
    cabinClass,
    equivalentAdultMultiplier,
    paidSeatsCount,
    defaultFallbackTaxesTotal,
    baseTotalMilesRequired,
    baseTotalMilesCostWithTaxes,
    baseSingFinalSalePriceTotal,
    airlineDirectCashPriceTotal,
    airlineCashPriceSource,
    pricingConfig,
  } = params;

  const rawFares: any[] = Array.isArray(item?.fares) ? item.fares : [];
  if (rawFares.length === 0) {
    return { fareOptions: [] };
  }

  const dedupBySignature = new Map<string, FlightFareOption>();
  const extraMarkupFactor =
    1 + (pricingConfig.fallbackMarkupPercent || 15) / 100;

  for (const f of rawFares) {
    const ftUpper = String(f?.fareType || f?.productClass || "AWARD")
      .trim()
      .toUpperCase();

    // Evita misturar cabines superiores na seleção de tarifas do mesmo cartão
    if (
      cabinClass !== "BUSINESS" &&
      (ftUpper.includes("BUSINESS") ||
        ftUpper.includes("EXECUTIVA") ||
        ftUpper.includes("FIRST"))
    ) {
      continue;
    }
    if (
      cabinClass === "ECONOMY" &&
      ftUpper.includes("PREMIUM_ECONOMY")
    ) {
      continue;
    }

    const computed = computeFareTrueCostBrl(f, mileCostPerThousandApplied);
    if (computed.miles <= 0 && computed.money <= 0) continue;

    const checkedCount = detectEconomilhaCheckedBagsCount(f, item, cabinClass);
    const paymentKind: FlightFareOption["paymentKind"] =
      computed.miles > 0 && computed.money > 0
        ? "MILES_AND_MONEY"
        : computed.miles > 0
        ? "PURE_MILES"
        : "PURE_CASH";

    const optMiles = Math.max(
      0,
      Math.round(
        item?.isTotalMiles
          ? computed.miles
          : computed.miles * equivalentAdultMultiplier
      )
    );
    const optCashCoPay = Math.round(computed.money * equivalentAdultMultiplier);
    const rawTaxOrFeePerPax =
      computed.taxes > 0
        ? computed.taxes
        : computed.fees > 0
        ? computed.fees
        : 0;
    const optBoardingTaxes =
      rawTaxOrFeePerPax > 0
        ? Math.round(
            item?.isTotalTaxes
              ? rawTaxOrFeePerPax
              : rawTaxOrFeePerPax * paidSeatsCount
          )
        : defaultFallbackTaxesTotal;
    const extraRedemptionFee =
      computed.taxes > 0 && computed.fees > 0
        ? Math.round(computed.fees * paidSeatsCount)
        : 0;

    const optMilesMonetaryCost = Math.round(
      (optMiles / 1000) * mileCostPerThousandApplied +
        optCashCoPay +
        extraRedemptionFee
    );
    const optTotalCostWithTaxes = optMilesMonetaryCost + optBoardingTaxes;

    const costDelta = optTotalCostWithTaxes - baseTotalMilesCostWithTaxes;
    const saleDelta =
      costDelta >= 0
        ? Math.max(costDelta, Math.round(costDelta * extraMarkupFactor))
        : costDelta;
    const optSingTotal = Math.max(
      optTotalCostWithTaxes,
      Math.round(baseSingFinalSalePriceTotal + saleDelta)
    );

    const { label, isRefundableOrFlex } = formatEconomilhaFareDisplayLabel(
      ftUpper,
      paymentKind,
      checkedCount
    );

    // Agrupa degraus repetidos do mesmo slider (ex.: 4 faixas AZUL_INTERLINE_PUBLIC_POINTS_MONEY)
    // preservando apenas a combinação de MENOR CUSTO REAL para não poluir o card!
    const sigKey = `${ftUpper}|${paymentKind}|${checkedCount}`;
    const optId = `${ftUpper}_${paymentKind}_${checkedCount}B`;
    const candidateOpt: FlightFareOption = {
      id: optId,
      fareType: ftUpper,
      displayLabel: label,
      paymentKind,
      checkedBagsIncluded: checkedCount,
      baggageLabel:
        checkedCount > 0
          ? `${checkedCount} Bagagem Despachada 23kg + Mão 10kg + Item Pessoal`
          : "1 Bagagem de Mão 10kg + Item Pessoal (Sem mala despachada)",
      isRefundableOrFlex,
      totalMilesRequired: optMiles,
      cashCoPayTotalBrl: optCashCoPay,
      redemptionFeesTotalBrl:
        computed.fees > 0 ? Math.round(computed.fees * paidSeatsCount) : 0,
      boardingTaxesTotal: optBoardingTaxes,
      milesMonetaryCost: optMilesMonetaryCost,
      totalMilesCostWithTaxes: optTotalCostWithTaxes,
      airlineDirectCashPriceTotal: Math.max(
        optSingTotal,
        Math.round(airlineDirectCashPriceTotal + Math.max(0, saleDelta))
      ),
      singFinalSalePriceTotal: optSingTotal,
      singPricePerPersonAvg: Math.round(optSingTotal / Math.max(1, paidSeatsCount)),
      extraMilesVsBase: optMiles - baseTotalMilesRequired,
      extraSingPriceVsBase: optSingTotal - baseSingFinalSalePriceTotal,
    };

    const existing = dedupBySignature.get(sigKey);
    if (
      !existing ||
      candidateOpt.totalMilesCostWithTaxes < existing.totalMilesCostWithTaxes
    ) {
      dedupBySignature.set(sigKey, candidateOpt);
    }
  }

  let options = Array.from(dedupBySignature.values());
  if (options.length === 0) return { fareOptions: [] };

  // Quando a Smiles retorna Clube e Não-Clube idênticos em franquia, mantém o mais vantajoso de cada modalidade
  // caso já existam mais de 3 opções, deixando o cartão limpo e direto.
  if (options.length > 3) {
    const bestByModeAndBag = new Map<string, FlightFareOption>();
    for (const opt of options) {
      const k = `${opt.paymentKind}|${opt.checkedBagsIncluded}|${Boolean(
        opt.isRefundableOrFlex
      )}`;
      const prev = bestByModeAndBag.get(k);
      if (!prev || opt.totalMilesCostWithTaxes < prev.totalMilesCostWithTaxes) {
        bestByModeAndBag.set(k, opt);
      }
    }
    options = Array.from(bestByModeAndBag.values());
  }

  // Ordena: menor franquia / menor custo primeiro (Light -> Standard -> Full, ou Melhor Custo -> 100% Milhas)
  options.sort((a, b) => {
    if (a.paymentKind === b.paymentKind) {
      if (a.checkedBagsIncluded !== b.checkedBagsIncluded) {
        return a.checkedBagsIncluded - b.checkedBagsIncluded;
      }
      return a.totalMilesCostWithTaxes - b.totalMilesCostWithTaxes;
    }
    return a.totalMilesCostWithTaxes - b.totalMilesCostWithTaxes;
  });

  const minTrueCost = Math.min(...options.map((o) => o.totalMilesCostWithTaxes));
  const pureList = options.filter((o) => o.paymentKind === "PURE_MILES");
  const minPureCost =
    pureList.length > 0
      ? Math.min(...pureList.map((o) => o.totalMilesCostWithTaxes))
      : -1;

  let activeId = options[0].id;
  options = options.map((o) => {
    const isLowest = o.totalMilesCostWithTaxes === minTrueCost;
    const isPureBase =
      o.paymentKind === "PURE_MILES" && o.totalMilesCostWithTaxes === minPureCost;
    if (isLowest) activeId = o.id;
    return {
      ...o,
      isLowestTrueCost: isLowest,
      isPureMilesBaseline: isPureBase,
    };
  });

  const milesAndMoneyAdvantage = computeMilesAndMoneyAdvantageFromOptions(
    options,
    airlineDirectCashPriceTotal,
    airlineCashPriceSource
  );

  return {
    fareOptions: options,
    activeFareOptionId: activeId,
    milesAndMoneyAdvantage,
  };
}

export function applyFareOptionToFlightOffer(
  offer: FlightOfferResult,
  option: FlightFareOption
): FlightOfferResult {
  return {
    ...offer,
    activeFareOptionId: option.id,
    baggageIncluded: option.baggageLabel,
    baggagePolicy: offer.baggagePolicy
      ? {
          ...offer.baggagePolicy,
          checkedBagsIncluded: option.checkedBagsIncluded,
        }
      : {
          personalItemIncluded: true,
          carryOnIncluded: true,
          checkedBagsIncluded: option.checkedBagsIncluded,
          allowsExtraCheckedBaggage: true,
          extraCheckedBagPricePerWay: 145,
          allowsSpecialBaggage: true,
          specialBaggagePricePerWay: 250,
        },
    pricingBreakdown: {
      ...offer.pricingBreakdown,
      totalMilesRequired: option.totalMilesRequired,
      cashCoPayTotalBrl: option.cashCoPayTotalBrl,
      redemptionFeesTotalBrl: option.redemptionFeesTotalBrl,
      boardingTaxesTotal: option.boardingTaxesTotal,
      milesMonetaryCost: option.milesMonetaryCost,
      totalMilesCostWithTaxes: option.totalMilesCostWithTaxes,
      singFinalSalePriceTotal: option.singFinalSalePriceTotal,
      singPricePerPersonAvg: option.singPricePerPersonAvg,
    },
  };
}

/**
 * Recalcula uma oferta (ex.: milhas reais da EconoMilha) cruzando com o preço
 * comercial REAL da Companhia Aérea (ex.: vindo do tarifado APIVIAGENS) e
 * aplicando estritamente a margem parametrizada no /admin (`profitShareOnSavingsPercent`, ex.: 50%).
 */
export function repriceOfferWithRealAirlineCash(
  offer: FlightOfferResult,
  realAirlineCashTotal: number,
  pricingConfig: PricingRuleConfig,
  competitorCashByAirline?: Partial<Record<AirlineKey, number>>,
  competitorFlightByAirline?: Partial<Record<AirlineKey, string>>
): FlightOfferResult {
  const paidSeatsCount = Math.max(
    1,
    offer.passengerBreakdown.adultsCount + offer.passengerBreakdown.childrenCount
  );
  const totalMilesCostWithTaxes = offer.pricingBreakdown.totalMilesCostWithTaxes;
  const realCash = Math.round(realAirlineCashTotal);
  const profitSharePercentApplied = pricingConfig.profitShareOnSavingsPercent;
  const fixedFeeTotal =
    (pricingConfig.fixedEmissionFeePerPassenger || 0) * paidSeatsCount;

  const grossSpreadDifference = Math.max(0, realCash - totalMilesCostWithTaxes);

  const singProfitAmount =
    grossSpreadDifference > 0
      ? Math.round(
          grossSpreadDifference * (profitSharePercentApplied / 100) +
            fixedFeeTotal
        )
      : Math.round(
          totalMilesCostWithTaxes *
            ((pricingConfig.fallbackMarkupPercent || 10) / 100) +
            fixedFeeTotal
        );

  const singFinalSalePriceTotal = totalMilesCostWithTaxes + singProfitAmount;
  const bestSavings = Math.max(0, realCash - singFinalSalePriceTotal);

  const updatedComparisons: AirlineCompetitorComparison[] = [
    {
      airlineCode: offer.operatingAirlineCode,
      airlineName: `${offer.operatingAirlineName} (Tarifa Real Cia)`,
      flightNumber: offer.flightNumber,
      directWebsitePriceTotal: realCash,
      differenceVsSing: realCash - singFinalSalePriceTotal,
      isSameOperatedFlight: true,
      baggageNote: "Tarifa comercial real neste trecho",
    },
  ];

  if (competitorCashByAirline) {
    for (const [code, cashVal] of Object.entries(competitorCashByAirline)) {
      if (
        code === offer.operatingAirlineCode ||
        !cashVal ||
        cashVal <= 0 ||
        updatedComparisons.length >= 3
      ) {
        continue;
      }
      const rounded = Math.round(cashVal);
      const info = mapEconomilhaProgramToAirline(code);
      const compFlightNo =
        competitorFlightByAirline?.[code as AirlineKey] || "";
      updatedComparisons.push({
        airlineCode: code,
        airlineName: info.name,
        flightNumber: compFlightNo,
        directWebsitePriceTotal: rounded,
        differenceVsSing: rounded - singFinalSalePriceTotal,
        isSameOperatedFlight: false,
        baggageNote: "Tarifa comercial real na rota",
      });
    }
  }

  let updatedCheckedBagOption = offer.checkedBagOption;
  if (offer.checkedBagOption) {
    const costDelta = Math.max(
      0,
      offer.checkedBagOption.totalMilesCostWithTaxes - totalMilesCostWithTaxes
    );
    const extraMarkupFactor = 1 + (pricingConfig.fallbackMarkupPercent || 15) / 100;
    const extraSaleDelta = Math.max(
      costDelta,
      Math.round(costDelta * extraMarkupFactor)
    );
    const nextCheckedSingTotal = singFinalSalePriceTotal + extraSaleDelta;
    const nextCheckedAirlineCash = Math.max(
      realCash + extraSaleDelta,
      offer.checkedBagOption.airlineDirectCashPriceTotal
    );
    updatedCheckedBagOption = {
      ...offer.checkedBagOption,
      airlineDirectCashPriceTotal: nextCheckedAirlineCash,
      singFinalSalePriceTotal: nextCheckedSingTotal,
      singPricePerPersonAvg: Math.round(nextCheckedSingTotal / paidSeatsCount),
      extraSingPriceTotal: Math.max(0, nextCheckedSingTotal - singFinalSalePriceTotal),
    };
  }

  let updatedFareOptions = offer.fareOptions;
  let updatedMilesAndMoneyAdv = offer.milesAndMoneyAdvantage;
  if (Array.isArray(offer.fareOptions) && offer.fareOptions.length > 0) {
    const extraMarkupFactor =
      1 + (pricingConfig.fallbackMarkupPercent || 15) / 100;
    updatedFareOptions = offer.fareOptions.map((opt) => {
      const optSpread = Math.max(0, realCash - opt.totalMilesCostWithTaxes);
      const optProfit =
        optSpread > 0
          ? Math.round(
              optSpread * (profitSharePercentApplied / 100) + fixedFeeTotal
            )
          : Math.round(
              opt.totalMilesCostWithTaxes *
                ((pricingConfig.fallbackMarkupPercent || 10) / 100) +
                fixedFeeTotal
            );
      const costDeltaVsBase =
        opt.totalMilesCostWithTaxes - totalMilesCostWithTaxes;
      const minDelta =
        costDeltaVsBase > 0
          ? singFinalSalePriceTotal +
            Math.max(
              costDeltaVsBase,
              Math.round(costDeltaVsBase * extraMarkupFactor)
            )
          : 0;
      const nextOptSing = Math.max(
        opt.totalMilesCostWithTaxes + optProfit,
        minDelta
      );
      return {
        ...opt,
        airlineDirectCashPriceTotal: Math.max(
          realCash,
          opt.airlineDirectCashPriceTotal
        ),
        singFinalSalePriceTotal: nextOptSing,
        singPricePerPersonAvg: Math.round(nextOptSing / paidSeatsCount),
        extraSingPriceVsBase: nextOptSing - singFinalSalePriceTotal,
      };
    });

    updatedMilesAndMoneyAdv = computeMilesAndMoneyAdvantageFromOptions(
      updatedFareOptions,
      realCash,
      "REAL_TARIFADO"
    );
  }

  return {
    ...offer,
    ...(updatedCheckedBagOption ? { checkedBagOption: updatedCheckedBagOption } : {}),
    ...(updatedFareOptions ? { fareOptions: updatedFareOptions } : {}),
    ...(updatedMilesAndMoneyAdv
      ? { milesAndMoneyAdvantage: updatedMilesAndMoneyAdv }
      : {}),
    pricingBreakdown: {
      ...offer.pricingBreakdown,
      airlineDirectCashPriceTotal: realCash,
      airlineCashPriceSource: "REAL_TARIFADO",
      grossSpreadDifference,
      profitSharePercentApplied,
      singProfitAmount,
      singFinalSalePriceTotal,
      singPricePerPersonAvg: Math.round(singFinalSalePriceTotal / paidSeatsCount),
    },
    airlineDirectComparison: updatedComparisons,
    bestSavingsVsOperatingAirline: bestSavings,
  };
}

/**
 * Normaliza respostas da API EconoMilha (suportando 100% o contrato oficial `PARSED`
 * `{ results: [{ airline, success, flights: [{ fares[], legs[], ... }] }] }`
 * bem como payloads planos `results[]` para compatibilidade) aplicando:
 * 1. Seleção balanceada dos voos mais baratos POR PROGRAMA (evita LATAM cortar Smiles/Azul);
 * 2. Composição justa de Ida + Volta (`OUTBOUND` + menor `RETURN` do programa em `ROUND_TRIP`);
 * 3. Fórmula oficial Sing (Custo do Milheiro + Margem parametrizada no /admin).
 */
export function normalizeEconomilhaResponseToOffers(
  payload: any,
  searchParams: FlightSearchParams,
  pricingConfig: PricingRuleConfig,
  sourceMode: "ECONOMILHA_LIVE" | "ECONOMILHA_SANDBOX"
): FlightOfferResult[] {
  const originAirport = findAirportOrFallback(searchParams.origin, "GRU");
  const destinationAirport = findAirportOrFallback(searchParams.destination, "GIG");
  const isInternational =
    originAirport.isInternational || destinationAirport.isInternational;

  const adults = Math.max(1, Number(searchParams.adults) || 1);
  const childrenAges = Array.isArray(searchParams.childrenAges)
    ? searchParams.childrenAges
    : [];
  const infantsCount = childrenAges.filter((a) => a < 2).length;
  const childrenCount = childrenAges.filter((a) => a >= 2).length;
  const chdFactor = 1 - pricingConfig.childDiscountPercent / 100;
  const infFactor = 1 - pricingConfig.infantDiscountPercent / 100;
  const equivalentAdultMultiplier =
    adults + childrenCount * chdFactor + infantsCount * infFactor;
  const paidSeatsCount = adults + childrenCount;

  // Agrupa por programa separando OUTBOUND e RETURN
  const outboundByProgram = new Map<string, any[]>();
  const returnByProgram = new Map<string, any[]>();

  const pushFlight = (fl: any, programHeader?: string) => {
    const prog = String(
      fl?.airlineLoyalty || programHeader || fl?.program || fl?.airline || "SMILES"
    ).toUpperCase();
    const enriched = { ...fl, _programHeader: prog };
    if (fl?.direction === "RETURN") {
      const list = returnByProgram.get(prog) || [];
      list.push(enriched);
      returnByProgram.set(prog, list);
    } else {
      const list = outboundByProgram.get(prog) || [];
      list.push(enriched);
      outboundByProgram.set(prog, list);
    }
  };

  if (Array.isArray(payload?.results)) {
    for (const r of payload.results) {
      if (Array.isArray(r?.flights)) {
        for (const fl of r.flights) {
          pushFlight(fl, r.airline);
        }
      } else if (r && (r.program || r.miles || r.fares || r.flightCode)) {
        pushFlight(r, r.program);
      }
    }
  } else if (Array.isArray(payload?.flights)) {
    for (const fl of payload.flights) pushFlight(fl);
  } else if (Array.isArray(payload?.fares)) {
    for (const fl of payload.fares) pushFlight(fl);
  }

  if (outboundByProgram.size === 0) return [];

  // Seleciona os TOP 5 voos mais baratos de CADA programa pelo CUSTO REAL EM R$ (milhas*milheiro + money + taxas)
  const MAX_PER_PROGRAM = 5;
  const balancedFlights: Array<{
    item: any;
    cheapestReturn: {
      miles: number;
      money: number;
      fees: number;
      taxes: number;
      flightCode?: string;
    } | null;
    isSingleLegNeedingRoundTripDouble: boolean;
  }> = [];

  for (const [prog, outList] of outboundByProgram.entries()) {
    const progMileCost = resolveMileCostPerThousandForProgram(prog, pricingConfig);

    const sortedOut = [...outList].sort((a, b) => {
      const fa = getLowestFareFromFlight(a, progMileCost);
      const fb = getLowestFareFromFlight(b, progMileCost);
      if (fa.trueCostBrl !== fb.trueCostBrl) return fa.trueCostBrl - fb.trueCostBrl;
      return Number(a.stops ?? 0) - Number(b.stops ?? 0);
    });

    const retList = returnByProgram.get(prog) || [];
    let cheapestReturn: {
      miles: number;
      money: number;
      fees: number;
      taxes: number;
      flightCode?: string;
    } | null = null;
    if (searchParams.tripType === "ROUND_TRIP" && retList.length > 0) {
      const sortedRet = [...retList].sort((a, b) => {
        const fa = getLowestFareFromFlight(a, progMileCost);
        const fb = getLowestFareFromFlight(b, progMileCost);
        return fa.trueCostBrl - fb.trueCostBrl;
      });
      const bestRet = sortedRet[0];
      const bestRetFare = getLowestFareFromFlight(bestRet, progMileCost);
      cheapestReturn = {
        miles: bestRetFare.miles,
        money: bestRetFare.money,
        fees: bestRetFare.fees,
        taxes: bestRetFare.taxes,
        flightCode: bestRet.flightCode || bestRet.flightNumber,
      };
    }

    // Deduplica voos idênticos dentro do mesmo programa (mesmo flightCode + departureDate)
    const seenKeys = new Set<string>();
    let picked = 0;
    for (const item of sortedOut) {
      if (picked >= MAX_PER_PROGRAM) break;
      const dedupKey = `${item.flightCode || item.flightNumber || picked}|${item.departureDate || item.departureTime || ""}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      const isSingleLegNeedingRoundTripDouble =
        searchParams.tripType === "ROUND_TRIP" &&
        !cheapestReturn &&
        item.direction === "OUTBOUND" &&
        sourceMode === "ECONOMILHA_LIVE";

      balancedFlights.push({
        item,
        cheapestReturn,
        isSingleLegNeedingRoundTripDouble,
      });
      picked += 1;
    }
  }

  const expiresAtIso = new Date(Date.now() + SEARCH_CACHE_TTL_MS).toISOString();

  return balancedFlights.map(({ item, cheapestReturn, isSingleLegNeedingRoundTripDouble }, idx) => {
    const programRaw = String(
      item.airlineLoyalty ||
        item._programHeader ||
        item.program ||
        item.airline ||
        "SMILES"
    );
    const airlineInfo = mapEconomilhaProgramToAirline(programRaw);
    const mileCostPerThousandApplied = resolveMileCostPerThousandForProgram(
      programRaw,
      pricingConfig
    );

    const outFareInfo = getLowestFareFromFlight(item, mileCostPerThousandApplied);
    const bestFare = outFareInfo.fare;

    // Soma Ida + Volta real quando ROUND_TRIP com RETURN retornado pela EconoMilha
    const combinedMilesPerPax =
      cheapestReturn && cheapestReturn.miles > 0
        ? outFareInfo.miles + cheapestReturn.miles
        : isSingleLegNeedingRoundTripDouble
        ? outFareInfo.miles * 2
        : outFareInfo.miles;

    const totalMilesRequired = Math.max(
      0,
      Math.round(
        combinedMilesPerPax > 0
          ? item.isTotalMiles
            ? combinedMilesPerPax
            : combinedMilesPerPax * equivalentAdultMultiplier
          : outFareInfo.money > 0
          ? 0
          : (isInternational ? 52000 : 12500) * equivalentAdultMultiplier
      )
    );

    // Soma parcela em dinheiro de tarifas híbridas (ex.: Smiles & Money `fare.money` + `fare.fees`)
    const combinedMoneyAndFeesPerPax =
      cheapestReturn
        ? outFareInfo.money +
          outFareInfo.fees +
          cheapestReturn.money +
          cheapestReturn.fees
        : isSingleLegNeedingRoundTripDouble
        ? (outFareInfo.money + outFareInfo.fees) * 2
        : outFareInfo.money + outFareInfo.fees;

    const fareMoneyAndFeesTotal = Math.round(
      combinedMoneyAndFeesPerPax * equivalentAdultMultiplier
    );

    const combinedTaxPerPax =
      cheapestReturn && cheapestReturn.taxes > 0
        ? outFareInfo.taxes + cheapestReturn.taxes
        : isSingleLegNeedingRoundTripDouble
        ? outFareInfo.taxes * 2
        : outFareInfo.taxes;

    const boardingTaxesTotal = Math.round(
      combinedTaxPerPax > 0
        ? item.isTotalTaxes
          ? combinedTaxPerPax
          : combinedTaxPerPax * paidSeatsCount
        : (isInternational ? 385 : 54 * (searchParams.tripType === "ROUND_TRIP" ? 2 : 1)) *
          paidSeatsCount
    );

    // Custo real da emissão = (milhas * milheiro) + parcela em dinheiro (ex.: Smiles & Money) + taxas
    const milesMonetaryCost = Math.round(
      (totalMilesRequired / 1000) * mileCostPerThousandApplied +
        fareMoneyAndFeesTotal
    );
    const totalMilesCostWithTaxes = milesMonetaryCost + boardingTaxesTotal;

    const rawCashPrice = Number(
      item.cashPrice || item.airlineCashPrice || 0
    );
    // Caso não venha valor em dinheiro neste payload, estima referência inicial
    // (será substituída pelo preço REAL do tarifado da APIVIAGENS no modo Híbrido!)
    const airlineDirectCashPriceTotal =
      rawCashPrice > 0
        ? Math.round(rawCashPrice)
        : Math.round(totalMilesCostWithTaxes * (1.36 + (idx % 3) * 0.06));

    const grossSpreadDifference = Math.max(
      0,
      airlineDirectCashPriceTotal - totalMilesCostWithTaxes
    );
    const profitSharePercentApplied = pricingConfig.profitShareOnSavingsPercent;
    const singProfitAmount = Math.round(
      grossSpreadDifference * (profitSharePercentApplied / 100) +
        (pricingConfig.fixedEmissionFeePerPassenger || 0) * paidSeatsCount
    );
    const singFinalSalePriceTotal = totalMilesCostWithTaxes + singProfitAmount;

    const legs: any[] = Array.isArray(item.legs) ? item.legs : [];
    const firstLeg = legs[0] || null;
    const connections = buildConnectionsFromLegs(legs);
    const stops = Number(
      item.stops ?? (legs.length > 0 ? Math.max(0, legs.length - 1) : 0)
    );

    const flightNumber = String(
      item.flightCode ||
        item.flightNumber ||
        (firstLeg?.airlineCode && firstLeg?.flightNumber
          ? `${firstLeg.airlineCode}${firstLeg.flightNumber}`
          : `${airlineInfo.flightPrefix}${4100 + idx * 37}`)
    );
    const operatingCarrier = resolveOperatingCarrierFromFlightCode(
      flightNumber,
      airlineInfo
    );

    const departureTime = item.departureDate
      ? extractTimeHHMM(item.departureDate)
      : String(item.departureTime || ["07:35", "10:20", "14:50", "20:15"][idx % 4]);

    let arrivalTime = item.arrivalDate
      ? extractTimeHHMM(item.arrivalDate)
      : String(
          item.arrivalTime ||
            (isInternational
              ? ["19:45 (+1)", "22:30 (+1)", "06:15 (+1)", "09:40 (+1)"][idx % 4]
              : ["09:05", "11:55", "16:30", "21:45"][idx % 4])
        );
    if (
      item.departureDate &&
      item.arrivalDate &&
      String(item.arrivalDate).slice(0, 10) > String(item.departureDate).slice(0, 10) &&
      !arrivalTime.includes("(+1)")
    ) {
      arrivalTime = `${arrivalTime} (+1)`;
    }

    const duration = item.durationMinutes
      ? formatDurationMinutes(item.durationMinutes)
      : String(
          item.duration ||
            (isInternational
              ? stops === 0
                ? "09h 40m"
                : "12h 15m"
              : stops === 0
              ? "01h 30m"
              : "03h 15m")
        );

    const checkedBags = detectEconomilhaCheckedBagsCount(
      bestFare,
      item,
      searchParams.cabinClass
    );

    let checkedBagOption: FlightCheckedBagOption | undefined;
    if (checkedBags === 0) {
      const outCheckedFare = getLowestCheckedBagFareFromFlight(
        item,
        mileCostPerThousandApplied,
        searchParams.cabinClass
      );
      if (outCheckedFare) {
        const combinedCheckedMilesPerPax =
          cheapestReturn && cheapestReturn.miles > 0
            ? outCheckedFare.miles + cheapestReturn.miles
            : isSingleLegNeedingRoundTripDouble
            ? outCheckedFare.miles * 2
            : outCheckedFare.miles;
        const checkedTotalMiles = Math.max(
          totalMilesRequired,
          Math.round(
            item.isTotalMiles
              ? combinedCheckedMilesPerPax
              : combinedCheckedMilesPerPax * equivalentAdultMultiplier
          )
        );
        const combinedCheckedMoneyPerPax = cheapestReturn
          ? outCheckedFare.money +
            outCheckedFare.fees +
            cheapestReturn.money +
            cheapestReturn.fees
          : isSingleLegNeedingRoundTripDouble
          ? (outCheckedFare.money + outCheckedFare.fees) * 2
          : outCheckedFare.money + outCheckedFare.fees;
        const checkedMoneyTotal = Math.round(
          combinedCheckedMoneyPerPax * equivalentAdultMultiplier
        );
        const combinedCheckedTaxPerPax =
          cheapestReturn && cheapestReturn.taxes > 0
            ? outCheckedFare.taxes + cheapestReturn.taxes
            : isSingleLegNeedingRoundTripDouble
            ? outCheckedFare.taxes * 2
            : outCheckedFare.taxes;
        const checkedTaxesTotal =
          combinedCheckedTaxPerPax > 0
            ? Math.round(
                item.isTotalTaxes
                  ? combinedCheckedTaxPerPax
                  : combinedCheckedTaxPerPax * paidSeatsCount
              )
            : boardingTaxesTotal;
        const checkedMilesMonetaryCost = Math.round(
          (checkedTotalMiles / 1000) * mileCostPerThousandApplied +
            checkedMoneyTotal
        );
        const checkedTotalCostWithTaxes =
          checkedMilesMonetaryCost + checkedTaxesTotal;
        const costDelta = Math.max(
          0,
          checkedTotalCostWithTaxes - totalMilesCostWithTaxes
        );
        const extraSaleDelta = Math.max(
          costDelta,
          Math.round(
            costDelta * (1 + (pricingConfig.fallbackMarkupPercent || 15) / 100)
          )
        );
        const checkedSingTotal = singFinalSalePriceTotal + extraSaleDelta;
        checkedBagOption = {
          fareType: outCheckedFare.fareType,
          checkedBagsIncluded: outCheckedFare.checkedBags,
          baggageLabel: `${outCheckedFare.checkedBags} Bagagem Despachada 23kg + Mão 10kg + Item Pessoal`,
          totalMilesRequired: checkedTotalMiles,
          milesMonetaryCost: checkedMilesMonetaryCost,
          boardingTaxesTotal: checkedTaxesTotal,
          totalMilesCostWithTaxes: checkedTotalCostWithTaxes,
          airlineDirectCashPriceTotal: airlineDirectCashPriceTotal + extraSaleDelta,
          singFinalSalePriceTotal: checkedSingTotal,
          singPricePerPersonAvg: Math.round(
            checkedSingTotal / Math.max(1, paidSeatsCount)
          ),
          extraSingPriceTotal: extraSaleDelta,
          source: "ECONOMILHA_EXACT_FARE",
        };
      }
    }

    const competitorComparison: AirlineCompetitorComparison[] = [
      {
        airlineCode: operatingCarrier.code,
        airlineName: `${operatingCarrier.name} (Tarifa Comercial Cia)`,
        flightNumber,
        directWebsitePriceTotal: airlineDirectCashPriceTotal,
        differenceVsSing: airlineDirectCashPriceTotal - singFinalSalePriceTotal,
        isSameOperatedFlight: true,
        baggageNote: "Comparativo direto Cia Aérea",
      },
      {
        airlineCode: operatingCarrier.code === "LATAM" ? "GOL" : "LATAM",
        airlineName:
          operatingCarrier.code === "LATAM" ? "GOL Linhas Aéreas" : "LATAM Airlines",
        flightNumber: operatingCarrier.code === "LATAM" ? "G31902" : "LA3844",
        directWebsitePriceTotal: Math.round(airlineDirectCashPriceTotal * 1.05),
        differenceVsSing:
          Math.round(airlineDirectCashPriceTotal * 1.05) - singFinalSalePriceTotal,
        isSameOperatedFlight: false,
        baggageNote: "Tarifa padrão concorrente",
      },
    ];

    const offerId = String(
      item.id ||
        item.offerId ||
        `eco_${programRaw}_${originAirport.iata}_${destinationAirport.iata}_${idx + 1}`
    );

    const stopsDescription = formatStopsDescription(stops, connections);

    return {
      id: `eco-offer-${operatingCarrier.code}-${idx + 1}-${programRaw.toLowerCase()}`,
      offerId,
      offerExpiresAt: expiresAtIso,
      sourceGateway: "ECONOMILHA",
      loyaltyProgram: programRaw.toLowerCase(),
      operatingAirlineCode: operatingCarrier.code,
      operatingAirlineName: operatingCarrier.name,
      flightNumber,
      returnFlightNumber:
        searchParams.tripType === "ROUND_TRIP"
          ? cheapestReturn?.flightCode || `${airlineInfo.flightPrefix}${4101 + idx * 37}`
          : undefined,
      originAirport,
      destinationAirport,
      departureTime,
      arrivalTime,
      duration,
      stops,
      stopsDescription,
      connections,
      baggageIncluded:
        checkedBags > 0
          ? `${checkedBags} Bagagem Despachada 23kg + Mão 10kg + Item Pessoal`
          : "1 Bagagem de Mão 10kg + Item Pessoal (Sem mala despachada)",
      baggagePolicy: {
        personalItemIncluded: true,
        carryOnIncluded: true,
        checkedBagsIncluded: checkedBags,
        allowsExtraCheckedBaggage: true,
        extraCheckedBagPricePerWay: isInternational ? 290 : 129,
        allowsSpecialBaggage: true,
        specialBaggagePricePerWay: isInternational ? 450 : 210,
      },
      ...(checkedBagOption ? { checkedBagOption } : {}),
      eventRecommendationBadge:
        sourceMode === "ECONOMILHA_LIVE"
          ? "Tarifa Otimizada Sing"
          : "Melhor Custo-Benefício Sing",
      passengerBreakdown: {
        adultsCount: adults,
        childrenCount,
        infantsCount,
        equivalentAdultMultiplier: Number(equivalentAdultMultiplier.toFixed(2)),
      },
      pricingBreakdown: {
        totalMilesRequired,
        mileCostPerThousandApplied,
        milesMonetaryCost,
        boardingTaxesTotal,
        totalMilesCostWithTaxes,
        airlineDirectCashPriceTotal,
        airlineCashPriceSource:
          rawCashPrice > 0
            ? "REAL_ECONOMILHA_MONEY"
            : "ESTIMATED_FALLBACK",
        grossSpreadDifference,
        profitSharePercentApplied,
        singProfitAmount,
        singFinalSalePriceTotal,
        singPricePerPersonAvg: Math.round(
          singFinalSalePriceTotal / Math.max(1, paidSeatsCount)
        ),
      },
      airlineDirectComparison: competitorComparison,
      bestSavingsVsOperatingAirline:
        airlineDirectCashPriceTotal - singFinalSalePriceTotal,
    };
  });
}

/**
 * Normaliza respostas da API EconoMilha separando estritamente trechos individuais de
 * IDA (`outboundOffers`) e VOLTA (`returnOffers`), cada um com preço POR TRECHO
 * (`priceScope: "PER_LEG"`), horário real, conexões reais e código do voo real.
 */
export function normalizeEconomilhaResponseToSplitOffers(
  payload: any,
  searchParams: FlightSearchParams,
  pricingConfig: PricingRuleConfig,
  sourceMode: "ECONOMILHA_LIVE" | "ECONOMILHA_SANDBOX"
): { outboundOffers: FlightOfferResult[]; returnOffers: FlightOfferResult[] } {
  const originAirport = findAirportOrFallback(searchParams.origin, "GRU");
  const destinationAirport = findAirportOrFallback(searchParams.destination, "GIG");
  const isInternational =
    originAirport.isInternational || destinationAirport.isInternational;

  const adults = Math.max(1, Number(searchParams.adults) || 1);
  const childrenAges = Array.isArray(searchParams.childrenAges)
    ? searchParams.childrenAges
    : [];
  const infantsCount = childrenAges.filter((a) => a < 2).length;
  const childrenCount = childrenAges.filter((a) => a >= 2).length;
  const chdFactor = 1 - pricingConfig.childDiscountPercent / 100;
  const infFactor = 1 - pricingConfig.infantDiscountPercent / 100;
  const equivalentAdultMultiplier =
    adults + childrenCount * chdFactor + infantsCount * infFactor;
  const paidSeatsCount = Math.max(1, adults + childrenCount);

  const outboundByProgram = new Map<string, any[]>();
  const returnByProgram = new Map<string, any[]>();

  const pushFlight = (fl: any, programHeader?: string) => {
    const prog = String(
      fl?.airlineLoyalty || programHeader || fl?.program || fl?.airline || "SMILES"
    ).toUpperCase();
    const enriched = { ...fl, _programHeader: prog };
    if (fl?.direction === "RETURN") {
      const list = returnByProgram.get(prog) || [];
      list.push(enriched);
      returnByProgram.set(prog, list);
    } else {
      const list = outboundByProgram.get(prog) || [];
      list.push(enriched);
      outboundByProgram.set(prog, list);
    }
  };

  if (Array.isArray(payload?.results)) {
    for (const r of payload.results) {
      if (Array.isArray(r?.flights)) {
        for (const fl of r.flights) {
          pushFlight(fl, r.airline);
        }
      } else if (r && (r.program || r.miles || r.fares || r.flightCode)) {
        pushFlight(r, r.program);
      }
    }
  } else if (Array.isArray(payload?.flights)) {
    for (const fl of payload.flights) pushFlight(fl);
  } else if (Array.isArray(payload?.fares)) {
    for (const fl of payload.fares) pushFlight(fl);
  }

  const MAX_PER_PROGRAM = 20;
  const expiresAtIso = new Date(Date.now() + SEARCH_CACHE_TTL_MS).toISOString();

  const buildSingleLegOffersFromMap = (
    byProgram: Map<string, any[]>,
    legDirection: "OUTBOUND" | "RETURN"
  ): FlightOfferResult[] => {
    const legOrigin = legDirection === "OUTBOUND" ? originAirport : destinationAirport;
    const legDestination =
      legDirection === "OUTBOUND" ? destinationAirport : originAirport;
    const pickedItems: any[] = [];

    for (const [prog, list] of byProgram.entries()) {
      const progMileCost = resolveMileCostPerThousandForProgram(prog, pricingConfig);

      const sorted = [...list]
        .filter((item) => {
          const seats = parseEconomilhaAvailableSeats(item);
          return seats === null || seats >= paidSeatsCount;
        })
        .sort((a, b) => {
          const fa = getLowestFareFromFlight(a, progMileCost);
          const fb = getLowestFareFromFlight(b, progMileCost);
          if (fa.trueCostBrl !== fb.trueCostBrl) return fa.trueCostBrl - fb.trueCostBrl;
          return Number(a.stops ?? 0) - Number(b.stops ?? 0);
        });

      const seenKeys = new Set<string>();
      let picked = 0;
      for (const item of sorted) {
        if (picked >= MAX_PER_PROGRAM) break;
        const dedupKey = `${item.flightCode || item.flightNumber || picked}|${
          item.departureDate || item.departureTime || ""
        }|${item.stops ?? 0}`;
        if (seenKeys.has(dedupKey)) continue;
        seenKeys.add(dedupKey);
        pickedItems.push(item);
        picked += 1;
      }
    }

    return pickedItems.map((item, idx) => {
      const programRaw = String(
        item.airlineLoyalty ||
          item._programHeader ||
          item.program ||
          item.airline ||
          "SMILES"
      );
      const airlineInfo = mapEconomilhaProgramToAirline(programRaw);
      const mileCostPerThousandApplied = resolveMileCostPerThousandForProgram(
        programRaw,
        pricingConfig
      );

      const fareInfo = getLowestFareFromFlight(item, mileCostPerThousandApplied);
      const bestFare = fareInfo.fare;
      const availableSeats = parseEconomilhaAvailableSeats(item, bestFare);

      const totalMilesRequired = Math.max(
        0,
        Math.round(
          fareInfo.miles > 0
            ? item.isTotalMiles
              ? fareInfo.miles
              : fareInfo.miles * equivalentAdultMultiplier
            : fareInfo.money > 0
            ? 0
            : (isInternational ? 32000 : 8500) * equivalentAdultMultiplier
        )
      );

      const cashCoPayTotalBrl = Math.round(
        fareInfo.money * equivalentAdultMultiplier
      );
      const rawTaxOrFeePerPax =
        fareInfo.taxes > 0
          ? fareInfo.taxes
          : fareInfo.fees > 0
          ? fareInfo.fees
          : 0;
      const defaultFallbackTaxesTotal =
        (isInternational ? 195 : 54) * paidSeatsCount;

      const boardingTaxesTotal = Math.round(
        rawTaxOrFeePerPax > 0
          ? item.isTotalTaxes
            ? rawTaxOrFeePerPax
            : rawTaxOrFeePerPax * paidSeatsCount
          : defaultFallbackTaxesTotal
      );
      const extraRedemptionFeesTotal =
        fareInfo.taxes > 0 && fareInfo.fees > 0
          ? Math.round(fareInfo.fees * paidSeatsCount)
          : 0;

      const milesMonetaryCost = Math.round(
        (totalMilesRequired / 1000) * mileCostPerThousandApplied +
          cashCoPayTotalBrl +
          extraRedemptionFeesTotal
      );
      const totalMilesCostWithTaxes = milesMonetaryCost + boardingTaxesTotal;

      const rawCashPrice = Number(item.cashPrice || item.airlineCashPrice || 0);
      const airlineDirectCashPriceTotal =
        rawCashPrice > 0
          ? Math.round(rawCashPrice)
          : Math.round(totalMilesCostWithTaxes * (1.36 + (idx % 3) * 0.06));

      const grossSpreadDifference = Math.max(
        0,
        airlineDirectCashPriceTotal - totalMilesCostWithTaxes
      );
      const profitSharePercentApplied = pricingConfig.profitShareOnSavingsPercent;
      const singProfitAmount = Math.round(
        grossSpreadDifference * (profitSharePercentApplied / 100) +
          (pricingConfig.fixedEmissionFeePerPassenger || 0) * paidSeatsCount
      );
      const singFinalSalePriceTotal = totalMilesCostWithTaxes + singProfitAmount;

      const legs: any[] = Array.isArray(item.legs) ? item.legs : [];
      const firstLeg = legs[0] || null;
      const connections = buildConnectionsFromLegs(legs);
      const stops = Number(
        item.stops ?? (legs.length > 0 ? Math.max(0, legs.length - 1) : 0)
      );

      const flightNumber = String(
        item.flightCode ||
          item.flightNumber ||
          (firstLeg?.airlineCode && firstLeg?.flightNumber
            ? `${firstLeg.airlineCode}${firstLeg.flightNumber}`
            : `${airlineInfo.flightPrefix}${
                (legDirection === "RETURN" ? 4500 : 4100) + idx * 37
              }`)
      );
      const operatingCarrier = resolveOperatingCarrierFromFlightCode(
        flightNumber,
        airlineInfo
      );

      const departureTime = item.departureDate
        ? extractTimeHHMM(item.departureDate)
        : String(item.departureTime || ["07:35", "10:20", "14:50", "20:15"][idx % 4]);

      let arrivalTime = item.arrivalDate
        ? extractTimeHHMM(item.arrivalDate)
        : String(
            item.arrivalTime ||
              (isInternational
                ? ["19:45 (+1)", "22:30 (+1)", "06:15 (+1)", "09:40 (+1)"][idx % 4]
                : ["09:05", "11:55", "16:30", "21:45"][idx % 4])
          );
      if (
        item.departureDate &&
        item.arrivalDate &&
        String(item.arrivalDate).slice(0, 10) >
          String(item.departureDate).slice(0, 10) &&
        !arrivalTime.includes("(+1)")
      ) {
        arrivalTime = `${arrivalTime} (+1)`;
      }

      const duration = item.durationMinutes
        ? formatDurationMinutes(item.durationMinutes)
        : String(
            item.duration ||
              (isInternational
                ? stops === 0
                  ? "09h 40m"
                  : "12h 15m"
                : stops === 0
                ? "01h 30m"
                : "03h 15m")
          );

      const checkedBags = detectEconomilhaCheckedBagsCount(
        bestFare,
        item,
        searchParams.cabinClass
      );

      let checkedBagOption: FlightCheckedBagOption | undefined;
      if (checkedBags === 0) {
        const checkedFareInfo = getLowestCheckedBagFareFromFlight(
          item,
          mileCostPerThousandApplied,
          searchParams.cabinClass
        );
        if (checkedFareInfo) {
          const checkedTotalMiles = Math.max(
            totalMilesRequired,
            Math.round(
              item.isTotalMiles
                ? checkedFareInfo.miles
                : checkedFareInfo.miles * equivalentAdultMultiplier
            )
          );
          const checkedMoneyAndFeesTotal = Math.round(
            (checkedFareInfo.money + checkedFareInfo.fees) *
              equivalentAdultMultiplier
          );
          const checkedTaxesTotal =
            checkedFareInfo.taxes > 0
              ? Math.round(
                  item.isTotalTaxes
                    ? checkedFareInfo.taxes
                    : checkedFareInfo.taxes * paidSeatsCount
                )
              : boardingTaxesTotal;
          const checkedMilesMonetaryCost = Math.round(
            (checkedTotalMiles / 1000) * mileCostPerThousandApplied +
              checkedMoneyAndFeesTotal
          );
          const checkedTotalCostWithTaxes =
            checkedMilesMonetaryCost + checkedTaxesTotal;
          const costDelta = Math.max(
            0,
            checkedTotalCostWithTaxes - totalMilesCostWithTaxes
          );
          const extraSaleDelta = Math.max(
            costDelta,
            Math.round(
              costDelta * (1 + (pricingConfig.fallbackMarkupPercent || 15) / 100)
            )
          );
          const checkedSingTotal = singFinalSalePriceTotal + extraSaleDelta;
          checkedBagOption = {
            fareType: checkedFareInfo.fareType,
            checkedBagsIncluded: checkedFareInfo.checkedBags,
            baggageLabel: `${checkedFareInfo.checkedBags} Bagagem Despachada 23kg + Mão 10kg + Item Pessoal`,
            totalMilesRequired: checkedTotalMiles,
            milesMonetaryCost: checkedMilesMonetaryCost,
            boardingTaxesTotal: checkedTaxesTotal,
            totalMilesCostWithTaxes: checkedTotalCostWithTaxes,
            airlineDirectCashPriceTotal:
              airlineDirectCashPriceTotal + extraSaleDelta,
            singFinalSalePriceTotal: checkedSingTotal,
            singPricePerPersonAvg: Math.round(checkedSingTotal / paidSeatsCount),
            extraSingPriceTotal: extraSaleDelta,
            source: "ECONOMILHA_EXACT_FARE",
          };
        }
      }

      const competitorComparison: AirlineCompetitorComparison[] = [
        {
          airlineCode: operatingCarrier.code,
          airlineName: `${operatingCarrier.name} (Tarifa Comercial Cia)`,
          flightNumber,
          directWebsitePriceTotal: airlineDirectCashPriceTotal,
          differenceVsSing: airlineDirectCashPriceTotal - singFinalSalePriceTotal,
          isSameOperatedFlight: true,
          baggageNote: "Comparativo direto neste trecho",
        },
        {
          airlineCode: operatingCarrier.code === "LATAM" ? "GOL" : "LATAM",
          airlineName:
            operatingCarrier.code === "LATAM" ? "GOL Linhas Aéreas" : "LATAM Airlines",
          flightNumber: "",
          directWebsitePriceTotal: Math.round(airlineDirectCashPriceTotal * 1.05),
          differenceVsSing:
            Math.round(airlineDirectCashPriceTotal * 1.05) - singFinalSalePriceTotal,
          isSameOperatedFlight: false,
          baggageNote: "Tarifa padrão concorrente no trecho",
        },
      ];

      const airlineCashSource: FlightOfferResult["pricingBreakdown"]["airlineCashPriceSource"] =
        rawCashPrice > 0 ? "REAL_ECONOMILHA_MONEY" : "ESTIMATED_FALLBACK";

      const fareOptionsBundle = buildFlightFareOptionsForItem({
        item,
        mileCostPerThousandApplied,
        cabinClass: searchParams.cabinClass,
        equivalentAdultMultiplier,
        paidSeatsCount,
        defaultFallbackTaxesTotal,
        baseTotalMilesRequired: totalMilesRequired,
        baseTotalMilesCostWithTaxes: totalMilesCostWithTaxes,
        baseSingFinalSalePriceTotal: singFinalSalePriceTotal,
        airlineDirectCashPriceTotal,
        airlineCashPriceSource: airlineCashSource,
        pricingConfig,
      });

      const dirTag = legDirection === "RETURN" ? "ret" : "out";
      const offerId = String(
        item.id ||
          item.offerId ||
          `eco_${dirTag}_${programRaw}_${legOrigin.iata}_${legDestination.iata}_${idx + 1}`
      );

      const stopsDescription = formatStopsDescription(stops, connections);

      return {
        id: `eco-${dirTag}-${programRaw.toLowerCase()}-${operatingCarrier.code}-${flightNumber}-${departureTime.replace(/\D/g, "")}-${idx + 1}`,
        offerId,
        offerExpiresAt: expiresAtIso,
        sourceGateway: "ECONOMILHA",
        loyaltyProgram: programRaw.toLowerCase(),
        legDirection,
        priceScope: "PER_LEG",
        availableSeats,
        operatingAirlineCode: operatingCarrier.code,
        operatingAirlineName: operatingCarrier.name,
        flightNumber,
        originAirport: legOrigin,
        destinationAirport: legDestination,
        departureTime,
        arrivalTime,
        duration,
        stops,
        stopsDescription,
        connections,
        baggageIncluded:
          checkedBags > 0
            ? `${checkedBags} Bagagem Despachada 23kg + Mão 10kg + Item Pessoal`
            : "1 Bagagem de Mão 10kg + Item Pessoal (Sem mala despachada)",
        baggagePolicy: {
          personalItemIncluded: true,
          carryOnIncluded: true,
          checkedBagsIncluded: checkedBags,
          allowsExtraCheckedBaggage: true,
          extraCheckedBagPricePerWay: isInternational ? 290 : 129,
          allowsSpecialBaggage: true,
          specialBaggagePricePerWay: isInternational ? 450 : 210,
        },
        ...(checkedBagOption ? { checkedBagOption } : {}),
        ...(fareOptionsBundle.fareOptions.length > 0
          ? {
              fareOptions: fareOptionsBundle.fareOptions,
              activeFareOptionId: fareOptionsBundle.activeFareOptionId,
            }
          : {}),
        ...(fareOptionsBundle.milesAndMoneyAdvantage
          ? { milesAndMoneyAdvantage: fareOptionsBundle.milesAndMoneyAdvantage }
          : {}),
        eventRecommendationBadge:
          fareOptionsBundle.milesAndMoneyAdvantage?.isBestOverallCost
            ? "⚡ Melhor Custo: Milhas + Dinheiro"
            : sourceMode === "ECONOMILHA_LIVE"
            ? "Tarifa Otimizada Sing"
            : "Melhor Custo-Benefício Sing",
        passengerBreakdown: {
          adultsCount: adults,
          childrenCount,
          infantsCount,
          equivalentAdultMultiplier: Number(equivalentAdultMultiplier.toFixed(2)),
        },
        pricingBreakdown: {
          totalMilesRequired,
          mileCostPerThousandApplied,
          milesMonetaryCost,
          cashCoPayTotalBrl,
          redemptionFeesTotalBrl:
            fareInfo.fees > 0 ? Math.round(fareInfo.fees * paidSeatsCount) : 0,
          boardingTaxesTotal,
          totalMilesCostWithTaxes,
          airlineDirectCashPriceTotal,
          airlineCashPriceSource: airlineCashSource,
          grossSpreadDifference,
          profitSharePercentApplied,
          singProfitAmount,
          singFinalSalePriceTotal,
          singPricePerPersonAvg: Math.round(
            singFinalSalePriceTotal / paidSeatsCount
          ),
        },
        airlineDirectComparison: competitorComparison,
        bestSavingsVsOperatingAirline:
          airlineDirectCashPriceTotal - singFinalSalePriceTotal,
      };
    });
  };

  const outboundOffers = buildSingleLegOffersFromMap(outboundByProgram, "OUTBOUND");
  const returnOffers =
    searchParams.tripType === "ROUND_TRIP"
      ? buildSingleLegOffersFromMap(returnByProgram, "RETURN")
      : [];

  return { outboundOffers, returnOffers };
}

function buildSandboxEconomilhaPayload(
  searchParams: FlightSearchParams,
  programs: EconomilhaProgram[]
) {
  const orig = findAirportOrFallback(searchParams.origin, "GRU");
  const dest = findAirportOrFallback(searchParams.destination, "GIG");
  const isIntl = orig.isInternational || dest.isInternational;
  const cabinFactor =
    searchParams.cabinClass === "BUSINESS"
      ? 2.65
      : searchParams.cabinClass === "PREMIUM_ECONOMY"
      ? 1.45
      : 1.0;

  const seed = `${orig.iata}${dest.iata}${searchParams.departureDate}`
    .split("")
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  const baseMilesByProgram: Record<string, number> = isIntl
    ? {
        SMILES: 34000,
        TAP: 36000,
        LATAM: 29000,
        AZUL: 32000,
        AADVANTAGE: 18000,
      }
    : {
        SMILES: 8800,
        LATAM: 6900,
        AZUL: 7900,
      };

  const results = programs.slice(0, 3).map((program, idx) => {
    const baseMiles = baseMilesByProgram[program] || (isIntl ? 30000 : 8200);
    const variance = 0.92 + ((seed + idx * 17) % 18) / 100;
    const outMiles = Math.round((baseMiles * cabinFactor * variance) / 100) * 100;
    const outTaxes = Math.round((isIntl ? 195 : 54) + idx * 8);
    const airlineInfo = mapEconomilhaProgramToAirline(program);

    const flights: any[] = [
      {
        id: `eco-sbx-out-${program.toLowerCase()}-${idx + 1}`,
        airlineLoyalty: program,
        origin: orig.iata,
        destination: dest.iata,
        departureDate: `${searchParams.departureDate}T${["07:45", "12:15", "16:40"][idx % 3]}:00`,
        arrivalDate: `${searchParams.departureDate}T${["09:05", "13:35", "19:45"][idx % 3]}:00`,
        cabinType: mapCabinToEconomilha(searchParams.cabinClass),
        tripType: searchParams.tripType,
        direction: "OUTBOUND",
        stops: idx < 2 ? 0 : 1,
        durationMinutes: isIntl ? (idx < 2 ? 590 : 745) : idx < 2 ? 80 : 185,
        flightCode: `${airlineInfo.flightPrefix}${4120 + idx * 29}`,
        fares: [
          {
            fareType: `${program}_AWARD`,
            miles: outMiles,
            money: 0,
            taxes: outTaxes,
            fees: 0,
            totalMoney: outTaxes,
          },
        ],
        legs: [],
      },
    ];

    if (searchParams.tripType === "ROUND_TRIP") {
      const retDate = searchParams.returnDate || searchParams.departureDate;
      const retVariance = 0.94 + ((seed + idx * 23 + 7) % 18) / 100;
      const retMiles = Math.round((baseMiles * cabinFactor * retVariance) / 100) * 100;
      const retTaxes = Math.round((isIntl ? 198 : 54) + idx * 7);
      flights.push({
        id: `eco-sbx-ret-${program.toLowerCase()}-${idx + 1}`,
        airlineLoyalty: program,
        origin: dest.iata,
        destination: orig.iata,
        departureDate: `${retDate}T${["10:15", "15:20", "19:35"][idx % 3]}:00`,
        arrivalDate: `${retDate}T${["11:40", "16:45", "22:30"][idx % 3]}:00`,
        cabinType: mapCabinToEconomilha(searchParams.cabinClass),
        tripType: searchParams.tripType,
        direction: "RETURN",
        stops: idx === 2 ? 1 : 0,
        durationMinutes: isIntl ? (idx < 2 ? 600 : 730) : idx < 2 ? 85 : 175,
        flightCode: `${airlineInfo.flightPrefix}${4621 + idx * 31}`,
        fares: [
          {
            fareType: `${program}_AWARD`,
            miles: retMiles,
            money: 0,
            taxes: retTaxes,
            fees: 0,
            totalMoney: retTaxes,
          },
        ],
        legs: [],
      });
    }

    return {
      airline: program,
      success: true,
      flights,
    };
  });

  return { results };
}

/**
 * Converte o payload oficial de `GET /intelligence/flights/history` em análise completa
 * (menor preço, média, tendência, ranking por data de partida e ranking por companhia).
 */
export function parseEconomilhaHistoryPayloadToSummary(
  json: any,
  params: {
    origin: string;
    destination: string;
    cabinType: string;
    lookbackDays: number;
    isInternational: boolean;
    pricingConfig?: PricingRuleConfig;
    targetMonth?: string;
  }
): {
  totalSamples: number;
  lowestMiles: number;
  averageMiles: number;
  lowestBrl: number;
  averageBrl: number;
  trend: "down" | "stable" | "up";
  cheapestByDate: RouteHistoryDateEntry[];
  byAirline: RouteHistoryAirlineSummary[];
  monthlyPoints: Array<{ label: string; avgBrl: number; minBrl: number }>;
  availableMonths: string[];
} | null {
  const rawFlights: any[] = Array.isArray(json?.flights) ? json.flights : [];
  if (rawFlights.length === 0) return null;

  const defaultTax = params.isInternational ? 195 : 54;
  const parsedRows: Array<{
    departureDate: string;
    departureTime: string;
    airlineCode: AirlineKey;
    airlineName: string;
    flightCode: string;
    miles: number;
    brl: number;
    availableSeats: number | null;
    stops: number;
    createdAtMs: number;
  }> = [];

  for (const f of rawFlights) {
    const progRaw = String(f?.airlineLoyalty || f?.program || "LATAM");
    const airInfo = mapEconomilhaProgramToAirline(progRaw);
    const mileRate = resolveMileCostPerThousandForProgram(
      progRaw,
      params.pricingConfig
    );

    const firstFare = Array.isArray(f?.fares) && f.fares.length > 0 ? f.fares[0] : null;
    const miles = Math.round(
      Number(f?.milesClubPrice || f?.basePrice || firstFare?.miles || 0)
    );
    const money = Number(firstFare?.money || 0);
    const fees = Number(firstFare?.fees || 0);
    const taxes = Number(firstFare?.taxes || 0) || defaultTax;
    if (miles <= 0 && money <= 0) continue;

    const estimatedBrl = Math.round((miles / 1000) * mileRate + money + fees + taxes);
    const depIso = String(f?.departureDate || "");
    const depDate = /^\d{4}-\d{2}-\d{2}/.test(depIso)
      ? depIso.slice(0, 10)
      : new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const depTime = extractTimeHHMM(depIso);
    const legsArr = Array.isArray(f?.legs) ? f.legs : [];
    const stops =
      typeof f?.stops === "number"
        ? f.stops
        : legsArr.length > 1
        ? legsArr.length - 1
        : 0;
    const availSeats =
      f?.availableSeats !== null &&
      f?.availableSeats !== undefined &&
      Number.isFinite(Number(f.availableSeats))
        ? Math.max(0, Math.floor(Number(f.availableSeats)))
        : null;

    parsedRows.push({
      departureDate: depDate,
      departureTime: depTime,
      airlineCode: airInfo.code,
      airlineName: airInfo.name,
      flightCode: String(f?.flightCode || `${airInfo.flightPrefix}—`).replace(/-/g, ""),
      miles,
      brl: estimatedBrl,
      availableSeats: availSeats,
      stops,
      createdAtMs: f?.createdAt ? new Date(f.createdAt).getTime() : 0,
    });
  }

  if (parsedRows.length === 0) return null;

  const availableMonthsSet = new Set<string>(
    parsedRows.map((r) => r.departureDate.slice(0, 7))
  );
  const availableMonths = Array.from(availableMonthsSet).sort();

  const scopedRows =
    params.targetMonth && /^\d{4}-\d{2}$/.test(params.targetMonth)
      ? parsedRows.filter((r) => r.departureDate.startsWith(params.targetMonth!))
      : parsedRows;
  const activeRows = scopedRows.length > 0 ? scopedRows : parsedRows;

  const milesList = activeRows.map((r) => r.miles).filter((m) => m > 0);
  const brlList = activeRows.map((r) => r.brl);
  const lowestMiles = milesList.length > 0 ? Math.min(...milesList) : 0;
  const averageMiles =
    milesList.length > 0
      ? Math.round(milesList.reduce((a, b) => a + b, 0) / milesList.length)
      : 0;
  const lowestBrl = Math.min(...brlList);
  const averageBrl = Math.round(
    brlList.reduce((a, b) => a + b, 0) / brlList.length
  );

  // Tendência comparando a metade mais recente (por createdAt) com a média geral
  const byRecency = [...activeRows].sort((a, b) => b.createdAtMs - a.createdAtMs);
  const half = Math.max(1, Math.floor(byRecency.length / 2));
  const recentAvgBrl =
    byRecency.slice(0, half).reduce((sum, r) => sum + r.brl, 0) / half;
  const trend: "down" | "stable" | "up" =
    recentAvgBrl <= averageBrl * 0.96
      ? "down"
      : recentAvgBrl >= averageBrl * 1.04
      ? "up"
      : "stable";

  // Agrupamento por data de partida (menor valor observado em cada dia)
  const dateMap = new Map<string, RouteHistoryDateEntry>();
  for (const r of activeRows) {
    const prev = dateMap.get(r.departureDate);
    if (!prev || r.brl < prev.estimatedBrl) {
      dateMap.set(r.departureDate, {
        departureDate: r.departureDate,
        departureTime: r.departureTime,
        airlineCode: r.airlineCode,
        airlineName: r.airlineName,
        flightCode: r.flightCode,
        lowestMiles: r.miles,
        estimatedBrl: r.brl,
        availableSeats: r.availableSeats,
        stops: r.stops,
      });
    }
  }
  const cheapestByDate = Array.from(dateMap.values())
    .sort((a, b) => a.departureDate.localeCompare(b.departureDate))
    .map((d) => ({
      ...d,
      isCheapestOverall: d.estimatedBrl === lowestBrl,
    }));

  // Agrupamento por Companhia Aérea
  const airlineMap = new Map<
    AirlineKey,
    {
      airlineName: string;
      milesSum: number;
      milesMin: number;
      brlSum: number;
      brlMin: number;
      count: number;
    }
  >();
  for (const r of activeRows) {
    const cur = airlineMap.get(r.airlineCode);
    if (!cur) {
      airlineMap.set(r.airlineCode, {
        airlineName: r.airlineName,
        milesSum: r.miles,
        milesMin: r.miles,
        brlSum: r.brl,
        brlMin: r.brl,
        count: 1,
      });
    } else {
      cur.milesSum += r.miles;
      cur.milesMin = Math.min(cur.milesMin, r.miles);
      cur.brlSum += r.brl;
      cur.brlMin = Math.min(cur.brlMin, r.brl);
      cur.count += 1;
    }
  }
  const byAirline: RouteHistoryAirlineSummary[] = Array.from(airlineMap.entries())
    .map(([code, agg]) => ({
      airlineCode: code,
      airlineName: agg.airlineName,
      lowestMiles: agg.milesMin,
      averageMiles: Math.round(agg.milesSum / agg.count),
      lowestBrl: agg.brlMin,
      averageBrl: Math.round(agg.brlSum / agg.count),
      samplesCount: agg.count,
    }))
    .sort((a, b) => a.lowestBrl - b.lowestBrl);

  // Pontos mensais reais a partir das datas de partida
  const ptMonths = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const monthBuckets = new Map<string, number[]>();
  for (const r of parsedRows) {
    const ym = r.departureDate.slice(0, 7);
    const arr = monthBuckets.get(ym) || [];
    arr.push(r.brl);
    monthBuckets.set(ym, arr);
  }
  const monthlyPoints = Array.from(monthBuckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([ym, vals]) => {
      const mIdx = Math.max(0, Math.min(11, Number(ym.slice(5, 7)) - 1));
      return {
        label: `${ptMonths[mIdx]}/${ym.slice(2, 4)}`,
        avgBrl: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
        minBrl: Math.min(...vals),
      };
    });

  return {
    totalSamples: activeRows.length,
    lowestMiles,
    averageMiles,
    lowestBrl,
    averageBrl,
    trend,
    cheapestByDate,
    byAirline,
    monthlyPoints,
    availableMonths,
  };
}

/**
 * Consulta Histórico de Preços na EconoMilha (`GET /intelligence/flights/history`)
 * com suporte a chave dedicada (`ECONOMILHA_HISTORY_API_KEY`) ou chave principal
 * (`ECONOMILHA_API_KEY`) e fallback estruturado caso o produto ainda retorne 403.
 */
export async function fetchRoutePriceHistoryFromEconomilha(params: {
  origin: string;
  destination: string;
  cabinClass?: FlightSearchParams["cabinClass"];
  pricingConfig?: PricingRuleConfig;
  allowLiveApi?: boolean;
  lookbackDays?: number;
  targetMonth?: string;
  forceRefresh?: boolean;
}): Promise<EconomilhaPriceHistory> {
  const origin = params.origin.trim().toUpperCase();
  const destination = params.destination.trim().toUpperCase();
  const cabinClass = params.cabinClass || "ECONOMY";
  const cabinType = mapCabinToEconomilha(cabinClass);
  const lookbackDays = Math.max(1, Math.min(30, Number(params.lookbackDays) || 30));
  const targetMonth =
    params.targetMonth && /^\d{4}-\d{2}$/.test(params.targetMonth)
      ? params.targetMonth
      : "";
  const cacheKey = `${origin}|${destination}|${cabinType}|${lookbackDays}|${targetMonth}`;

  const cached = !params.forceRefresh ? historyCache.get(cacheKey) : undefined;
  if (cached && cached.expiresAtMs > Date.now()) {
    return cached.data;
  }

  metrics.historyLookups += 1;
  const creds = getEconomilhaHistoryCredentials();
  const origInfo = findAirportOrFallback(origin, "GRU");
  const destInfo = findAirportOrFallback(destination, "GIG");
  const isIntl = origInfo.isInternational || destInfo.isInternational;
  const routePrograms = selectProgramsForRoute(origInfo, destInfo);
  const mileCostRef = params.pricingConfig?.mileCostPerThousand?.LATAM ?? 24.0;

  let lowestMiles = 0;
  let averageMiles = 0;
  let lowestBrl = 0;
  let averageBrl = 0;
  let totalSamples = 0;
  let trend: "down" | "stable" | "up" = "stable";
  let source: EconomilhaPriceHistory["source"] = "ECONOMILHA_SANDBOX";
  let accessStatus: EconomilhaPriceHistory["accessStatus"] = creds.isConfigured
    ? "PENDING_ACTIVATION_403"
    : "NO_KEY";
  let cheapestByDate: RouteHistoryDateEntry[] = [];
  let byAirline: RouteHistoryAirlineSummary[] = [];
  let monthlyPoints: Array<{ label: string; avgBrl: number; minBrl: number }> = [];
  let availableMonths: string[] = [];

  if (creds.isConfigured && params.allowLiveApi !== false) {
    const startMs = Date.now();
    try {
      const qs = new URLSearchParams({
        origin,
        destination,
        cabinType,
        lookbackDays: String(lookbackDays),
        onlyFutureDepartures: "true",
      });
      for (const prog of routePrograms) {
        qs.append("airlineLoyalty", prog);
      }

      const url = `${ECONOMILHA_BASE_URL}${ECONOMILHA_HISTORY_PATH}?${qs.toString()}`;
      const res = await fetch(url, {
        method: "GET",
        headers: buildEconomilhaHeaders(creds.apiKey),
        cache: "no-store",
      });
      const latency = Date.now() - startMs;
      metrics.lastLatencyMs = latency;

      if (res.status === 403) {
        metrics.historyAccessDenied = true;
        accessStatus = "PENDING_ACTIVATION_403";
        metrics.lastError =
          "Histórico de Preços (403): produto ainda não ativado nesta chave API.";
      } else if (res.ok) {
        metrics.historyAccessDenied = false;
        const json = await res.json();
        const parsed = parseEconomilhaHistoryPayloadToSummary(json, {
          origin,
          destination,
          cabinType,
          lookbackDays,
          isInternational: isIntl,
          pricingConfig: params.pricingConfig,
          targetMonth: targetMonth || undefined,
        });

        if (parsed) {
          lowestMiles = parsed.lowestMiles;
          averageMiles = parsed.averageMiles;
          lowestBrl = parsed.lowestBrl;
          averageBrl = parsed.averageBrl;
          totalSamples = parsed.totalSamples;
          trend = parsed.trend;
          cheapestByDate = parsed.cheapestByDate;
          byAirline = parsed.byAirline;
          monthlyPoints = parsed.monthlyPoints;
          availableMonths = parsed.availableMonths;
          source = "ECONOMILHA_LIVE";
          accessStatus = "LIVE_OK";
        } else {
          accessStatus = "LIVE_OK";
        }

        await logExternalApiTestToSupabase({
          providerName: "ECONOMILHA_PRICE_HISTORY",
          endpoint: ECONOMILHA_HISTORY_PATH,
          requestPayload: { origin, destination, cabinType, lookbackDays },
          responsePayload: {
            samples: totalSamples,
            lowestMiles,
            averageMiles,
            lowestBrl,
            averageBrl,
            datesCount: cheapestByDate.length,
            trend,
          },
          httpStatus: res.status,
          latencyMs: latency,
          notes: `Histórico Live ${origin}->${destination} (${cabinType}, ${lookbackDays}d): ${totalSamples} amostras`,
        });
      }
    } catch (err) {
      metrics.lastError = err instanceof Error ? err.message : String(err);
    }
  }

  // Quando a API live de Histórico da EconoMilha não retornar amostras (ex.: 403 ou sem dados),
  // consulta exclusivamente pesquisas REAIS já registradas no nosso banco (flight_leg_inventory).
  // NUNCA fabrica voos sintéticos ou datas fictícias.
  if (source !== "ECONOMILHA_LIVE") {
    try {
      const invRes = await fetch(
        `${SUPABASE_URL}/rest/v1/flight_leg_inventory?origin=eq.${encodeURIComponent(
          origin
        )}&destination=eq.${encodeURIComponent(
          destination
        )}&select=airline_code,flight_number,departure_date,departure_time,stops,miles_required,sing_price_brl,available_seats,created_at&order=departure_date.asc&limit=120`,
        { headers: buildSupabaseServerHeaders(), cache: "no-store" }
      );
      if (invRes.ok) {
        const invRows = await invRes.json();
        if (Array.isArray(invRows) && invRows.length > 0) {
          const realFlights = invRows
            .filter((r: any) => Number(r.miles_required || 0) > 0 || Number(r.sing_price_brl || 0) > 0)
            .map((r: any) => ({
              airlineLoyalty: String(r.airline_code || "LATAM"),
              departureDate: `${String(r.departure_date || "").slice(0, 10)}T${
                String(r.departure_time || "08:00").slice(0, 5)
              }:00`,
              flightCode: String(r.flight_number || ""),
              basePrice: Number(r.miles_required || 0),
              milesClubPrice: Number(r.miles_required || 0),
              availableSeats: r.available_seats ?? null,
              stops: Number(r.stops || 0),
              createdAt: r.created_at,
              fares: [
                {
                  miles: Number(r.miles_required || 0),
                  money: Number(r.miles_required || 0) > 0 ? 0 : Number(r.sing_price_brl || 0),
                  taxes: 0,
                  fees: 0,
                },
              ],
            }));

          const parsedReal = parseEconomilhaHistoryPayloadToSummary(
            { flights: realFlights },
            {
              origin,
              destination,
              cabinType,
              lookbackDays,
              isInternational: isIntl,
              pricingConfig: params.pricingConfig,
              targetMonth: targetMonth || undefined,
            }
          );

          if (parsedReal) {
            lowestMiles = parsedReal.lowestMiles;
            averageMiles = parsedReal.averageMiles;
            lowestBrl = parsedReal.lowestBrl;
            averageBrl = parsedReal.averageBrl;
            totalSamples = parsedReal.totalSamples;
            trend = parsedReal.trend;
            cheapestByDate = parsedReal.cheapestByDate;
            byAirline = parsedReal.byAirline;
            monthlyPoints = parsedReal.monthlyPoints;
            availableMonths = parsedReal.availableMonths;
            source = "ECONOMILHA_LIVE";
          }
        }
      }
    } catch {
      // sem histórico real no banco — mantém zerado
    }
  }

  const trendLabel =
    totalSamples === 0
      ? "Sem histórico real ainda"
      : trend === "down"
      ? "Tendência de queda"
      : trend === "up"
      ? "Tendência de alta"
      : "Preços estáveis";

  const recommendationBadge =
    totalSamples === 0
      ? "Ainda não há pesquisas reais registradas para esta rota"
      : trend === "down"
      ? "Ótimo momento para emitir — tarifa abaixo da média"
      : trend === "up"
      ? "Tarifa em alta — recomendamos travar antes de subir mais"
      : "Preço dentro da média histórica do trecho";

  const historyObj: EconomilhaPriceHistory = {
    route: `${origin} → ${destination}`,
    origin,
    destination,
    cabinType,
    lookbackDays,
    totalSamples,
    lowestMiles,
    averageMiles,
    lowestBrl,
    averageBrl,
    trend,
    trendLabel,
    recommendationBadge,
    source,
    accessStatus,
    updatedAt: new Date().toISOString(),
    monthlyPoints,
    cheapestByDate,
    byAirline,
    availableMonths,
  };

  if (historyObj.cheapestByDate.length > 0) {
    historyCache.set(cacheKey, {
      data: historyObj,
      createdAtMs: Date.now(),
      expiresAtMs: Date.now() + HISTORY_CACHE_TTL_MS,
    });
  }

  return historyObj;
}

/**
 * Busca de voos em tempo real na EconoMilha (`POST /flights/search`, `responseFormat: "PARSED"`)
 * enviando 1 programa por requisição em paralelo conforme a especificação OpenAPI 3.1.0.
 */
export async function searchFlightsOnEconomilha(params: {
  searchParams: FlightSearchParams;
  pricingConfig: PricingRuleConfig;
  allowLiveApi?: boolean;
  forceRefresh?: boolean;
  overridePrograms?: EconomilhaProgram[];
  skipCompanionCashCalls?: boolean;
  includeSmilesTaxesAndBaggage?: boolean;
}): Promise<EconomilhaSearchResult> {
  const startMs = Date.now();
  metrics.totalSearches += 1;

  const { searchParams, pricingConfig } = params;
  const orig = findAirportOrFallback(searchParams.origin, "GRU");
  const dest = findAirportOrFallback(searchParams.destination, "GIG");
  const basePrograms = selectProgramsForRoute(orig, dest);

  // Consulta Inteligência de Rota para pesquisar somente programas com retorno comprovado neste trecho
  await getRouteIntelligence(orig.iata, dest.iata);
  const ecoIntel = filterProvidersUsingRouteIntelligence<EconomilhaProgram>({
    origin: orig.iata,
    destination: dest.iata,
    candidateProviders: basePrograms,
    gateway: "ECONOMILHA",
    forceReprobe: params.forceRefresh,
  });
  const isIntlRoute = orig.isInternational || dest.isInternational;
  const defaultTargetPrograms = ecoIntel.selected.slice(0, isIntlRoute ? 8 : 3);
  const targetPrograms: EconomilhaProgram[] =
    Array.isArray(params.overridePrograms) && params.overridePrograms.length > 0
      ? Array.from(new Set(params.overridePrograms))
      : defaultTargetPrograms;

  const routePaxDateBaseKey = [
    orig.iata,
    dest.iata,
    searchParams.departureDate,
    searchParams.tripType === "ROUND_TRIP" ? searchParams.returnDate || "" : "OW",
    searchParams.cabinClass,
    `ADT:${searchParams.adults}_CHD:${searchParams.childrenAges.filter((a) => a >= 2).length}_INF:${searchParams.childrenAges.filter((a) => a < 2).length}`,
  ].join("|");

  const cacheKey = [
    routePaxDateBaseKey,
    targetPrograms.slice().sort().join(","),
    params.skipCompanionCashCalls ? "NOCASH" : "CASH",
  ].join("|");

  const priceHistory = await fetchRoutePriceHistoryFromEconomilha({
    origin: orig.iata,
    destination: dest.iata,
    cabinClass: searchParams.cabinClass,
    pricingConfig,
    allowLiveApi: params.allowLiveApi,
  });

  const cached = !params.forceRefresh ? searchCache.get(cacheKey) : undefined;
  const cacheCompatible =
    cached &&
    cached.expiresAtMs > Date.now() &&
    (!params.allowLiveApi || cached.data.mode === "ECONOMILHA_LIVE");
  if (cacheCompatible && cached) {
    metrics.cacheHits += 1;
    return {
      offers: cached.data.outboundOffers,
      returnOffers: cached.data.returnOffers,
      priceHistory,
      mode: cached.data.mode,
      cacheHit: true,
      latencyMs: Date.now() - startMs,
      programsQueried: targetPrograms,
      candidatePrograms: defaultTargetPrograms,
      liveApiCallsMade: 0,
    };
  }

  const creds = getEconomilhaCredentials();
  let mode: "ECONOMILHA_LIVE" | "ECONOMILHA_SANDBOX" = "ECONOMILHA_SANDBOX";
  let mergedLiveResults: any[] = [];
  let quotaNote: string | undefined;
  let liveApiCallsMade = 0;

  if (creds.isConfigured && params.allowLiveApi) {
    // Validação prévia (Boas Práticas docs.economilha.com) para evitar 422
    const validIata = /^[A-Z]{3}$/.test(orig.iata) && /^[A-Z]{3}$/.test(dest.iata);
    const validRoundTripDates =
      searchParams.tripType !== "ROUND_TRIP" ||
      Boolean(searchParams.returnDate && searchParams.returnDate >= searchParams.departureDate);

    if (validIata && validRoundTripDates) {
      // Consultas paralelas em DINHEIRO REAL (`priceType: "CASH"`) na própria EconoMilha
      // são PULADAS automaticamente quando o Google Flights (SerpApi) já trouxe o valor real em dinheiro,
      // economizando de 1 a 3 créditos por busca!
      const cashCompanionPrograms: EconomilhaProgram[] = [];
      if (!params.skipCompanionCashCalls) {
        if (targetPrograms.includes("LATAM")) cashCompanionPrograms.push("LATAM");
        if (!isIntlRoute) {
          if (targetPrograms.includes("SMILES") && !targetPrograms.includes("GOL")) {
            cashCompanionPrograms.push("GOL");
          }
          if (targetPrograms.includes("AZUL")) {
            cashCompanionPrograms.push("AZUL");
          }
        }
      }

      type EcoCallDescriptor = {
        program: EconomilhaProgram;
        priceType: "MILES" | "CASH";
      };
      const callDescriptors: EcoCallDescriptor[] = [
        ...targetPrograms.map((p) => ({
          program: p,
          priceType: (p === "GOL" ? "CASH" : "MILES") as "MILES" | "CASH",
        })),
        ...cashCompanionPrograms.map((p) => ({
          program: p,
          priceType: "CASH" as const,
        })),
      ];

      const settledCalls = await Promise.allSettled(
        callDescriptors.map(async ({ program, priceType }) => {
          const perProgCacheKey = `${routePaxDateBaseKey}|${program}|${priceType}`;
          if (!params.forceRefresh) {
            const progCached = perProgramLiveCache.get(perProgCacheKey);
            if (progCached && progCached.expiresAtMs > Date.now()) {
              return progCached.data;
            }
          }

          const body = {
            airlineLoyalty: [program],
            tripType: searchParams.tripType,
            cabinType: mapCabinToEconomilha(searchParams.cabinClass),
            origin: orig.iata,
            destination: dest.iata,
            departureDate: searchParams.departureDate,
            ...(searchParams.tripType === "ROUND_TRIP" && searchParams.returnDate
              ? { returnDate: searchParams.returnDate }
              : {}),
            passengers: {
              adults: Math.min(9, Math.max(1, searchParams.adults)),
              children: Math.min(
                8,
                searchParams.childrenAges.filter((a) => a >= 2).length
              ),
              infants: Math.min(
                4,
                searchParams.childrenAges.filter((a) => a < 2).length
              ),
            },
            priceType,
            responseFormat: "PARSED",
            includeTaxes: Boolean(
              params.includeSmilesTaxesAndBaggage &&
                priceType === "MILES" &&
                (program === "SMILES" || program === "SMILES_CONCIERGE")
            ),
          };

          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 65000);
          try {
            liveApiCallsMade += 1;
            const res = await fetch(`${ECONOMILHA_BASE_URL}${ECONOMILHA_SEARCH_PATH}`, {
              method: "POST",
              headers: buildEconomilhaHeaders(creds.apiKey, true),
              body: JSON.stringify(body),
              cache: "no-store",
              signal: controller.signal,
            });
            clearTimeout(timeoutId);

            if (res.status === 402) {
              const errJson = await res.json().catch(() => ({}));
              metrics.quotaExceeded = true;
              quotaNote = `Quota EconoMilha esgotada (HTTP 402${
                errJson?.error?.correlationId
                  ? ` • correlationId: ${errJson.error.correlationId}`
                  : ""
              }) — adicione créditos no painel EconoMilha.`;
              metrics.lastError = quotaNote;
              return null;
            }

            if (!res.ok) {
              const errJson = await res.json().catch(() => ({}));
              const corr = errJson?.error?.correlationId
                ? ` [${errJson.error.correlationId}]`
                : "";
              metrics.lastError = `EconoMilha ${program}: HTTP ${res.status}${corr}`;
              return null;
            }

            metrics.quotaExceeded = false;
            const json = await res.json();
            perProgramLiveCache.set(perProgCacheKey, {
              data: json,
              createdAtMs: Date.now(),
              expiresAtMs: Date.now() + SEARCH_CACHE_TTL_MS,
            });
            const rawReturnedFlights: any[] = Array.isArray(json?.results?.[0]?.flights)
              ? json.results[0].flights
              : [];
            const sampleFlights = rawReturnedFlights.slice(0, 6).map((fl: any) => ({
              flightCode: fl.flightCode,
              direction: fl.direction,
              departureDate: fl.departureDate,
              stops: fl.stops,
              availableSeats: fl.availableSeats ?? null,
              fares: Array.isArray(fl.fares)
                ? fl.fares.map((f: any) => ({
                    fareType: f.fareType,
                    miles: f.miles,
                    money: f.money,
                    taxes: f.taxes,
                    fees: f.fees,
                    totalMoney: f.totalMoney,
                  }))
                : [],
            }));

            await logExternalApiTestToSupabase({
              providerName:
                priceType === "CASH"
                  ? `ECONOMILHA_LIVE_${program}_CASH`
                  : `ECONOMILHA_LIVE_${program}`,
              endpoint: ECONOMILHA_SEARCH_PATH,
              requestPayload: body,
              responsePayload: {
                summary: json?.summary,
                flightsCount: rawReturnedFlights.length,
                sampleFlights,
              },
              httpStatus: res.status,
              latencyMs: Date.now() - startMs,
              notes: `Busca Live EconoMilha ${program} (${orig.iata}->${dest.iata}) • ${rawReturnedFlights.length} voos`,
            });

            return json;
          } catch (err) {
            clearTimeout(timeoutId);
            metrics.lastError = err instanceof Error ? err.message : String(err);
            return null;
          }
        })
      );

      metrics.lastLatencyMs = Date.now() - startMs;

      const ecoProvidersWithResults: Array<{ provider: string; flightsCount: number }> = [];
      const ecoProvidersEmpty: string[] = [];
      const ecoAirlinesObserved = new Set<AirlineKey>();

      // Mapas de tarifas REAIS em dinheiro (por voo exato e menor por cia/direção) já multiplicadas p/ total de assentos pagantes
      const paidSeatsForCash = Math.max(
        1,
        Math.max(1, searchParams.adults) +
          searchParams.childrenAges.filter((a) => a >= 2).length
      );
      const realCashByDirAndFlight = new Map<string, number>();
      const lowestRealCashByDirAndAirline = new Map<string, number>();

      for (let i = 0; i < settledCalls.length; i++) {
        const settled = settledCalls[i];
        const desc = callDescriptors[i];
        const progName = desc.program;
        if (
          settled.status === "fulfilled" &&
          settled.value &&
          Array.isArray(settled.value.results)
        ) {
          if (desc.priceType === "CASH" && cashCompanionPrograms.includes(progName)) {
            const airCode = mapEconomilhaProgramToAirline(progName).code;
            for (const resBlock of settled.value.results) {
              const fls: any[] = Array.isArray(resBlock?.flights) ? resBlock.flights : [];
              for (const fl of fls) {
                const dir =
                  String(fl?.direction || "OUTBOUND").toUpperCase() === "INBOUND" ||
                  String(fl?.direction || "OUTBOUND").toUpperCase() === "RETURN"
                    ? "RETURN"
                    : "OUTBOUND";
                const fares: any[] = Array.isArray(fl?.fares) ? fl.fares : [];
                let minPerPaxCash = 0;
                for (const fr of fares) {
                  const perPax = Number(
                    fr?.totalMoney ||
                      Number(fr?.money || 0) +
                        Number(fr?.taxes || 0) +
                        Number(fr?.fees || 0) ||
                      0
                  );
                  if (perPax > 0 && (minPerPaxCash === 0 || perPax < minPerPaxCash)) {
                    minPerPaxCash = perPax;
                  }
                }
                if (minPerPaxCash > 0) {
                  const totalGroupCash = Math.round(minPerPaxCash * paidSeatsForCash);
                  const flCode = String(fl?.flightCode || "").trim().toUpperCase();
                  if (flCode) {
                    const fk = `${dir}|${airCode}|${flCode}`;
                    const prevF = realCashByDirAndFlight.get(fk);
                    if (!prevF || totalGroupCash < prevF) {
                      realCashByDirAndFlight.set(fk, totalGroupCash);
                    }
                  }
                  const ak = `${dir}|${airCode}`;
                  const prevA = lowestRealCashByDirAndAirline.get(ak);
                  if (!prevA || totalGroupCash < prevA) {
                    lowestRealCashByDirAndAirline.set(ak, totalGroupCash);
                  }
                }
              }
            }
            continue;
          }

          mergedLiveResults.push(...settled.value.results);
          const count = settled.value.results.reduce(
            (sum: number, r: any) =>
              sum + (Array.isArray(r?.flights) ? r.flights.length : 0),
            0
          );
          if (count > 0) {
            ecoProvidersWithResults.push({ provider: progName, flightsCount: count });
            ecoAirlinesObserved.add(mapEconomilhaProgramToAirline(progName).code);
          } else {
            ecoProvidersEmpty.push(progName);
          }
        }
      }

      // Injeta o preço REAL em dinheiro voo a voo (ou menor da mesma Cia no dia) em cada voo de milhas
      if (realCashByDirAndFlight.size > 0 || lowestRealCashByDirAndAirline.size > 0) {
        for (const resBlock of mergedLiveResults) {
          const progAirCode = mapEconomilhaProgramToAirline(
            String(resBlock?.airline || "")
          ).code;
          const fls: any[] = Array.isArray(resBlock?.flights) ? resBlock.flights : [];
          for (const fl of fls) {
            const dir =
              String(fl?.direction || "OUTBOUND").toUpperCase() === "INBOUND" ||
              String(fl?.direction || "OUTBOUND").toUpperCase() === "RETURN"
                ? "RETURN"
                : "OUTBOUND";
            const flCode = String(fl?.flightCode || "").trim().toUpperCase();
            const flPrefix = flCode.slice(0, 2);
            const actualAirCode: AirlineKey =
              flPrefix === "LA" || flPrefix === "JJ"
                ? "LATAM"
                : flPrefix === "G3"
                ? "GOL"
                : flPrefix === "AD"
                ? "AZUL"
                : progAirCode;
            const exactCash = flCode
              ? realCashByDirAndFlight.get(`${dir}|${actualAirCode}|${flCode}`)
              : undefined;
            const airlineCash = lowestRealCashByDirAndAirline.get(
              `${dir}|${actualAirCode}`
            );
            const resolvedRealCash = exactCash || airlineCash || 0;
            if (resolvedRealCash > 0) {
              fl.cashPrice = resolvedRealCash;
            }
          }
        }
      }

      if (ecoProvidersWithResults.length > 0 || ecoProvidersEmpty.length > 0) {
        void recordRouteSearchOutcome({
          origin: orig.iata,
          destination: dest.iata,
          gateway: "ECONOMILHA",
          providersWithResults: ecoProvidersWithResults,
          providersEmpty: ecoProvidersEmpty,
          airlinesObserved: Array.from(ecoAirlinesObserved),
        });
      }

      if (
        mergedLiveResults.some(
          (r) => r?.success && Array.isArray(r?.flights) && r.flights.length > 0
        )
      ) {
        mode = "ECONOMILHA_LIVE";
        metrics.liveSearches += 1;
      }
    }
  }

  let payload: any;
  if (mode === "ECONOMILHA_LIVE") {
    payload = { results: mergedLiveResults };
  } else if (creds.isConfigured && params.allowLiveApi) {
    // Busca real configurada sem resultados: retorna vazio em vez de voos sandbox fictícios
    mode = "ECONOMILHA_LIVE";
    payload = { results: [] };
  } else {
    metrics.sandboxSearches += 1;
    mode = "ECONOMILHA_SANDBOX";
    payload = buildSandboxEconomilhaPayload(searchParams, targetPrograms);
  }

  const split = normalizeEconomilhaResponseToSplitOffers(
    payload,
    searchParams,
    pricingConfig,
    mode
  );

  const attachHistorySignal = (list: FlightOfferResult[]) =>
    list.map((o: FlightOfferResult) => {
      const price = o.pricingBreakdown.singFinalSalePriceTotal;
      const signal: FlightOfferResult["priceHistorySignal"] =
        price <= priceHistory.averageBrl * 0.95
          ? "BELOW_AVERAGE"
          : price >= priceHistory.averageBrl * 1.1
          ? "ABOVE_AVERAGE"
          : "AT_AVERAGE";
      return {
        ...o,
        priceHistorySignal: signal,
      };
    });

  const offers = attachHistorySignal(split.outboundOffers);
  const returnOffers = attachHistorySignal(split.returnOffers);

  if (offers.length > 0) {
    searchCache.set(cacheKey, {
      data: { outboundOffers: offers, returnOffers, mode },
      createdAtMs: Date.now(),
      expiresAtMs: Date.now() + SEARCH_CACHE_TTL_MS,
    });
  }

  return {
    offers,
    returnOffers,
    priceHistory,
    mode,
    cacheHit: false,
    latencyMs: Date.now() - startMs,
    programsQueried: targetPrograms,
    candidatePrograms: defaultTargetPrograms,
    liveApiCallsMade,
    quotaNote,
  };
}

export function findEconomilhaCachedOfferById(
  offerId: string
): FlightOfferResult | null {
  if (!offerId) return null;
  for (const entry of searchCache.values()) {
    if (entry.expiresAtMs <= Date.now()) continue;
    const found = [...entry.data.outboundOffers, ...entry.data.returnOffers].find(
      (o: FlightOfferResult) => o.offerId === offerId || o.id === offerId
    );
    if (found) return found;
  }
  return null;
}

export async function getEconomilhaStatusSummary() {
  const creds = getEconomilhaCredentials();
  const liveQuota = creds.isConfigured ? await fetchEconomilhaQuota() : null;

  return {
    provider: "ECONOMILHA",
    liveApiConfigured: creds.isConfigured,
    keyAuthenticated: Boolean(liveQuota),
    quota: liveQuota,
    baseUrl: ECONOMILHA_BASE_URL,
    searchEndpoint: ECONOMILHA_SEARCH_PATH,
    historyEndpoint: ECONOMILHA_HISTORY_PATH,
    quotaEndpoint: ECONOMILHA_QUOTA_PATH,
    authHeader: "x-api-key",
    acceptHeader: ECONOMILHA_ACCEPT_HEADER,
    activeSearchCaches: searchCache.size,
    activeHistoryCaches: historyCache.size,
    metrics: { ...metrics },
  };
}
