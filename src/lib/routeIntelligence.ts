import {
  type AirlineKey,
  buildSupabaseServerHeaders,
  SUPABASE_URL,
} from "@/lib/db";

/**
 * ============================================================================
 * INTELIGÊNCIA DE ROTAS & APRENDIZADO DE CIAS AÉREAS POR TRECHO (v3.1)
 * ============================================================================
 * A cada pesquisa real (APIVIAGENS ou EconoMilha), registra quais companhias
 * aéreas e programas realmente retornaram voos naquele trecho (Origem -> Destino)
 * e quais voltaram vazios.
 *
 * Nas buscas seguintes (para qualquer data daquele trecho):
 * - Consulta SOMENTE os programas/cias com retorno comprovado na rota,
 *   economizando créditos de API e reduzindo o tempo de resposta.
 * - Após 7 dias (`REPROBE_INTERVAL_MS`), faz uma nova sondagem automática para
 *   descobrir eventuais novas rotas inauguradas por outras companhias.
 */

export interface ProviderRouteStat {
  hits: number;
  misses: number;
  lastFlightsCount: number;
  lastSeenAt: string;
  // Memória Econômica Aprendida (Caminhos Mais Baratos de Emissão no Trecho)
  priceSamplesCount?: number;
  winsAsCheapestCount?: number;
  lowestCostPerPaxBrl?: number;
  avgCostPerPaxBrl?: number;
  lowestMilesPerPax?: number;
  avgSavingsVsCashPct?: number;
  bestOperatingCarrier?: string;
  bestFlightNumber?: string;
  sharedCurrencyGroup?: string;
}

export interface LearnedRoutePathRanking {
  program: string;
  gateway: "ECONOMILHA" | "APIVIAGENS";
  winsAsCheapestCount: number;
  priceSamplesCount: number;
  lowestCostPerPaxBrl: number;
  avgCostPerPaxBrl: number;
  lowestMilesPerPax: number;
  avgSavingsVsCashPct: number;
  bestOperatingCarrier?: string;
  bestFlightNumber?: string;
  sharedCurrencyGroup?: string;
}

export interface RouteIntelligenceRecord {
  routeKey: string; // Ex: "FLN-CNF"
  origin: string;
  destination: string;
  activeAirlines: AirlineKey[];
  activeApiViagensProviders: string[];
  activeEconomilhaPrograms: string[];
  emptyProviders: string[];
  providerStats: Record<string, ProviderRouteStat>;
  learnedBestPaths?: LearnedRoutePathRanking[];
  totalSearches: number;
  confidence: "LEARNING" | "LEARNED";
  lastTrainedAt: string;
  reprobeAfter: string;
}

const REPROBE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

const globalForRouteIntel = globalThis as unknown as {
  __singRouteIntelligence?: Map<string, RouteIntelligenceRecord>;
  __singRouteIntelLoadedFromSupabase?: boolean;
};

const routeIntelCache =
  globalForRouteIntel.__singRouteIntelligence ||
  (globalForRouteIntel.__singRouteIntelligence = new Map());

export function makeRouteKey(origin: string, destination: string): string {
  return `${origin.trim().toUpperCase()}-${destination.trim().toUpperCase()}`;
}

export function mapAirlineToApiViagensProvider(airline: AirlineKey): string | null {
  switch (airline) {
    case "LATAM":
      return "latam";
    case "GOL":
      return "smiles";
    case "AZUL":
      return "azul";
    case "TAP":
      return "tap";
    case "AMERICAN":
      return "aadvantage";
    default:
      return null;
  }
}

export function mapAirlineToEconomilhaProgram(airline: AirlineKey): string | null {
  switch (airline) {
    case "LATAM":
      return "LATAM";
    case "GOL":
      return "SMILES";
    case "AZUL":
      return "AZUL";
    case "TAP":
      return "TAP";
    case "AMERICAN":
      return "AADVANTAGE";
    default:
      return null;
  }
}

function supabaseHeaders(extra?: Record<string, string>): Record<string, string> {
  return buildSupabaseServerHeaders(extra);
}

const AVIOS_SHARED_PROGRAMS = new Set(["IBERIA", "BRITISH", "QATAR", "FINNAIR"]);

