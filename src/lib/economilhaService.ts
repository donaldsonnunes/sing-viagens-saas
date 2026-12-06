import { AIRPORTS, type Airport } from "@/data/airports";
import {
  type AirlineKey,
  type PricingRuleConfig,
  logExternalApiTestToSupabase,
} from "@/lib/db";
import type {
  AirlineCompetitorComparison,
  FlightOfferResult,
  FlightSearchParams,
} from "@/lib/flightEngine";

/**
 * ============================================================================
 * ECONOMILHA API (https://api.economilha.com / v1)
 * ============================================================================
 * Documentação: https://docs.economilha.com | https://www.economilha.com/integracao-api
 * - Autenticação: Header `x-api-key: SUA_API_KEY`
 * - Padrão JSON: camelCase (`airlineLoyalty`, `departureDate`, `cabinType`, `fares[]`, `legs[]`)
 * - Produtos:
 *   1. Busca de Voos em Tempo Real (milhas + pagante)
 *   2. Histórico de Preços por rota (`lowest`, `average`, `trend`)
 *
 * Opera em modo `LIVE` quando `ECONOMILHA_API_KEY` está configurada e `allowLiveApi=true`,
 * e em modo `SANDBOX` determinístico quando a chave ainda não foi inserida.
 */

export const ECONOMILHA_BASE_URL = (
  process.env.ECONOMILHA_BASE_URL || "https://api.economilha.com"
).replace(/\/$/, "");

export const ECONOMILHA_SEARCH_PATH =
  process.env.ECONOMILHA_SEARCH_PATH || "/v1/flights/search";

export const ECONOMILHA_HISTORY_PATH =
  process.env.ECONOMILHA_HISTORY_PATH || "/v1/history";

export type EconomilhaProgram =
  | "smiles"
  | "latam_pass"
  | "azul"
  | "tap"
  | "aadvantage"
  | "delta"
  | "turkish"
  | "copa"
  | "livelo"
  | "esfera";

export interface EconomilhaPriceHistory {
  route: string;
  origin: string;
  destination: string;
  cabinType: string;
  lowestMiles: number;
  averageMiles: number;
  lowestBrl: number;
  averageBrl: number;
  trend: "down" | "stable" | "up";
  trendLabel: string;
  recommendationBadge: string;
  source: "ECONOMILHA_LIVE" | "ECONOMILHA_SANDBOX";
  updatedAt: string;
  monthlyPoints: Array<{
    label: string;
    avgBrl: number;
    minBrl: number;
  }>;
}

export interface EconomilhaSearchResult {
  offers: FlightOfferResult[];
  priceHistory: EconomilhaPriceHistory;
  mode: "ECONOMILHA_LIVE" | "ECONOMILHA_SANDBOX";
  cacheHit: boolean;
  latencyMs: number;
  programsQueried: string[];
}

interface EconomilhaCacheEntry<T> {
  data: T;
  createdAtMs: number;
  expiresAtMs: number;
}

const SEARCH_CACHE_TTL_MS = 50 * 60 * 1000; // 50 minutos
const HISTORY_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas

const globalForEconomilha = globalThis as unknown as {
  __singEconomilhaSearchCache?: Map<string, EconomilhaCacheEntry<FlightOfferResult[]>>;
  __singEconomilhaHistoryCache?: Map<string, EconomilhaCacheEntry<EconomilhaPriceHistory>>;
  __singEconomilhaMetrics?: {
    totalSearches: number;
    liveSearches: number;
    sandboxSearches: number;
    cacheHits: number;
    historyLookups: number;
    lastLatencyMs: number;
    lastError?: string;
  };
};

const searchCache =
  globalForEconomilha.__singEconomilhaSearchCache ||
  (globalForEconomilha.__singEconomilhaSearchCache = new Map());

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

function findAirportOrFallback(iata: string, fallback: string): Airport {
  const clean = (iata || "").trim().toUpperCase();
  return (
    AIRPORTS.find((a) => a.iata === clean) ||
    AIRPORTS.find((a) => a.iata === fallback) ||
    AIRPORTS[0]
  );
}

