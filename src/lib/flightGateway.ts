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
} from "@/lib/flightEngine";
import {
  type ApiViagensOptimizationTelemetry,
  type ApiViagensProvider,
  type PreSearchCalendarDay,
  type SearchOptimizationStrategy,
  searchFlightsWithApiViagensOptimization,
} from "@/lib/apiViagensService";
import {
  type EconomilhaPriceHistory,
  fetchRoutePriceHistoryFromEconomilha,
  findEconomilhaCachedOfferById,
  repriceOfferWithRealAirlineCash,
  searchFlightsOnEconomilha,
} from "@/lib/economilhaService";
import {
  ensureMonthlyCalendarIndexedForRoute,
  type MonthlyCalendarIntelligenceSummary,
} from "@/lib/monthlyCrawlerService";
import {
  getRouteIntelligence,
  type RouteIntelligenceRecord,
} from "@/lib/routeIntelligence";
import {
  getSerpApiCredentials,
  searchFlightsOnGoogleFlightsSerp,
} from "@/lib/googleFlightsSerpService";

export type FlightProviderMode = "HYBRID" | "APIVIAGENS" | "ECONOMILHA";

export interface UnifiedGatewaySummary {
  providerMode: FlightProviderMode;
  sourcesUsed: Array<"APIVIAGENS" | "ECONOMILHA" | "GOOGLE_FLIGHTS">;
  apiViagensOffersCount: number;
  economilhaOffersCount: number;
  googleFlightsOffersCount?: number;
  mergedUniqueOffersCount: number;
  economilhaMode: "ECONOMILHA_LIVE" | "ECONOMILHA_SANDBOX" | "SKIPPED";
}

