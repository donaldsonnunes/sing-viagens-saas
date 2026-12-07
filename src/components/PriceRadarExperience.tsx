"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AIRPORTS,
  findAirportByIata,
  isSameCityAirports,
  searchAirports,
} from "@/data/airports";
import {
  ArrowRight,
  ArrowRightLeft,
  Calendar,
  CheckCircle2,
  Compass,
  Plane,
  RefreshCw,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Minus,
  Scale,
  ShieldCheck,
} from "lucide-react";

interface RouteHistoryDateEntry {
  departureDate: string;
  departureTime: string;
  airlineCode: string;
  airlineName: string;
  flightCode: string;
  lowestMiles: number;
  estimatedBrl: number;
  availableSeats: number | null;
  stops: number;
  isCheapestOverall?: boolean;
}

interface RouteHistoryAirlineSummary {
  airlineCode: string;
  airlineName: string;
  lowestMiles: number;
  averageMiles: number;
  lowestBrl: number;
  averageBrl: number;
  samplesCount: number;
}

interface RadarHistoryResponse {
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
  source: string;
  accessStatus?: "LIVE_OK" | "PENDING_ACTIVATION_403" | "NO_KEY";
  updatedAt: string;
  monthlyPoints: Array<{ label: string; avgBrl: number; minBrl: number }>;
  cheapestByDate: RouteHistoryDateEntry[];
  byAirline: RouteHistoryAirlineSummary[];
  availableMonths: string[];
}

const POPULAR_ROUTES = [
  { origin: "GRU", destination: "LIS", label: "São Paulo → Lisboa" },
  { origin: "GRU", destination: "MIA", label: "São Paulo → Miami" },
  { origin: "FLN", destination: "CNF", label: "Florianópolis → Belo Horizonte" },
  { origin: "GRU", destination: "GIG", label: "São Paulo → Rio de Janeiro" },
  { origin: "GRU", destination: "MAD", label: "São Paulo → Madri" },
];

const PT_WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const PT_MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