export function mapEconomilhaProgramToAirline(program: string): {
  code: AirlineKey;
  name: string;
  flightPrefix: string;
} {
  const p = String(program || "").toLowerCase();
  if (p.includes("latam")) {
    return { code: "LATAM", name: "LATAM Airlines", flightPrefix: "LA" };
  }
  if (p.includes("smiles") || p.includes("gol")) {
    return { code: "GOL", name: "GOL Linhas Aéreas", flightPrefix: "G3" };
  }
  if (p.includes("azul") || p.includes("tudoazul")) {
    return { code: "AZUL", name: "Azul Linhas Aéreas", flightPrefix: "AD" };
  }
  if (p.includes("tap")) {
    return { code: "TAP", name: "TAP Air Portugal", flightPrefix: "TP" };
  }
  if (p.includes("aadvantage") || p.includes("american") || p.includes("delta")) {
    return { code: "AMERICAN", name: "American Airlines", flightPrefix: "AA" };
  }
  if (p.includes("airfrance") || p.includes("klm") || p.includes("turkish")) {
    return { code: "AIRFRANCE", name: "Air France / Parceiros", flightPrefix: "AF" };
  }
  return { code: "LATAM", name: "LATAM Airlines", flightPrefix: "LA" };
}

function mapCabinToEconomilha(cabinClass: FlightSearchParams["cabinClass"]): string {
  if (cabinClass === "BUSINESS") return "business";
  if (cabinClass === "PREMIUM_ECONOMY") return "premium_economy";
  return "economy";
}

function selectProgramsForRoute(origin: Airport, dest: Airport): EconomilhaProgram[] {
  const isIntl = origin.isInternational || dest.isInternational;
  if (!isIntl) {
    return ["smiles", "latam_pass", "azul"];
  }
  const countries = [origin.country, dest.country];
  if (countries.includes("Portugal") || countries.includes("Espanha") || countries.includes("França")) {
    return ["tap", "smiles", "latam_pass", "azul"];
  }
  if (countries.includes("EUA")) {
    return ["aadvantage", "latam_pass", "smiles", "azul"];
  }
  return ["smiles", "latam_pass", "tap", "aadvantage"];
}