export type FlightSearchProgressEvent =
  | {
      type: "PARTIAL_OFFERS";
      source: "APIVIAGENS" | "ECONOMILHA";
      offers: FlightOfferResult[];
      returnOffers: FlightOfferResult[];
      telemetry?: ApiViagensOptimizationTelemetry;
      priceHistory?: EconomilhaPriceHistory;
    }
  | {
      type: "MERGED_OFFERS";
      offers: FlightOfferResult[];
      returnOffers: FlightOfferResult[];
      telemetry: ApiViagensOptimizationTelemetry;
      priceHistory: EconomilhaPriceHistory;
      gatewaySummary: UnifiedGatewaySummary;
    }
  | {
      type: "CALENDAR";
      preSearchCalendar: PreSearchCalendarDay[];
      monthlyCalendarDays: PreSearchCalendarDay[];
      monthlyCalendarSummary: MonthlyCalendarIntelligenceSummary;
      routeIntelligence: RouteIntelligenceRecord | null;
    };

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
  onProgress?: (event: FlightSearchProgressEvent) => void;
}): Promise<{
  offers: FlightOfferResult[];
  returnOffers: FlightOfferResult[];
  telemetry: ApiViagensOptimizationTelemetry;
  preSearchCalendar: PreSearchCalendarDay[];
  monthlyCalendarDays: PreSearchCalendarDay[];
  priceHistory: EconomilhaPriceHistory;
  gatewaySummary: UnifiedGatewaySummary;
  monthlyCalendarSummary: MonthlyCalendarIntelligenceSummary;
  routeIntelligence: RouteIntelligenceRecord | null;
}> {
  const providerMode: FlightProviderMode =
    params.providerMode === "APIVIAGENS" || params.providerMode === "ECONOMILHA"
      ? params.providerMode
      : "HYBRID";

  const shouldCallApiViagens =
    providerMode === "APIVIAGENS" || providerMode === "HYBRID";
  const shouldCallEconomilha =
    providerMode === "ECONOMILHA" || providerMode === "HYBRID";

  const requiredSeats = getRequiredSeatsCount(
    params.searchParams.adults,
    params.searchParams.childrenAges
  );

  let partialEmitted = false;
  const emitPartialIfFirst = (
    source: "APIVIAGENS" | "ECONOMILHA",
    rawOffers: FlightOfferResult[],
    rawReturnOffers: FlightOfferResult[],
    extra?: {
      telemetry?: ApiViagensOptimizationTelemetry;
      priceHistory?: EconomilhaPriceHistory;
    }
  ) => {
    if (!params.onProgress || partialEmitted) return;
    const filteredOut = filterOffersBySeatAvailability(rawOffers, requiredSeats)
      .map((o) => ({
        ...o,
        legDirection: o.legDirection || ("OUTBOUND" as const),
        priceScope: "PER_LEG" as const,
        sourceGateway: o.sourceGateway || source,
      }))
      .sort(
        (a, b) =>
          a.pricingBreakdown.singFinalSalePriceTotal -
          b.pricingBreakdown.singFinalSalePriceTotal
      );
    const filteredRet = filterOffersBySeatAvailability(
      rawReturnOffers,
      requiredSeats
    )
      .map((o) => ({
        ...o,
        legDirection: o.legDirection || ("RETURN" as const),
        priceScope: "PER_LEG" as const,
        sourceGateway: o.sourceGateway || source,
      }))
      .sort(
        (a, b) =>
          a.pricingBreakdown.singFinalSalePriceTotal -
          b.pricingBreakdown.singFinalSalePriceTotal
      );
    if (filteredOut.length === 0) return;
    partialEmitted = true;
    registerOffersForCheckoutVerification([...filteredOut, ...filteredRet]);
    params.onProgress({
      type: "PARTIAL_OFFERS",
      source,
      offers: filteredOut,
      returnOffers: filteredRet,
      ...(extra?.telemetry ? { telemetry: extra.telemetry } : {}),
      ...(extra?.priceHistory ? { priceHistory: extra.priceHistory } : {}),
    });
  };

  const isEconomilhaConfigured = Boolean(process.env.ECONOMILHA_API_KEY?.trim());
  const isSerpGoogleFlightsConfigured = getSerpApiCredentials().isConfigured;
  const shouldCallGoogleFlights =
    providerMode === "HYBRID" &&
    isSerpGoogleFlightsConfigured &&
    Boolean(params.allowLiveCreditSpend);

  // Quando SerpApi Google Flights está ativa no modo HYBRID, ela já devolve 300+ cias em dinheiro
  // (poupando os 25 créditos por busca do `tarifado` da APIVIAGENS; se o Google Flights vier vazio,
  // fazemos fallback automático para APIVIAGENS `CASH_FIRST` logo abaixo!).
  const shouldCallApiViagensUpfront =
    shouldCallApiViagens && !(shouldCallGoogleFlights && isEconomilhaConfigured);

  // Em modo HYBRID com EconoMilha ativa, evita consulta DUPLICADA de milhas nas 2 APIs:
  // -> EconoMilha faz TODAS as buscas de milhas (LATAM, Smiles, Azul, Internacionais)
  // -> APIVIAGENS faz SOMENTE `tarifado` (1 chamada) exclusivamente para preço real em dinheiro da Cia!
  const effectiveApiViagensStrategy: SearchOptimizationStrategy =
    providerMode === "HYBRID" &&
    isEconomilhaConfigured &&
    (!params.customProviders || params.customProviders.length === 0)
      ? "CASH_FIRST"
      : params.strategy || "SMART_ECONOMY";

  const [initialApiViagensRes, economilhaRes, googleFlightsRes, fallbackHistory] =
    await Promise.all([
      shouldCallApiViagensUpfront
        ? searchFlightsWithApiViagensOptimization({
            searchParams: params.searchParams,
            pricingConfig: params.pricingConfig,
            strategy: effectiveApiViagensStrategy,
            customProviders: params.customProviders,
            forceRefresh: params.forceRefresh,
            allowLiveCreditSpend: params.allowLiveCreditSpend,
          }).then((res) => {
            if (shouldCallEconomilha && res?.offers?.length) {
              emitPartialIfFirst(
                "APIVIAGENS",
                res.offers,
                res.returnOffers || [],
                { telemetry: res.telemetry }
              );
            }
            return res;
          })
        : Promise.resolve(null),
      shouldCallEconomilha
        ? searchFlightsOnEconomilha({
            searchParams: params.searchParams,
            pricingConfig: params.pricingConfig,
            allowLiveApi: params.allowLiveCreditSpend,
            forceRefresh: params.forceRefresh,
          }).then((res) => {
            if (shouldCallApiViagens && res?.offers?.length) {
              emitPartialIfFirst(
                "ECONOMILHA",
                res.offers,
                res.returnOffers || [],
                { priceHistory: res.priceHistory }
              );
            }
            return res;
          })
        : Promise.resolve(null),
      shouldCallGoogleFlights
        ? searchFlightsOnGoogleFlightsSerp({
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

  // Fallback automático: se o Google Flights estava ativo mas retornou vazio (ex.: franquia mensal esgotada), aciona APIVIAGENS `CASH_FIRST`
  const apiViagensRes =
    !shouldCallApiViagensUpfront &&
    shouldCallApiViagens &&
    (!googleFlightsRes || googleFlightsRes.offers.length === 0)
      ? await searchFlightsWithApiViagensOptimization({
          searchParams: params.searchParams,
          pricingConfig: params.pricingConfig,
          strategy: effectiveApiViagensStrategy,
          customProviders: params.customProviders,
          forceRefresh: params.forceRefresh,
          allowLiveCreditSpend: params.allowLiveCreditSpend,
        })
      : initialApiViagensRes;

  const priceHistory = (economilhaRes?.priceHistory ||
    fallbackHistory) as EconomilhaPriceHistory;

  const enrichApiOffers = (
    list: FlightOfferResult[],
    legDirection: "OUTBOUND" | "RETURN"
  ): FlightOfferResult[] =>
    list.map((o) => {
      const price = o.pricingBreakdown.singFinalSalePriceTotal;
      const signal: FlightOfferResult["priceHistorySignal"] =
        price <= priceHistory.averageBrl * 0.95
          ? "BELOW_AVERAGE"
          : price >= priceHistory.averageBrl * 1.1
          ? "ABOVE_AVERAGE"
          : "AT_AVERAGE";
      return {
        ...o,
        legDirection: o.legDirection || legDirection,
        priceScope: "PER_LEG",
        sourceGateway: o.sourceGateway || "APIVIAGENS",
        offerExpiresAt:
          o.offerExpiresAt || new Date(Date.now() + 50 * 60 * 1000).toISOString(),
        priceHistorySignal: signal,
      };
    });

  const apiOutbound = enrichApiOffers(apiViagensRes?.offers || [], "OUTBOUND");
  const apiReturn = enrichApiOffers(apiViagensRes?.returnOffers || [], "RETURN");
  const googleOutbound = enrichApiOffers(
    googleFlightsRes?.offers || [],
    "OUTBOUND"
  );
  const googleReturn = enrichApiOffers(
    googleFlightsRes?.returnOffers || [],
    "RETURN"
  );
  const rawEcoOutbound: FlightOfferResult[] = economilhaRes?.offers || [];
  const rawEcoReturn: FlightOfferResult[] = economilhaRes?.returnOffers || [];

  const crossPriceAndMergeLeg = (
    apiLegOffers: FlightOfferResult[],
    rawEcoLegOffers: FlightOfferResult[],
    googleLegOffers: FlightOfferResult[],
    fallbackApiOffers: FlightOfferResult[]
  ): { merged: FlightOfferResult[]; ecoRepriced: FlightOfferResult[] } => {
    const singleTicketGoogleCash = googleLegOffers.filter(
      (g) => !g.isSeparateTickets && !String(g.operatingAirlineName || "").includes("+")
    );
    const refPool = [
      ...(apiLegOffers.length > 0 ? apiLegOffers : fallbackApiOffers),
      ...singleTicketGoogleCash,
    ];
    const realCashByFlight = new Map<string, number>();
    const realCashByAirline: Partial<Record<AirlineKey, number>> = {};
    const realFlightByAirline: Partial<Record<AirlineKey, string>> = {};
    let lowestRouteRealCash = 0;

    for (const offer of refPool) {
      // Só usa como referência de preço real em dinheiro da Cia se realmente veio de `tarifado` ou `GOOGLE_FLIGHTS` (nunca fallback +35%)
      const isRealCashOffer =
        offer.loyaltyProgram === "tarifado" ||
        offer.pricingBreakdown.airlineCashPriceSource === "REAL_TARIFADO" ||
        offer.pricingBreakdown.airlineCashPriceSource === "REAL_GOOGLE_FLIGHTS";
      if (!isRealCashOffer) continue;

      const cashVal = Number(offer.pricingBreakdown.airlineDirectCashPriceTotal || 0);
      if (cashVal <= 0) continue;

      if (lowestRouteRealCash === 0 || cashVal < lowestRouteRealCash) {
        lowestRouteRealCash = cashVal;
      }

      const flCodePrimary = String(offer.flightNumber || "")
        .split("/")[0]
        .trim()
        .toUpperCase();
      if (flCodePrimary) {
        const prevFl = realCashByFlight.get(flCodePrimary);
        if (!prevFl || cashVal < prevFl) {
          realCashByFlight.set(flCodePrimary, cashVal);
        }
      }

      // Garante que o prefixo do voo realmente pertence àquela Cia antes de usar como referência da Cia
      // (evita que um voo UA6170 da United mapeado com fallback LATAM contamine o preço real da LATAM)
      const flPrefix = String(offer.flightNumber || "").trim().toUpperCase().slice(0, 2);
      const prefixMatchesAirline =
        !flPrefix ||
        (offer.operatingAirlineCode === "LATAM" && (flPrefix === "LA" || flPrefix === "JJ")) ||
        (offer.operatingAirlineCode === "GOL" && flPrefix === "G3") ||
        (offer.operatingAirlineCode === "AZUL" && flPrefix === "AD") ||
        (offer.operatingAirlineCode === "TAP" && flPrefix === "TP") ||
        (offer.operatingAirlineCode === "IBERIA" && flPrefix === "IB") ||
        (offer.operatingAirlineCode === "AMERICAN" && flPrefix === "AA") ||
        (offer.operatingAirlineCode === "AIRFRANCE" && flPrefix === "AF");

      if (prefixMatchesAirline) {
        const prevAir = realCashByAirline[offer.operatingAirlineCode];
        if (!prevAir || cashVal < prevAir) {
          realCashByAirline[offer.operatingAirlineCode] = cashVal;
          if (offer.flightNumber && !offer.flightNumber.endsWith("—")) {
            realFlightByAirline[offer.operatingAirlineCode] = offer.flightNumber;
          }
        }
      }

      for (const comp of offer.airlineDirectComparison || []) {
        const code = comp.airlineCode as AirlineKey;
        const cPrice = Number(comp.directWebsitePriceTotal || 0);
        if (cPrice > 0) {
          const existingComp = realCashByAirline[code];
          if (!existingComp || cPrice < existingComp) {
            realCashByAirline[code] = cPrice;
            if (comp.flightNumber && !comp.flightNumber.endsWith("—")) {
              realFlightByAirline[code] = comp.flightNumber;
            }
          }
        }
      }
    }

    const ecoRepriced: FlightOfferResult[] = rawEcoLegOffers.map((eco) => {
      // Se a própria EconoMilha já trouxe o preço REAL em dinheiro da Cia (`priceType: "CASH"` voo a voo), preserva!
      if (eco.pricingBreakdown.airlineCashPriceSource === "REAL_ECONOMILHA_MONEY") {
        return eco;
      }
      const flCodeOnly = String(eco.flightNumber || "").trim().toUpperCase();
      // Compara SOMENTE com o mesmo código de voo exato (ex.: UA2011) ou mesma cia aérea real (nunca mistura tarifa de outra cia)
      const matchedRealCash =
        (flCodeOnly ? realCashByFlight.get(flCodeOnly) : 0) ||
        realCashByAirline[eco.operatingAirlineCode] ||
        0;

      if (matchedRealCash > 0) {
        return repriceOfferWithRealAirlineCash(
          eco,
          matchedRealCash,
          params.pricingConfig,
          realCashByAirline,
          realFlightByAirline
        );
      }
      return eco;
    });

    const dedupMap = new Map<string, FlightOfferResult>();
    for (const offer of [...apiLegOffers, ...googleLegOffers, ...ecoRepriced]) {
      const primaryFl = String(offer.flightNumber || "")
        .split("/")[0]
        .trim()
        .toUpperCase();
      const key = `${offer.operatingAirlineName}|${primaryFl}|${offer.departureTime}|${offer.stops}`;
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

    const merged = Array.from(dedupMap.values()).sort(
      (a, b) =>
        a.pricingBreakdown.singFinalSalePriceTotal -
        b.pricingBreakdown.singFinalSalePriceTotal
    );

    return { merged, ecoRepriced };
  };

  const outboundMergedRes = crossPriceAndMergeLeg(
    apiOutbound,
    rawEcoOutbound,
    googleOutbound,
    apiOutbound
  );
  const returnMergedRes =
    params.searchParams.tripType === "ROUND_TRIP"
      ? crossPriceAndMergeLeg(apiReturn, rawEcoReturn, googleReturn, apiOutbound)
      : { merged: [], ecoRepriced: [] };

  const mergedOffers = filterOffersBySeatAvailability(
    outboundMergedRes.merged,
    requiredSeats
  );
  const mergedReturnOffers = filterOffersBySeatAvailability(
    returnMergedRes.merged,
    requiredSeats
  );
  const apiOffers = apiOutbound;
  const ecoOffers = outboundMergedRes.ecoRepriced;

  registerOffersForCheckoutVerification([
    ...mergedOffers,
    ...mergedReturnOffers,
  ]);

  // Grava auditoria detalhada das cotações + margens reais no Supabase (e inventário EconoMilha)
  if (mergedOffers.length > 0 && params.allowLiveCreditSpend) {
    const auditOffers = mergedOffers.slice(0, 8).map((o) => ({
      sourceGateway: o.sourceGateway || "APIVIAGENS",
      airline: o.operatingAirlineCode,
      flightNumber: o.flightNumber,
      returnFlightNumber: o.returnFlightNumber || null,
      availableSeats: o.availableSeats ?? null,
      loyaltyProgram: o.loyaltyProgram || o.operatingAirlineCode.toLowerCase(),
      stops: o.stops,
      totalMilesRequired: o.pricingBreakdown.totalMilesRequired,
      mileCostPerThousand: o.pricingBreakdown.mileCostPerThousandApplied,
      milesAndMoneyCost: o.pricingBreakdown.milesMonetaryCost,
      boardingTaxesTotal: o.pricingBreakdown.boardingTaxesTotal,
      totalCostWithTaxes: o.pricingBreakdown.totalMilesCostWithTaxes,
      airlineDirectCashPrice: o.pricingBreakdown.airlineDirectCashPriceTotal,
      grossSpread: o.pricingBreakdown.grossSpreadDifference,
      profitSharePercent: o.pricingBreakdown.profitSharePercentApplied,
      singProfitAmount: o.pricingBreakdown.singProfitAmount,
      singFinalSalePrice: o.pricingBreakdown.singFinalSalePriceTotal,
      customerSavings: o.bestSavingsVsOperatingAirline,
    }));

    void logExternalApiTestToSupabase({
      providerName: "QUOTE_AUDIT_SUMMARY",
      endpoint: "/api/flights/search",
      requestPayload: {
        origin: params.searchParams.origin,
        destination: params.searchParams.destination,
        departureDate: params.searchParams.departureDate,
        returnDate: params.searchParams.returnDate || null,
        tripType: params.searchParams.tripType,
        adults: params.searchParams.adults,
        providerMode,
        profitSharePercent: params.pricingConfig.profitShareOnSavingsPercent,
      },
      responsePayload: {
        offersCount: mergedOffers.length,
        apiViagensCount: apiOffers.length,
        economilhaCount: ecoOffers.length,
        offers: auditOffers,
      },
      httpStatus: 200,
      notes: `Auditoria ${params.searchParams.origin}->${params.searchParams.destination} (${params.searchParams.departureDate}) • Margem ${params.pricingConfig.profitShareOnSavingsPercent}% • Menor Sing R$ ${mergedOffers[0].pricingBreakdown.singFinalSalePriceTotal} (Lucro R$ ${mergedOffers[0].pricingBreakdown.singProfitAmount})`,
    });

    if (ecoOffers.length > 0 && economilhaRes?.mode === "ECONOMILHA_LIVE") {
      const orig = params.searchParams.origin.trim().toUpperCase();
      const dest = params.searchParams.destination.trim().toUpperCase();
      const cabin = (params.searchParams.cabinClass || "ECONOMY").toUpperCase();
      const nowIso = new Date().toISOString();
      const ecoChd = params.searchParams.childrenAges.filter((a) => a >= 2).length;
      const ecoInf = params.searchParams.childrenAges.filter((a) => a < 2).length;
      const ecoPaxTag = `ADT${params.searchParams.adults}_CHD${ecoChd}_INF${ecoInf}`;
      const ecoRow = {
        id: `leg_${orig}_${dest}_${params.searchParams.departureDate}_economilha_${cabin}_${ecoPaxTag}`,
        origin: orig,
        destination: dest,
        flight_date: params.searchParams.departureDate,
        year_month: params.searchParams.departureDate.slice(0, 7),
        provider: "economilha",
        cabin_class: cabin,
        lowest_miles: Math.min(
          ...ecoOffers.map((o) => o.pricingBreakdown.totalMilesRequired)
        ),
        lowest_tax_brl: Math.min(
          ...ecoOffers.map((o) => o.pricingBreakdown.boardingTaxesTotal)
        ),
        lowest_cash_brl: Math.min(
          ...ecoOffers.map((o) => o.pricingBreakdown.airlineDirectCashPriceTotal)
        ),
        lowest_sing_brl: Math.min(
          ...ecoOffers.map((o) => o.pricingBreakdown.singFinalSalePriceTotal)
        ),
        flights_count: ecoOffers.length,
        path_airports: [orig, dest],
        offers_payload: ecoOffers,
        source_type: "ECONOMILHA_LIVE",
        fetched_at: nowIso,
        offer_expires_at: new Date(Date.now() + 50 * 60 * 1000).toISOString(),
        cache_expires_at: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
      };

      void fetch(`${SUPABASE_URL}/rest/v1/flight_leg_inventory?on_conflict=id`, {
        method: "POST",
        headers: buildSupabaseServerHeaders({
          Prefer: "resolution=merge-duplicates,return=minimal",
        }),
        body: JSON.stringify([ecoRow]),
      }).catch(() => {});
    }
  }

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

  const sourcesUsed: UnifiedGatewaySummary["sourcesUsed"] = [];
  if (apiOffers.length > 0) sourcesUsed.push("APIVIAGENS");
  if (ecoOffers.length > 0) sourcesUsed.push("ECONOMILHA");
  if (googleOutbound.length > 0 || googleReturn.length > 0) {
    sourcesUsed.push("GOOGLE_FLIGHTS");
  }

  const gatewaySummary: UnifiedGatewaySummary = {
    providerMode,
    sourcesUsed,
    apiViagensOffersCount: apiOffers.length + apiReturn.length,
    economilhaOffersCount: ecoOffers.length + returnMergedRes.ecoRepriced.length,
    googleFlightsOffersCount: googleOutbound.length + googleReturn.length,
    mergedUniqueOffersCount: mergedOffers.length + mergedReturnOffers.length,
    economilhaMode: economilhaRes?.mode || "SKIPPED",
  };

  // Envia imediatamente os voos consolidados da DATA SOLICITADA antes de indexar o mês inteiro!
  if (params.onProgress) {
    params.onProgress({
      type: "MERGED_OFFERS",
      offers: mergedOffers,
      returnOffers: mergedReturnOffers,
      telemetry: defaultTelemetry,
      priceHistory,
      gatewaySummary,
    });
  }

  // Indexação automática do mês inteiro (roda após os voos da data já estarem visíveis na tela)
  const lowestMergedSingPrice =
    mergedOffers.length > 0
      ? mergedOffers[0].pricingBreakdown.singFinalSalePriceTotal
      : priceHistory.lowestBrl;

  const [monthlyIndexed, routeIntelligence] = await Promise.all([
    ensureMonthlyCalendarIndexedForRoute({
      origin: params.searchParams.origin,
      destination: params.searchParams.destination,
      departureDate: params.searchParams.departureDate,
      cabinClass: params.searchParams.cabinClass,
      allowLiveAnchorCall: Boolean(params.allowLiveCreditSpend),
      baseReferencePriceBRL: lowestMergedSingPrice,
    }),
    getRouteIntelligence(
      params.searchParams.origin,
      params.searchParams.destination
    ),
  ]);

  const preSearchCalendar: PreSearchCalendarDay[] =
    monthlyIndexed.nearby7Days.length > 0
      ? monthlyIndexed.nearby7Days
      : apiViagensRes?.preSearchCalendar ||
        buildCalendarFromPriceHistory(params.searchParams, priceHistory);

  if (params.onProgress) {
    params.onProgress({
      type: "CALENDAR",
      preSearchCalendar,
      monthlyCalendarDays: monthlyIndexed.allMonthDays,
      monthlyCalendarSummary: monthlyIndexed.summary,
      routeIntelligence,
    });
  }

  return {
    offers: mergedOffers,
    returnOffers: mergedReturnOffers,
    telemetry: defaultTelemetry,
    preSearchCalendar,
    monthlyCalendarDays: monthlyIndexed.allMonthDays,
    priceHistory,
    gatewaySummary,
    monthlyCalendarSummary: monthlyIndexed.summary,
    routeIntelligence,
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
