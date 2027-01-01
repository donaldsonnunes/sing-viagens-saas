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
  applyFareOptionToFlightOffer,
  type EconomilhaPriceHistory,
  type EconomilhaProgram,
  fetchRoutePriceHistoryFromEconomilha,
  findEconomilhaCachedOfferById,
  repriceOfferWithRealAirlineCash,
  resolveMileCostPerThousandForProgram,
  searchFlightsOnEconomilha,
  selectProgramsForRoute,
} from "@/lib/economilhaService";
import { findAirportByIata, AIRPORTS, type Airport } from "@/data/airports";
import { findGlobalAirportByIata } from "@/lib/worldAirportsSearch";
import {
  classifyAwardRouteZone,
  evaluateFixedAwardOpportunities,
  type FixedAwardRule,
} from "@/lib/fixedAwardTable";
import {
  computeMilheiroCostBenefitAdjustment,
  getSharedCurrencyEcosystemForProgram,
  REGIONAL_LOCAL_PROGRAMS_BY_ZONE,
  isPureLowCostCarrier,
  resolvePartnerProgramsForOperatingCarrier,
} from "@/lib/airlinePartnerMatrix";
import {
  ensureMonthlyCalendarIndexedForRoute,
  type MonthlyCalendarIntelligenceSummary,
} from "@/lib/monthlyCrawlerService";
import {
  getCachedRouteIntelligenceSync,
  getLearnedCheapestPathsSync,
  getRouteIntelligence,
  recordRouteEconomicPricingOutcome,
  type LearnedRoutePathRanking,
  type RouteIntelligenceRecord,
} from "@/lib/routeIntelligence";
import {
  getSerpApiCredentials,
  searchFlightsOnGoogleFlightsSerp,
} from "@/lib/googleFlightsSerpService";
import {
  filterAndSortMilesOnlyOffers,
  mapMilesProgramsToApiViagensFallback,
  normalizeSelectedMilesPrograms,
} from "@/lib/milesProgramsCatalog";

export type FlightProviderMode = "HYBRID" | "APIVIAGENS" | "ECONOMILHA";

export interface CostOptimizedProgramPlan {
  active: boolean;
  selectedPrograms: EconomilhaProgram[];
  topCashPrograms: EconomilhaProgram[];
  partnerProgramsIncluded: EconomilhaProgram[];
  regionalLocalProgramsIncluded: EconomilhaProgram[];
  fixedAwardProgramsIncluded: EconomilhaProgram[];
  learnedChampionProgramsIncluded?: EconomilhaProgram[];
  learnedRoutePaths?: LearnedRoutePathRanking[];
  sharedCurrenciesActive?: string[];
  programReasons: Record<string, string>;
  skippedPrograms: EconomilhaProgram[];
  allCandidatePrograms: EconomilhaProgram[];
  estimatedCreditsSaved: number;
  lowestCashLegBrl: number;
  lowestCashTotalBrl: number;
}

export interface UnifiedGatewaySummary {
  providerMode: FlightProviderMode;
  sourcesUsed: Array<"APIVIAGENS" | "ECONOMILHA" | "GOOGLE_FLIGHTS">;
  apiViagensOffersCount: number;
  economilhaOffersCount: number;
  googleFlightsOffersCount?: number;
  mergedUniqueOffersCount: number;
  economilhaMode: "ECONOMILHA_LIVE" | "ECONOMILHA_SANDBOX" | "SKIPPED";
  costOptimization?: CostOptimizedProgramPlan;
  milesOnlyMode?: boolean;
  queriedMilesPrograms?: EconomilhaProgram[];
  activeLabel?: string;
}