/**
 * Normaliza respostas da API EconoMilha (suportando tanto o contrato `results[]`
 * quanto estruturas `fares[]` / `legs[]` em camelCase) para `FlightOfferResult[]`
 * aplicando a fórmula oficial Sing (Custo do Milheiro + Spread sobre a Cia Aérea).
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

  const rawList: any[] = Array.isArray(payload?.results)
    ? payload.results
    : Array.isArray(payload?.fares)
    ? payload.fares
    : Array.isArray(payload?.flights)
    ? payload.flights
    : Array.isArray(payload?.data)
    ? payload.data
    : [];

  if (rawList.length === 0) return [];

  const expiresAtIso = new Date(Date.now() + SEARCH_CACHE_TTL_MS).toISOString();

  return rawList.slice(0, 12).map((item, idx) => {
    const programRaw = String(
      item.program || item.airlineLoyalty || item.loyaltyProgram || item.airline || "smiles"
    );
    const airlineInfo = mapEconomilhaProgramToAirline(programRaw);

    const firstLeg = Array.isArray(item.legs) ? item.legs[0] : null;
    const rawMilesPerPax = Number(
      item.miles || item.points || item.milesTotal || firstLeg?.miles || 0
    );
    const totalMilesRequired = Math.max(
      1000,
      Math.round(
        rawMilesPerPax > 0
          ? item.isTotalMiles
            ? rawMilesPerPax
            : rawMilesPerPax * equivalentAdultMultiplier
          : (isInternational ? 52000 : 12500) * equivalentAdultMultiplier
      )
    );

    const rawTaxes = Number(item.taxes || item.taxAmount || item.boardingTaxes || 0);
    const boardingTaxesTotal = Math.round(
      rawTaxes > 0
        ? item.isTotalTaxes
          ? rawTaxes
          : rawTaxes * paidSeatsCount
        : (isInternational ? 385 : 96) * paidSeatsCount
    );

    const mileCostPerThousandApplied =
      pricingConfig.mileCostPerThousand[airlineInfo.code] ?? 22.0;
    const milesMonetaryCost = Math.round(
      (totalMilesRequired / 1000) * mileCostPerThousandApplied
    );
    const totalMilesCostWithTaxes = milesMonetaryCost + boardingTaxesTotal;

    const rawCashPrice = Number(
      item.cashPrice || item.airlineCashPrice || item.moneyPrice || 0
    );
    const airlineDirectCashPriceTotal =
      rawCashPrice > totalMilesCostWithTaxes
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

    const stops = Number(item.stops ?? firstLeg?.stops ?? 0);
    const flightNumber = String(
      item.flightNumber ||
        firstLeg?.flightNumber ||
        `${airlineInfo.flightPrefix}${4100 + idx * 37}`
    );

    const departureTime = String(
      item.departureTime || firstLeg?.departureTime || ["07:35", "10:20", "14:50", "20:15"][idx % 4]
    );
    const arrivalTime = String(
      item.arrivalTime ||
        firstLeg?.arrivalTime ||
        (isInternational
          ? ["19:45 (+1)", "22:30 (+1)", "06:15 (+1)", "09:40 (+1)"][idx % 4]
          : ["09:05", "11:55", "16:30", "21:45"][idx % 4])
    );
    const duration = String(
      item.duration ||
        firstLeg?.duration ||
        (isInternational ? (stops === 0 ? "09h 40m" : "12h 15m") : stops === 0 ? "01h 30m" : "03h 15m")
    );

    const checkedBags =
      searchParams.cabinClass === "BUSINESS"
        ? 2
        : searchParams.cabinClass === "PREMIUM_ECONOMY" || Boolean(item.checkedBags)
        ? Number(item.checkedBags || 1)
        : 0;

    const competitorComparison: AirlineCompetitorComparison[] = [
      {
        airlineCode: airlineInfo.code,
        airlineName: `${airlineInfo.name} (Tarifa Comercial Cia)`,
        flightNumber,
        directWebsitePriceTotal: airlineDirectCashPriceTotal,
        differenceVsSing: airlineDirectCashPriceTotal - singFinalSalePriceTotal,
        isSameOperatedFlight: true,
        baggageNote: "Comparativo direto Cia Aérea",
      },
      {
        airlineCode: airlineInfo.code === "LATAM" ? "GOL" : "LATAM",
        airlineName: airlineInfo.code === "LATAM" ? "GOL Linhas Aéreas" : "LATAM Airlines",
        flightNumber: airlineInfo.code === "LATAM" ? "G31902" : "LA3844",
        directWebsitePriceTotal: Math.round(airlineDirectCashPriceTotal * 1.05),
        differenceVsSing:
          Math.round(airlineDirectCashPriceTotal * 1.05) - singFinalSalePriceTotal,
        isSameOperatedFlight: false,
        baggageNote: "Tarifa padrão concorrente",
      },
    ];

    const offerId = String(
      item.offerId || item.id || `eco_${programRaw}_${originAirport.iata}_${destinationAirport.iata}_${idx + 1}`
    );

    return {
      id: `eco-offer-${airlineInfo.code}-${idx + 1}-${programRaw}`,
      offerId,
      offerExpiresAt: expiresAtIso,
      sourceGateway: "ECONOMILHA",
      loyaltyProgram: programRaw,
      operatingAirlineCode: airlineInfo.code,
      operatingAirlineName: airlineInfo.name,
      flightNumber,
      returnFlightNumber:
        searchParams.tripType === "ROUND_TRIP"
          ? `${airlineInfo.flightPrefix}${4101 + idx * 37}`
          : undefined,
      originAirport,
      destinationAirport,
      departureTime,
      arrivalTime,
      duration,
      stops,
      stopsDescription: stops === 0 ? "Voo Direto" : `${stops} conexão(ões)`,
      connections: [],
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
      eventRecommendationBadge:
        sourceMode === "ECONOMILHA_LIVE"
          ? `EconoMilha Live • ${programRaw.toUpperCase()}`
          : `EconoMilha • ${programRaw.toUpperCase()}`,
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

function buildSandboxEconomilhaPayload(
  searchParams: FlightSearchParams,
  programs: EconomilhaProgram[]
) {
  const orig = findAirportOrFallback(searchParams.origin, "GRU");
  const dest = findAirportOrFallback(searchParams.destination, "GIG");
  const isIntl = orig.isInternational || dest.isInternational;
  const rtFactor = searchParams.tripType === "ROUND_TRIP" ? 1.82 : 1.0;
  const cabinFactor =
    searchParams.cabinClass === "BUSINESS"
      ? 2.65
      : searchParams.cabinClass === "PREMIUM_ECONOMY"
      ? 1.45
      : 1.0;

  // Semente determinística pela rota + data para consistência em testes
  const seed = `${orig.iata}${dest.iata}${searchParams.departureDate}`
    .split("")
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  const baseMilesByProgram: Record<string, number> = isIntl
    ? {
        smiles: 64000,
        tap: 69000,
        latam_pass: 56000,
        azul: 62000,
        aadvantage: 28000,
      }
    : {
        smiles: 8800,
        latam_pass: 6900,
        azul: 7900,
      };

  const results = programs.slice(0, 4).map((program, idx) => {
    const baseMiles = baseMilesByProgram[program] || (isIntl ? 58000 : 8200);
    const variance = 0.92 + ((seed + idx * 17) % 18) / 100;
    const miles = Math.round((baseMiles * rtFactor * cabinFactor * variance) / 100) * 100;
    const taxes = Math.round((isIntl ? 389 : 54 * (searchParams.tripType === "ROUND_TRIP" ? 2 : 1)) + idx * 12);

    return {
      program,
      miles,
      taxes,
      stops: idx < 2 ? 0 : 1,
      cabin: mapCabinToEconomilha(searchParams.cabinClass),
      departureTime: ["07:45", "12:15", "16:40", "21:10"][idx % 4],
      arrivalTime: isIntl
        ? ["20:10 (+1)", "05:30 (+1)", "09:15 (+1)", "11:20 (+1)"][idx % 4]
        : ["09:00", "13:35", "19:45", "22:30"][idx % 4],
      duration: isIntl
        ? idx < 2
          ? "09h 50m"
          : "12h 25m"
        : idx < 2
        ? "01h 15m"
        : "03h 05m",
      checkedBags: searchParams.cabinClass === "BUSINESS" ? 2 : idx === 1 ? 1 : 0,
    };
  });

  const minMiles = Math.min(...results.map((r) => r.miles));
  const avgMiles = Math.round(
    results.reduce((s, r) => s + r.miles, 0) / Math.max(1, results.length)
  );

  return {
    route: `${orig.iata} → ${dest.iata}`,
    date: searchParams.departureDate,
    results,
    history: {
      lowest: Math.round(minMiles * 0.9),
      average: Math.round(avgMiles * 1.12),
      trend: seed % 3 === 0 ? "down" : seed % 3 === 1 ? "stable" : "up",
    },
  };
}

/**
 * Consulta Histórico de Preços na EconoMilha (Live com `x-api-key` ou Sandbox determinístico)
 */
