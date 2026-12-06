import { PricingRuleConfig } from "@/lib/db";
import { FlightOfferResult, FlightSearchParams } from "@/lib/flightEngine";
import {
  ApiViagensOptimizationTelemetry,
  ApiViagensProvider,
  PreSearchCalendarDay,
  SearchOptimizationStrategy,
  searchFlightsWithApiViagensOptimization,
} from "@/lib/apiViagensService";
import {
  EconomilhaPriceHistory,
  fetchRoutePriceHistoryFromEconomilha,
  findEconomilhaCachedOfferById,
  searchFlightsOnEconomilha,
} from "@/lib/economilhaService";

export type FlightProviderMode = "HYBRID" | "APIVIAGENS" | "ECONOMILHA";

export interface UnifiedGatewaySummary {
  providerMode: FlightProviderMode;
  sourcesUsed: Array<"APIVIAGENS" | "ECONOMILHA">;
  apiViagensOffersCount: number;
  economilhaOffersCount: number;
  mergedUniqueOffersCount: number;
  economilhaMode: "ECONOMILHA_LIVE" | "ECONOMILHA_SANDBOX" | "SKIPPED";
}

// Registro global de ofertas recentes para validação server-side no Checkout (Stage 1)
const globalOfferRegistry = globalThis as unknown as {
  __singOfferRegistry?: Map<
    string,
    { offer: FlightOfferResult; expiresAtMs: number }
  >;
};

const offerRegistry =
  globalOfferRegistry.__singOfferRegistry ||
  (globalOfferRegistry.__singOfferRegistry = new Map());

export function registerOffersForCheckoutVerification(
  offers: FlightOfferResult[]
) {
  const expiresAtMs = Date.now() + 60 * 60 * 1000; // 60 min
  for (const offer of offers) {
    if (offer.id) {
      offerRegistry.set(offer.id, { offer, expiresAtMs });
    }
    if (offer.offerId) {
      offerRegistry.set(offer.offerId, { offer, expiresAtMs });
    }
  }
  // Limpeza simples se crescer muito
  if (offerRegistry.size > 2000) {
    const now = Date.now();
    for (const [k, v] of offerRegistry.entries()) {
      if (v.expiresAtMs <= now) offerRegistry.delete(k);
    }
  }
}

export function findVerifiedOfferForCheckout(
  offerIdOrInternalId?: string
): FlightOfferResult | null {
  if (!offerIdOrInternalId) return null;
  const entry = offerRegistry.get(offerIdOrInternalId);
  if (entry && entry.expiresAtMs > Date.now()) {
    return entry.offer;
  }
  return findEconomilhaCachedOfferById(offerIdOrInternalId);
}

/**
 * Orquestrador Multi-Provedor:
 * Combina APIVIAGENS (emissão / offer_id PNR + milhas + tarifado) com
 * EconoMilha API v1 (busca multi-programas + histórico de preços).
 */