export function extractLearnedPathsFromProviderStats(
  providerStats?: Record<string, ProviderRouteStat> | null
): LearnedRoutePathRanking[] {
  if (!providerStats || typeof providerStats !== "object") return [];
  const list: LearnedRoutePathRanking[] = [];

  for (const [statKey, stat] of Object.entries(providerStats)) {
    if (!stat || !stat.avgCostPerPaxBrl || stat.avgCostPerPaxBrl <= 0) continue;
    const [gwRaw, progRaw] = statKey.includes(":")
      ? statKey.split(":")
      : ["ECONOMILHA", statKey];
    const program = String(progRaw || "").trim().toUpperCase();
    if (!program || program === "TARIFADO" || program === "GOL") continue;
    const gateway: "ECONOMILHA" | "APIVIAGENS" =
      gwRaw === "APIVIAGENS" ? "APIVIAGENS" : "ECONOMILHA";

    list.push({
      program,
      gateway,
      winsAsCheapestCount: Number(stat.winsAsCheapestCount || 0),
      priceSamplesCount: Number(stat.priceSamplesCount || 1),
      lowestCostPerPaxBrl: Math.round(Number(stat.lowestCostPerPaxBrl || stat.avgCostPerPaxBrl)),
      avgCostPerPaxBrl: Math.round(Number(stat.avgCostPerPaxBrl)),
      lowestMilesPerPax: Math.round(Number(stat.lowestMilesPerPax || 0)),
      avgSavingsVsCashPct: Math.round(Number(stat.avgSavingsVsCashPct || 0)),
      ...(stat.bestOperatingCarrier
        ? { bestOperatingCarrier: stat.bestOperatingCarrier }
        : {}),
      ...(stat.bestFlightNumber ? { bestFlightNumber: stat.bestFlightNumber } : {}),
      ...(stat.sharedCurrencyGroup || AVIOS_SHARED_PROGRAMS.has(program)
        ? {
            sharedCurrencyGroup:
              stat.sharedCurrencyGroup ||
              (AVIOS_SHARED_PROGRAMS.has(program) ? "AVIOS_1_TO_1" : undefined),
          }
        : {}),
    });
  }

  return list.sort((a, b) => {
    // Prioriza menor custo médio por passageiro; em empate próximo (<4%), prioriza quem venceu mais vezes
    const costDiffPct =
      Math.abs(a.avgCostPerPaxBrl - b.avgCostPerPaxBrl) /
      Math.max(1, Math.min(a.avgCostPerPaxBrl, b.avgCostPerPaxBrl));
    if (costDiffPct <= 0.04 && a.winsAsCheapestCount !== b.winsAsCheapestCount) {
      return b.winsAsCheapestCount - a.winsAsCheapestCount;
    }
    if (a.avgCostPerPaxBrl !== b.avgCostPerPaxBrl) {
      return a.avgCostPerPaxBrl - b.avgCostPerPaxBrl;
    }
    return a.lowestCostPerPaxBrl - b.lowestCostPerPaxBrl;
  });
}

function mapSupabaseRowToRecord(row: any): RouteIntelligenceRecord {
  const providerStats =
    row.provider_stats && typeof row.provider_stats === "object"
      ? row.provider_stats
      : {};
  return {
    routeKey: String(row.route_key || makeRouteKey(row.origin, row.destination)),
    origin: String(row.origin || "").toUpperCase(),
    destination: String(row.destination || "").toUpperCase(),
    activeAirlines: Array.isArray(row.active_airlines) ? row.active_airlines : [],
    activeApiViagensProviders: Array.isArray(row.active_apiviagens_providers)
      ? row.active_apiviagens_providers
      : [],
    activeEconomilhaPrograms: Array.isArray(row.active_economilha_programs)
      ? row.active_economilha_programs
      : [],
    emptyProviders: Array.isArray(row.empty_providers) ? row.empty_providers : [],
    providerStats,
    learnedBestPaths: extractLearnedPathsFromProviderStats(providerStats),
    totalSearches: Number(row.total_searches || 0),
    confidence: row.confidence === "LEARNED" ? "LEARNED" : "LEARNING",
    lastTrainedAt: row.last_trained_at || new Date().toISOString(),
    reprobeAfter:
      row.reprobe_after || new Date(Date.now() + REPROBE_INTERVAL_MS).toISOString(),
  };
}

/**
 * Busca a inteligência aprendida para um trecho (memória primeiro, depois Supabase em cold start).
 */
