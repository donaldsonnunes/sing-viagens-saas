export type AnalyticsActivityCategory =
  | "SEARCH"
  | "ASSISTED_QUOTE"
  | "ALERT"
  | "WHATSAPP"
  | "CHECKOUT"
  | "PAGEVIEW";

export interface AnalyticsActivityRecord {
  id: string;
  date: string; // YYYY-MM-DD (BRT)
  dateLabel: string; // DD/MM
  timeLabel: string; // HH:MM (BRT)
  category: AnalyticsActivityCategory;
  cityLabel: string;
  sourceLabel: string;
  routeKey: string; // ex.: FLN-CUZ
  actorLabel: string;
  visitorId?: string;
  quoteId?: string;
}

export interface AnalyticsActiveFilter {
  date?: string | null;
  category?: AnalyticsActivityCategory | null;
  city?: string | null;
  source?: string | null;
  route?: string | null;
}

export interface FilteredRankingsResult {
  hasActiveFilter: boolean;
  topCities: Array<{ label: string; count: number }>;
  topSources: Array<{ label: string; count: number }>;
  topRoutes: Array<{ label: string; count: number }>;
  matchingRecords: AnalyticsActivityRecord[];
  matchingVisitorIds: string[];
  countsByCategory: Record<AnalyticsActivityCategory, number>;
}

export const ANALYTICS_CATEGORY_META: Record<
  Exclude<AnalyticsActivityCategory, "PAGEVIEW">,
  {
    label: string;
    shortLabel: string;
    dotClass: string;
    badgeClass: string;
  }
> = {
  SEARCH: {
    label: "Buscas (Site)",
    shortLabel: "Busca no Site",
    dotClass: "bg-[#2563EB]",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
  },
  ASSISTED_QUOTE: {
    label: "Cotações Atendente",
    shortLabel: "Cotação Atendente",
    dotClass: "bg-[#06B6D4]",
    badgeClass: "bg-cyan-50 text-cyan-800 border-cyan-200",
  },
  ALERT: {
    label: "Alertas WhatsApp",
    shortLabel: "Alerta Tarifa",
    dotClass: "bg-[#10B981]",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  WHATSAPP: {
    label: "Cliques WhatsApp",
    shortLabel: "Clique WhatsApp",
    dotClass: "bg-[#F59E0B]",
    badgeClass: "bg-amber-50 text-amber-900 border-amber-200",
  },
  CHECKOUT: {
    label: "Oferta / Checkout",
    shortLabel: "Oferta / Checkout",
    dotClass: "bg-[#A855F7]",
    badgeClass: "bg-purple-50 text-purple-800 border-purple-200",
  },
};

export function hasAnyAnalyticsFilter(filter?: AnalyticsActiveFilter | null): boolean {
  if (!filter) return false;
  return Boolean(
    filter.date ||
      filter.category ||
      filter.city ||
      filter.source ||
      filter.route
  );
}

/**
 * Filtra os eventos/cotações pelo dia clicado (e/ou tipo, cidade, origem UTM ou rota)
 * e recalcula dinamicamente os rankings abaixo do gráfico (Top Cidades, Origens UTM e Rotas).
 */
export function computeFilteredAnalyticsView(
  records: AnalyticsActivityRecord[],
  filter: AnalyticsActiveFilter,
  fallbackOverall: {
    topCities: Array<{ label: string; count: number }>;
    topSources: Array<{ label: string; count: number }>;
    topRoutes: Array<{ label: string; count: number }>;
  },
  limit = 6
): FilteredRankingsResult {
  const active = hasAnyAnalyticsFilter(filter);

  const countsByCategory: Record<AnalyticsActivityCategory, number> = {
    SEARCH: 0,
    ASSISTED_QUOTE: 0,
    ALERT: 0,
    WHATSAPP: 0,
    CHECKOUT: 0,
    PAGEVIEW: 0,
  };

  const matched = records.filter((rec) => {
    if (filter.date && rec.date !== filter.date) return false;
    if (filter.city && rec.cityLabel !== filter.city) return false;
    if (filter.source && rec.sourceLabel !== filter.source) return false;
    if (filter.route && rec.routeKey !== filter.route) return false;

    countsByCategory[rec.category] =
      (countsByCategory[rec.category] || 0) + 1;

    if (filter.category && rec.category !== filter.category) return false;
    return true;
  });

  if (!active) {
    return {
      hasActiveFilter: false,
      topCities: fallbackOverall.topCities,
      topSources: fallbackOverall.topSources,
      topRoutes: fallbackOverall.topRoutes,
      matchingRecords: matched.filter((r) => r.category !== "PAGEVIEW"),
      matchingVisitorIds: [],
      countsByCategory,
    };
  }

  // Para Cidades e Origens UTM, deduplica por visitorId dentro do recorte quando disponível
  // (mantendo cotações via atendente sem visitorId contadas individualmente quando têm origem).
  const cityCounter = new Map<string, number>();
  const sourceCounter = new Map<string, number>();
  const routeCounter = new Map<string, number>();
  const seenCityVisitors = new Set<string>();
  const seenSourceVisitors = new Set<string>();
  const visitorSet = new Set<string>();

  for (const rec of matched) {
    if (rec.visitorId) {
      visitorSet.add(rec.visitorId);
    }

    if (rec.cityLabel) {
      const dedupKey = rec.visitorId
        ? `${rec.visitorId}::${rec.cityLabel}`
        : `${rec.id}::${rec.cityLabel}`;
      if (!seenCityVisitors.has(dedupKey)) {
        seenCityVisitors.add(dedupKey);
        cityCounter.set(
          rec.cityLabel,
          (cityCounter.get(rec.cityLabel) || 0) + 1
        );
      }
    }

    if (rec.sourceLabel) {
      const dedupKey = rec.visitorId
        ? `${rec.visitorId}::${rec.sourceLabel}`
        : `${rec.id}::${rec.sourceLabel}`;
      if (!seenSourceVisitors.has(dedupKey)) {
        seenSourceVisitors.add(dedupKey);
        sourceCounter.set(
          rec.sourceLabel,
          (sourceCounter.get(rec.sourceLabel) || 0) + 1
        );
      }
    }

    // Rotas contam intenções reais de busca/cotação/alerta/checkout (não pageviews genéricos)
    if (rec.routeKey && rec.category !== "PAGEVIEW") {
      routeCounter.set(
        rec.routeKey,
        (routeCounter.get(rec.routeKey) || 0) + 1
      );
    }
  }

  const topOf = (m: Map<string, number>) =>
    Array.from(m.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([label, count]) => ({ label, count }));

  // Lista de atividades acionáveis (exclui PAGEVIEW puro quando há intenções, ou mostra tudo se só houve visita)
  const actionable = matched.filter((r) => r.category !== "PAGEVIEW");
  const displayRecords = actionable.length > 0 ? actionable : matched;

  return {
    hasActiveFilter: true,
    topCities: topOf(cityCounter),
    topSources: topOf(sourceCounter),
    topRoutes: topOf(routeCounter),
    matchingRecords: displayRecords.slice(0, 50),
    matchingVisitorIds: Array.from(visitorSet),
    countsByCategory,
  };
}
