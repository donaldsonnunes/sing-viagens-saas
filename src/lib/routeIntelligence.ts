import {
  type AirlineKey,
  SUPABASE_SERVER_KEY,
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
  return {
    apikey: SUPABASE_SERVER_KEY,
    Authorization: `Bearer ${SUPABASE_SERVER_KEY}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

function mapSupabaseRowToRecord(row: any): RouteIntelligenceRecord {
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
    providerStats:
      row.provider_stats && typeof row.provider_stats === "object"
        ? row.provider_stats
        : {},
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
