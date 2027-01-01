import {
  buildSupabaseServerHeaders,
  SUPABASE_URL,
  type PricingRuleConfig,
} from "@/lib/db";
import type {
  FlightOfferResult,
  FlightSearchParams,
} from "@/lib/flightEngine";
import {
  evaluateFixedAwardOpportunities,
  type FixedAwardOpportunity,
} from "@/lib/fixedAwardTable";
import {
  fetchRoutePriceHistoryFromEconomilha,
  type EconomilhaPriceHistory,
  type EconomilhaProgram,
} from "@/lib/economilhaService";
import {
  fetchSerpGoogleFlightsCalendarPrices,
  type SerpCalendarPricePoint,
} from "@/lib/googleFlightsSerpService";
import {
  searchFlightsUnifiedGateway,
  type UnifiedGatewaySummary,
} from "@/lib/flightGateway";
import { searchFlightsWithApiViagensOptimization } from "@/lib/apiViagensService";

export interface FlexibleCandidatePair {
  outboundDate: string;
  returnDate?: string;
  stayDays: number;
}

export interface RankedFlexibleDatePair {
  outboundDate: string;
  returnDate?: string;
  stayDays: number;
  cashReferencePriceBrl: number;
  pricePerPersonBrl: number;
  isLowPriceBadge: boolean;
  isCheapestInMonth: boolean;
  savingsVsMonthAverageBrl: number;
  savingsVsMonthHighestBrl: number;
  priceSource: "GOOGLE_FLIGHTS_CALENDAR" | "REAL_INVENTORY_HISTORY" | "LIVE_SAMPLE";
}

export interface FlexibleMonthWindowValidation {
  valid: boolean;
  errorMessage?: string;
  candidatePairs: FlexibleCandidatePair[];
  outboundRangeStart: string;
  outboundRangeEnd: string;
  distinctStayDays: number[];
}

function addDaysUtcIso(isoDate: string, deltaDays: number): string {
  const y = Number(isoDate.slice(0, 4));
  const m = Number(isoDate.slice(5, 7));
  const d = Number(isoDate.slice(8, 10));
  const baseMs = Date.UTC(y, m - 1, d, 12, 0, 0);
  if (Number.isNaN(baseMs)) return isoDate;
  return new Date(baseMs + deltaDays * 86400000).toISOString().slice(0, 10);
}

function getMonthBounds(yearMonth: string): {
  firstDateIso: string;
  lastDateIso: string;
  daysInMonth: number;
} | null {
  const match = String(yearMonth || "")
    .trim()
    .match(/^(\d{4})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (year < 2024 || year > 2035 || month < 1 || month > 12) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    firstDateIso: `${match[1]}-${match[2]}-01`,
    lastDateIso: `${match[1]}-${match[2]}-${String(daysInMonth).padStart(2, "0")}`,
    daysInMonth,
  };
}