function formatBRL(val: number) {
  return Number(val || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatDatePt(isoDate: string) {
  const [y, m, d] = isoDate.split("-");
  const dt = new Date(`${isoDate}T12:00:00`);
  const dow = isNaN(dt.getTime()) ? "" : PT_WEEKDAYS[dt.getDay()];
  return { short: `${d}/${m}/${y}`, dow };
}

function formatMonthLabel(ym: string) {
  const [y, m] = ym.split("-");
  const idx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${PT_MONTHS[idx]}/${y}`;
}

export function PriceRadarExperience({
  initialOrigin = "GRU",
  initialDestination = "LIS",
}: {
  initialOrigin?: string;
  initialDestination?: string;
}) {
  const [origin, setOrigin] = useState(initialOrigin.toUpperCase());
  const [destination, setDestination] = useState(initialDestination.toUpperCase());
  const [cabinClass, setCabinClass] = useState<"ECONOMY" | "BUSINESS">("ECONOMY");
  const [lookbackDays, setLookbackDays] = useState<7 | 14 | 30>(30);
  const [selectedMonth, setSelectedMonth] = useState<string>("");
  const [originQuery, setOriginQuery] = useState("");
  const [destQuery, setDestQuery] = useState("");
  const [showOriginDropdown, setShowOriginDropdown] = useState(false);
  const [showDestDropdown, setShowDestDropdown] = useState(false);

  const [history, setHistory] = useState<RadarHistoryResponse | null>(null);
  const [isLiveData, setIsLiveData] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [compareInputBrl, setCompareInputBrl] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const syncRole = () => {
      try {
        const raw = localStorage.getItem("sing_user");
        if (!raw) {
          setIsAdmin(false);
          return;
        }
        const parsed = JSON.parse(raw);
        setIsAdmin(
          parsed?.role === "ADMIN" ||
            parsed?.email?.toLowerCase() === "donaldson.nunes@gmail.com" ||
            parsed?.email?.toLowerCase() === "admin@singviagens.com.br"
        );
      } catch {
        setIsAdmin(false);
      }
    };
    syncRole();
    window.addEventListener("sing-auth-change", syncRole);
    return () => window.removeEventListener("sing-auth-change", syncRole);
  }, []);

  const fetchRadar = async (opts?: {
    orig?: string;
    dest?: string;
    cabin?: "ECONOMY" | "BUSINESS";
    days?: 7 | 14 | 30;
    month?: string;
    forceRefresh?: boolean;
  }) => {
    const o = (opts?.orig ?? origin).trim().toUpperCase();
    const d = (opts?.dest ?? destination).trim().toUpperCase();
    const c = opts?.cabin ?? cabinClass;
    const l = opts?.days ?? lookbackDays;
    const m = opts?.month !== undefined ? opts.month : selectedMonth;

    if (!o || !d || isSameCityAirports(o, d)) {
      setErrorMsg(
        "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes."
      );
      return;
    }

    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams({
        origin: o,
        destination: d,
        cabinClass: c,
        lookbackDays: String(l),
      });
      if (m) qs.set("month", m);
      if (opts?.forceRefresh) qs.set("refresh", "true");

      const res = await fetch(`/api/flights/history?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data?.history) {
        setErrorMsg(data?.error || "Não foi possível carregar o histórico desta rota.");
        return;
      }
      setHistory(data.history);
      setIsLiveData(Boolean(data.isLiveData));
    } catch {
      setErrorMsg("Erro de conexão ao consultar o histórico de preços.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRadar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const originAirport = useMemo(() => findAirportByIata(origin), [origin]);
  const destAirport = useMemo(() => findAirportByIata(destination), [destination]);

  const filteredOrigins = useMemo(
    () =>
      searchAirports(originQuery, {
        excludeSameCityAsIata: destination || undefined,
        limit: 40,
      }),
    [originQuery, destination]
  );

  const filteredDests = useMemo(
    () =>
      searchAirports(destQuery, {
        excludeSameCityAsIata: origin || undefined,
        limit: 40,
      }),
    [destQuery, origin]
  );

  const customOriginCandidate = useMemo(() => {
    const code = originQuery.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code) || findAirportByIata(code)) return "";
    if (destination && isSameCityAirports(code, destination)) return "";
    return code;
  }, [originQuery, destination]);

  const customDestCandidate = useMemo(() => {
    const code = destQuery.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code) || findAirportByIata(code)) return "";
    if (origin && isSameCityAirports(code, origin)) return "";
    return code;
  }, [destQuery, origin]);

  const top5CheapestDates = useMemo(() => {
    if (!history?.cheapestByDate) return [];
    return [...history.cheapestByDate]
      .sort((a, b) => a.estimatedBrl - b.estimatedBrl)
      .slice(0, 5);
  }, [history]);

  const compareEvaluation = useMemo(() => {
    if (!history) return null;
    const raw = Number(compareInputBrl.replace(/[^\d.,]/g, "").replace(",", "."));
    if (!Number.isFinite(raw) || raw <= 0) return null;
    const diffPct = Math.round(((raw - history.averageBrl) / Math.max(1, history.averageBrl)) * 100);
    if (raw <= history.lowestBrl * 1.05) {
      return {
        tone: "emerald" as const,
        title: "Oferta Excelente — Vale emitir agora!",
        detail: `${Math.abs(diffPct)}% abaixo da média histórica da rota (${formatBRL(history.averageBrl)}).`,
      };
    }
    if (raw <= history.averageBrl * 0.96) {
      return {
        tone: "emerald" as const,
        title: "Bom preço — Abaixo da média da rota",
        detail: `${Math.abs(diffPct)}% abaixo da média observada (${formatBRL(history.averageBrl)}).`,
      };
    }
    if (raw <= history.averageBrl * 1.08) {
      return {
        tone: "amber" as const,
        title: "Preço dentro da média",
        detail: `Próximo da média histórica (${formatBRL(history.averageBrl)}). Veja as datas mais baratas abaixo para economizar mais.`,
      };
    }
    return {
      tone: "red" as const,
      title: `Acima da média (+${diffPct}%)`,
      detail: `A média observada neste trecho é ${formatBRL(history.averageBrl)} e o menor valor já visto foi ${formatBRL(history.lowestBrl)}.`,
    };
  }, [compareInputBrl, history]);

  const maxMonthlyAvg = useMemo(() => {
    if (!history?.monthlyPoints?.length) return 1;
    return Math.max(...history.monthlyPoints.map((p) => p.avgBrl), 1);
  }, [history]);

  return (
    <div className="space-y-8">
      {/* Aviso exclusivo para Admin sobre status da chave de Histórico */}
      {isAdmin && history && history.accessStatus && history.accessStatus !== "LIVE_OK" && (
        <div className="rounded-2xl bg-[#172C3B] text-[#E8E2D9] border border-[#BD9472]/50 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="font-mono font-bold text-[#BD9472] uppercase">
              [Admin] Modo Preview do Histórico — Aguardando Ativação da Chave
            </div>
            <p className="text-[#E8E2D9]/85">
              {history.accessStatus === "PENDING_ACTIVATION_403"
                ? "A API de Histórico retornou HTTP 403 (produto ainda não liberado na chave atual). Assim que ativar o produto na chave existente ou adicionar ECONOMILHA_HISTORY_API_KEY no .env.local e em produção, esta página passa automaticamente a exibir dados reais ao vivo."
                : "Adicione ECONOMILHA_HISTORY_API_KEY (ou ECONOMILHA_API_KEY) nas variáveis de ambiente para ativar o histórico ao vivo."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => fetchRadar({ forceRefresh: true })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#BD9472] text-[#0E1B24] font-extrabold hover:bg-[#D4AF8E] transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Revalidar Chave</span>
          </button>
        </div>
      )}

      {/* Buscador do Radar */}
      <div className="rounded-[26px] bg-white border border-zinc-200/80 shadow-lg p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#172C3B] text-[#BD9472] flex items-center justify-center">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-extrabold text-[#09090B]">
                Consultar Menores Preços por Rota e Data
              </h2>
              <p className="text-xs text-zinc-500">
                Consultas gratuitas e ilimitadas • Valores de referência por trecho e por passageiro
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex rounded-xl bg-zinc-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setCabinClass("ECONOMY");
                  fetchRadar({ cabin: "ECONOMY" });
                }}
                className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                  cabinClass === "ECONOMY"
                    ? "bg-white text-[#09090B] shadow-xs"
                    : "text-zinc-500 hover:text-[#09090B]"
                }`}
              >
                Econômica
              </button>
              <button
                type="button"
                onClick={() => {
                  setCabinClass("BUSINESS");
                  fetchRadar({ cabin: "BUSINESS" });
                }}
                className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                  cabinClass === "BUSINESS"
                    ? "bg-white text-[#09090B] shadow-xs"
                    : "text-zinc-500 hover:text-[#09090B]"
                }`}
              >
                Executiva
              </button>
            </div>

            <select
              value={lookbackDays}
              onChange={(e) => {
                const days = Number(e.target.value) as 7 | 14 | 30;
                setLookbackDays(days);
                fetchRadar({ days });
              }}
              aria-label="Janela do histórico"
              className="bg-zinc-100 border border-zinc-200/70 rounded-xl px-3 py-2 text-xs font-semibold text-[#09090B]"
            >
              <option value={7}>Histórico: 7 dias</option>
              <option value={14}>Histórico: 14 dias</option>
              <option value={30}>Histórico: 30 dias</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto] gap-3 items-center">
          {/* Origem */}
          <div className="relative">
            <div
              onClick={() => {
                setShowOriginDropdown(!showOriginDropdown);
                setShowDestDropdown(false);
              }}
              className="cursor-pointer rounded-2xl bg-[#F5F5F7] border border-zinc-200/80 hover:border-[#BD9472] px-4 py-3 transition"
            >
              <div className="text-[11px] font-medium text-zinc-400">Origem</div>
              <div className="flex items-center justify-between mt-1">
                <span className="font-display text-sm sm:text-base font-bold text-[#09090B] truncate">
                  {originAirport ? originAirport.city : origin}
                </span>
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-[#172C3B] text-[#E8E2D9]">
                  {origin}
                </span>
              </div>
            </div>
            {showOriginDropdown && (
              <div className="absolute left-0 right-0 top-full mt-2 z-30 bg-white border border-zinc-200 rounded-2xl shadow-2xl p-3 max-h-72 overflow-y-auto">
                <input
                  type="text"
                  value={originQuery}
                  onChange={(e) => setOriginQuery(e.target.value)}
                  placeholder="Digite cidade, estado, país ou IATA..."
                  autoFocus
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 border border-zinc-200 text-xs mb-2"
                />
                {filteredOrigins.map((a) => (
                  <button
                    key={a.iata}
                    type="button"
                    onClick={() => {
                      setOrigin(a.iata);
                      if (destination && isSameCityAirports(a.iata, destination)) {
                        setDestination("");
                      }
                      setShowOriginDropdown(false);
                      setOriginQuery("");
                      setSelectedMonth("");
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-zinc-100 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#09090B] truncate">
                        {a.city} — {a.stateOrCountry}
                      </div>
                      <div className="text-[10px] text-zinc-500 truncate">{a.name}</div>
                    </div>
                    <span className="font-mono font-bold text-[#172C3B] shrink-0">{a.iata}</span>
                  </button>
                ))}
                {customOriginCandidate && (
                  <button
                    type="button"
                    onClick={() => {
                      setOrigin(customOriginCandidate);
                      setShowOriginDropdown(false);
                      setOriginQuery("");
                      setSelectedMonth("");
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#BD9472]/50 hover:bg-[#BD9472]/15 flex items-center justify-between text-xs mt-1"
                  >
                    <span className="font-semibold text-[#172C3B]">
                      Usar IATA personalizado &quot;{customOriginCandidate}&quot;
                    </span>
                    <span className="font-mono font-bold text-[#172C3B]">
                      {customOriginCandidate}
                    </span>
                  </button>
                )}
                {filteredOrigins.length === 0 && !customOriginCandidate && (
                  <div className="px-3 py-2.5 text-[11px] text-zinc-500 text-center">
                    Nenhum aeroporto disponível (mesma cidade do destino é bloqueada).
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              const prevOrig = origin;
              setOrigin(destination);
              setDestination(prevOrig);
              setSelectedMonth("");
              fetchRadar({ orig: destination, dest: prevOrig, month: "" });
            }}
            title="Inverter rota"
            className="p-2.5 rounded-xl bg-zinc-100 hover:bg-[#BD9472]/15 border border-zinc-200 text-zinc-700 justify-self-center transition"
          >
            <ArrowRightLeft className="w-4 h-4" />
          </button>

          {/* Destino */}
          <div className="relative">
            <div
              onClick={() => {
                setShowDestDropdown(!showDestDropdown);
                setShowOriginDropdown(false);
              }}
              className="cursor-pointer rounded-2xl bg-[#F5F5F7] border border-zinc-200/80 hover:border-[#BD9472] px-4 py-3 transition"
            >
              <div className="text-[11px] font-medium text-zinc-400">Destino</div>
              <div className="flex items-center justify-between mt-1">
                <span className="font-display text-sm sm:text-base font-bold text-[#09090B] truncate">
                  {destAirport ? destAirport.city : destination}
                </span>
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-[#172C3B] text-[#E8E2D9]">
                  {destination}
                </span>
              </div>
            </div>
            {showDestDropdown && (
              <div className="absolute left-0 right-0 top-full mt-2 z-30 bg-white border border-zinc-200 rounded-2xl shadow-2xl p-3 max-h-72 overflow-y-auto">
                <input
                  type="text"
                  value={destQuery}
                  onChange={(e) => setDestQuery(e.target.value)}
                  placeholder="Digite cidade, estado, país ou IATA..."
                  autoFocus
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 border border-zinc-200 text-xs mb-2"
                />
                {filteredDests.map((a) => (
                  <button
                    key={a.iata}
                    type="button"
                    onClick={() => {
                      setDestination(a.iata);
                      if (origin && isSameCityAirports(origin, a.iata)) {
                        setOrigin("");
                      }
                      setShowDestDropdown(false);
                      setDestQuery("");
                      setSelectedMonth("");
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-zinc-100 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#09090B] truncate">
                        {a.city} — {a.stateOrCountry}
                      </div>
                      <div className="text-[10px] text-zinc-500 truncate">{a.name}</div>
                    </div>
                    <span className="font-mono font-bold text-[#172C3B] shrink-0">{a.iata}</span>
                  </button>
                ))}
                {customDestCandidate && (
                  <button
                    type="button"
                    onClick={() => {
                      setDestination(customDestCandidate);
                      setShowDestDropdown(false);
                      setDestQuery("");
                      setSelectedMonth("");
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#BD9472]/50 hover:bg-[#BD9472]/15 flex items-center justify-between text-xs mt-1"
                  >
                    <span className="font-semibold text-[#172C3B]">
                      Usar IATA personalizado &quot;{customDestCandidate}&quot;
                    </span>
                    <span className="font-mono font-bold text-[#172C3B]">
                      {customDestCandidate}
                    </span>
                  </button>
                )}
                {filteredDests.length === 0 && !customDestCandidate && (
                  <div className="px-3 py-2.5 text-[11px] text-zinc-500 text-center">
                    Nenhum aeroporto disponível (mesma cidade da origem é bloqueada).
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => fetchRadar({ month: "" })}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-[#172C3B] hover:bg-[#0E1B24] text-[#E8E2D9] font-extrabold text-sm shadow-md transition disabled:opacity-60"
          >
            <Search className="w-4 h-4 text-[#BD9472]" />
            <span>{loading ? "Analisando..." : "Analisar Rota"}</span>
          </button>
        </div>

        {/* Rotas populares rápidas */}
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <span className="text-zinc-400 font-medium">Rotas mais consultadas:</span>
          {POPULAR_ROUTES.map((r) => (
            <button
              key={`${r.origin}-${r.destination}`}
              type="button"
              onClick={() => {
                setOrigin(r.origin);
                setDestination(r.destination);
                setSelectedMonth("");
                fetchRadar({ orig: r.origin, dest: r.destination, month: "" });
              }}
              className={`px-3 py-1 rounded-full border transition font-semibold ${
                origin === r.origin && destination === r.destination
                  ? "bg-[#172C3B] text-[#E8E2D9] border-[#172C3B]"
                  : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-[#BD9472]"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 text-xs font-semibold">
            {errorMsg}
          </div>
        )}
      </div>

      {/* RESULTADOS DO RADAR */}
      {history && (
        <div className="space-y-8 animate-fade-up">
          {/* 1. Preço de Referência + Veredito "Vale a pena emitir agora?" */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 rounded-2xl bg-[#09090B] text-white border border-[#BD9472]/40 p-6 sm:p-7 space-y-5 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-widest text-[#BD9472] font-bold">
                    Preço de Referência Sing • {history.route} •{" "}
                    {cabinClass === "BUSINESS" ? "Executiva" : "Econômica"}
                  </div>
                  <h3 className="font-display text-xl sm:text-2xl font-extrabold text-white mt-1">
                    {history.recommendationBadge}
                  </h3>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-mono text-xs font-bold ${
                    history.trend === "down"
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                      : history.trend === "up"
                      ? "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                      : "bg-white/10 text-zinc-200 border border-white/20"
                  }`}
                >
                  {history.trend === "down" ? (
                    <TrendingDown className="w-3.5 h-3.5" />
                  ) : history.trend === "up" ? (
                    <TrendingUp className="w-3.5 h-3.5" />
                  ) : (
                    <Minus className="w-3.5 h-3.5" />
                  )}
                  <span>{history.trendLabel}</span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-xl bg-white/5 border border-white/10 p-4">
                  <div className="text-[11px] text-zinc-400">
                    Menor preço observado (por trecho/pax)
                  </div>
                  <div className="font-mono text-2xl sm:text-3xl font-extrabold text-emerald-400 mt-1">
                    {formatBRL(history.lowestBrl)}
                  </div>
                  {isAdmin && history.lowestMiles > 0 && (
                    <div className="text-[11px] font-mono text-zinc-400 mt-1">
                      Ref. {history.lowestMiles.toLocaleString("pt-BR")} milhas
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-white/5 border border-white/10 p-4">
                  <div className="text-[11px] text-zinc-400">
                    Média histórica da rota (por trecho/pax)
                  </div>
                  <div className="font-mono text-2xl sm:text-3xl font-extrabold text-[#BD9472] mt-1">
                    {formatBRL(history.averageBrl)}
                  </div>
                  {isAdmin && history.averageMiles > 0 && (
                    <div className="text-[11px] font-mono text-zinc-400 mt-1">
                      Média {history.averageMiles.toLocaleString("pt-BR")} milhas
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-white/5 border border-white/10 p-4">
                  <div className="text-[11px] text-zinc-400">
                    Base analisada ({history.lookbackDays} dias)
                  </div>
                  <div className="font-mono text-2xl sm:text-3xl font-extrabold text-white mt-1">
                    {history.cheapestByDate.length} datas
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1">
                    {isLiveData
                      ? `${history.totalSamples} cotações reais observadas`
                      : "Referência inteligente Sing"}
                  </div>
                </div>
              </div>
            </div>

            {/* Calculadora: "Esse preço está abaixo do normal?" */}
            <div className="lg:col-span-4 rounded-2xl bg-white border border-zinc-200/80 p-6 shadow-sm flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#BD9472]">
                  <Scale className="w-4 h-4" />
                  <span>Vale a pena emitir agora?</span>
                </div>
                <h4 className="font-display text-base font-extrabold text-[#09090B]">
                  Compare qualquer valor que você encontrou
                </h4>
                <p className="text-xs text-zinc-500">
                  Digite o preço por trecho (por passageiro) que você viu em outra companhia para saber na hora se está barato.
                </p>
              </div>

              <div className="space-y-3">
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-zinc-400">
                    R$
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={compareInputBrl}
                    onChange={(e) => setCompareInputBrl(e.target.value)}
                    placeholder={`Ex.: ${history.averageBrl}`}
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-zinc-50 border border-zinc-200 font-mono text-sm font-bold text-[#09090B] focus:outline-none focus:border-[#BD9472]"
                  />
                </div>

                {compareEvaluation ? (
                  <div
                    className={`rounded-xl p-3.5 border text-xs space-y-1 ${
                      compareEvaluation.tone === "emerald"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                        : compareEvaluation.tone === "amber"
                        ? "bg-amber-50 border-amber-200 text-amber-900"
                        : "bg-red-50 border-red-200 text-red-900"
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{compareEvaluation.title}</span>
                    </div>
                    <p className="opacity-90">{compareEvaluation.detail}</p>
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#FAF8F5] border border-[#BD9472]/30 p-3 text-[11px] text-zinc-600">
                    Dica: para {history.route}, qualquer valor abaixo de{" "}
                    <strong className="font-mono text-[#172C3B]">
                      {formatBRL(Math.round(history.averageBrl * 0.94))}
                    </strong>{" "}
                    já está abaixo da média histórica.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 2. Top 5 Datas Mais Baratas + Filtro por Mês */}
          <div className="rounded-2xl bg-white border border-zinc-200/80 p-6 sm:p-7 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#BD9472]">
                  <Calendar className="w-4 h-4" />
                  <span>Datas Mais Baratas para Voar</span>
                </div>
                <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#09090B] mt-0.5">
                  Melhores dias observados em {history.route}
                </h3>
              </div>

              {history.availableMonths && history.availableMonths.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMonth("");
                      fetchRadar({ month: "" });
                    }}
                    className={`px-3 py-1.5 rounded-xl font-semibold border transition ${
                      selectedMonth === ""
                        ? "bg-[#172C3B] text-white border-[#172C3B]"
                        : "bg-zinc-50 text-zinc-600 border-zinc-200 hover:border-[#BD9472]"
                    }`}
                  >
                    Todos os meses
                  </button>
                  {history.availableMonths.slice(0, 6).map((ym) => (
                    <button
                      key={ym}
                      type="button"
                      onClick={() => {
                        setSelectedMonth(ym);
                        fetchRadar({ month: ym });
                      }}
                      className={`px-3 py-1.5 rounded-xl font-semibold border transition ${
                        selectedMonth === ym
                          ? "bg-[#172C3B] text-white border-[#172C3B]"
                          : "bg-zinc-50 text-zinc-600 border-zinc-200 hover:border-[#BD9472]"
                      }`}
                    >
                      {formatMonthLabel(ym)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Destaque Top 5 */}
            {top5CheapestDates.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {top5CheapestDates.map((item, idx) => {
                  const dt = formatDatePt(item.departureDate);
                  return (
                    <Link
                      key={item.departureDate}
                      href={`/pesquisa?origin=${history.origin}&destination=${history.destination}&departureDate=${item.departureDate}`}
                      className={`group rounded-2xl p-4 border transition flex flex-col justify-between gap-3 ${
                        idx === 0
                          ? "bg-[#172C3B] text-white border-[#BD9472] shadow-lg"
                          : "bg-[#FAF8F5] text-[#09090B] border-zinc-200 hover:border-[#BD9472] hover:bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            idx === 0
                              ? "bg-[#BD9472] text-[#09090B]"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }`}
                        >
                          {idx === 0 ? "★ MENOR VALOR" : `#${idx + 1} MAIS BARATO`}
                        </span>
                        <span
                          className={`text-[11px] font-mono ${
                            idx === 0 ? "text-[#E8E2D9]/80" : "text-zinc-500"
                          }`}
                        >
                          {dt.dow}
                        </span>
                      </div>
                      <div>
                        <div className="font-mono text-sm font-bold">{dt.short}</div>
                        <div
                          className={`font-mono text-xl font-extrabold mt-0.5 ${
                            idx === 0 ? "text-[#BD9472]" : "text-[#172C3B]"
                          }`}
                        >
                          {formatBRL(item.estimatedBrl)}
                        </div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            idx === 0 ? "text-[#E8E2D9]/80" : "text-zinc-500"
                          }`}
                        >
                          {item.airlineCode} • {item.stops === 0 ? "Direto" : `${item.stops} parada(s)`}
                        </div>
                      </div>
                      <div
                        className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                          idx === 0
                            ? "text-[#BD9472] group-hover:translate-x-0.5"
                            : "text-[#172C3B] group-hover:text-[#BD9472]"
                        } transition`}
                      >
                        <span>Pesquisar este dia</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}

            {/* Tabela completa de datas observadas */}
            {history.cheapestByDate.length > 0 && (
              <div className="overflow-x-auto pt-2">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 text-zinc-400 uppercase font-mono text-[10px]">
                      <th className="py-2.5 pr-4">Data de Partida</th>
                      <th className="py-2.5 pr-4">Companhia</th>
                      <th className="py-2.5 pr-4">Horário / Paradas</th>
                      <th className="py-2.5 pr-4">Menor Valor (por trecho/pax)</th>
                      <th className="py-2.5 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {history.cheapestByDate.slice(0, 18).map((row) => {
                      const dt = formatDatePt(row.departureDate);
                      return (
                        <tr
                          key={row.departureDate}
                          className="hover:bg-zinc-50/80 transition"
                        >
                          <td className="py-3 pr-4 font-mono font-bold text-[#09090B]">
                            {dt.dow}, {dt.short}
                          </td>
                          <td className="py-3 pr-4">
                            <span className="font-semibold text-[#172C3B]">
                              {row.airlineName}
                            </span>
                            {row.flightCode && !row.flightCode.endsWith("—") && (
                              <span className="ml-1.5 font-mono text-[11px] text-zinc-400">
                                {row.flightCode}
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-zinc-600">
                            <span className="font-mono">{row.departureTime}</span> •{" "}
                            {row.stops === 0 ? "Voo Direto" : `${row.stops} conexão`}
                            {typeof row.availableSeats === "number" &&
                              row.availableSeats > 0 &&
                              row.availableSeats <= 5 && (
                                <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-mono text-[10px]">
                                  {row.availableSeats} assento(s)
                                </span>
                              )}
                          </td>
                          <td className="py-3 pr-4">
                            <span className="font-mono font-extrabold text-sm text-[#09090B]">
                              {formatBRL(row.estimatedBrl)}
                            </span>
                            {row.isCheapestOverall && (
                              <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[10px] font-bold">
                                Mais barato
                              </span>
                            )}
                          </td>
                          <td className="py-3 text-right">
                            <Link
                              href={`/pesquisa?origin=${history.origin}&destination=${history.destination}&departureDate=${row.departureDate}`}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#172C3B] hover:bg-[#BD9472] hover:text-[#0E1B24] text-white font-bold text-[11px] transition"
                            >
                              <span>Buscar na Sing</span>
                              <ArrowRight className="w-3 h-3" />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 3. Comparativo por Companhia + Evolução por Mês */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-2xl bg-white border border-zinc-200/80 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Plane className="w-4 h-4 text-[#BD9472]" />
                <h3 className="font-display text-base font-extrabold text-[#09090B]">
                  Menor Preço por Companhia Aérea na Rota
                </h3>
              </div>

              <div className="space-y-2.5">
                {history.byAirline.map((air, idx) => (
                  <div
                    key={air.airlineCode}
                    className={`rounded-xl p-4 border flex items-center justify-between gap-3 ${
                      idx === 0
                        ? "bg-[#FAF8F5] border-[#BD9472]"
                        : "bg-white border-zinc-200/80"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-sm font-extrabold text-[#09090B]">
                          {air.airlineName}
                        </span>
                        {idx === 0 && (
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#172C3B] text-[#BD9472]">
                            Melhor média
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-0.5">
                        Média: <strong className="font-mono">{formatBRL(air.averageBrl)}</strong>
                        {isAdmin && air.lowestMiles > 0 && (
                          <span className="ml-2 font-mono">
                            ({air.lowestMiles.toLocaleString("pt-BR")} mi)
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-zinc-400">A partir de</div>
                      <div className="font-mono text-lg font-extrabold text-[#172C3B]">
                        {formatBRL(air.lowestBrl)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 rounded-2xl bg-white border border-zinc-200/80 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#BD9472]" />
                <h3 className="font-display text-base font-extrabold text-[#09090B]">
                  Evolução por Mês (Menor vs. Média)
                </h3>
              </div>

              <div className="space-y-3 pt-1">
                {history.monthlyPoints.map((pt) => {
                  const avgWidth = Math.max(
                    18,
                    Math.round((pt.avgBrl / maxMonthlyAvg) * 100)
                  );
                  const minWidth = Math.max(
                    12,
                    Math.round((pt.minBrl / maxMonthlyAvg) * 100)
                  );
                  return (
                    <div key={pt.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-bold text-[#172C3B]">
                          {pt.label}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-600">
                          Menor <strong className="text-emerald-700">{formatBRL(pt.minBrl)}</strong> • Média {formatBRL(pt.avgBrl)}
                        </span>
                      </div>
                      <div className="h-3 rounded-full bg-zinc-100 overflow-hidden relative">
                        <div
                          className="h-full rounded-full bg-[#BD9472]/45 absolute left-0 top-0"
                          style={{ width: `${avgWidth}%` }}
                        />
                        <div
                          className="h-full rounded-full bg-[#172C3B] absolute left-0 top-0"
                          style={{ width: `${minWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-zinc-100 flex items-center justify-between text-[11px] text-zinc-500">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#BD9472]" />
                  Valores de referência por trecho e por passageiro.
                </span>
                <Link
                  href={`/pesquisa?origin=${history.origin}&destination=${history.destination}`}
                  className="font-bold text-[#172C3B] hover:text-[#BD9472] inline-flex items-center gap-1"
                >
                  <span>Ir para busca ao vivo</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
