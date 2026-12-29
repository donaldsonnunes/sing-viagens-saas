"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { buildAssistedQuotePrefillUrl } from "@/lib/assistedQuotes";
import {
  hasAnyAnalyticsFilter,
  type AnalyticsActiveFilter,
} from "@/lib/leadAnalyticsFilter";
import {
  BellRing,
  ChevronDown,
  ChevronUp,
  Flame,
  Globe,
  MapPin,
  MessageCircle,
  Plane,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import {
  LeadIntelligenceCharts,
  type LeadAnalyticsSummary,
} from "@/components/LeadIntelligenceCharts";

interface LeadEventItem {
  id: number;
  eventType: string;
  pagePath: string;
  metadata: Record<string, any>;
  geoCity: string;
  geoRegion: string;
  utmSource: string;
  utmCampaign: string;
  createdAt: string;
}

interface VisitorLeadProfile {
  visitorId: string;
  userId: string;
  userEmail: string;
  customerName: string;
  customerWhatsapp: string;
  geoCity: string;
  geoRegion: string;
  geoCountry: string;
  suggestedOriginIata: string;
  firstUtmSource: string;
  firstUtmMedium: string;
  firstUtmCampaign: string;
  lastUtmSource: string;
  lastUtmCampaign: string;
  firstReferrer: string;
  deviceType: string;
  osFamily: string;
  totalPageviews: number;
  totalSearches: number;
  totalAlerts: number;
  totalWhatsappClicks: number;
  totalCheckoutStarts: number;
  searchedBusinessClass: boolean;
  maxPassengersSearched: number;
  lastRouteSearched: string;
  lastEventInterest: string;
  lastPath: string;
  leadScore: number;
  leadTier: "VIP" | "QUENTE" | "MORNO" | "FRIO";
  consentAnalytics: boolean;
  consentMarketing: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
  recentEvents: LeadEventItem[];
  alertsCount: number;
}

interface LeadsSummary {
  totalVisitors: number;
  identifiedLeads: number;
  vipLeads: number;
  hotLeads: number;
  businessClassIntent: number;
  groupIntent: number;
  totalAlerts: number;
  topCities: Array<{ label: string; count: number }>;
  topSources: Array<{ label: string; count: number }>;
  topRoutes: Array<{ label: string; count: number }>;
}

const EVENT_LABELS: Record<string, string> = {
  PAGE_VIEW: "Visitou página",
  SHOW_VIEW: "Viu show/evento",
  FLIGHT_SEARCH: "Pesquisou voo",
  OFFER_CLICK: "Clicou em oferta",
  WHATSAPP_CLICK: "Clicou no WhatsApp",
  PRICE_ALERT_CREATED: "Ativou alerta WhatsApp",
  CHECKOUT_START: "Iniciou checkout",
  IDENTITY_LINKED: "Fez login / identificou-se",
};

function formatShortDateTime(iso?: string): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function buildLeadWhatsAppLink(lead: VisitorLeadProfile): string {
  const digits = String(lead.customerWhatsapp || "").replace(/\D/g, "");
  if (digits.length < 10) return "";
  const phone = digits.startsWith("55") ? digits : `55${digits}`;
  const firstName = (lead.customerName || "").trim().split(/\s+/)[0] || "tudo bem";
  const routeText = lead.lastRouteSearched
    ? ` na rota ${lead.lastRouteSearched.replace("-", " → ")}`
    : "";
  const eventText = lead.lastEventInterest ? ` (${lead.lastEventInterest})` : "";
  const text = encodeURIComponent(
    `Olá${firstName !== "tudo bem" ? `, ${firstName}` : ""}! Aqui é da Sing Turismo. Vimos seu interesse${routeText}${eventText} e já estamos acompanhando as melhores tarifas frente às companhias aéreas. Quer que eu simule as melhores opções agora?`
  );
  return `https://wa.me/${phone}?text=${text}`;
}

export function CrmLeadIntelligenceTab() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<LeadAnalyticsSummary | null>(null);
  const [profiles, setProfiles] = useState<VisitorLeadProfile[]>([]);
  const [filterMode, setFilterMode] = useState<
    "ALL" | "IDENTIFIED" | "HOT_VIP" | "BUSINESS"
  >("ALL");
  const [query, setQuery] = useState("");
  const [expandedVisitorId, setExpandedVisitorId] = useState<string | null>(null);
  const [chartActiveFilter, setChartActiveFilter] =
    useState<AnalyticsActiveFilter>({});
  const [chartMatchingVisitors, setChartMatchingVisitors] = useState<string[]>(
    []
  );

  const handleChartFilterChange = useCallback(
    (nextFilter: AnalyticsActiveFilter, matchingVisitorIds: string[]) => {
      setChartActiveFilter(nextFilter);
      setChartMatchingVisitors(matchingVisitorIds);
    },
    []
  );

  const loadLeads = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/leads", { cache: "no-store" });
      if (!res.ok) {
        setError("Não foi possível carregar os dados de inteligência de leads.");
        return;
      }
      const data = await res.json();
      setSummary(data.summary || null);
      setProfiles(Array.isArray(data.profiles) ? data.profiles : []);
    } catch {
      setError("Erro de conexão ao consultar inteligência de leads.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLeads();
  }, []);

  const filteredProfiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    const chartFiltering = hasAnyAnalyticsFilter(chartActiveFilter);
    const visitorAllowSet = chartFiltering
      ? new Set(chartMatchingVisitors)
      : null;

    return profiles.filter((p) => {
      if (visitorAllowSet && !visitorAllowSet.has(p.visitorId)) {
        return false;
      }
      if (filterMode === "IDENTIFIED" && !p.customerWhatsapp && !p.userEmail) {
        return false;
      }
      if (filterMode === "HOT_VIP" && p.leadTier !== "VIP" && p.leadTier !== "QUENTE") {
        return false;
      }
      if (filterMode === "BUSINESS" && !p.searchedBusinessClass) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        p.customerName,
        p.customerWhatsapp,
        p.userEmail,
        p.geoCity,
        p.geoRegion,
        p.lastRouteSearched,
        p.lastEventInterest,
        p.firstUtmSource,
        p.firstUtmCampaign,
        p.lastUtmSource,
        p.visitorId,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [profiles, filterMode, query]);

  const tierBadgeClass = (tier: string) => {
    if (tier === "VIP") {
      return "bg-gradient-to-r from-purple-600 to-fuchsia-600 text-white";
    }
    if (tier === "QUENTE") {
      return "bg-emerald-600 text-white";
    }
    if (tier === "MORNO") {
      return "bg-amber-100 text-amber-800 border border-amber-300";
    }
    return "bg-slate-100 text-slate-600 border border-slate-200";
  };

  return (
    <div className="space-y-5">
      {/* Header da aba */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white border border-gray-200 p-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-600">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Inteligência First-Party • GeoIP • UTMs • Identity Stitching</span>
          </div>
          <h2 className="text-base sm:text-lg font-extrabold text-[#172C3B] mt-0.5">
            Leads &amp; Intenções de Navegação
          </h2>
          <p className="text-xs text-gray-500">
            Histórico unificado de rotas buscadas, localização aproximada, origem de campanha e pontuação automática de conversão.
          </p>
        </div>
        <button
          type="button"
          onClick={loadLeads}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-white text-xs font-bold transition disabled:opacity-60 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Atualizar Leads</span>
        </button>
      </div>

      {/* KPIs principais */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl bg-white border border-gray-200 p-3.5">
            <div className="text-[10px] font-bold uppercase text-gray-500 flex items-center gap-1">
              <Users className="w-3 h-3 text-blue-600" /> Visitantes
            </div>
            <div className="text-2xl font-extrabold text-[#172C3B] mt-1 tabular-nums">
              {summary.totalVisitors}
            </div>
          </div>
          <div className="rounded-xl bg-white border border-emerald-200 p-3.5">
            <div className="text-[10px] font-bold uppercase text-emerald-700 flex items-center gap-1">
              <UserCheck className="w-3 h-3" /> Identificados
            </div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
              {summary.identifiedLeads}
            </div>
          </div>
          <div className="rounded-xl bg-white border border-fuchsia-200 p-3.5">
            <div className="text-[10px] font-bold uppercase text-fuchsia-700 flex items-center gap-1">
              <Flame className="w-3 h-3" /> VIP + Quentes
            </div>
            <div className="text-2xl font-extrabold text-fuchsia-700 mt-1 tabular-nums">
              {summary.vipLeads + summary.hotLeads}
            </div>
          </div>
          <div className="rounded-xl bg-white border border-indigo-200 p-3.5">
            <div className="text-[10px] font-bold uppercase text-indigo-700 flex items-center gap-1">
              <TrendingUp className="w-3 h-3" /> Executiva
            </div>
            <div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">
              {summary.businessClassIntent}
            </div>
          </div>
          <div className="rounded-xl bg-white border border-amber-200 p-3.5">
            <div className="text-[10px] font-bold uppercase text-amber-700 flex items-center gap-1">
              <Users className="w-3 h-3" /> Grupos (3+ pax)
            </div>
            <div className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">
              {summary.groupIntent}
            </div>
          </div>
          <div className="rounded-xl bg-white border border-blue-200 p-3.5">
            <div className="text-[10px] font-bold uppercase text-blue-700 flex items-center gap-1">
              <BellRing className="w-3 h-3" /> Alertas Ativos
            </div>
            <div className="text-2xl font-extrabold text-blue-700 mt-1 tabular-nums">
              {summary.totalAlerts}
            </div>
          </div>
        </div>
      )}

      {/* Gauges Semicirculares, Funil, Donut de Temperatura, Série 14d e Rankings */}
      {summary && (
        <LeadIntelligenceCharts
          summaryProp={summary}
          title="Gauges & Gráficos de Inteligência de Leads (CRM)"
          onFilterChange={handleChartFilterChange}
        />
      )}

      {/* Filtros e Busca */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-2xl bg-white border border-gray-200 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
          {(
            [
              { id: "ALL", label: "Todos" },
              { id: "IDENTIFIED", label: "Identificados (WhatsApp/E-mail)" },
              { id: "HOT_VIP", label: "VIP & Quentes" },
              { id: "BUSINESS", label: "Classe Executiva" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id)}
              className={`px-3 py-1.5 rounded-lg transition ${
                filterMode === f.id
                  ? "bg-[#172C3B] text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-xl bg-gray-50 border border-gray-200 px-3 py-1.5 min-w-[240px]">
          <Search className="w-3.5 h-3.5 text-gray-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar por nome, WhatsApp, rota, cidade, UTM..."
            className="w-full bg-transparent text-xs font-medium text-gray-800 focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* Lista de Perfis de Leads */}
      {loading ? (
        <div className="rounded-2xl bg-white border border-gray-200 p-10 text-center text-sm text-gray-500">
          Carregando inteligência de leads do Supabase...
        </div>
      ) : filteredProfiles.length === 0 ? (
        <div className="rounded-2xl bg-white border border-dashed border-gray-300 p-10 text-center space-y-1.5">
          <Users className="w-7 h-7 text-gray-300 mx-auto" />
          <div className="text-sm font-bold text-[#172C3B]">
            Nenhum visitante ou lead encontrado para este filtro
          </div>
          <p className="text-xs text-gray-500">
            À medida que clientes navegarem, pesquisarem voos ou cadastrarem alertas, os perfis aparecerão aqui com pontuação automática.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredProfiles.map((lead) => {
            const isExpanded = expandedVisitorId === lead.visitorId;
            const waLink = buildLeadWhatsAppLink(lead);
            const locationLabel = [lead.geoCity, lead.geoRegion]
              .filter(Boolean)
              .join("/");
            const utmLabel =
              lead.firstUtmSource || lead.lastUtmSource || lead.firstReferrer || "Direto";

            return (
              <div
                key={lead.visitorId}
                className="rounded-2xl bg-white border border-gray-200 p-4 shadow-xs space-y-3"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider tabular-nums ${tierBadgeClass(
                          lead.leadTier
                        )}`}
                      >
                        {lead.leadTier} • {lead.leadScore} pts
                      </span>
                      <span className="text-sm font-extrabold text-[#172C3B] truncate">
                        {lead.customerName ||
                          lead.userEmail ||
                          lead.customerWhatsapp ||
                          `Visitante Anônimo (${lead.visitorId.slice(0, 10)})`}
                      </span>
                      {lead.searchedBusinessClass && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                          ★ Classe Executiva
                        </span>
                      )}
                      {lead.maxPassengersSearched >= 3 && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                          Grupo {lead.maxPassengersSearched}+ pax
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
                      {lead.customerWhatsapp && (
                        <span className="font-mono font-bold text-emerald-700">
                          WhatsApp: {lead.customerWhatsapp}
                        </span>
                      )}
                      {lead.userEmail && (
                        <span className="text-gray-700">{lead.userEmail}</span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-blue-500" />
                        {locationLabel || "Localização indisponível"}
                        {lead.suggestedOriginIata ? ` (${lead.suggestedOriginIata})` : ""}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Globe className="w-3 h-3 text-emerald-500" />
                        Origem: <strong>{utmLabel}</strong>
                        {lead.firstUtmCampaign ? ` / ${lead.firstUtmCampaign}` : ""}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Smartphone className="w-3 h-3 text-gray-400" />
                        {lead.deviceType} • {lead.osFamily || "SO"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                      {lead.lastRouteSearched && (
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 font-mono font-bold">
                          Última rota: {lead.lastRouteSearched.replace("-", " → ")}
                        </span>
                      )}
                      {lead.lastEventInterest && (
                        <span className="px-2 py-0.5 rounded-md bg-fuchsia-50 text-fuchsia-800 font-semibold">
                          Show/Evento: {lead.lastEventInterest}
                        </span>
                      )}
                      <span className="text-gray-500">
                        {lead.totalSearches} buscas • {lead.totalAlerts} alertas •{" "}
                        {lead.totalWhatsappClicks} cliques WhatsApp •{" "}
                        {lead.totalCheckoutStarts} inícios checkout • Último acesso:{" "}
                        <strong>{formatShortDateTime(lead.lastSeenAt)}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(() => {
                      const [orig, dest] = String(lead.lastRouteSearched || "")
                        .split("-")
                        .map((s) => s.trim().toUpperCase());
                      const searchEventWithDates = lead.recentEvents.find(
                        (e) =>
                          (e.eventType === "FLIGHT_SEARCH" ||
                            e.eventType === "PRICE_ALERT_CREATED") &&
                          (e.metadata?.departureDate || e.metadata?.origin)
                      );
                      const prefillHref = buildAssistedQuotePrefillUrl({
                        origin:
                          orig ||
                          searchEventWithDates?.metadata?.origin ||
                          lead.suggestedOriginIata ||
                          "",
                        destination:
                          dest || searchEventWithDates?.metadata?.destination || "",
                        departureDate:
                          searchEventWithDates?.metadata?.departureDate || "",
                        returnDate: searchEventWithDates?.metadata?.returnDate || "",
                        customerName: lead.customerName || "",
                        customerPhone: lead.customerWhatsapp || "",
                        customerEmail: lead.userEmail || "",
                        adults: Math.max(1, lead.maxPassengersSearched || 1),
                        cabinClass: lead.searchedBusinessClass ? "BUSINESS" : "ECONOMY",
                        notes: lead.lastEventInterest
                          ? `Lead ${lead.leadTier} (${lead.leadScore} pts) • Interesse: ${lead.lastEventInterest}`
                          : `Lead ${lead.leadTier} (${lead.leadScore} pts)`,
                        sourceLabel: "CRM Leads & Intenções",
                      });
                      return (
                        <Link
                          href={prefillHref}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold transition"
                        >
                          <Plane className="w-3.5 h-3.5" />
                          <span>Cotar no Balcão</span>
                        </Link>
                      );
                    })()}
                    {waLink && (
                      <a
                        href={waLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Abordar no WhatsApp</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedVisitorId(isExpanded ? null : lead.visitorId)
                      }
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold transition"
                    >
                      <span>Timeline ({lead.recentEvents.length})</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="pt-3 border-t border-gray-100 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                      Linha do Tempo de Navegação &amp; Intenções (Identity Stitching)
                    </div>
                    {lead.recentEvents.length === 0 ? (
                      <div className="text-xs text-gray-400">Nenhum evento detalhado.</div>
                    ) : (
                      <div className="space-y-1.5">
                        {lead.recentEvents.map((ev) => (
                          <div
                            key={ev.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs bg-gray-50 rounded-lg px-3 py-2"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[10px] font-bold text-gray-500">
                                {formatShortDateTime(ev.createdAt)}
                              </span>
                              <span className="font-bold text-[#172C3B]">
                                {EVENT_LABELS[ev.eventType] || ev.eventType}
                              </span>
                              <span className="font-mono text-[11px] text-gray-500">
                                {ev.pagePath}
                              </span>
                              {ev.metadata?.origin && ev.metadata?.destination && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-mono text-[10px] font-bold">
                                  {ev.metadata.origin} → {ev.metadata.destination}
                                  {ev.metadata.departureDate
                                    ? ` (${ev.metadata.departureDate})`
                                    : ""}
                                </span>
                              )}
                              {ev.metadata?.priceBrl ? (
                                <span className="font-mono text-[10px] font-bold text-emerald-700">
                                  R$ {Number(ev.metadata.priceBrl).toLocaleString("pt-BR")}
                                </span>
                              ) : null}
                            </div>
                            {ev.geoCity && (
                              <span className="text-[10px] text-gray-400">
                                {ev.geoCity}
                                {ev.geoRegion ? `/${ev.geoRegion}` : ""}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
