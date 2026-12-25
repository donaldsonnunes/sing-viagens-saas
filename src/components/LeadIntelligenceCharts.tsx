"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BellRing,
  Globe,
  MapPin,
  Plane,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TrendingUp,
} from "lucide-react";

export interface LeadAnalyticsSummary {
  totalVisitors: number;
  identifiedLeads: number;
  vipLeads: number;
  hotLeads: number;
  avgLeadScore: number;
  identificationRatePct: number;
  hotVipRatePct: number;
  lgpdAnalyticsRatePct: number;
  lgpdMarketingRatePct: number;
  businessClassIntent: number;
  groupIntent: number;
  totalAlerts: number;
  totalAssistedQuotes?: number;
  tierDistribution: { VIP: number; QUENTE: number; MORNO: number; FRIO: number };
  funnel: Array<{ key: string; label: string; count: number; pct: number }>;
  deviceBreakdown: { mobile: number; desktop: number; tablet: number };
  osBreakdown: Array<{ label: string; count: number }>;
  alertSourceBreakdown: { homepage: number; search_results: number; other: number };
  dailyTrend: Array<{
    date: string;
    label: string;
    pageviews: number;
    searches: number;
    assistedQuotes?: number;
    alerts: number;
    whatsappClicks: number;
    checkoutStarts: number;
  }>;
  topCities: Array<{ label: string; count: number }>;
  topSources: Array<{ label: string; count: number }>;
  topRoutes: Array<{ label: string; count: number }>;
}

/**
 * Velocímetro Semicircular (SVG Gauge) responsivo e sem dependências externas.
 */
function SemiCircleGauge({
  value,
  max = 100,
  unit = "%",
  label,
  sublabel,
  color = "#2563EB",
}: {
  value: number;
  max?: number;
  unit?: string;
  label: string;
  sublabel: string;
  color?: string;
}) {
  const clamped = Math.max(0, Math.min(max, value));
  const ratio = max > 0 ? clamped / max : 0;
  const radius = 52;
  const arcLength = Math.PI * radius; // semicírculo ~163.36
  const dashOffset = arcLength * (1 - ratio);

  return (
    <div className="rounded-2xl bg-white border border-slate-200/90 p-4 flex flex-col items-center text-center shadow-xs">
      <div className="relative w-36 h-20 flex items-end justify-center">
        <svg viewBox="0 0 130 74" className="w-full h-full overflow-visible">
          {/* Trilha de fundo */}
          <path
            d="M 13 64 A 52 52 0 0 1 117 64"
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="11"
            strokeLinecap="round"
          />
          {/* Arco de progresso */}
          <path
            d="M 13 64 A 52 52 0 0 1 117 64"
            fill="none"
            stroke={color}
            strokeWidth="11"
            strokeLinecap="round"
            strokeDasharray={arcLength}
            strokeDashoffset={dashOffset}
            style={{ transition: "stroke-dashoffset 600ms ease" }}
          />
        </svg>
        <div className="absolute bottom-0.5 inset-x-0 flex flex-col items-center">
          <span className="font-display text-2xl font-extrabold text-[#0B0F19] leading-none tabular-nums">
            {clamped}
            <span className="text-sm font-bold text-slate-500 ml-0.5">{unit}</span>
          </span>
        </div>
      </div>
      <div className="mt-2 text-xs font-extrabold text-[#0B0F19]">{label}</div>
      <div className="text-[11px] text-slate-500 mt-0.5">{sublabel}</div>
    </div>
  );
}

/**
 * Donut SVG para distribuição de qualificação de leads (VIP / Quente / Morno / Frio).
 */