export type FlightSearchProgressEvent =
  | {
      type: "PARTIAL_OFFERS";
      source: "APIVIAGENS" | "ECONOMILHA" | "GOOGLE_FLIGHTS";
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

function resolveAirportForRouting(iata: string): Airport {
  const clean = String(iata || "").trim().toUpperCase();
  const found = findAirportByIata(clean) || findGlobalAirportByIata(clean);
  if (found) return found;
  return {
    iata: clean || "GRU",
    city: clean || "São Paulo",
    name: `Aeroporto ${clean}`,
    stateOrCountry: "Aeroporto IATA",
    country: "Outros",
    isInternational: clean !== "GRU" && clean !== "GIG" && clean !== "CNF",
  };
}

function extractFlightPrefixesFromOffer(offer: FlightOfferResult): string[] {
  const raw = String(offer.flightNumber || "").toUpperCase();
  const parts = raw
    .split(/[\/+,]/)
    .map((s) => s.trim().replace(/\s+/g, ""))
    .filter(Boolean);
  const prefixes: string[] = [];
  for (const p of parts) {
    const m = p.match(/^([A-Z0-9]{2})\d/);
    if (m && m[1]) prefixes.push(m[1]);
  }
  return prefixes;
}

function mapFixedAwardRuleToEconomilhaProgram(
  rule: FixedAwardRule,
  isInternational: boolean
): EconomilhaProgram {
  switch (rule.programKey) {
    case "AMERICAN":
      return "AADVANTAGE";
    case "IBERIA":
      return "IBERIA";
    case "LATAM":
      return "LATAM";
    case "TAP":
      return rule.id.includes("star") ? "TAP_STAR_ALLIANCE" : "TAP";
    case "AZUL":
      return isInternational ? "AZUL_INTERLINE" : "AZUL";
    case "GOL":
      return "SMILES";
    case "AIRFRANCE":
      return "SMILES";
    default:
      return "LATAM";
  }
}

function doesFixedRulePartnerOperateInCashOffers(
  rule: FixedAwardRule,
  observedPrefixes: Set<string>,
  observedNamesLower: string[]
): boolean {
  if (observedPrefixes.size === 0 && observedNamesLower.length === 0) {
    return true;
  }
  const hasAnyPrefix = (codes: string[]) => codes.some((c) => observedPrefixes.has(c));
  const hasAnyName = (tokens: string[]) =>
    tokens.some((tok) => observedNamesLower.some((n) => n.includes(tok)));

  if (rule.id === "aa-gol-br-dom-eco") {
    return hasAnyPrefix(["G3"]) || hasAnyName(["gol"]);
  }
  switch (rule.programKey) {
    case "AMERICAN":
      return (
        hasAnyPrefix(["AA", "G3", "IB", "BA", "AY", "QR", "AS"]) ||
        hasAnyName(["american", "gol", "iberia", "british", "finnair", "qatar", "alaska"])
      );
  case "IBERIA":
      return (
        hasAnyPrefix(["IB", "I2", "BA", "AA", "LA", "JJ", "QR", "AY", "VY", "EI", "QF", "JL", "CX", "AT"]) ||
        hasAnyName(["iberia", "british", "american", "latam", "qatar", "finnair", "vueling", "aer lingus", "qantas", "cathay", "japan airlines", "royal air maroc"])
      );
    case "TAP":
      return (
        hasAnyPrefix(["TP", "UA", "CM", "AV", "AC", "LH", "LX", "OS", "SN", "LO", "TK", "SQ", "NH", "ET", "AD"]) ||
        hasAnyName(["tap", "united", "copa", "avianca", "air canada", "lufthansa", "swiss", "austrian", "turkish", "singapore", "ethiopian", "azul"])
      );
    case "LATAM":
      return (
        hasAnyPrefix(["LA", "JJ", "DL", "VS", "AM", "IB", "BA", "AY", "LH", "LX", "OS", "QR", "QF", "JL", "CX", "AT", "AS"]) ||
        hasAnyName(["latam", "delta", "virgin", "aeromexico", "iberia", "british", "finnair", "lufthansa", "swiss", "austrian", "qatar", "qantas", "japan airlines", "cathay", "royal air maroc", "alaska"])
      );
    default:
      return true;
  }
}

/**
 * Motor Inteligente de Economia de API + Matriz de Parcerias + Cias Locais + Tabelas Fixas:
 * 1. A partir dos voos reais em dinheiro (Google Flights), ranqueia as cias que operam a rota/data
 *    (ignorando ultra low-costs sem programa de milhas na hora de escolher quem consultar na EconoMilha);
 * 2. Avalia tanto o programa próprio/cia local da região (ex.: Iberia/TAP na Europa, AAdvantage/Copa nos EUA)
 *    quanto as CIAS PARCEIRAS de milheiro barato no Brasil (ex.: Qatar operando -> consulta GOL Smiles e LATAM;
 *    American operando -> consulta AAdvantage e GOL Smiles; United operando -> consulta Azul Pelo Mundo e Copa);
 * 3. SEMPRE cruza com o catálogo de Tabelas Fixas (`evaluateFixedAwardOpportunities`) da zona da rota.
 */
export function selectCostOptimizedEconomilhaPrograms(params: {
  searchParams: FlightSearchParams;
  pricingConfig: PricingRuleConfig;
  cashOffers: FlightOfferResult[];
  maxTopCashAirlines?: number;
}): CostOptimizedProgramPlan {
  const { searchParams, pricingConfig, cashOffers } = params;
  const maxTopCash = Math.max(1, params.maxTopCashAirlines ?? 2);

  const origAirport = resolveAirportForRouting(searchParams.origin);
  const destAirport = resolveAirportForRouting(searchParams.destination);
  const zone = classifyAwardRouteZone(searchParams.origin, searchParams.destination);
  const isInternational =
    zone !== "BR_DOMESTIC" || origAirport.isInternational || destAirport.isInternational;

  const baseCandidates = selectProgramsForRoute(origAirport, destAirport).slice(
    0,
    isInternational ? 8 : 3
  );

  const outboundCash = cashOffers
    .filter(
      (o) =>
        (o.legDirection || "OUTBOUND") === "OUTBOUND" &&
        Number(o.pricingBreakdown?.airlineDirectCashPriceTotal || 0) > 0
    )
    .sort(
      (a, b) =>
        a.pricingBreakdown.airlineDirectCashPriceTotal -
        b.pricingBreakdown.airlineDirectCashPriceTotal
    );

  const returnCash = cashOffers
    .filter(
      (o) =>
        o.legDirection === "RETURN" &&
        Number(o.pricingBreakdown?.airlineDirectCashPriceTotal || 0) > 0
    )
    .sort(
      (a, b) =>
        a.pricingBreakdown.airlineDirectCashPriceTotal -
        b.pricingBreakdown.airlineDirectCashPriceTotal
    );

  const observedPrefixes = new Set<string>();
  const observedNamesLower: string[] = [];
  let lowestGolLegCashBrl = 0;

  for (const o of cashOffers) {
    const prefixes = extractFlightPrefixesFromOffer(o);
    for (const p of prefixes) observedPrefixes.add(p);
    const nm = String(o.operatingAirlineName || "").toLowerCase().trim();
    if (nm) observedNamesLower.push(nm);

    const isGol = prefixes.includes("G3") || nm.includes("gol");
    const legPrice = Number(o.pricingBreakdown?.airlineDirectCashPriceTotal || 0);
    if (isGol && legPrice > 0 && (lowestGolLegCashBrl === 0 || legPrice < lowestGolLegCashBrl)) {
      lowestGolLegCashBrl = legPrice;
    }
  }

  // Ordena ofertas priorizando bilhete único (single ticket) antes de escalas não vinculadas
  const prioritizedCashList = [
    ...outboundCash.filter((o) => !o.isSeparateTickets),
    ...outboundCash.filter((o) => Boolean(o.isSeparateTickets)),
  ];

  // Agrupa cias operadoras distintas em ordem do menor preço em dinheiro e acumula pontuação de programas parceiros
  const distinctOperatingCarriers: Array<{
    carrierId: string;
    airlineName: string;
    cashPriceBrl: number;
    recommendations: ReturnType<typeof resolvePartnerProgramsForOperatingCarrier>;
  }> = [];
  const seenCarrierIds = new Set<string>();

  const programScores = new Map<EconomilhaProgram, number>();
  const programReasons: Record<string, string> = {};
  const partnerRolePrograms = new Set<EconomilhaProgram>();
  let lowestIssuableCashLegBrl = 0;

  const setReasonIfEmpty = (prog: EconomilhaProgram, reason: string) => {
    if (!programReasons[prog] && reason) {
      programReasons[prog] = reason;
    }
  };

  for (const offer of prioritizedCashList) {
    const prefixes = extractFlightPrefixesFromOffer(offer);
    const primaryPrefix = prefixes[0] || "";
    if (isPureLowCostCarrier(primaryPrefix, offer.operatingAirlineName)) {
      continue;
    }

    // Coleta recomendações de todos os trechos do voo (ex.: conexão UA + CM pontua parceiras de ambas!)
    const candidatePrefixes = prefixes.length > 0 ? prefixes : [""];
    const mergedRecsMap = new Map<
      EconomilhaProgram,
      ReturnType<typeof resolvePartnerProgramsForOperatingCarrier>[number]
    >();
    for (const pref of candidatePrefixes) {
      const recs = resolvePartnerProgramsForOperatingCarrier({
        prefix: pref,
        airlineName: offer.operatingAirlineName,
        isInternational,
      });
      for (const rec of recs) {
        const prev = mergedRecsMap.get(rec.program);
        if (!prev || rec.weight > prev.weight) {
          mergedRecsMap.set(rec.program, rec);
        }
      }
    }

    const mergedRecs = Array.from(mergedRecsMap.values()).sort(
      (a, b) => b.weight - a.weight
    );
    if (mergedRecs.length === 0) continue;

    const legCash = Number(offer.pricingBreakdown.airlineDirectCashPriceTotal || 0);
    if (
      legCash > 0 &&
      (lowestIssuableCashLegBrl === 0 || legCash < lowestIssuableCashLegBrl)
    ) {
      lowestIssuableCashLegBrl = legCash;
    }

    const carrierId = primaryPrefix || offer.operatingAirlineName.toUpperCase();
    if (!seenCarrierIds.has(carrierId)) {
      seenCarrierIds.add(carrierId);
      distinctOperatingCarriers.push({
        carrierId,
        airlineName: offer.operatingAirlineName,
        cashPriceBrl: legCash,
        recommendations: mergedRecs,
      });
    }
  }

  // Memória já aprendida para este trecho (caminhos historicamente mais baratos em R$/pax)
  const routeIntelRecord = getCachedRouteIntelligenceSync(
    searchParams.origin,
    searchParams.destination
  );
  const learnedRoutePaths = getLearnedCheapestPathsSync(
    searchParams.origin,
    searchParams.destination
  );

  // Pontua programas principais + parceiros das cias operadoras presentes na rota,
  // ponderando pelo VALOR REAL DO MILHEIRO vigente e bônus de sondagem em parceiras ainda não testadas!
  distinctOperatingCarriers.forEach((carrier, idx) => {
    const rankMultiplier = idx === 0 ? 1.0 : idx === 1 ? 0.88 : idx === 2 ? 0.72 : 0.55;
    for (const rec of carrier.recommendations) {
      const milheiroBrl = resolveMileCostPerThousandForProgram(
        rec.program,
        pricingConfig
      );
      const milheiroAdj = computeMilheiroCostBenefitAdjustment(milheiroBrl);
      const statKey = `ECONOMILHA:${rec.program}`;
      const existingStat = routeIntelRecord?.providerStats?.[statKey];
      const isKnownEmpty = Boolean(
        routeIntelRecord?.emptyProviders?.includes(rec.program.toLowerCase())
      );
      // Se é acordo bilateral/parceira de milheiro competitivo ainda não precificada neste trecho, incentiva sondagem
      const explorationBonus =
        rec.role === "PARTNER_CHEAP_MILES" &&
        !existingStat?.priceSamplesCount &&
        !isKnownEmpty
          ? 10
          : 0;
      const adjustedWeight = Math.max(
        10,
        rec.weight + milheiroAdj + explorationBonus
      );
      const addedScore = Math.round(adjustedWeight * rankMultiplier);
      programScores.set(rec.program, (programScores.get(rec.program) || 0) + addedScore);
      setReasonIfEmpty(
        rec.program,
        `${rec.reason} (milheiro R$ ${milheiroBrl.toFixed(2)})`
      );
      if (rec.role === "PARTNER_CHEAP_MILES" || rec.role === "ALLIANCE_FIXED_TABLE") {
        partnerRolePrograms.add(rec.program);
      }
    }
  });

  // 0) Inteligência Aprendida da Rota: prioriza programas que já provaram menor custo real em R$/pax neste trecho!
  const learnedChampionProgramsIncluded: EconomilhaProgram[] = [];
  for (let i = 0; i < Math.min(2, learnedRoutePaths.length); i++) {
    const lp = learnedRoutePaths[i];
    if (lp.gateway !== "ECONOMILHA" || lp.avgCostPerPaxBrl <= 0) continue;
    const progCode = lp.program as EconomilhaProgram;
    const isTopChampion = i === 0;
    const isCloseRunnerUp =
      i === 1 &&
      (lp.winsAsCheapestCount > 0 ||
        lp.avgCostPerPaxBrl <= learnedRoutePaths[0].avgCostPerPaxBrl * 1.12);
    if (isTopChampion || isCloseRunnerUp) {
      learnedChampionProgramsIncluded.push(progCode);
      programScores.set(
        progCode,
        (programScores.get(progCode) || 0) + (isTopChampion ? 55 : 30)
      );
      programReasons[progCode] = `🏆 Campeão aprendido na rota (~R$ ${lp.avgCostPerPaxBrl.toLocaleString(
        "pt-BR"
      )}/pax${
        lp.winsAsCheapestCount > 0 ? ` • ${lp.winsAsCheapestCount}x melhor preço` : ""
      })`;
    }
  }

  // 1) Top 2 programas diretos/principais das cias mais baratas em dinheiro
  const topCashPrograms: EconomilhaProgram[] = [];
  for (const carrier of distinctOperatingCarriers) {
    if (topCashPrograms.length >= maxTopCash) break;
    const bestForCarrier = carrier.recommendations.find(
      (r) => !topCashPrograms.includes(r.program)
    );
    if (bestForCarrier) {
      topCashPrograms.push(bestForCarrier.program);
      setReasonIfEmpty(bestForCarrier.program, bestForCarrier.reason);
    }
  }
  // Caso apenas 1 cia emissível opere o trecho (ex.: somente Qatar Airways QR em GRU->DOH),
  // garante também o 2º melhor programa parceiro dela (ex.: SMILES + LATAM)!
  if (
    isInternational &&
    distinctOperatingCarriers.length === 1 &&
    topCashPrograms.length < maxTopCash
  ) {
    for (const rec of distinctOperatingCarriers[0].recommendations) {
      if (topCashPrograms.length >= maxTopCash) break;
      if (!topCashPrograms.includes(rec.program)) {
        topCashPrograms.push(rec.program);
        setReasonIfEmpty(rec.program, rec.reason);
      }
    }
  }

  // 2) Cias Aéreas Locais de Referência da Região (ex.: Iberia/TAP p/ Europa, AAdvantage/Copa p/ EUA)
  const regionalLocalProgramsIncluded: EconomilhaProgram[] = [];
  if (isInternational) {
    const regionalDefs = REGIONAL_LOCAL_PROGRAMS_BY_ZONE[zone] || [];
    for (const reg of regionalDefs) {
      const partnerPresent =
        observedPrefixes.size === 0 ||
        reg.partnerPrefixes.some((pref) => observedPrefixes.has(pref));
      if (partnerPresent) {
        regionalLocalProgramsIncluded.push(reg.program);
        programScores.set(reg.program, (programScores.get(reg.program) || 0) + 35);
        setReasonIfEmpty(reg.program, reg.label);
      }
    }
  }

  // 3) SEMPRE verifica as rotas com Tabelas Fixas aplicáveis à zona + cabine
  const paidSeatsCount =
    Math.max(1, Number(searchParams.adults) || 1) +
    (searchParams.childrenAges || []).filter((a) => a >= 2).length;
  const legsMultiplier = searchParams.tripType === "ROUND_TRIP" ? 2 : 1;

  const lowestCashLegBrl =
    outboundCash.length > 0
      ? outboundCash[0].pricingBreakdown.airlineDirectCashPriceTotal
      : 0;
  const referenceLegBrl =
    lowestIssuableCashLegBrl > 0 ? lowestIssuableCashLegBrl : lowestCashLegBrl;
  const lowestReturnLegBrl =
    returnCash.length > 0
      ? returnCash[0].pricingBreakdown.airlineDirectCashPriceTotal
      : 0;
  const lowestCashTotalBrl =
    searchParams.tripType === "ROUND_TRIP"
      ? lowestReturnLegBrl > 0
        ? referenceLegBrl + lowestReturnLegBrl
        : referenceLegBrl * 2
      : referenceLegBrl;
  const lowestGolTotalBrl = lowestGolLegCashBrl * legsMultiplier;

  const fixedOpps = evaluateFixedAwardOpportunities({
    origin: searchParams.origin,
    destination: searchParams.destination,
    cabinClass: searchParams.cabinClass,
    tripType: searchParams.tripType,
    paidSeatsCount,
    bestDynamicCostBrl: lowestCashTotalBrl,
    pricingConfig,
  });

  const fixedAwardProgramsIncluded: EconomilhaProgram[] = [];
  for (const opp of fixedOpps) {
    const partnerFliesRoute = doesFixedRulePartnerOperateInCashOffers(
      opp.rule,
      observedPrefixes,
      observedNamesLower
    );
    if (!partnerFliesRoute) continue;

    const mappedProg = mapFixedAwardRuleToEconomilhaProgram(
      opp.rule,
      isInternational
    );

    if (!isInternational) {
      const beatsRouteCash =
        lowestCashTotalBrl > 0 && opp.estimatedTotalCostBrl <= lowestCashTotalBrl * 1.15;
      const beatsGolCashWhenRouteModerate =
        lowestGolTotalBrl > 0 &&
        opp.estimatedTotalCostBrl <= lowestGolTotalBrl * 0.9 &&
        opp.estimatedTotalCostBrl <= Math.max(lowestCashTotalBrl * 1.35, 1);

      if (beatsRouteCash || beatsGolCashWhenRouteModerate) {
        if (!fixedAwardProgramsIncluded.includes(mappedProg)) {
          fixedAwardProgramsIncluded.push(mappedProg);
          programReasons[mappedProg] = `Tabela Fixa ${opp.rule.milesPerLegPerPax.toLocaleString(
            "pt-BR"
          )} mi (${opp.rule.operatingPartners})`;
        }
      }
    } else {
      const competitiveIntl =
        lowestCashTotalBrl === 0 ||
        opp.estimatedTotalCostBrl <= lowestCashTotalBrl * 1.25;
      if (competitiveIntl && !fixedAwardProgramsIncluded.includes(mappedProg)) {
        fixedAwardProgramsIncluded.push(mappedProg);
        programScores.set(mappedProg, (programScores.get(mappedProg) || 0) + 40);
        setReasonIfEmpty(
          mappedProg,
          `Tabela Fixa ${opp.rule.milesPerLegPerPax.toLocaleString("pt-BR")} mi (${
            opp.rule.programName
          })`
        );
        if (fixedAwardProgramsIncluded.length >= 2) break;
      }
    }
  }

  if (
    isInternational &&
    fixedAwardProgramsIncluded.length === 0 &&
    fixedOpps.length > 0 &&
    (lowestCashTotalBrl === 0 ||
      fixedOpps[0].estimatedTotalCostBrl <= lowestCashTotalBrl * 1.25)
  ) {
    const bestFixedProg = mapFixedAwardRuleToEconomilhaProgram(
      fixedOpps[0].rule,
      true
    );
    fixedAwardProgramsIncluded.push(bestFixedProg);
    setReasonIfEmpty(
      bestFixedProg,
      `Tabela Fixa ${fixedOpps[0].rule.milesPerLegPerPax.toLocaleString("pt-BR")} mi`
    );
  }

  // 4) Montagem final enxuta (Doméstico: 2 a 3 programas | Internacional: até 4 programas de maior retorno)
  const combinedSet = new Set<EconomilhaProgram>();
  for (const p of topCashPrograms) combinedSet.add(p);

  if (!isInternational) {
    if (learnedChampionProgramsIncluded.length > 0 && combinedSet.size < 3) {
      combinedSet.add(learnedChampionProgramsIncluded[0]);
    }
    for (const p of fixedAwardProgramsIncluded) combinedSet.add(p);
  } else {
    const maxIntlPrograms = Math.max(maxTopCash + 2, 4);

    // Garante o Caminho Campeão #1 já aprendido historicamente neste trecho!
    if (
      learnedChampionProgramsIncluded.length > 0 &&
      combinedSet.size < maxIntlPrograms
    ) {
      combinedSet.add(learnedChampionProgramsIncluded[0]);
    }

    // Garante a Tabela Fixa #1 mais competitiva da rota (deixando espaço para o ranking de parceiras + cias locais!)
    if (fixedAwardProgramsIncluded.length > 0 && combinedSet.size < maxIntlPrograms) {
      combinedSet.add(fixedAwardProgramsIncluded[0]);
    }

    // Garante ao menos 1 programa de Cia Aérea Local da região (ex.: Iberia/TAP na Europa, AAdvantage/Copa nos EUA)
    for (const p of regionalLocalProgramsIncluded) {
      if (combinedSet.size >= maxIntlPrograms) break;
      combinedSet.add(p);
      break;
    }

    // Preenche vagas restantes com os programas PARCEIROS de maior pontuação para as cias que operam o trecho,
    // aplicando diversidade de moeda (evita gastar 2 vagas com 2 programas da mesma moeda Avios 1:1 deixando Smiles/LATAM/Azul de fora!)
    const rankedByPartnerScore = Array.from(programScores.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([prog]) => prog);

    const usedSharedCurrencies = new Set<string>();
    for (const existingProg of combinedSet) {
      const eco = getSharedCurrencyEcosystemForProgram(existingProg);
      if (eco) usedSharedCurrencies.add(eco.id);
    }

    const deferredSameCurrency: EconomilhaProgram[] = [];
    for (const prog of rankedByPartnerScore) {
      if (combinedSet.size >= maxIntlPrograms) break;
      if (combinedSet.has(prog)) continue;
      const eco = getSharedCurrencyEcosystemForProgram(prog);
      if (eco && usedSharedCurrencies.has(eco.id)) {
        deferredSameCurrency.push(prog);
        continue;
      }
      combinedSet.add(prog);
      if (eco) usedSharedCurrencies.add(eco.id);
    }

    for (const prog of deferredSameCurrency) {
      if (combinedSet.size >= maxIntlPrograms) break;
      combinedSet.add(prog);
    }
  }

  // Fallback de segurança caso apenas low-costs tenham vindo no dinheiro e nenhuma tabela fixa tenha casado
  if (combinedSet.size === 0) {
    for (const fallbackProg of baseCandidates.slice(0, maxTopCash)) {
      combinedSet.add(fallbackProg);
      setReasonIfEmpty(fallbackProg, "Programa padrão da rota");
    }
  }

  const selectedPrograms = Array.from(combinedSet);
  const partnerProgramsIncluded = selectedPrograms.filter((p) =>
    partnerRolePrograms.has(p)
  );
  const allCandidatePool = Array.from(
    new Set<EconomilhaProgram>([
      ...baseCandidates,
      ...selectedPrograms,
      ...fixedAwardProgramsIncluded,
    ])
  );
  const skippedPrograms = allCandidatePool.filter(
    (p) => !selectedPrograms.includes(p)
  );

  // Cálculo real de créditos poupados na EconoMilha:
  // Antes: baseCandidates.length chamadas MILES + (3 chamadas CASH no doméstico ou 1 CASH no internacional)
  // Agora: selectedPrograms.length chamadas MILES + 0 chamadas CASH
  const previousCompanionCashCalls = isInternational ? 1 : 3;
  const previousTotalCalls = baseCandidates.length + previousCompanionCashCalls;
  const currentTotalCalls = selectedPrograms.length;
  const callsSaved = Math.max(0, previousTotalCalls - currentTotalCalls);
  const creditsPerCall = searchParams.tripType === "ROUND_TRIP" ? 2 : 1;

  const sharedCurrencySet = new Set<string>();
  for (const p of selectedPrograms) {
    const eco = getSharedCurrencyEcosystemForProgram(p);
    if (eco) {
      sharedCurrencySet.add(`${eco.currencyName}: ${eco.memberCarriersLabel}`);
    }
  }

  return {
    active: true,
    selectedPrograms,
    topCashPrograms,
    partnerProgramsIncluded,
    regionalLocalProgramsIncluded: regionalLocalProgramsIncluded.filter((p) =>
      selectedPrograms.includes(p)
    ),
    fixedAwardProgramsIncluded: fixedAwardProgramsIncluded.filter((p) =>
      selectedPrograms.includes(p)
    ),
    learnedChampionProgramsIncluded: learnedChampionProgramsIncluded.filter(
      (p) => selectedPrograms.includes(p)
    ),
    ...(learnedRoutePaths.length > 0 ? { learnedRoutePaths } : {}),
    ...(sharedCurrencySet.size > 0
      ? { sharedCurrenciesActive: Array.from(sharedCurrencySet) }
      : {}),
    programReasons,
    skippedPrograms,
    allCandidatePrograms: allCandidatePool,
    estimatedCreditsSaved: callsSaved * creditsPerCall,
    lowestCashLegBrl,
    lowestCashTotalBrl,
  };
}

/**
 * Orquestrador Multi-Provedor:
 * Combina APIVIAGENS (emissão / offer_id PNR + milhas + tarifado) com
 * EconoMilha API v1 (busca multi-programas + histórico de preços) e Google Flights (SerpApi).
 */
export async function searchFlightsUnifiedGateway(params: {
  searchParams: FlightSearchParams;
  pricingConfig: PricingRuleConfig;
  providerMode?: FlightProviderMode;
  strategy?: SearchOptimizationStrategy;
  customProviders?: ApiViagensProvider[];
  forceRefresh?: boolean;
  allowLiveCreditSpend?: boolean;
  expandAllPrograms?: boolean;
  milesOnlyMode?: boolean;
  selectedMilesPrograms?: EconomilhaProgram[];
  includeTaxesAndBaggage?: boolean;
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
  const milesOnlyMode = Boolean(params.milesOnlyMode);
  const selectedMilesPrograms = normalizeSelectedMilesPrograms(
    params.selectedMilesPrograms
  );
  const isEconomilhaConfigured = Boolean(process.env.ECONOMILHA_API_KEY?.trim());

  const providerMode: FlightProviderMode = milesOnlyMode
    ? isEconomilhaConfigured || !params.allowLiveCreditSpend
      ? "ECONOMILHA"
      : "APIVIAGENS"
    : params.providerMode === "APIVIAGENS" || params.providerMode === "ECONOMILHA"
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
    source: "APIVIAGENS" | "ECONOMILHA" | "GOOGLE_FLIGHTS",
    rawOffers: FlightOfferResult[],
    rawReturnOffers: FlightOfferResult[],
    extra?: {
      telemetry?: ApiViagensOptimizationTelemetry;
      priceHistory?: EconomilhaPriceHistory;
    }
  ) => {
    if (!params.onProgress || partialEmitted) return;
    const baseOut = filterOffersBySeatAvailability(rawOffers, requiredSeats).map(
      (o) => ({
        ...o,
        legDirection: o.legDirection || ("OUTBOUND" as const),
        priceScope: "PER_LEG" as const,
        sourceGateway: o.sourceGateway || source,
      })
    );
    const filteredOut = milesOnlyMode
      ? filterAndSortMilesOnlyOffers(baseOut)
      : baseOut.sort(
          (a, b) =>
            a.pricingBreakdown.singFinalSalePriceTotal -
            b.pricingBreakdown.singFinalSalePriceTotal
        );
    const baseRet = filterOffersBySeatAvailability(
      rawReturnOffers,
      requiredSeats
    ).map((o) => ({
      ...o,
      legDirection: o.legDirection || ("RETURN" as const),
      priceScope: "PER_LEG" as const,
      sourceGateway: o.sourceGateway || source,
    }));
    const filteredRet = milesOnlyMode
      ? filterAndSortMilesOnlyOffers(baseRet)
      : baseRet.sort(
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

  const isSerpGoogleFlightsConfigured = getSerpApiCredentials().isConfigured;
  const shouldCallGoogleFlights =
    !milesOnlyMode &&
    providerMode === "HYBRID" &&
    isSerpGoogleFlightsConfigured &&
    Boolean(params.allowLiveCreditSpend);

  // Quando SerpApi Google Flights está ativa no modo HYBRID, ela já devolve 300+ cias em dinheiro
  // (poupando os 25 créditos por busca do `tarifado` da APIVIAGENS; se o Google Flights vier vazio,
  // fazemos fallback automático para APIVIAGENS `CASH_FIRST` logo abaixo!).
  const shouldCallApiViagensUpfront =
    shouldCallApiViagens && !(shouldCallGoogleFlights && isEconomilhaConfigured);

  // Em modo Somente Milhas c/ fallback APIVIAGENS (sem chave EconoMilha), usa apenas provedores de milhas (sem tarifado).
  // Em modo HYBRID com EconoMilha ativa, evita consulta DUPLICADA de milhas nas 2 APIs (`CASH_FIRST`).
  const effectiveCustomProviders: ApiViagensProvider[] | undefined =
    milesOnlyMode && providerMode === "APIVIAGENS"
      ? mapMilesProgramsToApiViagensFallback(selectedMilesPrograms)
      : params.customProviders;

  const effectiveApiViagensStrategy: SearchOptimizationStrategy =
    milesOnlyMode && providerMode === "APIVIAGENS"
      ? "CUSTOM"
      : providerMode === "HYBRID" &&
        isEconomilhaConfigured &&
        (!params.customProviders || params.customProviders.length === 0)
      ? "CASH_FIRST"
      : params.strategy || "SMART_ECONOMY";

  let initialApiViagensRes: Awaited<
    ReturnType<typeof searchFlightsWithApiViagensOptimization>
  > | null = null;
  let economilhaRes: Awaited<
    ReturnType<typeof searchFlightsOnEconomilha>
  > | null = null;
  let googleFlightsRes: Awaited<
    ReturnType<typeof searchFlightsOnGoogleFlightsSerp>
  > | null = null;
  let fallbackHistory: EconomilhaPriceHistory | null = null;
  let costOptimizationPlan: CostOptimizedProgramPlan | undefined;

  // FUNIL INTELIGENTE EM 2 ETAPAS (Padrão quando Google Flights + EconoMilha estão ativos):
  // Etapa 1: Consulta Google Flights em dinheiro (~1,5s, 0 créditos EconoMilha) -> entrega primeiros voos na tela.
  // Etapa 2: Seleciona Top 2 cias emissíveis mais baratas em dinheiro + Programas de Tabela Fixa da rota,
  //          e consulta SOMENTE esses programas na EconoMilha (desligando chamadas `CASH` redundantes!).
  const useTwoStepCostFunnel =
    shouldCallGoogleFlights &&
    shouldCallEconomilha &&
    isEconomilhaConfigured &&
    Boolean(params.allowLiveCreditSpend) &&
    !params.expandAllPrograms;

  if (useTwoStepCostFunnel) {
    // Pré-aquece a memória aprendida da rota (Supabase -> memória) em paralelo com a busca rápida em dinheiro!
    const [gfRes] = await Promise.all([
      searchFlightsOnGoogleFlightsSerp({
        searchParams: params.searchParams,
        pricingConfig: params.pricingConfig,
        allowLiveApi: params.allowLiveCreditSpend,
        forceRefresh: params.forceRefresh,
      }),
      getRouteIntelligence(
        params.searchParams.origin,
        params.searchParams.destination
      ),
      ...(params.searchParams.tripType === "ROUND_TRIP"
        ? [
            getRouteIntelligence(
              params.searchParams.destination,
              params.searchParams.origin
            ),
          ]
        : []),
    ]);
    googleFlightsRes = gfRes;

    const gfOffers = [
      ...(googleFlightsRes?.offers || []),
      ...(googleFlightsRes?.returnOffers || []),
    ];

    if ((googleFlightsRes?.offers?.length || 0) > 0) {
      emitPartialIfFirst(
        "GOOGLE_FLIGHTS",
        googleFlightsRes!.offers,
        googleFlightsRes!.returnOffers || []
      );

      costOptimizationPlan = selectCostOptimizedEconomilhaPrograms({
        searchParams: params.searchParams,
        pricingConfig: params.pricingConfig,
        cashOffers: gfOffers,
        maxTopCashAirlines: 2,
      });

      economilhaRes = await searchFlightsOnEconomilha({
        searchParams: params.searchParams,
        pricingConfig: params.pricingConfig,
        allowLiveApi: params.allowLiveCreditSpend,
        forceRefresh: params.forceRefresh,
        overridePrograms: costOptimizationPlan.selectedPrograms,
        skipCompanionCashCalls: true,
        includeSmilesTaxesAndBaggage: Boolean(params.includeTaxesAndBaggage),
      });
    } else {
      // Fallback automático: se o Google Flights não retornou voos (ex.: franquia esgotada), roda EconoMilha completa + APIVIAGENS CASH_FIRST em paralelo
      const [fallbackApiRes, fallbackEcoRes] = await Promise.all([
        shouldCallApiViagens
          ? searchFlightsWithApiViagensOptimization({
              searchParams: params.searchParams,
              pricingConfig: params.pricingConfig,
              strategy: effectiveApiViagensStrategy,
              customProviders: params.customProviders,
              forceRefresh: params.forceRefresh,
              allowLiveCreditSpend: params.allowLiveCreditSpend,
            })
          : Promise.resolve(null),
        searchFlightsOnEconomilha({
          searchParams: params.searchParams,
          pricingConfig: params.pricingConfig,
          allowLiveApi: params.allowLiveCreditSpend,
          forceRefresh: params.forceRefresh,
        }),
      ]);
      initialApiViagensRes = fallbackApiRes;
      economilhaRes = fallbackEcoRes;
    }
  } else {
    [initialApiViagensRes, economilhaRes, googleFlightsRes, fallbackHistory] =
      await Promise.all([
        shouldCallApiViagensUpfront
          ? searchFlightsWithApiViagensOptimization({
              searchParams: params.searchParams,
              pricingConfig: params.pricingConfig,
              strategy: effectiveApiViagensStrategy,
              customProviders: effectiveCustomProviders,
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
              overridePrograms:
                milesOnlyMode && selectedMilesPrograms.length > 0
                  ? selectedMilesPrograms
                  : undefined,
              // Em modo Somente Milhas (ou com Google Flights ativo), pula 100% das chamadas `CASH`!
              skipCompanionCashCalls: milesOnlyMode || shouldCallGoogleFlights,
              includeSmilesTaxesAndBaggage: Boolean(
                params.includeTaxesAndBaggage || milesOnlyMode
              ),
            }).then((res) => {
              if ((shouldCallApiViagens || milesOnlyMode) && res?.offers?.length) {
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
  }

  // Fallback automático: se o Google Flights estava ativo no modo paralelo mas retornou vazio, aciona APIVIAGENS `CASH_FIRST`
  const apiViagensRes =
    !useTwoStepCostFunnel &&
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
    const airlinesWithDirectCashInLeg = new Set<AirlineKey>();
    for (const cOffer of [...apiLegOffers, ...singleTicketGoogleCash]) {
      if (
        cOffer.loyaltyProgram === "tarifado" ||
        cOffer.pricingBreakdown.airlineCashPriceSource === "REAL_TARIFADO" ||
        cOffer.pricingBreakdown.airlineCashPriceSource === "REAL_GOOGLE_FLIGHTS"
      ) {
        airlinesWithDirectCashInLeg.add(cOffer.operatingAirlineCode);
      }
    }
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

    // Quando já existe voo tarifado real em dinheiro da mesma Cia na perna atual (ex.: TAP no Google Flights),
    // descarta emissões em milhas cujo preço final Sing ficaria MAIS CARO que o próprio site da Cia Aérea!
    // Em modo Somente Milhas (milhas próprias do cliente), NUNCA descarta emissões por teto comercial em dinheiro,
    // e caso o voo tenha tarifa 100% Milhas + tarifa Milhas+Dinheiro, usa a base 100% Milhas na ordenação inicial
    // (preservando `milesAndMoneyAdvantage` e `fareOptions` no card para sinalizar quando Milhas+Dinheiro tem melhor custo!).
    const competitiveEcoOffers = milesOnlyMode
      ? ecoRepriced.map((eco) => {
          if (
            Number(eco.pricingBreakdown.cashCoPayTotalBrl || 0) > 0 &&
            Array.isArray(eco.fareOptions) &&
            eco.fareOptions.length > 0
          ) {
            const pureBaseline =
              eco.fareOptions.find((f) => f.isPureMilesBaseline) ||
              eco.fareOptions.find((f) => f.paymentKind === "PURE_MILES");
            if (pureBaseline) {
              return applyFareOptionToFlightOffer(eco, pureBaseline);
            }
          }
          return eco;
        })
      : ecoRepriced.filter((eco) => {
          const directCash = Number(
            eco.pricingBreakdown.airlineDirectCashPriceTotal || 0
          );
          const singPrice = Number(
            eco.pricingBreakdown.singFinalSalePriceTotal || 0
          );
          const hasRealCashCardForCarrier = airlinesWithDirectCashInLeg.has(
            eco.operatingAirlineCode
          );
          if (
            hasRealCashCardForCarrier &&
            directCash > 0 &&
            singPrice > directCash
          ) {
            return false;
          }
          return true;
        });

    const dedupMap = new Map<string, FlightOfferResult>();
    for (const offer of [
      ...apiLegOffers,
      ...googleLegOffers,
      ...competitiveEcoOffers,
    ]) {
      const primaryFl = String(offer.flightNumber || "")
        .split("/")[0]
        .trim()
        .toUpperCase();
      const normCarrier = String(offer.operatingAirlineName || "")
        .trim()
        .toLowerCase();
      // Em modo Somente Milhas, preserva ofertas do mesmo voo em programas distintos (ex.: LATAM vs Avios)
      // para o cliente comparar em qual programa o consumo de milhas próprias é menor!
      const progSuffix = milesOnlyMode
        ? `|${String(offer.loyaltyProgram || "").trim().toUpperCase()}`
        : "";
      const key = `${normCarrier}|${primaryFl}|${offer.departureTime}|${offer.stops}${progSuffix}`;
      const existing = dedupMap.get(key);
      if (!existing) {
        dedupMap.set(key, offer);
      } else if (milesOnlyMode) {
        const curMiles = Number(offer.pricingBreakdown.totalMilesRequired || 0);
        const extMiles = Number(existing.pricingBreakdown.totalMilesRequired || 0);
        if (
          curMiles > 0 &&
          (extMiles === 0 ||
            curMiles < extMiles ||
            (curMiles === extMiles &&
              offer.pricingBreakdown.boardingTaxesTotal <
                existing.pricingBreakdown.boardingTaxesTotal))
        ) {
          dedupMap.set(key, {
            ...offer,
            offerId: offer.offerId || existing.offerId,
          });
        }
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

    const merged = milesOnlyMode
      ? filterAndSortMilesOnlyOffers(Array.from(dedupMap.values()))
      : Array.from(dedupMap.values()).sort(
          (a, b) =>
            a.pricingBreakdown.singFinalSalePriceTotal -
            b.pricingBreakdown.singFinalSalePriceTotal
        );

    return { merged, ecoRepriced };
  };

  const outboundSingleTicketFallback = [
    ...apiOutbound,
    ...googleOutbound.filter(
      (g) => !g.isSeparateTickets && !String(g.operatingAirlineName || "").includes("+")
    ),
  ];

  const outboundMergedRes = crossPriceAndMergeLeg(
    apiOutbound,
    rawEcoOutbound,
    googleOutbound,
    apiOutbound
  );
  const returnMergedRes =
    params.searchParams.tripType === "ROUND_TRIP"
      ? crossPriceAndMergeLeg(
          apiReturn,
          rawEcoReturn,
          googleReturn,
          outboundSingleTicketFallback
        )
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

  // Alimenta continuamente a Inteligência Econômica da Rota (Ida e Volta separadas)
  // aprendendo qual programa/parceira entregou o menor custo real por passageiro neste trecho!
  if (params.allowLiveCreditSpend) {
    const outRealCashCandidates = [...apiOutbound, ...googleOutbound]
      .filter(
        (o) =>
          !o.isSeparateTickets &&
          (o.loyaltyProgram === "tarifado" ||
            o.pricingBreakdown.airlineCashPriceSource === "REAL_TARIFADO" ||
            o.pricingBreakdown.airlineCashPriceSource === "REAL_GOOGLE_FLIGHTS")
      )
      .map((o) => Number(o.pricingBreakdown.airlineDirectCashPriceTotal || 0))
      .filter((n) => n > 0);
    const lowestOutRealCash =
      outRealCashCandidates.length > 0
        ? Math.min(...outRealCashCandidates)
        : 0;

    if (apiOffers.length + ecoOffers.length > 0) {
      void recordRouteEconomicPricingOutcome({
        origin: params.searchParams.origin,
        destination: params.searchParams.destination,
        paidSeatsCount: requiredSeats,
        lowestRealCashTotalBrl: lowestOutRealCash,
        evaluatedOffers: [...apiOffers, ...ecoOffers],
      });
    }

    if (
      params.searchParams.tripType === "ROUND_TRIP" &&
      apiReturn.length + returnMergedRes.ecoRepriced.length > 0
    ) {
      const retRealCashCandidates = [...apiReturn, ...googleReturn]
        .filter(
          (o) =>
            !o.isSeparateTickets &&
            (o.loyaltyProgram === "tarifado" ||
              o.pricingBreakdown.airlineCashPriceSource === "REAL_TARIFADO" ||
              o.pricingBreakdown.airlineCashPriceSource === "REAL_GOOGLE_FLIGHTS")
        )
        .map((o) => Number(o.pricingBreakdown.airlineDirectCashPriceTotal || 0))
        .filter((n) => n > 0);
      const lowestRetRealCash =
        retRealCashCandidates.length > 0
          ? Math.min(...retRealCashCandidates)
          : 0;

      void recordRouteEconomicPricingOutcome({
        origin: params.searchParams.destination,
        destination: params.searchParams.origin,
        paidSeatsCount: requiredSeats,
        lowestRealCashTotalBrl: lowestRetRealCash,
        evaluatedOffers: [...apiReturn, ...returnMergedRes.ecoRepriced],
      });
    }
  }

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
    ...(costOptimizationPlan ? { costOptimization: costOptimizationPlan } : {}),
    ...(milesOnlyMode
      ? {
          milesOnlyMode: true,
          queriedMilesPrograms:
            economilhaRes?.programsQueried &&
            economilhaRes.programsQueried.length > 0
              ? (economilhaRes.programsQueried as EconomilhaProgram[])
              : selectedMilesPrograms,
          activeLabel:
            selectedMilesPrograms.length > 0
              ? `Somente Milhas (${selectedMilesPrograms.join(", ")})`
              : "Somente Milhas (Programas da Rota)",
        }
      : {}),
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
      // Poupa 100% dos créditos de pré-aquecimento da APIVIAGENS quando o Google Flights já está ativo ou em Modo Somente Milhas!
      allowLiveAnchorCall:
        Boolean(params.allowLiveCreditSpend) &&
        !shouldCallGoogleFlights &&
        !milesOnlyMode,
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