function formatMonthPtBr(yearMonth: string): string {
  const names = [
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
  const m = String(yearMonth || "").match(/^(\d{4})-(\d{2})$/);
  if (!m) return yearMonth;
  const idx = Number(m[2]) - 1;
  return `${names[idx] || m[2]}/${m[1]}`;
}

/**
 * Calcula todos os pares válidos `(dataIda, dataVolta)` respeitando:
 * - `outboundDate` dentro de `outboundMonth` (e >= `todayIso`)
 * - `returnDate = outboundDate + stayDays` dentro de `returnMonth` (quando `ROUND_TRIP`)
 * - Variação opcional `flexToleranceDays` (ex.: 0 = dias exatos, 1 = ±1 dia, 2 = ±2 dias).
 */
export function buildFlexibleMonthCandidatePairs(params: {
  outboundMonth: string; // YYYY-MM
  returnMonth?: string; // YYYY-MM
  tripType: "ROUND_TRIP" | "ONE_WAY";
  stayDays: number;
  flexToleranceDays?: number;
  todayIso?: string;
}): FlexibleMonthWindowValidation {
  const outBounds = getMonthBounds(params.outboundMonth);
  if (!outBounds) {
    return {
      valid: false,
      errorMessage: "Selecione um mês de ida válido (formato AAAA-MM).",
      candidatePairs: [],
      outboundRangeStart: "",
      outboundRangeEnd: "",
      distinctStayDays: [],
    };
  }

  const todayIso =
    params.todayIso && /^\d{4}-\d{2}-\d{2}$/.test(params.todayIso)
      ? params.todayIso
      : new Date().toISOString().slice(0, 10);

  if (outBounds.lastDateIso < todayIso) {
    return {
      valid: false,
      errorMessage: `O mês de ida selecionado (${formatMonthPtBr(
        params.outboundMonth
      )}) já passou. Escolha o mês atual ou um mês futuro.`,
      candidatePairs: [],
      outboundRangeStart: "",
      outboundRangeEnd: "",
      distinctStayDays: [],
    };
  }

  if (params.tripType === "ONE_WAY") {
    const pairs: FlexibleCandidatePair[] = [];
    for (let day = 1; day <= outBounds.daysInMonth; day++) {
      const iso = `${params.outboundMonth}-${String(day).padStart(2, "0")}`;
      if (iso < todayIso) continue;
      pairs.push({ outboundDate: iso, stayDays: 0 });
    }
    return {
      valid: pairs.length > 0,
      errorMessage:
        pairs.length === 0
          ? "Não há datas futuras disponíveis no mês de ida informado."
          : undefined,
      candidatePairs: pairs,
      outboundRangeStart: pairs[0]?.outboundDate || outBounds.firstDateIso,
      outboundRangeEnd:
        pairs[pairs.length - 1]?.outboundDate || outBounds.lastDateIso,
      distinctStayDays: [0],
    };
  }

  const effectiveReturnMonth = (params.returnMonth || params.outboundMonth).trim();
  const retBounds = getMonthBounds(effectiveReturnMonth);
  if (!retBounds) {
    return {
      valid: false,
      errorMessage: "Selecione um mês de volta válido (formato AAAA-MM).",
      candidatePairs: [],
      outboundRangeStart: "",
      outboundRangeEnd: "",
      distinctStayDays: [],
    };
  }

  if (effectiveReturnMonth < params.outboundMonth) {
    return {
      valid: false,
      errorMessage: `O mês de volta (${formatMonthPtBr(
        effectiveReturnMonth
      )}) não pode ser anterior ao mês de ida (${formatMonthPtBr(
        params.outboundMonth
      )}).`,
      candidatePairs: [],
      outboundRangeStart: "",
      outboundRangeEnd: "",
      distinctStayDays: [],
    };
  }

  const targetStay = Math.max(1, Math.min(180, Math.round(Number(params.stayDays) || 7)));
  const flex = Math.max(0, Math.min(3, Math.round(Number(params.flexToleranceDays) || 0)));

  const stayCandidates: number[] = [targetStay];
  for (let offset = 1; offset <= flex; offset++) {
    if (targetStay - offset >= 1) stayCandidates.push(targetStay - offset);
    stayCandidates.push(targetStay + offset);
  }

  const candidatePairs: FlexibleCandidatePair[] = [];
  for (let day = 1; day <= outBounds.daysInMonth; day++) {
    const outIso = `${params.outboundMonth}-${String(day).padStart(2, "0")}`;
    if (outIso < todayIso) continue;

    for (const st of stayCandidates) {
      const retIso = addDaysUtcIso(outIso, st);
      if (retIso.startsWith(effectiveReturnMonth)) {
        candidatePairs.push({
          outboundDate: outIso,
          returnDate: retIso,
          stayDays: st,
        });
      }
    }
  }

  if (candidatePairs.length === 0) {
    const earliestOut =
      outBounds.firstDateIso >= todayIso ? outBounds.firstDateIso : todayIso;
    const minPossibleRet = addDaysUtcIso(earliestOut, Math.max(1, targetStay - flex));
    const maxPossibleRet = addDaysUtcIso(outBounds.lastDateIso, targetStay + flex);
    return {
      valid: false,
      errorMessage: `Com ida em ${formatMonthPtBr(
        params.outboundMonth
      )} e ${targetStay} dia(s) no destino, a volta cai entre ${formatMonthPtBr(
        minPossibleRet.slice(0, 7)
      )} e ${formatMonthPtBr(
        maxPossibleRet.slice(0, 7)
      )} (nenhuma data cai em ${formatMonthPtBr(
        effectiveReturnMonth
      )}). Ajuste o Mês de Volta ou a quantidade de dias no destino.`,
      candidatePairs: [],
      outboundRangeStart: "",
      outboundRangeEnd: "",
      distinctStayDays: [],
    };
  }

  const uniqueOutDates = Array.from(
    new Set(candidatePairs.map((p) => p.outboundDate))
  ).sort();
  const distinctStayDays = Array.from(
    new Set(candidatePairs.map((p) => p.stayDays))
  );

  return {
    valid: true,
    candidatePairs,
    outboundRangeStart: uniqueOutDates[0],
    outboundRangeEnd: uniqueOutDates[uniqueOutDates.length - 1],
    distinctStayDays,
  };
}

/**
 * Cruza os pares válidos do mês com os preços reais observados no calendário/histórico
 * e identifica a data campeã (`bestPair`) + ranking ordenado do mais barato ao mais caro.
 */
export function rankFlexibleDatePairsFromPriceGrid(params: {
  candidatePairs: FlexibleCandidatePair[];
  calendarPoints: SerpCalendarPricePoint[];
  targetStayDays: number;
  paidSeatsCount: number;
  priceSource: RankedFlexibleDatePair["priceSource"];
}): {
  bestPair: RankedFlexibleDatePair | null;
  rankedPairs: RankedFlexibleDatePair[];
  monthAverageBrl: number;
  monthHighestBrl: number;
} {
  const paidSeats = Math.max(1, Math.round(Number(params.paidSeatsCount) || 1));

  // Indexa pontos por chave exata `outbound|return` e também por `outbound` (para ONE_WAY ou fallback)
  const exactPairMap = new Map<string, SerpCalendarPricePoint>();
  const outboundOnlyMap = new Map<string, SerpCalendarPricePoint>();

  for (const pt of params.calendarPoints) {
    if (!pt || pt.priceBrl <= 0) continue;
    if (pt.returnDate) {
      const k = `${pt.outboundDate}|${pt.returnDate}`;
      const prev = exactPairMap.get(k);
      if (!prev || pt.priceBrl < prev.priceBrl) {
        exactPairMap.set(k, pt);
      }
    }
    const prevOut = outboundOnlyMap.get(pt.outboundDate);
    if (!prevOut || pt.priceBrl < prevOut.priceBrl) {
      outboundOnlyMap.set(pt.outboundDate, pt);
    }
  }

  const matchedRows: Array<{
    pair: FlexibleCandidatePair;
    priceBrl: number;
    isLowPrice: boolean;
  }> = [];

  for (const pair of params.candidatePairs) {
    const exactHit = pair.returnDate
      ? exactPairMap.get(`${pair.outboundDate}|${pair.returnDate}`)
      : undefined;
    const hit =
      exactHit ||
      (!pair.returnDate ? outboundOnlyMap.get(pair.outboundDate) : undefined);
    if (!hit || hit.priceBrl <= 0) continue;

    matchedRows.push({
      pair,
      priceBrl: Math.round(hit.priceBrl),
      isLowPrice: hit.isLowPrice,
    });
  }

  // Caso o calendário tenha devolvido preços indexados apenas por `outbound_date` mesmo em ROUND_TRIP
  if (matchedRows.length === 0) {
    for (const pair of params.candidatePairs) {
      const outHit = outboundOnlyMap.get(pair.outboundDate);
      if (!outHit || outHit.priceBrl <= 0) continue;
      matchedRows.push({
        pair,
        priceBrl: Math.round(outHit.priceBrl),
        isLowPrice: outHit.isLowPrice,
      });
    }
  }

  if (matchedRows.length === 0) {
    return {
      bestPair: null,
      rankedPairs: [],
      monthAverageBrl: 0,
      monthHighestBrl: 0,
    };
  }

  matchedRows.sort((a, b) => {
    if (a.priceBrl !== b.priceBrl) return a.priceBrl - b.priceBrl;
    const diffA = Math.abs(a.pair.stayDays - params.targetStayDays);
    const diffB = Math.abs(b.pair.stayDays - params.targetStayDays);
    if (diffA !== diffB) return diffA - diffB;
    return a.pair.outboundDate.localeCompare(b.pair.outboundDate);
  });

  const minPrice = matchedRows[0].priceBrl;
  const monthHighestBrl = Math.max(...matchedRows.map((r) => r.priceBrl));
  const monthAverageBrl = Math.round(
    matchedRows.reduce((acc, r) => acc + r.priceBrl, 0) / matchedRows.length
  );

  const rankedPairs: RankedFlexibleDatePair[] = matchedRows.map((row) => ({
    outboundDate: row.pair.outboundDate,
    ...(row.pair.returnDate ? { returnDate: row.pair.returnDate } : {}),
    stayDays: row.pair.stayDays,
    cashReferencePriceBrl: row.priceBrl,
    pricePerPersonBrl: Math.round(row.priceBrl / paidSeats),
    isLowPriceBadge: row.isLowPrice || row.priceBrl <= minPrice * 1.05,
    isCheapestInMonth: row.priceBrl === minPrice,
    savingsVsMonthAverageBrl: Math.max(0, monthAverageBrl - row.priceBrl),
    savingsVsMonthHighestBrl: Math.max(0, monthHighestBrl - row.priceBrl),
    priceSource: params.priceSource,
  }));

  return {
    bestPair: rankedPairs[0] || null,
    rankedPairs,
    monthAverageBrl,
    monthHighestBrl,
  };
}

async function fetchRealInventoryFallbackPoints(params: {
  origin: string;
  destination: string;
  tripType: "ROUND_TRIP" | "ONE_WAY";
  candidatePairs: FlexibleCandidatePair[];
  cabinClass: FlightSearchParams["cabinClass"];
  paidSeatsCount: number;
  pricingConfig: PricingRuleConfig;
}): Promise<SerpCalendarPricePoint[]> {
  try {
    const [outHist, retHist, invOutRes, invRetRes] = await Promise.all([
      fetchRoutePriceHistoryFromEconomilha({
        origin: params.origin,
        destination: params.destination,
        cabinClass: params.cabinClass,
        pricingConfig: params.pricingConfig,
        allowLiveApi: false,
      }),
      params.tripType === "ROUND_TRIP"
        ? fetchRoutePriceHistoryFromEconomilha({
            origin: params.destination,
            destination: params.origin,
            cabinClass: params.cabinClass,
            pricingConfig: params.pricingConfig,
            allowLiveApi: false,
          })
        : Promise.resolve(null),
      fetch(
        `${SUPABASE_URL}/rest/v1/flight_leg_inventory?origin=eq.${encodeURIComponent(
          params.origin
        )}&destination=eq.${encodeURIComponent(
          params.destination
        )}&select=flight_date,lowest_cash_brl,lowest_sing_brl&limit=120`,
        { headers: buildSupabaseServerHeaders(), cache: "no-store" }
      ).catch(() => null),
      params.tripType === "ROUND_TRIP"
        ? fetch(
            `${SUPABASE_URL}/rest/v1/flight_leg_inventory?origin=eq.${encodeURIComponent(
              params.destination
            )}&destination=eq.${encodeURIComponent(
              params.origin
            )}&select=flight_date,lowest_cash_brl,lowest_sing_brl&limit=120`,
            { headers: buildSupabaseServerHeaders(), cache: "no-store" }
          ).catch(() => null)
        : Promise.resolve(null),
    ]);

    const outByDate = new Map<string, number>();
    const retByDate = new Map<string, number>();

    for (const d of outHist?.cheapestByDate || []) {
      if (d.departureDate && d.estimatedBrl > 0) {
        outByDate.set(d.departureDate, Math.round(d.estimatedBrl * params.paidSeatsCount));
      }
    }
    for (const d of retHist?.cheapestByDate || []) {
      if (d.departureDate && d.estimatedBrl > 0) {
        retByDate.set(d.departureDate, Math.round(d.estimatedBrl * params.paidSeatsCount));
      }
    }

    if (invOutRes && invOutRes.ok) {
      const rows = await invOutRes.json().catch(() => []);
      for (const r of Array.isArray(rows) ? rows : []) {
        const dt = String(r?.flight_date || "").slice(0, 10);
        const val = Number(r?.lowest_sing_brl || r?.lowest_cash_brl || 0);
        if (dt && val > 0) {
          const prev = outByDate.get(dt);
          if (!prev || val < prev) outByDate.set(dt, Math.round(val));
        }
      }
    }
    if (invRetRes && invRetRes.ok) {
      const rows = await invRetRes.json().catch(() => []);
      for (const r of Array.isArray(rows) ? rows : []) {
        const dt = String(r?.flight_date || "").slice(0, 10);
        const val = Number(r?.lowest_sing_brl || r?.lowest_cash_brl || 0);
        if (dt && val > 0) {
          const prev = retByDate.get(dt);
          if (!prev || val < prev) retByDate.set(dt, Math.round(val));
        }
      }
    }

    const points: SerpCalendarPricePoint[] = [];
    for (const pair of params.candidatePairs) {
      const outVal = outByDate.get(pair.outboundDate) || 0;
      if (params.tripType === "ONE_WAY") {
        if (outVal > 0) {
          points.push({
            outboundDate: pair.outboundDate,
            priceBrl: outVal,
            isLowPrice: false,
          });
        }
      } else if (pair.returnDate) {
        const retVal = retByDate.get(pair.returnDate) || 0;
        if (outVal > 0 && retVal > 0) {
          points.push({
            outboundDate: pair.outboundDate,
            returnDate: pair.returnDate,
            priceBrl: outVal + retVal,
            isLowPrice: false,
          });
        } else if (outVal > 0) {
          points.push({
            outboundDate: pair.outboundDate,
            returnDate: pair.returnDate,
            priceBrl: outVal * 2,
            isLowPrice: false,
          });
        }
      }
    }
    return points;
  } catch {
    return [];
  }
}

/**
 * Seleciona até 3 datas estratégicas de meio de semana (Terça/Quarta/Quinta) distribuídas
 * pelo início, meio e fim da janela válida caso a API de calendário mensal não esteja disponível.
 */
function pickStrategicAnchorPairs(
  pairs: FlexibleCandidatePair[],
  maxAnchors = 3
): FlexibleCandidatePair[] {
  if (pairs.length <= maxAnchors) return pairs;
  const midweek = pairs.filter((p) => {
    const dow = new Date(`${p.outboundDate}T12:00:00Z`).getUTCDay();
    return dow === 2 || dow === 3 || dow === 4; // Ter, Qua, Qui
  });
  const pool = midweek.length >= maxAnchors ? midweek : pairs;
  const picked: FlexibleCandidatePair[] = [];
  for (let i = 0; i < maxAnchors; i++) {
    const idx = Math.min(
      pool.length - 1,
      Math.floor((i * (pool.length - 1)) / Math.max(1, maxAnchors - 1))
    );
    const item = pool[idx];
    if (
      item &&
      !picked.some(
        (p) =>
          p.outboundDate === item.outboundDate &&
          p.returnDate === item.returnDate
      )
    ) {
      picked.push(item);
    }
  }
  return picked;
}

/**
 * Fluxo Completo de Cotação Flexível por Mês para Atendente:
 * 1) Avalia os valores no mês (Mês de Ida + Mês de Volta + Dias no Destino) em dinheiro
 *    para identificar o MELHOR trecho (data de ida e volta mais barata do mês);
 * 2) Executa a busca completa de voos e milhas (`searchFlightsUnifiedGateway` + Tabelas Fixas)
 *    na melhor data identificada, exatamente da mesma forma que as demais buscas ao vivo!
 */
export async function executeFlexibleMonthQuoteSearch(params: {
  origin: string;
  destination: string;
  outboundMonth: string; // YYYY-MM
  returnMonth?: string; // YYYY-MM
  tripType: "ROUND_TRIP" | "ONE_WAY";
  stayDays: number;
  flexToleranceDays?: number;
  adults: number;
  childrenAges: number[];
  cabinClass: "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS";
  pricingConfig: PricingRuleConfig;
  allowLiveCreditSpend?: boolean;
  milesOnlyMode?: boolean;
  selectedMilesPrograms?: EconomilhaProgram[];
}): Promise<{
  ok: boolean;
  error?: string;
  bestPair?: RankedFlexibleDatePair;
  rankedPairs?: RankedFlexibleDatePair[];
  monthAverageBrl?: number;
  monthHighestBrl?: number;
  evaluatedDaysCount?: number;
  offers?: FlightOfferResult[];
  returnOffers?: FlightOfferResult[];
  gatewaySummary?: UnifiedGatewaySummary;
  priceHistory?: EconomilhaPriceHistory;
  fixedAwardOpportunities?: FixedAwardOpportunity[];
}> {
  const cleanOrigin = params.origin.trim().toUpperCase();
  const cleanDestination = params.destination.trim().toUpperCase();
  const targetStayDays = Math.max(1, Math.round(Number(params.stayDays) || 7));

  const windowCheck = buildFlexibleMonthCandidatePairs({
    outboundMonth: params.outboundMonth,
    returnMonth: params.returnMonth,
    tripType: params.tripType,
    stayDays: targetStayDays,
    flexToleranceDays: params.flexToleranceDays,
  });

  if (!windowCheck.valid) {
    return {
      ok: false,
      error:
        windowCheck.errorMessage ||
        "Não há datas válidas para a combinação de meses e dias informada.",
    };
  }

  const paidSeatsCount =
    Math.max(1, Number(params.adults) || 1) +
    (params.childrenAges || []).filter((a) => a >= 2).length;

  // Etapa 1A: Varredura rápida do mês em dinheiro via SerpApi `google_flights_calendar` (0 créditos EconoMilha!)
  let priceSource: RankedFlexibleDatePair["priceSource"] =
    "GOOGLE_FLIGHTS_CALENDAR";
  const allSerpPoints: SerpCalendarPricePoint[] = [];

  if (params.allowLiveCreditSpend) {
    const stayQueries =
      params.tripType === "ROUND_TRIP"
        ? windowCheck.distinctStayDays.slice(0, 3)
        : [0];

    const calendarBatches = await Promise.all(
      stayQueries.map((st) =>
        fetchSerpGoogleFlightsCalendarPrices({
          origin: cleanOrigin,
          destination: cleanDestination,
          dateRangeStart: windowCheck.outboundRangeStart,
          dateRangeEnd: windowCheck.outboundRangeEnd,
          tripType: params.tripType,
          roundTripDays: st || targetStayDays,
          adults: params.adults,
          childrenAges: params.childrenAges,
          cabinClass: params.cabinClass,
          allowLiveApi: true,
        })
      )
    );
    for (const batch of calendarBatches) {
      allSerpPoints.push(...batch);
    }
  }

  // Etapa 1B: Fallback 100% real (Inventário Supabase + Histórico EconoMilha) caso o calendário SerpApi venha vazio
  if (allSerpPoints.length === 0) {
    const invPoints = await fetchRealInventoryFallbackPoints({
      origin: cleanOrigin,
      destination: cleanDestination,
      tripType: params.tripType,
      candidatePairs: windowCheck.candidatePairs,
      cabinClass: params.cabinClass,
      paidSeatsCount,
      pricingConfig: params.pricingConfig,
    });
    if (invPoints.length > 0) {
      priceSource = "REAL_INVENTORY_HISTORY";
      allSerpPoints.push(...invPoints);
    }
  }

  // Etapa 1C: Se ainda não houver amostra real no banco, faz sondagem ao vivo `CASH_FIRST` em até 3 datas de meio de semana
  if (allSerpPoints.length === 0 && params.allowLiveCreditSpend && !params.milesOnlyMode) {
    priceSource = "LIVE_SAMPLE";
    const anchors = pickStrategicAnchorPairs(windowCheck.candidatePairs, 3);
    const anchorSamples = await Promise.all(
      anchors.map(async (pair) => {
        const res = await searchFlightsWithApiViagensOptimization({
          searchParams: {
            origin: cleanOrigin,
            destination: cleanDestination,
            departureDate: pair.outboundDate,
            returnDate: pair.returnDate,
            tripType: params.tripType,
            adults: params.adults,
            childrenAges: params.childrenAges,
            cabinClass: params.cabinClass,
          },
          pricingConfig: params.pricingConfig,
          strategy: "CASH_FIRST",
          allowLiveCreditSpend: true,
        });
        const minOut =
          res.offers.length > 0
            ? Math.min(
                ...res.offers.map(
                  (o) => o.pricingBreakdown.airlineDirectCashPriceTotal
                )
              )
            : 0;
        const minRet =
          params.tripType === "ROUND_TRIP" && res.returnOffers.length > 0
            ? Math.min(
                ...res.returnOffers.map(
                  (r) => r.pricingBreakdown.airlineDirectCashPriceTotal
                )
              )
            : 0;
        const totalCash =
          params.tripType === "ROUND_TRIP"
            ? minRet > 0
              ? minOut + minRet
              : minOut * 2
            : minOut;
        return totalCash > 0
          ? ({
              outboundDate: pair.outboundDate,
              returnDate: pair.returnDate,
              priceBrl: Math.round(totalCash),
              isLowPrice: false,
            } as SerpCalendarPricePoint)
          : null;
      })
    );
    for (const pt of anchorSamples) {
      if (pt) allSerpPoints.push(pt);
    }
  }

  let ranking = rankFlexibleDatePairsFromPriceGrid({
    candidatePairs: windowCheck.candidatePairs,
    calendarPoints: allSerpPoints,
    targetStayDays,
    paidSeatsCount,
    priceSource,
  });

  // Se nenhuma fonte de calendário prévio respondeu (ex.: modo cache offline sem histórico ainda),
  // escolhe a primeira Terça/Quarta válida da janela para executar a cotação completa na Etapa 2
  if (!ranking.bestPair) {
    const fallbackPair = pickStrategicAnchorPairs(windowCheck.candidatePairs, 1)[0];
    if (!fallbackPair) {
      return {
        ok: false,
        error: "Não foi possível identificar datas disponíveis neste período.",
      };
    }
    ranking = {
      bestPair: {
        outboundDate: fallbackPair.outboundDate,
        ...(fallbackPair.returnDate ? { returnDate: fallbackPair.returnDate } : {}),
        stayDays: fallbackPair.stayDays,
        cashReferencePriceBrl: 0,
        pricePerPersonBrl: 0,
        isLowPriceBadge: true,
        isCheapestInMonth: true,
        savingsVsMonthAverageBrl: 0,
        savingsVsMonthHighestBrl: 0,
        priceSource: "LIVE_SAMPLE",
      },
      rankedPairs: [],
      monthAverageBrl: 0,
      monthHighestBrl: 0,
    };
  }

  const winningPair = ranking.bestPair!;

  // Etapa 2: Executa a busca COMPLETA (voos + milhas + parceiras + cias locais + tabelas fixas)
  // exatamente na melhor data de ida e volta identificada na Etapa 1!
  const winningSearchParams: FlightSearchParams = {
    origin: cleanOrigin,
    destination: cleanDestination,
    departureDate: winningPair.outboundDate,
    returnDate:
      params.tripType === "ROUND_TRIP" ? winningPair.returnDate : undefined,
    tripType: params.tripType,
    adults: params.adults,
    childrenAges: params.childrenAges,
    cabinClass: params.cabinClass,
  };

  const fullFlightResult = await searchFlightsUnifiedGateway({
    searchParams: winningSearchParams,
    pricingConfig: params.pricingConfig,
    providerMode: "HYBRID",
    strategy: "SMART_ECONOMY",
    allowLiveCreditSpend: Boolean(params.allowLiveCreditSpend),
    milesOnlyMode: Boolean(params.milesOnlyMode),
    selectedMilesPrograms: params.selectedMilesPrograms,
    includeTaxesAndBaggage: true,
  });

  const minOutCost =
    fullFlightResult.offers.length > 0
      ? Math.min(
          ...fullFlightResult.offers
            .map((o) => Number(o.pricingBreakdown?.totalMilesCostWithTaxes || 0))
            .filter((n) => n > 0)
        )
      : 0;
  const minRetCost =
    params.tripType === "ROUND_TRIP" && fullFlightResult.returnOffers.length > 0
      ? Math.min(
          ...fullFlightResult.returnOffers
            .map((o) => Number(o.pricingBreakdown?.totalMilesCostWithTaxes || 0))
            .filter((n) => n > 0)
        )
      : 0;
  const bestDynamicCostBrl =
    (Number.isFinite(minOutCost) ? minOutCost : 0) +
    (Number.isFinite(minRetCost) ? minRetCost : 0);

  const fixedAwardOpportunities = evaluateFixedAwardOpportunities({
    origin: cleanOrigin,
    destination: cleanDestination,
    cabinClass: params.cabinClass,
    tripType: params.tripType,
    paidSeatsCount,
    bestDynamicCostBrl,
    pricingConfig: params.pricingConfig,
  });

  return {
    ok: true,
    bestPair: winningPair,
    rankedPairs: ranking.rankedPairs,
    monthAverageBrl: ranking.monthAverageBrl,
    monthHighestBrl: ranking.monthHighestBrl,
    evaluatedDaysCount:
      ranking.rankedPairs.length > 0 ? ranking.rankedPairs.length : 1,
    offers: fullFlightResult.offers,
    returnOffers: fullFlightResult.returnOffers,
    gatewaySummary: fullFlightResult.gatewaySummary,
    priceHistory: fullFlightResult.priceHistory,
    fixedAwardOpportunities,
  };
}