function LeadTierDonut({
  tiers,
}: {
  tiers: { VIP: number; QUENTE: number; MORNO: number; FRIO: number };
}) {
  const segments = [
    { key: "VIP", label: "VIP (75+)", count: tiers.VIP, color: "#A855F7" },
    { key: "QUENTE", label: "Quente (50-74)", count: tiers.QUENTE, color: "#10B981" },
    { key: "MORNO", label: "Morno (25-49)", count: tiers.MORNO, color: "#F59E0B" },
    { key: "FRIO", label: "Frio (0-24)", count: tiers.FRIO, color: "#94A3B8" },
  ];
  const total = segments.reduce((s, item) => s + item.count, 0);
  const r = 42;
  const circumference = 2 * Math.PI * r;
  let cumulative = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative w-32 h-32 shrink-0">
        <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
          <circle
            cx="55"
            cy="55"
            r={r}
            fill="none"
            stroke="#F1F5F9"
            strokeWidth="14"
          />
          {total > 0 &&
            segments.map((seg) => {
              if (seg.count <= 0) return null;
              const frac = seg.count / total;
              const len = frac * circumference;
              const offset = -cumulative * circumference;
              cumulative += frac;
              return (
                <circle
                  key={seg.key}
                  cx="55"
                  cy="55"
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="14"
                  strokeDasharray={`${len} ${circumference - len}`}
                  strokeDashoffset={offset}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-xl font-extrabold text-[#0B0F19] leading-none tabular-nums">
            {total}
          </span>
          <span className="text-[10px] font-bold uppercase text-slate-400 mt-0.5">
            perfis
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.count / total) * 100) : 0;
          return (
            <div key={seg.key} className="space-y-0.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: seg.color }}
                  />
                  {seg.label}
                </span>
                <span className="font-mono font-bold text-[#0B0F19] tabular-nums">
                  {seg.count} <span className="text-slate-400 font-normal">({pct}%)</span>
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${pct}%`, backgroundColor: seg.color }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Barra horizontal proporcional para rankings (GeoIP Cidades, UTMs, Rotas).
 */
function HorizontalRankingBars({
  items,
  emptyLabel,
  barColorClass,
  formatLabel,
}: {
  items: Array<{ label: string; count: number }>;
  emptyLabel: string;
  barColorClass: string;
  formatLabel?: (label: string) => string;
}) {
  if (!items || items.length === 0) {
    return <div className="text-xs text-slate-400 py-4 text-center">{emptyLabel}</div>;
  }
  const maxVal = Math.max(1, ...items.map((i) => i.count));
  return (
    <div className="space-y-2.5">
      {items.map((item) => {
        const pct = Math.max(6, Math.round((item.count / maxVal) * 100));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700 truncate">
                {formatLabel ? formatLabel(item.label) : item.label}
              </span>
              <span className="font-mono font-bold text-[#0B0F19] tabular-nums shrink-0">
                {item.count}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${barColorClass}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface LeadIntelligenceChartsProps {
  /** Se fornecido, evita novo fetch (usado dentro do CrmLeadIntelligenceTab) */
  summaryProp?: LeadAnalyticsSummary | null;
  /** Exibe botão de atalho para abrir o detalhe completo no /admin/crm */
  showCrmShortcut?: boolean;
  /** Título customizado */
  title?: string;
}

export function LeadIntelligenceCharts({
  summaryProp,
  showCrmShortcut = false,
  title = "Radar Visual de Leads, GeoIP & Conversão (v4.7)",
}: LeadIntelligenceChartsProps) {
  const [internalSummary, setInternalSummary] = useState<LeadAnalyticsSummary | null>(
    summaryProp || null
  );
  const [loading, setLoading] = useState(!summaryProp);
  const [error, setError] = useState("");

  const fetchSummary = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/leads", { cache: "no-store" });
      if (!res.ok) {
        setError("Não foi possível carregar os gráficos de inteligência de leads.");
        return;
      }
      const data = await res.json();
      setInternalSummary(data.summary || null);
    } catch {
      setError("Erro de conexão ao buscar gráficos de leads.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (summaryProp) {
      setInternalSummary(summaryProp);
      setLoading(false);
      return;
    }
    fetchSummary();
  }, [summaryProp]);

  const summary = summaryProp || internalSummary;

  if (loading && !summary) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-xs text-slate-500">
        Carregando gauges e gráficos de inteligência de leads...
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs font-semibold text-red-700">
        {error}
      </div>
    );
  }

  if (!summary) return null;

  const daily = summary.dailyTrend || [];
  const maxDailyTotal = Math.max(
    1,
    ...daily.map(
      (d) =>
        d.searches +
        (d.assistedQuotes || 0) +
        d.alerts +
        d.whatsappClicks +
        d.checkoutStarts
    )
  );
  const totalDevices = Math.max(
    1,
    summary.deviceBreakdown.mobile +
      summary.deviceBreakdown.desktop +
      summary.deviceBreakdown.tablet
  );
  const mobilePct = Math.round((summary.deviceBreakdown.mobile / totalDevices) * 100);
  const desktopPct = Math.round((summary.deviceBreakdown.desktop / totalDevices) * 100);
  const totalAlertSources = Math.max(
    1,
    summary.alertSourceBreakdown.homepage +
      summary.alertSourceBreakdown.search_results +
      summary.alertSourceBreakdown.other
  );
  const searchAlertPct = Math.round(
    (summary.alertSourceBreakdown.search_results / totalAlertSources) * 100
  );
  const homeAlertPct = Math.round(
    (summary.alertSourceBreakdown.homepage / totalAlertSources) * 100
  );

  return (
    <div className="space-y-5">
      {/* Cabeçalho do Painel Visual */}
      <div className="rounded-2xl bg-[#0B0F19] text-white border border-white/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Telemetria First-Party • Vercel GeoIP • UTMs • LGPD</span>
          </div>
          <h3 className="font-display text-lg font-extrabold text-white">{title}</h3>
          <p className="text-xs text-slate-400">
            {summary.totalVisitors} visitantes rastreados • {summary.identifiedLeads} identificados •{" "}
            {summary.totalAssistedQuotes || 0} cotações via atendente •{" "}
            {summary.businessClassIntent} interesse Executiva • {summary.groupIntent} grupos (3+ pax)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!summaryProp && (
            <button
              type="button"
              onClick={fetchSummary}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Atualizar</span>
            </button>
          )}
          {showCrmShortcut && (
            <Link
              href="/admin/crm?tab=leads"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white transition"
            >
              <span>Ver Timeline &amp; Leads no CRM</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>

      {/* 1. LINHA DE 4 GAUGES (VELOCÍMETROS SEMICIRCULARES) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <SemiCircleGauge
          value={summary.avgLeadScore}
          max={100}
          unit="pts"
          label="Score Médio dos Leads"
          sublabel="Temperatura geral da base (0–100)"
          color="#2563EB"
        />
        <SemiCircleGauge
          value={summary.identificationRatePct}
          max={100}
          unit="%"
          label="Taxa de Identificação"
          sublabel={`${summary.identifiedLeads} de ${summary.totalVisitors} deixaram contato`}
          color="#10B981"
        />
        <SemiCircleGauge
          value={summary.hotVipRatePct}
          max={100}
          unit="%"
          label="Leads VIP & Quentes"
          sublabel={`${summary.vipLeads} VIP • ${summary.hotLeads} Quentes`}
          color="#A855F7"
        />
        <SemiCircleGauge
          value={summary.lgpdAnalyticsRatePct}
          max={100}
          unit="%"
          label="Opt-in LGPD Analytics"
          sublabel={`Marketing/Pixel: ${summary.lgpdMarketingRatePct}%`}
          color="#F59E0B"
        />
      </div>

      {/* 2. FUNIL DE CONVERSÃO + QUALIFICAÇÃO (DONUT) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl bg-white border border-slate-200/90 p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#2563EB]" />
              <h4 className="text-sm font-extrabold text-[#0B0F19]">
                Funil de Conversão &amp; Intenção
              </h4>
            </div>
            <span className="text-[11px] font-semibold text-slate-400">
              Visitantes únicos por etapa
            </span>
          </div>

          <div className="space-y-3">
            {summary.funnel.map((step, idx) => {
              const barColors = [
                "from-[#0B0F19] to-[#1E293B]",
                "from-[#2563EB] to-[#4F46E5]",
                "from-[#10B981] to-[#059669]",
                "from-[#14B8A6] to-[#0D9488]",
                "from-[#A855F7] to-[#EC4899]",
              ];
              const widthPct =
                step.count > 0 ? Math.max(8, step.pct) : 2;
              return (
                <div key={step.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">
                      {idx + 1}. {step.label}
                    </span>
                    <span className="font-mono font-bold text-[#0B0F19] tabular-nums">
                      {step.count}{" "}
                      <span className="text-slate-400 font-normal">({step.pct}%)</span>
                    </span>
                  </div>
                  <div className="h-3.5 w-full rounded-lg bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-lg bg-gradient-to-r ${
                        barColors[idx % barColors.length]
                      } transition-all duration-500`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-white border border-slate-200/90 p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-purple-600" />
              <h4 className="text-sm font-extrabold text-[#0B0F19]">
                Temperatura dos Leads (Score)
              </h4>
            </div>
            <span className="text-[11px] font-mono font-bold text-purple-600">
              {summary.vipLeads} VIP
            </span>
          </div>

          <LeadTierDonut tiers={summary.tierDistribution} />

          {/* Mini-cards: Alerta 1-Clique vs Home + Mobile vs Desktop */}
          <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-slate-100">
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-2.5">
              <div className="text-[10px] font-bold uppercase text-emerald-800 flex items-center gap-1">
                <BellRing className="w-3 h-3" /> Origem Alertas
              </div>
              <div className="mt-1 text-xs font-extrabold text-[#0B0F19] tabular-nums">
                1-Clique: {summary.alertSourceBreakdown.search_results} ({searchAlertPct}%)
              </div>
              <div className="text-[10px] text-slate-600 tabular-nums">
                Homepage: {summary.alertSourceBreakdown.homepage} ({homeAlertPct}%)
              </div>
            </div>

            <div className="rounded-xl bg-blue-50/70 border border-blue-200/80 p-2.5">
              <div className="text-[10px] font-bold uppercase text-blue-800 flex items-center gap-1">
                <Smartphone className="w-3 h-3" /> Dispositivos
              </div>
              <div className="mt-1 text-xs font-extrabold text-[#0B0F19] tabular-nums">
                Mobile: {mobilePct}% • Desktop: {desktopPct}%
              </div>
              <div className="text-[10px] text-slate-600 truncate">
                {summary.osBreakdown
                  .slice(0, 3)
                  .map((o) => `${o.label}: ${o.count}`)
                  .join(" • ") || "Sem dados"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. GRÁFICO DE EVOLUÇÃO DIÁRIA (ÚLTIMOS 14 DIAS) */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#2563EB]" />
            <h4 className="text-sm font-extrabold text-[#0B0F19]">
              Atividade Diária de Intenções &amp; Cotações (Últimos 14 Dias)
            </h4>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#2563EB]" /> Buscas (Site)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#06B6D4]" /> Cotações Atendente
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" /> Alertas WhatsApp
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#F59E0B]" /> Cliques WhatsApp
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#A855F7]" /> Oferta / Checkout
            </span>
          </div>
        </div>

        <div className="grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1 sm:gap-2 items-end h-36 pt-2">
          {daily.map((d) => {
            const quotesDay = d.assistedQuotes || 0;
            const totalDay =
              d.searches + quotesDay + d.alerts + d.whatsappClicks + d.checkoutStarts;
            const totalPct =
              totalDay > 0 ? Math.max(8, Math.round((totalDay / maxDailyTotal) * 100)) : 3;
            const segPct = (v: number) =>
              totalDay > 0 ? `${Math.round((v / totalDay) * 100)}%` : "0%";

            return (
              <div
                key={d.date}
                title={`${d.label}: ${d.searches} buscas no site, ${quotesDay} cotações atendente, ${d.alerts} alertas, ${d.whatsappClicks} cliques WhatsApp, ${d.checkoutStarts} checkouts (${d.pageviews} views)`}
                className="flex flex-col items-center justify-end h-full gap-1 group"
              >
                <span className="text-[10px] font-mono font-bold text-slate-500 opacity-0 group-hover:opacity-100 transition tabular-nums">
                  {totalDay}
                </span>
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    className="w-full max-w-[26px] rounded-t-md overflow-hidden flex flex-col-reverse bg-slate-100 transition-all duration-300"
                    style={{ height: `${totalPct}%` }}
                  >
                    {d.searches > 0 && (
                      <div
                        className="w-full bg-[#2563EB]"
                        style={{ height: segPct(d.searches) }}
                      />
                    )}
                    {quotesDay > 0 && (
                      <div
                        className="w-full bg-[#06B6D4]"
                        style={{ height: segPct(quotesDay) }}
                      />
                    )}
                    {d.alerts > 0 && (
                      <div
                        className="w-full bg-[#10B981]"
                        style={{ height: segPct(d.alerts) }}
                      />
                    )}
                    {d.whatsappClicks > 0 && (
                      <div
                        className="w-full bg-[#F59E0B]"
                        style={{ height: segPct(d.whatsappClicks) }}
                      />
                    )}
                    {d.checkoutStarts > 0 && (
                      <div
                        className="w-full bg-[#A855F7]"
                        style={{ height: segPct(d.checkoutStarts) }}
                      />
                    )}
                  </div>
                </div>
                <span className="text-[9px] sm:text-[10px] font-mono text-slate-500 tabular-nums">
                  {d.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. GRÁFICOS DE BARRAS HORIZONTAIS: GEOIP CIDADES, UTMs E ROTAS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white border border-slate-200/90 p-5 space-y-3.5 shadow-xs">
          <div className="text-xs font-extrabold text-[#0B0F19] flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-[#2563EB]" />
            <span>Top Cidades (GeoIP Vercel)</span>
          </div>
          <HorizontalRankingBars
            items={summary.topCities}
            emptyLabel="Sem acessos geolocalizados ainda."
            barColorClass="bg-gradient-to-r from-[#2563EB] to-[#60A5FA]"
          />
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/90 p-5 space-y-3.5 shadow-xs">
          <div className="text-xs font-extrabold text-[#0B0F19] flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-[#10B981]" />
            <span>Origens de Aquisição (UTM)</span>
          </div>
          <HorizontalRankingBars
            items={summary.topSources}
            emptyLabel="Sem origens registradas ainda."
            barColorClass="bg-gradient-to-r from-[#10B981] to-[#34D399]"
          />
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/90 p-5 space-y-3.5 shadow-xs">
          <div className="text-xs font-extrabold text-[#0B0F19] flex items-center gap-1.5">
            <Plane className="w-4 h-4 text-[#4F46E5]" />
            <span>Rotas Mais Buscadas &amp; Cotadas</span>
          </div>
          <HorizontalRankingBars
            items={summary.topRoutes}
            emptyLabel="Nenhuma rota buscada ainda."
            barColorClass="bg-gradient-to-r from-[#4F46E5] to-[#A855F7]"
            formatLabel={(r) => r.replace("-", " → ")}
          />
        </div>
      </div>
    </div>
  );
}