export async function getRouteIntelligence(
  origin: string,
  destination: string
): Promise<RouteIntelligenceRecord | null> {
  const key = makeRouteKey(origin, destination);
  const inMem = routeIntelCache.get(key);
  if (inMem) return inMem;

  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/route_airline_intelligence?route_key=eq.${encodeURIComponent(
        key
      )}&limit=1`,
      {
        headers: supabaseHeaders(),
        cache: "no-store",
      }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0) {
      const record = mapSupabaseRowToRecord(rows[0]);
      routeIntelCache.set(key, record);
      return record;
    }
  } catch {
    // Fallback silencioso caso tabela ainda não exista no Supabase
  }

  return null;
}

/**
 * Versão síncrona (lê da memória imediata para filtros rápidos).
 */
export function getCachedRouteIntelligenceSync(
  origin: string,
  destination: string
): RouteIntelligenceRecord | null {
  return routeIntelCache.get(makeRouteKey(origin, destination)) || null;
}

/**
 * Verifica se a inteligência da rota está madura e dentro da janela de validade (7 dias).
 */
export function isRouteIntelligenceUsable(
  record: RouteIntelligenceRecord | null | undefined
): boolean {
  if (!record) return false;
  if (record.totalSearches < 1) return false;
  if (
    record.activeAirlines.length === 0 &&
    record.activeApiViagensProviders.length === 0 &&
    record.activeEconomilhaPrograms.length === 0
  ) {
    return false;
  }
  const reprobeMs = new Date(record.reprobeAfter).getTime();
  if (!isNaN(reprobeMs) && reprobeMs < Date.now()) {
    return false; // Venceu 7 dias -> hora de re-sondar todas as cias
  }
  return true;
}

/**
 * Filtra uma lista candidata de provedores/programas mantendo SOMENTE os que
 * tiveram retorno comprovado na rota (ou nunca falharam quando não há histórico).
 */
export function filterProvidersUsingRouteIntelligence<T extends string>(params: {
  origin: string;
  destination: string;
  candidateProviders: T[];
  gateway: "APIVIAGENS" | "ECONOMILHA";
  alwaysInclude?: T[];
  forceReprobe?: boolean;
}): {
  selected: T[];
  skippedByIntelligence: Array<{ provider: T; reason: string }>;
  intelligenceApplied: boolean;
  record: RouteIntelligenceRecord | null;
} {
  const { origin, destination, candidateProviders, gateway, alwaysInclude = [], forceReprobe } =
    params;

  if (forceReprobe) {
    return {
      selected: candidateProviders,
      skippedByIntelligence: [],
      intelligenceApplied: false,
      record: getCachedRouteIntelligenceSync(origin, destination),
    };
  }

  const record = getCachedRouteIntelligenceSync(origin, destination);
  if (!isRouteIntelligenceUsable(record) || !record) {
    return {
      selected: candidateProviders,
      skippedByIntelligence: [],
      intelligenceApplied: false,
      record,
    };
  }

  const activeSet = new Set(
    (gateway === "APIVIAGENS"
      ? record.activeApiViagensProviders
      : record.activeEconomilhaPrograms
    ).map((p) => p.toLowerCase())
  );

  // Também inclui programas derivados das companhias aéreas observadas no trecho (ex.: tarifado revelou LA + G3)
  for (const airline of record.activeAirlines) {
    const derived =
      gateway === "APIVIAGENS"
        ? mapAirlineToApiViagensProvider(airline)
        : mapAirlineToEconomilhaProgram(airline);
    if (derived) activeSet.add(derived.toLowerCase());
  }

  const alwaysSet = new Set(alwaysInclude.map((p) => p.toLowerCase()));
  const selected: T[] = [];
  const skippedByIntelligence: Array<{ provider: T; reason: string }> = [];

  for (const prov of candidateProviders) {
    const pLow = prov.toLowerCase();
    if (alwaysSet.has(pLow) || activeSet.has(pLow)) {
      selected.push(prov);
    } else {
      skippedByIntelligence.push({
        provider: prov,
        reason: `Inteligência de rota (${record.routeKey}): sem retorno histórico neste trecho (${record.totalSearches} busca(s))`,
      });
    }
  }

  // Salvaguarda: nunca devolver lista vazia
  if (selected.length === 0) {
    return {
      selected: candidateProviders,
      skippedByIntelligence: [],
      intelligenceApplied: false,
      record,
    };
  }

  return {
    selected,
    skippedByIntelligence,
    intelligenceApplied: skippedByIntelligence.length > 0,
    record,
  };
}

/**
 * Grava o aprendizado real de uma pesquisa (quais provedores e companhias
 * retornaram voos vs quais voltaram vazios) em memória e no Supabase.
 */
export async function recordRouteSearchOutcome(params: {
  origin: string;
  destination: string;
  gateway: "APIVIAGENS" | "ECONOMILHA";
  providersWithResults: Array<{ provider: string; flightsCount: number }>;
  providersEmpty: string[];
  airlinesObserved: AirlineKey[];
}): Promise<RouteIntelligenceRecord> {
  const origin = params.origin.trim().toUpperCase();
  const destination = params.destination.trim().toUpperCase();
  const key = makeRouteKey(origin, destination);
  const nowIso = new Date().toISOString();

  const existing = (await getRouteIntelligence(origin, destination)) || {
    routeKey: key,
    origin,
    destination,
    activeAirlines: [],
    activeApiViagensProviders: [],
    activeEconomilhaPrograms: [],
    emptyProviders: [],
    providerStats: {},
    totalSearches: 0,
    confidence: "LEARNING" as const,
    lastTrainedAt: nowIso,
    reprobeAfter: new Date(Date.now() + REPROBE_INTERVAL_MS).toISOString(),
  };

  const stats: Record<string, ProviderRouteStat> = { ...existing.providerStats };
  const airlinesSet = new Set<AirlineKey>(existing.activeAirlines);
  const apiVSet = new Set<string>(existing.activeApiViagensProviders);
  const ecoSet = new Set<string>(existing.activeEconomilhaPrograms);
  const emptySet = new Set<string>(existing.emptyProviders);

  for (const airline of params.airlinesObserved) {
    airlinesSet.add(airline);
    const av = mapAirlineToApiViagensProvider(airline);
    const ec = mapAirlineToEconomilhaProgram(airline);
    if (av) {
      apiVSet.add(av);
      emptySet.delete(av);
    }
    if (ec) {
      ecoSet.add(ec);
      emptySet.delete(ec.toLowerCase());
    }
  }

  for (const { provider, flightsCount } of params.providersWithResults) {
    const statKey = `${params.gateway}:${provider.toUpperCase()}`;
    const prev = stats[statKey] || {
      hits: 0,
      misses: 0,
      lastFlightsCount: 0,
      lastSeenAt: nowIso,
    };
    stats[statKey] = {
      hits: prev.hits + 1,
      misses: prev.misses,
      lastFlightsCount: flightsCount,
      lastSeenAt: nowIso,
    };

    if (params.gateway === "APIVIAGENS") {
      apiVSet.add(provider.toLowerCase());
    } else {
      ecoSet.add(provider.toUpperCase());
    }
    emptySet.delete(provider.toLowerCase());
    emptySet.delete(provider.toUpperCase());
  }

  for (const emptyProv of params.providersEmpty) {
    const statKey = `${params.gateway}:${emptyProv.toUpperCase()}`;
    const prev = stats[statKey] || {
      hits: 0,
      misses: 0,
      lastFlightsCount: 0,
      lastSeenAt: nowIso,
    };
    const nextMisses = prev.misses + 1;
    stats[statKey] = {
      hits: prev.hits,
      misses: nextMisses,
      lastFlightsCount: 0,
      lastSeenAt: nowIso,
    };

    // Só marca como vazio se nunca teve hit ou teve 2+ falhas consecutivas
    if (prev.hits === 0 || nextMisses >= prev.hits + 2) {
      emptySet.add(emptyProv.toLowerCase());
      if (params.gateway === "APIVIAGENS") {
        apiVSet.delete(emptyProv.toLowerCase());
      } else {
        ecoSet.delete(emptyProv.toUpperCase());
      }
    }
  }

  // Sempre mantém `tarifado` disponível como referência comercial na APIVIAGENS
  if (apiVSet.size > 0) {
    apiVSet.add("tarifado");
  }

  const totalSearches = existing.totalSearches + 1;
  const updated: RouteIntelligenceRecord = {
    routeKey: key,
    origin,
    destination,
    activeAirlines: Array.from(airlinesSet),
    activeApiViagensProviders: Array.from(apiVSet),
    activeEconomilhaPrograms: Array.from(ecoSet),
    emptyProviders: Array.from(emptySet),
    providerStats: stats,
    learnedBestPaths: extractLearnedPathsFromProviderStats(stats),
    totalSearches,
    confidence:
      airlinesSet.size > 0 || apiVSet.size > 0 || ecoSet.size > 0
        ? "LEARNED"
        : "LEARNING",
    lastTrainedAt: nowIso,
    reprobeAfter: new Date(Date.now() + REPROBE_INTERVAL_MS).toISOString(),
  };

  routeIntelCache.set(key, updated);

  // Persiste assincronamente no Supabase (falha silenciosa se migration ainda não foi aplicada)
  try {
    await fetch(
      `${SUPABASE_URL}/rest/v1/route_airline_intelligence?on_conflict=route_key`,
      {
        method: "POST",
        headers: supabaseHeaders({
          Prefer: "resolution=merge-duplicates,return=minimal",
        }),
        body: JSON.stringify({
          route_key: updated.routeKey,
          origin: updated.origin,
          destination: updated.destination,
          active_airlines: updated.activeAirlines,
          active_apiviagens_providers: updated.activeApiViagensProviders,
          active_economilha_programs: updated.activeEconomilhaPrograms,
          empty_providers: updated.emptyProviders,
          provider_stats: updated.providerStats,
          total_searches: updated.totalSearches,
          confidence: updated.confidence,
          last_trained_at: updated.lastTrainedAt,
          reprobe_after: updated.reprobeAfter,
        }),
      }
    );
  } catch {
    // Memória já atualizada
  }

  return updated;
}

/**
 * Lista todas as rotas aprendidas (para exibição e auditoria no /admin).
 */
export async function listLearnedRoutes(): Promise<RouteIntelligenceRecord[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/route_airline_intelligence?select=*&order=last_trained_at.desc&limit=100`,
      {
        headers: supabaseHeaders(),
        cache: "no-store",
      }
    );
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows)) {
        for (const r of rows) {
          const rec = mapSupabaseRowToRecord(r);
          if (!routeIntelCache.has(rec.routeKey)) {
            routeIntelCache.set(rec.routeKey, rec);
          }
        }
      }
    }
  } catch {
    // Usa cache em memória
  }

  return Array.from(routeIntelCache.values()).sort((a, b) =>
    b.lastTrainedAt.localeCompare(a.lastTrainedAt)
  );
}