export async function fetchRoutePriceHistoryFromEconomilha(params: {
  origin: string;
  destination: string;
  cabinClass?: FlightSearchParams["cabinClass"];
  pricingConfig?: PricingRuleConfig;
  allowLiveApi?: boolean;
}): Promise<EconomilhaPriceHistory> {
  const origin = params.origin.trim().toUpperCase();
  const destination = params.destination.trim().toUpperCase();
  const cabinClass = params.cabinClass || "ECONOMY";
  const cabinType = mapCabinToEconomilha(cabinClass);
  const cacheKey = `${origin}|${destination}|${cabinType}`;

  const cached = historyCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now()) {
    return cached.data;
  }

  metrics.historyLookups += 1;
  const creds = getEconomilhaCredentials();
  const origInfo = findAirportOrFallback(origin, "GRU");
  const destInfo = findAirportOrFallback(destination, "GIG");
  const isIntl = origInfo.isInternational || destInfo.isInternational;
  const mileCostRef = params.pricingConfig?.mileCostPerThousand?.LATAM ?? 24.5;

  let lowestMiles = isIntl ? 54000 : 11200;
  let averageMiles = isIntl ? 72500 : 16400;
  let trend: "down" | "stable" | "up" = "down";
  let source: EconomilhaPriceHistory["source"] = "ECONOMILHA_SANDBOX";

  if (creds.isConfigured && params.allowLiveApi !== false) {
    const startMs = Date.now();
    try {
      const qs = new URLSearchParams({
        origin,
        destination,
        cabinType,
      });
      const url = `${ECONOMILHA_BASE_URL}${ECONOMILHA_HISTORY_PATH}?${qs.toString()}`;
      const res = await fetch(url, {
        method: "GET",
        headers: {
          "x-api-key": creds.apiKey,
          Accept: "application/json",
        },
        cache: "no-store",
      });
      const latency = Date.now() - startMs;
      metrics.lastLatencyMs = latency;

      if (res.ok) {
        const json = await res.json();
        const hist = json?.history || json?.data || json;
        if (Number(hist?.lowest || hist?.lowestMiles) > 0) {
          lowestMiles = Number(hist.lowest || hist.lowestMiles);
        }
        if (Number(hist?.average || hist?.averageMiles) > 0) {
          averageMiles = Number(hist.average || hist.averageMiles);
        }
        if (hist?.trend === "down" || hist?.trend === "up" || hist?.trend === "stable") {
          trend = hist.trend;
        }
        source = "ECONOMILHA_LIVE";

        await logExternalApiTestToSupabase({
          providerName: "ECONOMILHA_PRICE_HISTORY",
          endpoint: ECONOMILHA_HISTORY_PATH,
          requestPayload: { origin, destination, cabinType },
          responsePayload: { lowestMiles, averageMiles, trend },
          httpStatus: res.status,
          latencyMs: latency,
          notes: `Histórico EconoMilha ${origin}->${destination} (${cabinType})`,
        });
      }
    } catch (err) {
      metrics.lastError = err instanceof Error ? err.message : String(err);
    }
  } else {
    // Variação determinística realista por rota no Sandbox
    const seed = `${origin}${destination}${cabinType}`
      .split("")
      .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const mult = 0.88 + (seed % 25) / 100;
    const cabinMult =
      cabinClass === "BUSINESS" ? 2.6 : cabinClass === "PREMIUM_ECONOMY" ? 1.45 : 1;
    lowestMiles = Math.round(((isIntl ? 54000 : 11200) * mult * cabinMult) / 100) * 100;
    averageMiles = Math.round((lowestMiles * 1.24) / 100) * 100;
    trend = seed % 3 === 0 ? "down" : seed % 3 === 1 ? "stable" : "up";
  }

  const taxEstimate = isIntl ? 410 : 108;
  const lowestBrl = Math.round((lowestMiles / 1000) * mileCostRef + taxEstimate);
  const averageBrl = Math.round((averageMiles / 1000) * mileCostRef + taxEstimate);

  const monthNames = ["Out", "Nov", "Dez", "Jan", "Fev", "Mar"];
  const multipliers = [1.08, 1.03, 1.15, 0.98, 0.94, 0.91];
  const monthlyPoints = monthNames.map((label, i) => ({
    label,
    avgBrl: Math.round(averageBrl * multipliers[i]),
    minBrl: Math.round(lowestBrl * (0.95 + (i % 3) * 0.04)),
  }));

  const trendLabel =
    trend === "down"
      ? "Tendência de queda"
      : trend === "up"
      ? "Tendência de alta"
      : "Preços estáveis";

  const recommendationBadge =
    trend === "down"
      ? "Ótimo momento para emitir — tarifa abaixo da média"
      : trend === "up"
      ? "Tarifa em alta — recomendamos travar antes de subir mais"
      : "Preço dentro da média histórica do trecho";

  const historyObj: EconomilhaPriceHistory = {
    route: `${origin} → ${destination}`,
    origin,
    destination,
    cabinType,
    lowestMiles,
    averageMiles,
    lowestBrl,
    averageBrl,
    trend,
    trendLabel,
    recommendationBadge,
    source,
    updatedAt: new Date().toISOString(),
    monthlyPoints,
  };

  historyCache.set(cacheKey, {
    data: historyObj,
    createdAtMs: Date.now(),
    expiresAtMs: Date.now() + HISTORY_CACHE_TTL_MS,
  });

  return historyObj;
}

