"use client";

import React, { useMemo, useState } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Sparkles,
  TrendingDown,
  CheckCircle2,
  Info,
} from "lucide-react";
import type { PreSearchCalendarDay } from "@/lib/apiViagensService";
import type { MonthlyCalendarIntelligenceSummary } from "@/lib/monthlyCrawlerService";

interface AttendantMonthlyCalendarProps {
  days: PreSearchCalendarDay[];
  summary: MonthlyCalendarIntelligenceSummary | null;
  selectedDate: string;
  origin: string;
  destination: string;
  loading?: boolean;
  onSelectDate: (isoDate: string) => void;
}

const WEEKDAY_HEADERS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const MONTH_NAMES_PT = [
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

const PROVIDER_SHORT_LABEL: Record<string, string> = {
  LATAM: "LATAM",
  SMILES: "Smiles",
  AZUL: "Azul",
  AZUL_INTERLINE: "Azul Mundo",
  TAP: "TAP",
  IBERIA: "Iberia",
  AADVANTAGE: "AA",
  COPA: "Copa",
  GOL: "GOL",
};

function formatBRLCompact(val: number): string {
  return Math.round(val).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}

function formatMilesK(miles: number): string {
  if (!miles || miles <= 0) return "";
  if (miles >= 1000) {
    const k = miles / 1000;
    return `${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k mi`;
  }
  return `${miles} mi`;
}

function formatBrShortDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export function AttendantMonthlyCalendar({
  days,
  summary,
  selectedDate,
  origin,
  destination,
  loading = false,
  onSelectDate,
}: AttendantMonthlyCalendarProps) {
  const [expanded, setExpanded] = useState(true);

  const sortedDays = useMemo(() => {
    return [...days].sort((a, b) => a.date.localeCompare(b.date));
  }, [days]);

  const calendarMeta = useMemo(() => {
    if (sortedDays.length === 0) return null;
    const firstIso = sortedDays[0].date;
    const [yStr, mStr] = firstIso.split("-");
    const year = Number(yStr);
    const monthIdx = Number(mStr) - 1;
    const monthLabel =
      monthIdx >= 0 && monthIdx < 12
        ? `${MONTH_NAMES_PT[monthIdx]} de ${year}`
        : summary?.yearMonth || firstIso.slice(0, 7);

    const firstWeekday = new Date(`${firstIso}T12:00:00`).getDay();
    const validPrices = sortedDays
      .map((d) => d.estimatedLowestSingBRL)
      .filter((v) => Number.isFinite(v) && v > 0);
    const minPrice = validPrices.length > 0 ? Math.min(...validPrices) : 0;
    const avgPrice =
      validPrices.length > 0
        ? Math.round(validPrices.reduce((s, v) => s + v, 0) / validPrices.length)
        : 0;

    // Top 5 dias mais baratos para destaque visual
    const topCheapestDates = new Set(
      [...sortedDays]
        .filter((d) => d.estimatedLowestSingBRL > 0)
        .sort((a, b) => a.estimatedLowestSingBRL - b.estimatedLowestSingBRL)
        .slice(0, 5)
        .map((d) => d.date)
    );

    const cheapestDay =
      [...sortedDays]
        .filter((d) => d.estimatedLowestSingBRL > 0)
        .sort((a, b) => a.estimatedLowestSingBRL - b.estimatedLowestSingBRL)[0] || null;

    const selectedDayObj =
      sortedDays.find((d) => d.date === selectedDate) || null;

    const potentialSavings =
      selectedDayObj && cheapestDay && selectedDayObj.estimatedLowestSingBRL > cheapestDay.estimatedLowestSingBRL
        ? Math.round(selectedDayObj.estimatedLowestSingBRL - cheapestDay.estimatedLowestSingBRL)
        : 0;

    const verifiedCount = sortedDays.filter((d) => d.source === "CACHE_REAL").length;

    return {
      monthLabel,
      firstWeekday: Number.isFinite(firstWeekday) ? firstWeekday : 0,
      minPrice,
      avgPrice,
      topCheapestDates,
      cheapestDay,
      selectedDayObj,
      potentialSavings,
      verifiedCount,
    };
  }, [sortedDays, selectedDate, summary]);

  if (!calendarMeta || sortedDays.length === 0) return null;

  return (
    <div className="rounded-2xl border border-[#BD9472]/45 bg-white shadow-sm overflow-hidden">
      {/* Cabeçalho interativo */}
      <div className="bg-gradient-to-r from-[#0E1B24] via-[#172C3B] to-[#1E3A4C] px-4 py-3 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#BD9472]/20 border border-[#BD9472]/40 flex items-center justify-center shrink-0">
            <Calendar className="w-4 h-4 text-[#BD9472]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs sm:text-sm font-extrabold tracking-tight text-white">
                Calendário Mensal ({sortedDays.length} dias) — {calendarMeta.monthLabel}
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-mono font-bold text-[#E8E2D9]">
                {origin.toUpperCase()} → {destination.toUpperCase()}
              </span>
            </div>
            <p className="text-[11px] text-[#E8E2D9]/80">
              Clique em qualquer dia do mês para recotar imediatamente nessa data (mantendo a duração da viagem).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {calendarMeta.cheapestDay &&
            calendarMeta.cheapestDay.date !== selectedDate &&
            calendarMeta.potentialSavings > 0 && (
              <button
                type="button"
                disabled={loading}
                onClick={() => onSelectDate(calendarMeta.cheapestDay!.date)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#062016] text-[11px] font-extrabold transition shadow-sm disabled:opacity-60"
              >
                <TrendingDown className="w-3.5 h-3.5" />
                <span>
                  Ir para {formatBrShortDate(calendarMeta.cheapestDay.date)} (
                  {formatBRLCompact(calendarMeta.cheapestDay.estimatedLowestSingBRL)} • -
                  {formatBRLCompact(calendarMeta.potentialSavings)})
                </span>
              </button>
            )}

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white transition"
          >
            <span>{expanded ? "Recolher" : "Expandir"}</span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Resumo rápido de métricas do mês */}
      <div className="px-4 py-2.5 bg-[#FAF8F5] border-b border-gray-200 flex flex-wrap items-center justify-between gap-3 text-[11px]">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="text-gray-500 font-semibold">Menor do mês:</span>
            <span className="font-mono font-extrabold text-emerald-700">
              {formatBRLCompact(calendarMeta.minPrice)}
            </span>
            {calendarMeta.cheapestDay && (
              <span className="text-gray-500">
                ({formatBrShortDate(calendarMeta.cheapestDay.date)})
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-gray-500 font-semibold">Média do mês:</span>
            <span className="font-mono font-bold text-slate-800">
              {formatBRLCompact(calendarMeta.avgPrice)}
            </span>
          </div>
          {calendarMeta.selectedDayObj && (
            <div className="flex items-center gap-1.5">
              <span className="text-gray-500 font-semibold">Data atual:</span>
              <span className="font-mono font-extrabold text-[#172C3B]">
                {formatBrShortDate(selectedDate)} ({formatBRLCompact(calendarMeta.selectedDayObj.estimatedLowestSingBRL)})
              </span>
            </div>
          )}
        </div>

        {/* Legenda */}
        <div className="flex flex-wrap items-center gap-3 text-[10px] font-semibold text-gray-600">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
            Top mais baratos
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#172C3B] border border-[#BD9472] inline-block" />
            Data selecionada
          </span>
          <span className="inline-flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 text-sky-600" />
            {calendarMeta.verifiedCount} dia(s) verificado(s) ao vivo
          </span>
        </div>
      </div>

      {/* Grade 7 colunas (Dom..Sáb) com todos os dias do mês */}
      {expanded && (
        <div className="p-3 sm:p-4 space-y-2.5">
          <div className="grid grid-cols-7 gap-1.5 text-center">
            {WEEKDAY_HEADERS.map((wd) => (
              <div
                key={wd}
                className="text-[10px] font-extrabold uppercase tracking-wider text-gray-500 py-1"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {/* Espaços vazios antes do dia 1 */}
            {Array.from({ length: calendarMeta.firstWeekday }).map((_, idx) => (
              <div
                key={`empty-${idx}`}
                className="rounded-xl bg-gray-50/60 border border-dashed border-gray-200/70 min-h-[68px]"
              />
            ))}

            {sortedDays.map((day) => {
              const dayNum = day.date.slice(8, 10);
              const isSelected = day.date === selectedDate;
              const isAbsoluteCheapest =
                calendarMeta.minPrice > 0 &&
                day.estimatedLowestSingBRL <= calendarMeta.minPrice;
              const isTopCheap = calendarMeta.topCheapestDates.has(day.date);
              const isVerified = day.source === "CACHE_REAL";
              const providerLabel =
                PROVIDER_SHORT_LABEL[day.bestProviderHint] || day.bestProviderHint || "";

              let cardClasses =
                "bg-white border-gray-200 hover:border-[#BD9472] hover:bg-[#FAF8F5] text-slate-900";
              if (isSelected) {
                cardClasses =
                  "bg-[#172C3B] border-[#BD9472] ring-2 ring-[#BD9472]/50 text-white shadow-md";
              } else if (isAbsoluteCheapest) {
                cardClasses =
                  "bg-emerald-50 border-emerald-400 hover:bg-emerald-100/80 text-emerald-950 shadow-xs";
              } else if (isTopCheap) {
                cardClasses =
                  "bg-emerald-50/45 border-emerald-200 hover:border-emerald-400 text-slate-900";
              }

              return (
                <button
                  key={day.date}
                  type="button"
                  disabled={loading}
                  onClick={() => onSelectDate(day.date)}
                  title={`${formatBrShortDate(day.date)} (${day.dayOfWeekLabel}) • ${formatBRLCompact(
                    day.estimatedLowestSingBRL
                  )}${day.estimatedLowestMiles > 0 ? ` • ~${day.estimatedLowestMiles.toLocaleString("pt-BR")} milhas` : ""} • ${
                    isVerified ? "Tarifa verificada ao vivo" : "Estimativa sazonal da rota"
                  }`}
                  className={`relative rounded-xl border p-1.5 sm:p-2 text-left transition flex flex-col justify-between min-h-[68px] sm:min-h-[76px] disabled:opacity-60 ${cardClasses}`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`text-[11px] font-extrabold font-mono ${
                        isSelected
                          ? "text-[#BD9472]"
                          : isAbsoluteCheapest
                          ? "text-emerald-800"
                          : "text-gray-700"
                      }`}
                    >
                      {dayNum}
                    </span>

                    <div className="flex items-center gap-0.5">
                      {isAbsoluteCheapest && (
                        <Sparkles
                          className={`w-3 h-3 ${
                            isSelected ? "text-[#BD9472]" : "text-emerald-600"
                          }`}
                        />
                      )}
                      {isVerified && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? "bg-emerald-400" : "bg-sky-500"
                          }`}
                          title="Preço verificado ao vivo"
                        />
                      )}
                    </div>
                  </div>

                  <div className="mt-1">
                    <div
                      className={`text-[11px] sm:text-xs font-extrabold font-mono leading-tight ${
                        isSelected
                          ? "text-white"
                          : isAbsoluteCheapest
                          ? "text-emerald-700"
                          : isTopCheap
                          ? "text-emerald-800"
                          : "text-slate-900"
                      }`}
                    >
                      {formatBRLCompact(day.estimatedLowestSingBRL)}
                    </div>
                    <div
                      className={`text-[9px] font-semibold truncate mt-0.5 ${
                        isSelected ? "text-[#E8E2D9]/80" : "text-gray-500"
                      }`}
                    >
                      {day.estimatedLowestMiles > 0
                        ? formatMilesK(day.estimatedLowestMiles)
                        : providerLabel}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex items-start gap-1.5 text-[10px] text-gray-500 pt-1">
            <Info className="w-3.5 h-3.5 text-gray-400 shrink-0 mt-0.5" />
            <span>
              Valores por trecho (Ida) com base nas datas verificadas ao vivo da rota (ponto azul) + projeção sazonal para os demais dias do mês. Ao clicar em um dia, a busca confirma a tarifa exata ao vivo nas cias aéreas.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