/**
 * Remove o aprendizado de uma rota específica (força re-sondagem completa na próxima busca).
 */
export async function resetRouteIntelligence(
  origin: string,
  destination: string
): Promise<void> {
  const key = makeRouteKey(origin, destination);
  routeIntelCache.delete(key);
  try {
    await fetch(
      `${SUPABASE_URL}/rest/v1/route_airline_intelligence?route_key=eq.${encodeURIComponent(
        key
      )}`,
      {
        method: "DELETE",
        headers: supabaseHeaders({ Prefer: "return=minimal" }),
      }
    );
  } catch {
    // ignore
  }
}

/**
 * Retorna instantaneamente da memória os caminhos de milhas mais baratos já aprendidos para o trecho.
 */
export function getLearnedCheapestPathsSync(
  origin: string,
  destination: string
): LearnedRoutePathRanking[] {
  const rec = getCachedRouteIntelligenceSync(origin, destination);
  if (!rec) return [];
  return (
    rec.learnedBestPaths || extractLearnedPathsFromProviderStats(rec.providerStats)
  );
}

/**
 * Alimenta continuamente a inteligência econômica da rota a partir das ofertas reais precificadas:
 * - Avalia o custo real em R$/passageiro (`totalMilesCostWithTaxes / paidSeatsCount`) de cada programa
 *   que retornou voos em milhas (próprios, acordos bilaterais LATAM/Smiles/Azul, Avios 1:1 e Alianças);
 * - Identifica qual programa entregou o MENOR CUSTO REAL no trecho e contabiliza `winsAsCheapestCount`;
 * - Persiste as médias móveis em `provider_stats` (JSONB) no Supabase para que as próximas buscas neste
 *   trecho já saibam e priorizem automaticamente os caminhos historicamente mais baratos!
 */