/**
 * Busca de voos em tempo real na EconoMilha (Live com x-api-key ou Sandbox)
 */
export async function searchFlightsOnEconomilha(params: {
  searchParams: FlightSearchParams;
  pricingConfig: PricingRuleConfig;
  allowLiveApi?: boolean;
  forceRefresh?: boolean;
}): Promise<EconomilhaSearchResult> {
  const startMs = Date.now();
  metrics.totalSearches += 1;

  const { searchParams, pricingConfig } = params;
  const orig = findAirportOrFallback(searchParams.origin, "GRU");
  const dest = findAirportOrFallback(searchParams.destination, "GIG");
  const programs = selectProgramsForRoute(orig, dest);

  const cacheKey = [
    orig.iata,
    dest.iata,
    searchParams.departureDate,
    searchParams.tripType === "ROUND_TRIP" ? searchParams.returnDate || "" : "OW",
    searchParams.cabinClass,
    `ADT:${searchParams.adults}_CHD:${searchParams.childrenAges.filter((a) => a >= 2).length}_INF:${searchParams.childrenAges.filter((a) => a < 2).length}`,
  ].join("|");

  const priceHistory = await fetchRoutePriceHistoryFromEconomilha({
    origin: orig.iata,
    destination: dest.iata,
    cabinClass: searchParams.cabinClass,
    pricingConfig,
    allowLiveApi: params.allowLiveApi,
  });

  const cached = !params.forceRefresh ? searchCache.get(cacheKey) : undefined;
  if (cached && cached.expiresAtMs > Date.now()) {
    metrics.cacheHits += 1;
    return {
      offers: cached.data,
      priceHistory,
      mode: getEconomilhaCredentials().isConfigured && params.allowLiveApi
        ? "ECONOMILHA_LIVE"
        : "ECONOMILHA_SANDBOX",
      cacheHit: true,
      latencyMs: Date.now() - startMs,
      programsQueried: programs,
    };
  }

  const creds = getEconomilhaCredentials();
  let mode: "ECONOMILHA_LIVE" | "ECONOMILHA_SANDBOX" = "ECONOMILHA_SANDBOX";
  let payload: any = null;

  if (creds.isConfigured && params.allowLiveApi) {
    try {
      const requestBody = {
        origin: orig.iata,
        destination: dest.iata,
        departureDate: searchParams.departureDate,
        ...(searchParams.tripType === "ROUND_TRIP" && searchParams.returnDate
          ? { returnDate: searchParams.returnDate }
          : {}),
        tripType: searchParams.tripType === "ROUND_TRIP" ? "roundTrip" : "oneWay",
        cabinType: mapCabinToEconomilha(searchParams.cabinClass),
        adults: searchParams.adults,
        children: searchParams.childrenAges.filter((a) => a >= 2).length,
        infants: searchParams.childrenAges.filter((a) => a < 2).length,
        airlineLoyalty: programs,
      };

      const res = await fetch(`${ECONOMILHA_BASE_URL}${ECONOMILHA_SEARCH_PATH}`, {
        method: "POST",
        headers: {
          "x-api-key": creds.apiKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(requestBody),
        cache: "no-store",
      });

      const latency = Date.now() - startMs;
      metrics.lastLatencyMs = latency;

      if (res.ok) {
        payload = await res.json();
        mode = "ECONOMILHA_LIVE";
        metrics.liveSearches += 1;

        await logExternalApiTestToSupabase({
          providerName: "ECONOMILHA_FLIGHTS_LIVE",
          endpoint: ECONOMILHA_SEARCH_PATH,
          requestPayload: requestBody,
          responsePayload: {
            itemsCount: Array.isArray(payload?.results)
              ? payload.results.length
              : Array.isArray(payload?.fares)
              ? payload.fares.length
              : 0,
          },
          httpStatus: res.status,
          latencyMs: latency,
          notes: `Busca Live EconoMilha ${orig.iata}->${dest.iata}`,
        });
      } else {
        metrics.lastError = `HTTP ${res.status}`;
      }
    } catch (err) {
      metrics.lastError = err instanceof Error ? err.message : String(err);
    }
  }

  if (!payload) {
    metrics.sandboxSearches += 1;
    mode = "ECONOMILHA_SANDBOX";
    payload = buildSandboxEconomilhaPayload(searchParams, programs);
  }

  const offers = normalizeEconomilhaResponseToOffers(
    payload,
    searchParams,
    pricingConfig,
    mode
  ).map((o) => {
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

  if (offers.length > 0) {
    searchCache.set(cacheKey, {
      data: offers,
      createdAtMs: Date.now(),
      expiresAtMs: Date.now() + SEARCH_CACHE_TTL_MS,
    });
  }

  return {
    offers,
    priceHistory,
    mode,
    cacheHit: false,
    latencyMs: Date.now() - startMs,
    programsQueried: programs,
  };
}

export function findEconomilhaCachedOfferById(
  offerId: string
): FlightOfferResult | null {
  if (!offerId) return null;
  for (const entry of searchCache.values()) {
    if (entry.expiresAtMs <= Date.now()) continue;
    const found = entry.data.find(
      (o: FlightOfferResult) => o.offerId === offerId || o.id === offerId
    );
    if (found) return found;
  }
  return null;
}

export function getEconomilhaStatusSummary() {
  const creds = getEconomilhaCredentials();
  return {
    provider: "ECONOMILHA",
    liveApiConfigured: creds.isConfigured,
    baseUrl: ECONOMILHA_BASE_URL,
    searchEndpoint: ECONOMILHA_SEARCH_PATH,
    historyEndpoint: ECONOMILHA_HISTORY_PATH,
    authHeader: "x-api-key",
    activeSearchCaches: searchCache.size,
    activeHistoryCaches: historyCache.size,
    metrics: { ...metrics },
  };
}