export async function searchFlightsUnifiedGateway(params: {
  searchParams: FlightSearchParams;
  pricingConfig: PricingRuleConfig;
  providerMode?: FlightProviderMode;
  strategy?: SearchOptimizationStrategy;
  customProviders?: ApiViagensProvider[];
  forceRefresh?: boolean;
  allowLiveCreditSpend?: boolean;
}): Promise<{
  offers: FlightOfferResult[];
  telemetry: ApiViagensOptimizationTelemetry;
  preSearchCalendar: PreSearchCalendarDay[];
  priceHistory: EconomilhaPriceHistory;
  gatewaySummary: UnifiedGatewaySummary;
}> {
  const providerMode: FlightProviderMode =
    params.providerMode === "APIVIAGENS" || params.providerMode === "ECONOMILHA"
      ? params.providerMode
      : "HYBRID";

  const shouldCallApiViagens =
    providerMode === "APIVIAGENS" || providerMode === "HYBRID";
  const shouldCallEconomilha =
    providerMode === "ECONOMILHA" || providerMode === "HYBRID";

  const [apiViagensRes, economilhaRes, fallbackHistory] = await Promise.all([
    shouldCallApiViagens
      ? searchFlightsWithApiViagensOptimization({
          searchParams: params.searchParams,
          pricingConfig: params.pricingConfig,
          strategy: params.strategy || "SMART_ECONOMY",
          customProviders: params.customProviders,
          forceRefresh: params.forceRefresh,
          allowLiveCreditSpend: params.allowLiveCreditSpend,
        })
      : Promise.resolve(null),
    shouldCallEconomilha
      ? searchFlightsOnEconomilha({
          searchParams: params.searchParams,
          pricingConfig: params.pricingConfig,
          allowLiveApi: params.allowLiveCreditSpend,
          forceRefresh: params.forceRefresh,
        })
      : Promise.resolve(null),
    !shouldCallEconomilha
      ? fetchRoutePriceHistoryFromEconomilha({
          origin: params.searchParams.origin,
          destination: params.searchParams.destination,
          cabinClass: params.searchParams.cabinClass,
          pricingConfig: params.pricingConfig,
          allowLiveApi: params.allowLiveCreditSpend,
        })
      : Promise.resolve(null),
  ]);

  const priceHistory = (economilhaRes?.priceHistory ||
    fallbackHistory) as EconomilhaPriceHistory;

  const apiOffers: FlightOfferResult[] = (apiViagensRes?.offers || []).map((o) => {
    const price = o.pricingBreakdown.singFinalSalePriceTotal;
    const signal: FlightOfferResult["priceHistorySignal"] =
      price <= priceHistory.averageBrl * 0.95
        ? "BELOW_AVERAGE"
        : price >= priceHistory.averageBrl * 1.1
        ? "ABOVE_AVERAGE"
        : "AT_AVERAGE";
    return {
      ...o,
      sourceGateway: o.sourceGateway || "APIVIAGENS",
      offerExpiresAt:
        o.offerExpiresAt || new Date(Date.now() + 50 * 60 * 1000).toISOString(),
      priceHistorySignal: signal,
    };
  });

  const ecoOffers: FlightOfferResult[] = economilhaRes?.offers || [];

  // Mesclagem inteligente sem duplicatas: prioriza menor preço e preserva offer_id da APIVIAGENS
  const dedupMap = new Map<string, FlightOfferResult>();
  for (const offer of [...apiOffers, ...ecoOffers]) {
    const key = `${offer.operatingAirlineCode}|${offer.flightNumber}|${offer.departureTime}|${offer.stops}`;
    const existing = dedupMap.get(key);
    if (!existing) {
      dedupMap.set(key, offer);
    } else if (
      offer.pricingBreakdown.singFinalSalePriceTotal <
      existing.pricingBreakdown.singFinalSalePriceTotal
    ) {
      dedupMap.set(key, {
        ...offer,
        offerId: offer.offerId || existing.offerId,
      });
    }
  }

  const mergedOffers = Array.from(dedupMap.values()).sort(
    (a, b) =>
      a.pricingBreakdown.singFinalSalePriceTotal -
      b.pricingBreakdown.singFinalSalePriceTotal
  );

  registerOffersForCheckoutVerification(mergedOffers);

  const defaultTelemetry: ApiViagensOptimizationTelemetry =
    apiViagensRes?.telemetry || {
      cacheKey: `eco_${params.searchParams.origin}_${params.searchParams.destination}`,
      cacheHit: Boolean(economilhaRes?.cacheHit),
      cacheAgeSeconds: 0,
      cacheExpiresInSeconds: 3000,
      liveApiConnected: economilhaRes?.mode === "ECONOMILHA_LIVE",
      strategyApplied: params.strategy || "SMART_ECONOMY",
      roundTripConsolidated: params.searchParams.tripType === "ROUND_TRIP",
      routeClassification: "DOMESTIC_BR",
      queriedProviders: [],
      skippedProviders: [],
      creditsConsumedThisCall: 0,
      creditsSavedThisCall: 0,
      totalSessionCreditsConsumed: 0,
      totalSessionCreditsSaved: 0,
      totalSessionCacheHits: 0,
    };

  // Se rodou apenas EconoMilha, gera calendário de 7 dias compatível
  const preSearchCalendar: PreSearchCalendarDay[] =
    apiViagensRes?.preSearchCalendar ||
    buildCalendarFromPriceHistory(params.searchParams, priceHistory);

  const sourcesUsed: UnifiedGatewaySummary["sourcesUsed"] = [];
  if (apiOffers.length > 0) sourcesUsed.push("APIVIAGENS");
  if (ecoOffers.length > 0) sourcesUsed.push("ECONOMILHA");

  return {
    offers: mergedOffers,
    telemetry: defaultTelemetry,
    preSearchCalendar,
    priceHistory,
    gatewaySummary: {
      providerMode,
      sourcesUsed,
      apiViagensOffersCount: apiOffers.length,
      economilhaOffersCount: ecoOffers.length,
      mergedUniqueOffersCount: mergedOffers.length,
      economilhaMode: economilhaRes?.mode || "SKIPPED",
    },
  };
}

function buildCalendarFromPriceHistory(
  searchParams: FlightSearchParams,
  history: EconomilhaPriceHistory
): PreSearchCalendarDay[] {
  const baseDate = new Date(`${searchParams.departureDate}T12:00:00`);
  if (isNaN(baseDate.getTime())) return [];
  const weekDays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const mults = [1.1, 0.98, 0.9, 0.92, 1.02, 1.14, 0.96];
  const days: PreSearchCalendarDay[] = [];

  for (let offset = -3; offset <= 3; offset++) {
    const d = new Date(baseDate.getTime() + offset * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const dow = d.getDay();
    const price = Math.round(history.lowestBrl * mults[dow]);
    days.push({
      date: iso,
      dayOfWeekLabel: weekDays[dow],
      estimatedLowestSingBRL: price,
      estimatedLowestMiles: Math.round(history.lowestMiles * mults[dow]),
      bestProviderHint: dow === 2 || dow === 3 ? "smiles" : "latam",
      isCheapestInWindow: false,
      isSelectedDate: iso === searchParams.departureDate,
      source:
        history.source === "ECONOMILHA_LIVE" ? "CACHE_REAL" : "FIXED_COST_MATRIX",
    });
  }
  const minP = Math.min(...days.map((d) => d.estimatedLowestSingBRL));
  return days.map((d) => ({ ...d, isCheapestInWindow: d.estimatedLowestSingBRL === minP }));
}