export async function recordRouteEconomicPricingOutcome(params: {
  origin: string;
  destination: string;
  paidSeatsCount: number;
  lowestRealCashTotalBrl?: number;
  evaluatedOffers: Array<{
    sourceGateway?: string;
    loyaltyProgram?: string;
    operatingAirlineCode?: AirlineKey;
    operatingAirlineName?: string;
    flightNumber?: string;
    pricingBreakdown: {
      totalMilesRequired: number;
      totalMilesCostWithTaxes: number;
      airlineDirectCashPriceTotal?: number;
    };
  }>;
}): Promise<RouteIntelligenceRecord | null> {
  const origin = params.origin.trim().toUpperCase();
  const destination = params.destination.trim().toUpperCase();
  if (!origin || !destination || params.evaluatedOffers.length === 0) {
    return null;
  }

  const seats = Math.max(1, Number(params.paidSeatsCount) || 1);
  const realCashPerPax =
    params.lowestRealCashTotalBrl && params.lowestRealCashTotalBrl > 0
      ? params.lowestRealCashTotalBrl / seats
      : 0;

  // Agrupa a melhor oferta (menor custo real por passageiro) de cada programa emissor de milhas
  const bestByProgram = new Map<
    string,
    {
      gateway: "ECONOMILHA" | "APIVIAGENS";
      program: string;
      costPerPaxBrl: number;
      milesPerPax: number;
      operatingCarrier: string;
      operatingCode?: AirlineKey;
      flightNumber: string;
      savingsVsCashPct: number;
      flightsCount: number;
    }
  >();

  for (const offer of params.evaluatedOffers) {
    const miles = Number(offer.pricingBreakdown?.totalMilesRequired || 0);
    const totalCost = Number(offer.pricingBreakdown?.totalMilesCostWithTaxes || 0);
    const progUpper = String(offer.loyaltyProgram || "")
      .trim()
      .toUpperCase();
    if (miles <= 0 || totalCost <= 0 || !progUpper || progUpper === "TARIFADO") {
      continue;
    }

    const gateway: "ECONOMILHA" | "APIVIAGENS" =
      offer.sourceGateway === "APIVIAGENS" ? "APIVIAGENS" : "ECONOMILHA";
    const costPerPax = Math.round(totalCost / seats);
    const milesPerPax = Math.round(miles / seats);
    const refCashPerPax =
      realCashPerPax > 0
        ? realCashPerPax
        : Number(offer.pricingBreakdown?.airlineDirectCashPriceTotal || 0) / seats;
    const savingsPct =
      refCashPerPax > costPerPax
        ? Math.round(((refCashPerPax - costPerPax) / refCashPerPax) * 100)
        : 0;

    const mapKey = `${gateway}:${progUpper}`;
    const prev = bestByProgram.get(mapKey);
    if (!prev) {
      bestByProgram.set(mapKey, {
        gateway,
        program: progUpper,
        costPerPaxBrl: costPerPax,
        milesPerPax,
        operatingCarrier: String(offer.operatingAirlineName || "").trim(),
        operatingCode: offer.operatingAirlineCode,
        flightNumber: String(offer.flightNumber || "").trim(),
        savingsVsCashPct: savingsPct,
        flightsCount: 1,
      });
    } else {
      prev.flightsCount += 1;
      if (costPerPax < prev.costPerPaxBrl) {
        prev.costPerPaxBrl = costPerPax;
        prev.milesPerPax = milesPerPax;
        prev.operatingCarrier = String(offer.operatingAirlineName || "").trim();
        prev.operatingCode = offer.operatingAirlineCode;
        prev.flightNumber = String(offer.flightNumber || "").trim();
        prev.savingsVsCashPct = savingsPct;
      }
    }
  }

  if (bestByProgram.size === 0) return null;

  const entries = Array.from(bestByProgram.entries()).sort(
    (a, b) => a[1].costPerPaxBrl - b[1].costPerPaxBrl
  );
  const winningMapKey = entries[0][0];

  const key = makeRouteKey(origin, destination);
  const nowIso = new Date().toISOString();
  const existing = (await getRouteIntelligence(origin, destination)) || {
    routeKey: key,
    origin,
    destination,
    activeAirlines: [],
    activeApiViagensProviders: [],
    activeEconomilhaPrograms: [],
    emptyProviders: [],
    providerStats: {},
    totalSearches: 1,
    confidence: "LEARNED" as const,
    lastTrainedAt: nowIso,
    reprobeAfter: new Date(Date.now() + REPROBE_INTERVAL_MS).toISOString(),
  };

  const stats: Record<string, ProviderRouteStat> = { ...existing.providerStats };
  const ecoSet = new Set<string>(existing.activeEconomilhaPrograms);
  const apiSet = new Set<string>(existing.activeApiViagensProviders);
  const airSet = new Set<AirlineKey>(existing.activeAirlines);

  for (const [statKey, sample] of entries) {
    const prev = stats[statKey] || {
      hits: 1,
      misses: 0,
      lastFlightsCount: sample.flightsCount,
      lastSeenAt: nowIso,
    };
    const prevSamples = Number(prev.priceSamplesCount || 0);
    const nextSamples = prevSamples + 1;
    const nextLowestCost =
      prev.lowestCostPerPaxBrl && prev.lowestCostPerPaxBrl > 0
        ? Math.min(prev.lowestCostPerPaxBrl, sample.costPerPaxBrl)
        : sample.costPerPaxBrl;
    const nextAvgCost =
      prev.avgCostPerPaxBrl && prev.avgCostPerPaxBrl > 0 && prevSamples > 0
        ? Math.round(prev.avgCostPerPaxBrl * 0.7 + sample.costPerPaxBrl * 0.3)
        : sample.costPerPaxBrl;
    const nextLowestMiles =
      prev.lowestMilesPerPax && prev.lowestMilesPerPax > 0
        ? Math.min(prev.lowestMilesPerPax, sample.milesPerPax)
        : sample.milesPerPax;
    const nextAvgSavingsPct =
      prev.avgSavingsVsCashPct !== undefined && prevSamples > 0
        ? Math.round(
            prev.avgSavingsVsCashPct * 0.7 + sample.savingsVsCashPct * 0.3
          )
        : sample.savingsVsCashPct;
    const isWinner = statKey === winningMapKey;
    const isNewRecordLow = sample.costPerPaxBrl <= nextLowestCost;

    stats[statKey] = {
      ...prev,
      hits: Math.max(1, prev.hits),
      lastSeenAt: nowIso,
      priceSamplesCount: nextSamples,
      winsAsCheapestCount: Number(prev.winsAsCheapestCount || 0) + (isWinner ? 1 : 0),
      lowestCostPerPaxBrl: nextLowestCost,
      avgCostPerPaxBrl: nextAvgCost,
      lowestMilesPerPax: nextLowestMiles,
      avgSavingsVsCashPct: nextAvgSavingsPct,
      bestOperatingCarrier:
        isNewRecordLow || !prev.bestOperatingCarrier
          ? sample.operatingCarrier
          : prev.bestOperatingCarrier,
      bestFlightNumber:
        isNewRecordLow || !prev.bestFlightNumber
          ? sample.flightNumber
          : prev.bestFlightNumber,
      ...(AVIOS_SHARED_PROGRAMS.has(sample.program)
        ? { sharedCurrencyGroup: "AVIOS_1_TO_1" }
        : {}),
    };

    if (sample.gateway === "ECONOMILHA") {
      ecoSet.add(sample.program);
    } else {
      apiSet.add(sample.program.toLowerCase());
    }
    if (sample.operatingCode) {
      airSet.add(sample.operatingCode);
    }
  }

  const updated: RouteIntelligenceRecord = {
    ...existing,
    activeAirlines: Array.from(airSet),
    activeApiViagensProviders: Array.from(apiSet),
    activeEconomilhaPrograms: Array.from(ecoSet),
    providerStats: stats,
    learnedBestPaths: extractLearnedPathsFromProviderStats(stats),
    confidence: "LEARNED",
    lastTrainedAt: nowIso,
  };

  routeIntelCache.set(key, updated);

  try {
    await fetch(
      `${SUPABASE_URL}/rest/v1/route_airline_intelligence?on_conflict=route_key`,
      {
        method: "POST",
        headers: supabaseHeaders({
          Prefer: "resolution=merge-duplicates,return=minimal",
        }),
        body: JSON.stringify({
          route_key: updated.routeKey,
          origin: updated.origin,
          destination: updated.destination,
          active_airlines: updated.activeAirlines,
          active_apiviagens_providers: updated.activeApiViagensProviders,
          active_economilha_programs: updated.activeEconomilhaPrograms,
          empty_providers: updated.emptyProviders,
          provider_stats: updated.providerStats,
          total_searches: updated.totalSearches,
          confidence: updated.confidence,
          last_trained_at: updated.lastTrainedAt,
          reprobe_after: updated.reprobeAfter,
        }),
      }
    );
  } catch {
    // Memória já atualizada
  }

  return updated;
}
