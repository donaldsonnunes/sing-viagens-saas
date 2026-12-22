"use client";

import React, { useMemo, useState } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Sparkles,
  TrendingDown,
  CheckCircle2,
  Radar,
  Loader2,
  Info,
} from "lucide-react";

export interface RealCalendarDayPrice {
  date: string; // YYYY-MM-DD
  priceBrl: number;
  miles: number;
  providerLabel: string;
  source: "LIVE" | "HISTORY_DB" | "ECONOMILHA_HISTORY" | "GOOGLE_CALENDAR";
}

interface AttendantMonthlyCalendarProps {
  selectedDate: string;
  origin: string;
  destination: string;
  paidSeatsCount?: number;
  realPricesByDate: Record<string, RealCalendarDayPrice>;
  loading?: boolean;
  scanningRange?: boolean;
  scanProgressText?: string;
  onSelectDate: (isoDate: string) => void;
  onScanNearbyDays?: () => void;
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
  selectedDate,
  origin,
  destination,
  paidSeatsCount = 1,
  realPricesByDate,
  loading = false,
  scanningRange = false,
  scanProgressText = "",
  onSelectDate,
  onScanNearbyDays,
}: AttendantMonthlyCalendarProps) {
  const [expanded, setExpanded] = useState(true);

  const todayIso = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, []);

  const calendarMeta = useMemo(() => {
    if (!selectedDate || selectedDate.length < 7) return null;
    const yearMonth = selectedDate.slice(0, 7);
    const [yStr, mStr] = yearMonth.split("-");
    const year = Number(yStr);
    const month = Number(mStr);
    if (!year || !month) return null;

    const daysInMonth = new Date(year, month, 0).getDate();
    const firstIso = `${yearMonth}-01`;
    const firstWeekday = new Date(`${firstIso}T12:00:00`).getDay();
    const monthLabel =
      month >= 1 && month <= 12
        ? `${MONTH_NAMES_PT[month - 1]} de ${year}`
        : yearMonth;

    const monthDates: string[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      monthDates.push(`${yearMonth}-${String(d).padStart(2, "0")}`);
    }

    const verifiedInMonth: RealCalendarDayPrice[] = monthDates
      .map((iso) => realPricesByDate[iso])
      .filter((entry): entry is RealCalendarDayPrice =>
        Boolean(entry && entry.priceBrl > 0)
      );

    const sortedByPrice = [...verifiedInMonth].sort(
      (a, b) => a.priceBrl - b.priceBrl
    );
    const cheapestDay = sortedByPrice[0] || null;
    const minPrice = cheapestDay ? cheapestDay.priceBrl : 0;
    const avgPrice =
      verifiedInMonth.length > 0
        ? Math.round(
            verifiedInMonth.reduce((sum, item) => sum + item.priceBrl, 0) /
              verifiedInMonth.length
          )
        : 0;

    const selectedEntry = realPricesByDate[selectedDate] || null;
    const potentialSavings =
      selectedEntry &&
      cheapestDay &&
      selectedEntry.priceBrl > cheapestDay.priceBrl
        ? Math.round(selectedEntry.priceBrl - cheapestDay.priceBrl)
        : 0;

    return {
      monthLabel,
      monthDates,
      firstWeekday: Number.isFinite(firstWeekday) ? firstWeekday : 0,
      verifiedCount: verifiedInMonth.length,
      cheapestDay,
      minPrice,
      avgPrice,
      selectedEntry,
      potentialSavings,
    };
  }, [selectedDate, realPricesByDate]);

  if (!calendarMeta) return null;

  const isBusy = loading || scanningRange;

  return (
    <div className="rounded-2xl border border-[#BD9472]/45 bg-white shadow-sm overflow-hidden">
      {/* Cabeçalho */}
      <div className="bg-gradient-to-r from-[#0E1B24] via-[#172C3B] to-[#1E3A4C] px-4 py-3 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#BD9472]/20 border border-[#BD9472]/40 flex items-center justify-center shrink-0">
            <Calendar className="w-4 h-4 text-[#BD9472]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs sm:text-sm font-extrabold tracking-tight text-white">
                Calendário Real ({calendarMeta.monthDates.length} dias) —{" "}
                {calendarMeta.monthLabel}
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-mono font-bold text-[#E8E2D9]">
                {origin.toUpperCase()} → {destination.toUpperCase()}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold text-amber-200">
                {paidSeatsCount > 1
                  ? `Total p/ ${paidSeatsCount} pax`
                  : "1 passageiro"}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-300">
                100% Preços Reais (Sem Estimativa)
              </span>
            </div>
            <p className="text-[11px] text-[#E8E2D9]/80">
              Apenas datas realmente cotadas exibem preço. Clique em qualquer dia para cotar ao vivo ou varra ±3 dias.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onScanNearbyDays && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onScanNearbyDays}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#BD9472] hover:bg-[#D4AF8E] text-[#0E1B24] text-[11px] font-extrabold transition shadow-sm disabled:opacity-60"
            >
              {scanningRange ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Radar className="w-3.5 h-3.5" />
              )}
              <span>
                {scanningRange
                  ? scanProgressText || "Cotando ±3 dias reais..."
                  : "Cotar ±3 dias ao vivo (7 dias reais)"}
              </span>
            </button>
          )}

          {calendarMeta.cheapestDay &&
            calendarMeta.cheapestDay.date !== selectedDate &&
            calendarMeta.potentialSavings > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onSelectDate(calendarMeta.cheapestDay!.date)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#062016] text-[11px] font-extrabold transition shadow-sm disabled:opacity-60"
              >
                <TrendingDown className="w-3.5 h-3.5" />
                <span>
                  Ir para {formatBrShortDate(calendarMeta.cheapestDay.date)} (
                  {formatBRLCompact(calendarMeta.cheapestDay.priceBrl)} • -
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

      {/* Barra de métricas reais */}
      <div className="px-4 py-2.5 bg-[#FAF8F5] border-b border-gray-200 flex flex-wrap items-center justify-between gap-3 text-[11px]">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span className="text-gray-600 font-semibold">
              {calendarMeta.verifiedCount} dia(s) com preço real no mês
            </span>
          </div>
          {calendarMeta.minPrice > 0 && calendarMeta.cheapestDay && (
            <div className="flex items-center gap-1.5">
              <span className="text-gray-500 font-semibold">Menor real encontrado:</span>
              <span className="font-mono font-extrabold text-emerald-700">
                {formatBRLCompact(calendarMeta.minPrice)}
              </span>
              <span className="text-gray-500">
                ({formatBrShortDate(calendarMeta.cheapestDay.date)})
              </span>
            </div>
          )}
          {calendarMeta.verifiedCount > 1 && calendarMeta.avgPrice > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="text-gray-500 font-semibold">Média dos dias cotados:</span>
              <span className="font-mono font-bold text-slate-800">
                {formatBRLCompact(calendarMeta.avgPrice)}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[10px] font-semibold text-gray-600">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
            Menor preço real
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#172C3B] border border-[#BD9472] inline-block" />
            Data selecionada
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded border border-dashed border-gray-400 inline-block" />
            Não cotado (clique p/ cotar)
          </span>
        </div>
      </div>

      {/* Grade 7 colunas (Dom..Sáb) */}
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
            {Array.from({ length: calendarMeta.firstWeekday }).map((_, idx) => (
              <div
                key={`empty-${idx}`}
                className="rounded-xl bg-gray-50/50 border border-dashed border-gray-200/60 min-h-[68px]"
              />
            ))}

            {calendarMeta.monthDates.map((isoDate) => {
              const dayNum = isoDate.slice(8, 10);
              const isPast = isoDate < todayIso;
              const isSelected = isoDate === selectedDate;
              const entry = realPricesByDate[isoDate];
              const hasRealPrice = Boolean(entry && entry.priceBrl > 0);
              const isCheapestReal =
                hasRealPrice &&
                calendarMeta.verifiedCount > 1 &&
                entry.priceBrl <= calendarMeta.minPrice;

              let cardClasses =
                "bg-gray-50/70 border-dashed border-gray-200 hover:border-[#BD9472] hover:bg-[#FAF8F5] text-slate-600";
              if (isPast && !hasRealPrice) {
                cardClasses =
                  "bg-gray-50/40 border-gray-100 text-gray-300 cursor-not-allowed";
              } else if (isSelected) {
                cardClasses =
                  "bg-[#172C3B] border-[#BD9472] ring-2 ring-[#BD9472]/50 text-white shadow-md";
              } else if (isCheapestReal) {
                cardClasses =
                  "bg-emerald-50 border-emerald-400 hover:bg-emerald-100/80 text-emerald-950 shadow-xs";
              } else if (hasRealPrice) {
                cardClasses =
                  "bg-white border-sky-200 hover:border-[#BD9472] hover:bg-sky-50/30 text-slate-900 shadow-2xs";
              }

              return (
                <button
                  key={isoDate}
                  type="button"
                  disabled={isBusy || (isPast && !hasRealPrice)}
                  onClick={() => onSelectDate(isoDate)}
                  title={
                    hasRealPrice
                      ? `${formatBrShortDate(isoDate)} • ${formatBRLCompact(entry.priceBrl)}${
                          entry.miles > 0
                            ? ` • ${entry.miles.toLocaleString("pt-BR")} milhas`
                            : ""
                        } • ${entry.providerLabel} (Preço Real)`
                      : isPast
                      ? "Data anterior a hoje"
                      : `Clique para cotar ${formatBrShortDate(isoDate)} ao vivo`
                  }
                  className={`relative rounded-xl border p-1.5 sm:p-2 text-left transition flex flex-col justify-between min-h-[68px] sm:min-h-[76px] disabled:opacity-60 ${cardClasses}`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`text-[11px] font-extrabold font-mono ${
                        isSelected
                          ? "text-[#BD9472]"
                          : isCheapestReal
                          ? "text-emerald-800"
                          : hasRealPrice
                          ? "text-slate-800"
                          : "text-gray-400"
                      }`}
                    >
                      {dayNum}
                    </span>

                    <div className="flex items-center gap-0.5">
                      {isCheapestReal && (
                        <Sparkles
                          className={`w-3 h-3 ${
                            isSelected ? "text-[#BD9472]" : "text-emerald-600"
                          }`}
                        />
                      )}
                      {hasRealPrice && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected
                              ? "bg-emerald-400"
                              : entry.source === "LIVE"
                              ? "bg-emerald-500"
                              : "bg-sky-500"
                          }`}
                          title={
                            entry.source === "LIVE"
                              ? "Cotado ao vivo nesta sessão"
                              : "Histórico real observado no banco/EconoMilha"
                          }
                        />
                      )}
                    </div>
                  </div>

                  {hasRealPrice ? (
                    <div className="mt-1">
                      <div
                        className={`text-[11px] sm:text-xs font-extrabold font-mono leading-tight ${
                          isSelected
                            ? "text-white"
                            : isCheapestReal
                            ? "text-emerald-700"
                            : "text-slate-900"
                        }`}
                      >
                        {formatBRLCompact(entry.priceBrl)}
                      </div>
                      {paidSeatsCount > 1 && (
                        <div
                          className={`text-[9px] font-mono font-bold leading-tight ${
                            isSelected ? "text-[#BD9472]" : "text-slate-600"
                          }`}
                        >
                          {formatBRLCompact(entry.priceBrl / paidSeatsCount)}/pax
                        </div>
                      )}
                      <div
                        className={`text-[9px] font-semibold truncate mt-0.5 ${
                          isSelected ? "text-[#E8E2D9]/80" : "text-gray-500"
                        }`}
                      >
                        {entry.miles > 0
                          ? formatMilesK(entry.miles)
                          : entry.providerLabel}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1">
                      <span className="text-[10px] font-semibold text-gray-400">
                        {isPast ? "—" : "Cotar"}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-start gap-1.5 text-[10px] text-gray-500 pt-1">
            <Info className="w-3.5 h-3.5 text-gray-400 shrink-0 mt-0.5" />
            <span>
              <strong>Zero estimativa fictícia:</strong> todos os valores exibidos acima vêm exclusivamente de buscas reais feitas ao vivo ou histórico real salvo da rota. O botão <strong>Cotar ±3 dias ao vivo</strong> consulta os 3 dias antes e 3 dias depois na EconoMilha e preenche o calendário com tarifas 100% reais.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
