import {
  findAirportByIata,
  isSameCityAirports,
  type Airport,
} from "@/data/airports";
import { findGlobalAirportByIata } from "@/lib/worldAirportsSearch";
import { classifyAwardRouteZone } from "@/lib/fixedAwardTable";
import type { PricingRuleConfig } from "@/lib/db";
import type {
  FlightOfferResult,
  FlightSearchParams,
} from "@/lib/flightEngine";
import { searchFlightsUnifiedGateway } from "@/lib/flightGateway";

export const DEFAULT_SELF_TRANSFER_MIN_LAYOVER_MINUTES = 180; // 3h00 mínimo obrigatório
export const DEFAULT_SELF_TRANSFER_MAX_LAYOVER_MINUTES = 840; // 14h00 máximo razoável

export interface SelfTransferHubCandidate {
  iata: string;
  city: string;
  country: string;
  reason: string;
}

export interface SelfTransferCombination {
  id: string;
  direction: "OUTBOUND" | "RETURN";
  hubIata: string;
  hubCity: string;
  leg1DateIso: string;
  leg2DateIso: string;
  leg1ArrivalDateIso: string;
  layoverMinutes: number;
  layoverFormatted: string;
  totalJourneyMinutes: number;
  totalJourneyFormatted: string;
  leg1: FlightOfferResult;
  leg2: FlightOfferResult;
  totalMilesRequired: number;
  totalMilesCostWithTaxesBrl: number;
  totalAirlineDirectCashBrl: number;
  totalSingPriceBrl: number;
  singPricePerPersonAvgBrl: number;
  baselineSingleTicketSingBrl: number;
  savingsVsBaselineBrl: number;
  isCheaperThanBaseline: boolean;
  combinedAirlineLabel: string;
  combinedFlightCodeLabel: string;
  departureTimeLabel: string;
  finalArrivalTimeLabel: string;
}

function resolveAirportInfo(iata: string): Airport {
  const clean = String(iata || "").trim().toUpperCase();
  const found = findAirportByIata(clean) || findGlobalAirportByIata(clean);
  if (found) return found;
  return {
    iata: clean,
    city: clean,
    name: `Aeroporto ${clean}`,
    stateOrCountry: "IATA",
    country: "Outros",
    isInternational: true,
  };
}

const BRAZIL_NE_NORTH_IATAS = new Set([
  "REC",
  "SSA",
  "FOR",
  "NAT",
  "MCZ",
  "JPA",
  "AJU",
  "SLZ",
  "THE",
  "BEL",
  "MAO",
  "BPS",
  "IOS",
  "JDO",
  "PNZ",
  "IMP",
  "MCP",
  "BVB",
  "PVH",
  "RBR",
  "PMW",
  "STM",
  "MAB",
  "FEN",
  "Jeri",
  "JJD",
]);

const BRAZIL_NE_NORTH_STATE_TOKENS = [
  "bahia",
  "pernambuco",
  "ceara",
  "ceará",
  "rio grande do norte",
  "paraiba",
  "paraíba",
  "alagoas",
  "sergipe",
  "maranhao",
  "maranhão",
  "piaui",
  "piauí",
  "para",
  "pará",
  "amazonas",
  "amapa",
  "amapá",
  "roraima",
  "rondonia",
  "rondônia",
  "acre",
  "tocantins",
];

function isNorthOrNortheastBrazilAirport(ap: Airport): boolean {
  if (BRAZIL_NE_NORTH_IATAS.has(ap.iata.toUpperCase())) return true;
  const st = String(ap.stateOrCountry || "").toLowerCase().trim();
  if (
    [
      "ba",
      "pe",
      "ce",
      "rn",
      "pb",
      "al",
      "se",
      "ma",
      "pi",
      "pa",
      "am",
      "ap",
      "rr",
      "ro",
      "ac",
      "to",
    ].includes(st)
  ) {
    return true;
  }
  return BRAZIL_NE_NORTH_STATE_TOKENS.some((tok) => st.includes(tok));
}

/**
 * Seleciona os melhores aeroportos-hub (código exato de aeroporto, nunca código metropolitano como SAO/RIO
 * para evitar troca terrestre entre GRU e CGH!) para testar Conexão por Conta.
 */
export function selectSmartSelfTransferHubs(params: {
  originIata: string;
  destinationIata: string;
  maxHubs?: number;
  customHubIata?: string;
}): SelfTransferHubCandidate[] {
  const orig = String(params.originIata || "").trim().toUpperCase();
  const dest = String(params.destinationIata || "").trim().toUpperCase();
  const maxHubs = Math.max(1, Math.min(3, params.maxHubs ?? 2));

  if (params.customHubIata) {
    const customClean = params.customHubIata.trim().toUpperCase();
    if (
      /^[A-Z]{3}$/.test(customClean) &&
      !isSameCityAirports(customClean, orig) &&
      !isSameCityAirports(customClean, dest)
    ) {
      const info = resolveAirportInfo(customClean);
      return [
        {
          iata: customClean,
          city: info.city,
          country: info.country,
          reason: `Hub selecionado manualmente (${info.city})`,
        },
      ];
    }
  }

  const origAirport = resolveAirportInfo(orig);
  const destAirport = resolveAirportInfo(dest);
  const zone = classifyAwardRouteZone(orig, dest);

  const candidatesPool: Array<{ iata: string; reason: string }> = [];

  if (zone === "BR_DOMESTIC") {
    const touchesNorthOrNortheast =
      isNorthOrNortheastBrazilAirport(origAirport) ||
      isNorthOrNortheastBrazilAirport(destAirport);
    if (touchesNorthOrNortheast) {
      candidatesPool.push(
        { iata: "GRU", reason: "Maior hub nacional LATAM/GOL (Guarulhos)" },
        { iata: "BSB", reason: "Hub central Norte/Nordeste ↔ Sul/Sudeste (Brasília)" },
        { iata: "VCP", reason: "Principal hub Azul com tarifas competitivas (Campinas)" },
        { iata: "CNF", reason: "Hub estratégico Sudeste-Nordeste (Confins)" }
      );
    } else {
      candidatesPool.push(
        { iata: "GRU", reason: "Maior hub nacional LATAM/GOL (Guarulhos)" },
        { iata: "VCP", reason: "Principal hub Azul (Campinas)" },
        { iata: "CNF", reason: "Hub de conexões domésticas (Confins)" },
        { iata: "BSB", reason: "Hub central nacional (Brasília)" }
      );
    }
  } else if (zone === "NORTH_AMERICA") {
    // Combina 1 hub de entrada nos EUA/Américas (ex.: MIA, MCO, PTY) + 1 hub tronco no Brasil (GRU, VCP)
    candidatesPool.push(
      { iata: "MIA", reason: "Principal gateway EUA ↔ Brasil com alta oferta (Miami)" },
      { iata: "GRU", reason: "Principal hub internacional do Brasil (Guarulhos)" },
      { iata: "MCO", reason: "Hub alternativo Flórida com voos baratos (Orlando)" },
      { iata: "PTY", reason: "Hub das Américas Copa Airlines (Panamá)" },
      { iata: "VCP", reason: "Hub internacional Azul (Campinas)" }
    );
  } else if (zone === "EUROPE") {
    // Combina gateways europeus baratos em milhas/Avios (LIS e MAD) + hub tronco no Brasil (GRU, VCP)
    const oneEndIsMajorBrHub =
      isSameCityAirports(orig, "GRU") ||
      isSameCityAirports(dest, "GRU") ||
      isSameCityAirports(orig, "GIG") ||
      isSameCityAirports(dest, "GIG");
    if (oneEndIsMajorBrHub) {
      candidatesPool.push(
        { iata: "MAD", reason: "Gateway Europa Iberia Avios + low-costs europeias (Madrid)" },
        { iata: "LIS", reason: "Gateway Europa TAP/Azul + malha europeia (Lisboa)" },
        { iata: "VCP", reason: "Hub internacional Azul p/ Europa (Campinas)" }
      );
    } else {
      candidatesPool.push(
        { iata: "GRU", reason: "Principal hub intercontinental do Brasil (Guarulhos)" },
        { iata: "LIS", reason: "Porta de entrada Europa com conexões baratas (Lisboa)" },
        { iata: "MAD", reason: "Gateway Europa Iberia Avios (Madrid)" },
        { iata: "VCP", reason: "Hub internacional Azul (Campinas)" }
      );
    }
  } else if (
    zone === "SOUTH_AMERICA_CONE_SUL" ||
    zone === "SOUTH_AMERICA_NORTH"
  ) {
    candidatesPool.push(
      { iata: "GRU", reason: "Principal hub América do Sul no Brasil (Guarulhos)" },
      { iata: "GIG", reason: "Gateway internacional Rio de Janeiro (Galeão)" },
      { iata: "PTY", reason: "Hub regional Copa Airlines (Panamá)" },
      { iata: "LIM", reason: "Hub regional LATAM (Lima)" }
    );
  } else {
    candidatesPool.push(
      { iata: "GRU", reason: "Principal hub intercontinental do Brasil (Guarulhos)" },
      { iata: "MAD", reason: "Hub de conexão Europa ↔ Mundo (Madrid)" },
      { iata: "DOH", reason: "Hub global Qatar Airways (Doha)" },
      { iata: "LIS", reason: "Hub de conexão Europa (Lisboa)" }
    );
  }

  const picked: SelfTransferHubCandidate[] = [];
  for (const item of candidatesPool) {
    if (picked.length >= maxHubs) break;
    if (isSameCityAirports(item.iata, orig) || isSameCityAirports(item.iata, dest)) {
      continue;
    }
    if (picked.some((p) => p.iata === item.iata)) continue;
    const info = resolveAirportInfo(item.iata);
    picked.push({
      iata: item.iata,
      city: info.city,
      country: info.country,
      reason: item.reason,
    });
  }

  return picked;
}

export function addDaysToIsoDate(isoDate: string, daysDelta: number): string {
  const baseMs = Date.UTC(
    Number(isoDate.slice(0, 4)),
    Number(isoDate.slice(5, 7)) - 1,
    Number(isoDate.slice(8, 10)),
    12,
    0,
    0
  );
  if (Number.isNaN(baseMs)) return isoDate;
  const shifted = new Date(baseMs + daysDelta * 86400000);
  return shifted.toISOString().slice(0, 10);
}

export function formatMinutesAsDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
}

function parseDurationStringToMinutes(durationStr?: string): number {
  const s = String(durationStr || "");
  const hMatch = s.match(/(\d+)\s*h/i);
  const mMatch = s.match(/(\d+)\s*m/i);
  const h = hMatch ? Number(hMatch[1]) : 0;
  const m = mMatch ? Number(mMatch[1]) : 0;
  return h * 60 + m;
}

/**
 * Converte horário de saída e chegada de um voo (ex.: dep "21:40", arr "05:45 (+1)")
 * em minutos absolutos desde epoch UTC (na escala local do itinerário) + data ISO de chegada.
 */
export function parseOfferTimelineMinutes(
  offer: Pick<FlightOfferResult, "departureTime" | "arrivalTime" | "duration">,
  departureDateIso: string
): {
  depEpochMinutes: number;
  arrEpochMinutes: number;
  arrivalDayOffset: number;
  arrivalDateIso: string;
  cleanDepHHMM: string;
  cleanArrHHMM: string;
} | null {
  const baseDayMs = Date.UTC(
    Number(departureDateIso.slice(0, 4)),
    Number(departureDateIso.slice(5, 7)) - 1,
    Number(departureDateIso.slice(8, 10)),
    0,
    0,
    0
  );
  if (Number.isNaN(baseDayMs)) return null;
  const baseDayMinutes = Math.floor(baseDayMs / 60000);

  const depMatch = String(offer.departureTime || "").match(/(\d{1,2}):(\d{2})/);
  const arrMatch = String(offer.arrivalTime || "").match(/(\d{1,2}):(\d{2})/);
  if (!depMatch || !arrMatch) return null;

  const depH = Number(depMatch[1]);
  const depM = Number(depMatch[2]);
  const arrH = Number(arrMatch[1]);
  const arrM = Number(arrMatch[2]);
  if (depH > 23 || depM > 59 || arrH > 23 || arrM > 59) return null;

  const depMinOfDay = depH * 60 + depM;
  const arrMinOfDay = arrH * 60 + arrM;

  const deltaMatch = String(offer.arrivalTime || "").match(/\(\+(\d+)\)/);
  let arrivalDayOffset = deltaMatch ? Number(deltaMatch[1]) : 0;

  // Se o horário de chegada é menor que o de saída sem `(+1)` explícito, infere virada de meia-noite
  if (!deltaMatch && arrMinOfDay < depMinOfDay) {
    arrivalDayOffset = 1;
  }

  const durMins = parseDurationStringToMinutes(offer.duration);
  if (!deltaMatch && durMins >= 24 * 60 && arrivalDayOffset === 0) {
    arrivalDayOffset = Math.floor((depMinOfDay + durMins) / 1440);
  }

  const depEpochMinutes = baseDayMinutes + depMinOfDay;
  const arrEpochMinutes = baseDayMinutes + arrivalDayOffset * 1440 + arrMinOfDay;
  const arrivalDateIso = addDaysToIsoDate(departureDateIso, arrivalDayOffset);

  return {
    depEpochMinutes,
    arrEpochMinutes: Math.max(depEpochMinutes + 30, arrEpochMinutes),
    arrivalDayOffset,
    arrivalDateIso,
    cleanDepHHMM: `${String(depH).padStart(2, "0")}:${String(depM).padStart(2, "0")}`,
    cleanArrHHMM: `${String(arrH).padStart(2, "0")}:${String(arrM).padStart(2, "0")}`,
  };
}

/**
 * Descobre em qual(is) data(s) YYYY-MM-DD o Trecho 2 (`Hub -> Destino`) precisa ser pesquisado
 * para respeitar a janela `[minLayoverMinutes .. maxLayoverMinutes]` após o pouso real do Trecho 1!
 */
export function determineRequiredLeg2Dates(params: {
  leg1Offers: FlightOfferResult[];
  leg1DateIso: string;
  minLayoverMinutes?: number;
  maxLayoverMinutes?: number;
}): string[] {
  const minLayover = Math.max(
    DEFAULT_SELF_TRANSFER_MIN_LAYOVER_MINUTES,
    params.minLayoverMinutes ?? DEFAULT_SELF_TRANSFER_MIN_LAYOVER_MINUTES
  );
  const maxLayover = Math.max(
    minLayover + 120,
    params.maxLayoverMinutes ?? DEFAULT_SELF_TRANSFER_MAX_LAYOVER_MINUTES
  );

  const dateCounts = new Map<string, number>();

  for (const offer of params.leg1Offers) {
    const timeline = parseOfferTimelineMinutes(offer, params.leg1DateIso);
    if (!timeline) continue;

    const earliestLeg2EpochMin = timeline.arrEpochMinutes + minLayover;
    const latestLeg2EpochMin = timeline.arrEpochMinutes + maxLayover;

    const earliestDateIso = new Date(earliestLeg2EpochMin * 60000)
      .toISOString()
      .slice(0, 10);
    const latestDateIso = new Date(latestLeg2EpochMin * 60000)
      .toISOString()
      .slice(0, 10);

    dateCounts.set(earliestDateIso, (dateCounts.get(earliestDateIso) || 0) + 2);
    if (latestDateIso !== earliestDateIso) {
      dateCounts.set(latestDateIso, (dateCounts.get(latestDateIso) || 0) + 1);
    }
  }

  if (dateCounts.size === 0) {
    return [params.leg1DateIso];
  }

  // Ordena pelas datas com maior quantidade de voos compatíveis (máx. 2 datas p/ economizar créditos)
  return Array.from(dateCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 2)
    .map(([d]) => d);
}

/**
 * Combina voos do Trecho 1 (`Origem -> Hub`) com voos do Trecho 2 (`Hub -> Destino`) garantindo:
 * 1) Margem estrita >= `minLayoverMinutes` (padrão 180 min = 3h00) e <= `maxLayoverMinutes` (14h);
 * 2) Cálculo transparente de soma de milhas, custo, preço referência Cia e preço final Sing;
 * 3) Marcação e priorização das combinações MAIS BARATAS que o bilhete único (`baselineSingleTicketSingBrl`).
 */
export function pairSelfTransferCombinations(params: {
  direction: "OUTBOUND" | "RETURN";
  hubIata: string;
  hubCity: string;
  leg1DateIso: string;
  leg1Offers: FlightOfferResult[];
  leg2OffersByDate: Record<string, FlightOfferResult[]>;
  paidSeatsCount: number;
  baselineSingleTicketSingBrl?: number;
  minLayoverMinutes?: number;
  maxLayoverMinutes?: number;
  maxResults?: number;
}): SelfTransferCombination[] {
  const minLayover = Math.max(
    DEFAULT_SELF_TRANSFER_MIN_LAYOVER_MINUTES,
    params.minLayoverMinutes ?? DEFAULT_SELF_TRANSFER_MIN_LAYOVER_MINUTES
  );
  const maxLayover = Math.max(
    minLayover + 60,
    params.maxLayoverMinutes ?? DEFAULT_SELF_TRANSFER_MAX_LAYOVER_MINUTES
  );
  const baseline = Math.max(0, Number(params.baselineSingleTicketSingBrl || 0));
  const paidSeats = Math.max(1, Math.round(Number(params.paidSeatsCount || 1)));
  const maxResults = Math.max(1, params.maxResults ?? 8);

  const leg1DayZeroMs = Date.UTC(
    Number(params.leg1DateIso.slice(0, 4)),
    Number(params.leg1DateIso.slice(5, 7)) - 1,
    Number(params.leg1DateIso.slice(8, 10)),
    0,
    0,
    0
  );
  const leg1DayZeroMin = Math.floor(leg1DayZeroMs / 60000);

  // Pré-ordena cada perna pelo menor preço Sing para combinar as melhores tarifas
  const sortedLeg1 = [...params.leg1Offers]
    .filter((o) => Number(o.pricingBreakdown?.singFinalSalePriceTotal || 0) > 0)
    .sort(
      (a, b) =>
        a.pricingBreakdown.singFinalSalePriceTotal -
        b.pricingBreakdown.singFinalSalePriceTotal
    )
    .slice(0, 18);

  const leg2Flat: Array<{ dateIso: string; offer: FlightOfferResult }> = [];
  for (const [dateIso, offers] of Object.entries(params.leg2OffersByDate)) {
    const topForDate = [...(offers || [])]
      .filter((o) => Number(o.pricingBreakdown?.singFinalSalePriceTotal || 0) > 0)
      .sort(
        (a, b) =>
          a.pricingBreakdown.singFinalSalePriceTotal -
          b.pricingBreakdown.singFinalSalePriceTotal
      )
      .slice(0, 18);
    for (const offer of topForDate) {
      leg2Flat.push({ dateIso, offer });
    }
  }

  const rawCombos: SelfTransferCombination[] = [];

  for (const l1 of sortedLeg1) {
    const t1 = parseOfferTimelineMinutes(l1, params.leg1DateIso);
    if (!t1) continue;

    for (const { dateIso: l2DateIso, offer: l2 } of leg2Flat) {
      const t2 = parseOfferTimelineMinutes(l2, l2DateIso);
      if (!t2) continue;

      const layoverMinutes = t2.depEpochMinutes - t1.arrEpochMinutes;
      if (layoverMinutes < minLayover || layoverMinutes > maxLayover) {
        continue;
      }

      const totalSingPriceBrl =
        Math.round(
          (l1.pricingBreakdown.singFinalSalePriceTotal +
            l2.pricingBreakdown.singFinalSalePriceTotal) *
            100
        ) / 100;
      const totalMilesCostWithTaxesBrl =
        Math.round(
          (l1.pricingBreakdown.totalMilesCostWithTaxes +
            l2.pricingBreakdown.totalMilesCostWithTaxes) *
            100
        ) / 100;
      const totalAirlineDirectCashBrl =
        Math.round(
          ((l1.pricingBreakdown.airlineDirectCashPriceTotal ||
            l1.pricingBreakdown.singFinalSalePriceTotal) +
            (l2.pricingBreakdown.airlineDirectCashPriceTotal ||
              l2.pricingBreakdown.singFinalSalePriceTotal)) *
            100
        ) / 100;
      const totalMilesRequired = Math.round(
        (l1.pricingBreakdown.totalMilesRequired || 0) +
          (l2.pricingBreakdown.totalMilesRequired || 0)
      );

      const savingsVsBaselineBrl =
        baseline > 0
          ? Math.round((baseline - totalSingPriceBrl) * 100) / 100
          : 0;
      const isCheaperThanBaseline =
        baseline > 0 ? totalSingPriceBrl < baseline : true;

      const totalJourneyMinutes = Math.max(
        60,
        t2.arrEpochMinutes - t1.depEpochMinutes
      );
      const layoverFormatted = formatMinutesAsDuration(layoverMinutes);
      const totalJourneyFormatted = formatMinutesAsDuration(totalJourneyMinutes);

      const totalDaysDelta = Math.max(
        0,
        Math.floor((t2.arrEpochMinutes - leg1DayZeroMin) / 1440)
      );
      const finalArrivalTimeLabel =
        totalDaysDelta > 0
          ? `${t2.cleanArrHHMM} (+${totalDaysDelta})`
          : t2.cleanArrHHMM;

      const sameCarrier =
        l1.operatingAirlineName.trim().toLowerCase() ===
        l2.operatingAirlineName.trim().toLowerCase();
      const carrierPair = sameCarrier
        ? l1.operatingAirlineName
        : `${l1.operatingAirlineName} + ${l2.operatingAirlineName}`;
      const combinedAirlineLabel = `${carrierPair} (Conexão por Conta via ${params.hubIata})`;
      const combinedFlightCodeLabel = `${l1.flightNumber} + ${l2.flightNumber} (Conexão ${params.hubIata} • ${layoverFormatted})`;

      rawCombos.push({
        id: `self_${params.direction}_${params.hubIata}_${l1.flightNumber}_${t1.cleanDepHHMM}_${l2.flightNumber}_${t2.cleanDepHHMM}`.replace(
          /\s+/g,
          ""
        ),
        direction: params.direction,
        hubIata: params.hubIata,
        hubCity: params.hubCity,
        leg1DateIso: params.leg1DateIso,
        leg2DateIso: l2DateIso,
        leg1ArrivalDateIso: t1.arrivalDateIso,
        layoverMinutes,
        layoverFormatted,
        totalJourneyMinutes,
        totalJourneyFormatted,
        leg1: l1,
        leg2: l2,
        totalMilesRequired,
        totalMilesCostWithTaxesBrl,
        totalAirlineDirectCashBrl,
        totalSingPriceBrl,
        singPricePerPersonAvgBrl: Math.round(totalSingPriceBrl / paidSeats),
        baselineSingleTicketSingBrl: baseline,
        savingsVsBaselineBrl,
        isCheaperThanBaseline,
        combinedAirlineLabel,
        combinedFlightCodeLabel,
        departureTimeLabel: t1.cleanDepHHMM,
        finalArrivalTimeLabel,
      });
    }
  }

  // Ordena pelo menor preço Sing total (e em empate, menor tempo total de viagem)
  rawCombos.sort((a, b) => {
    if (a.totalSingPriceBrl !== b.totalSingPriceBrl) {
      return a.totalSingPriceBrl - b.totalSingPriceBrl;
    }
    return a.totalJourneyMinutes - b.totalJourneyMinutes;
  });

  // Deduplica para não repetir o mesmo voo 1 com dezenas de voos 2 idênticos (máx. 2 variações por voo 1 e por voo 2)
  const usedLeg1Count = new Map<string, number>();
  const usedLeg2Count = new Map<string, number>();
  const seenExactKey = new Set<string>();
  const diverse: SelfTransferCombination[] = [];

  for (const combo of rawCombos) {
    if (diverse.length >= maxResults) break;
    const exactKey = `${combo.hubIata}|${combo.leg1.flightNumber}|${combo.departureTimeLabel}|${combo.leg2.flightNumber}|${combo.leg2.departureTime}`;
    if (seenExactKey.has(exactKey)) continue;

    const k1 = `${combo.hubIata}|${combo.leg1.flightNumber}|${combo.departureTimeLabel}`;
    const k2 = `${combo.hubIata}|${combo.leg2.flightNumber}|${combo.leg2DateIso}|${combo.leg2.departureTime}`;
    if ((usedLeg1Count.get(k1) || 0) >= 2) continue;
    if ((usedLeg2Count.get(k2) || 0) >= 2) continue;

    seenExactKey.add(exactKey);
    usedLeg1Count.set(k1, (usedLeg1Count.get(k1) || 0) + 1);
    usedLeg2Count.set(k2, (usedLeg2Count.get(k2) || 0) + 1);
    diverse.push(combo);
  }

  return diverse;
}

async function searchSingleDirectionSelfTransfer(params: {
  direction: "OUTBOUND" | "RETURN";
  fromIata: string;
  toIata: string;
  departureDateIso: string;
  baseSearchParams: FlightSearchParams;
  pricingConfig: PricingRuleConfig;
  hubs: SelfTransferHubCandidate[];
  minLayoverMinutes: number;
  maxLayoverMinutes: number;
  baselineSingleTicketSingBrl: number;
  allowLiveCreditSpend: boolean;
}): Promise<SelfTransferCombination[]> {
  const paidSeatsCount =
    Math.max(1, Number(params.baseSearchParams.adults) || 1) +
    (params.baseSearchParams.childrenAges || []).filter((a) => a >= 2).length;

  const perHubResults = await Promise.all(
    params.hubs.map(async (hub) => {
      // Etapa A: Pesquisa Trecho 1 (From -> Hub) na data de partida
      const leg1Params: FlightSearchParams = {
        ...params.baseSearchParams,
        origin: params.fromIata,
        destination: hub.iata,
        departureDate: params.departureDateIso,
        tripType: "ONE_WAY",
      };

      const leg1Res = await searchFlightsUnifiedGateway({
        searchParams: leg1Params,
        pricingConfig: params.pricingConfig,
        providerMode: "HYBRID",
        allowLiveCreditSpend: params.allowLiveCreditSpend,
      });

      if (!leg1Res.offers || leg1Res.offers.length === 0) {
        return [] as SelfTransferCombination[];
      }

      // Descobre em qual(is) data(s) o Trecho 1 pousa + margem mínima de 3h (suporta voos noturnos `+1` automaticamente!)
      const requiredLeg2Dates = determineRequiredLeg2Dates({
        leg1Offers: leg1Res.offers,
        leg1DateIso: params.departureDateIso,
        minLayoverMinutes: params.minLayoverMinutes,
        maxLayoverMinutes: params.maxLayoverMinutes,
      });

      // Etapa B: Pesquisa Trecho 2 (Hub -> To) nas datas reais de conexão
      const leg2OffersByDate: Record<string, FlightOfferResult[]> = {};
      await Promise.all(
        requiredLeg2Dates.map(async (leg2DateIso) => {
          const leg2Params: FlightSearchParams = {
            ...params.baseSearchParams,
            origin: hub.iata,
            destination: params.toIata,
            departureDate: leg2DateIso,
            tripType: "ONE_WAY",
          };
          const leg2Res = await searchFlightsUnifiedGateway({
            searchParams: leg2Params,
            pricingConfig: params.pricingConfig,
            providerMode: "HYBRID",
            allowLiveCreditSpend: params.allowLiveCreditSpend,
          });
          leg2OffersByDate[leg2DateIso] = leg2Res.offers || [];
        })
      );

      return pairSelfTransferCombinations({
        direction: params.direction,
        hubIata: hub.iata,
        hubCity: hub.city,
        leg1DateIso: params.departureDateIso,
        leg1Offers: leg1Res.offers,
        leg2OffersByDate,
        paidSeatsCount,
        baselineSingleTicketSingBrl: params.baselineSingleTicketSingBrl,
        minLayoverMinutes: params.minLayoverMinutes,
        maxLayoverMinutes: params.maxLayoverMinutes,
        maxResults: 6,
      });
    })
  );

  return perHubResults
    .flat()
    .sort((a, b) => {
      if (a.totalSingPriceBrl !== b.totalSingPriceBrl) {
        return a.totalSingPriceBrl - b.totalSingPriceBrl;
      }
      return a.totalJourneyMinutes - b.totalJourneyMinutes;
    })
    .slice(0, 10);
}

/**
 * Orquestrador Completo de Conexão por Conta (Ida + Volta opcional) para Cotação via Atendente.
 */
export async function searchSmartSelfTransferConnections(params: {
  searchParams: FlightSearchParams;
  pricingConfig: PricingRuleConfig;
  minLayoverMinutes?: number;
  maxLayoverMinutes?: number;
  customHubIata?: string;
  baselineOutboundSingBrl?: number;
  baselineReturnSingBrl?: number;
  allowLiveCreditSpend?: boolean;
}): Promise<{
  hubsEvaluated: SelfTransferHubCandidate[];
  minLayoverMinutes: number;
  outboundCombinations: SelfTransferCombination[];
  cheaperOutboundCombinations: SelfTransferCombination[];
  returnCombinations: SelfTransferCombination[];
  cheaperReturnCombinations: SelfTransferCombination[];
}> {
  const minLayoverMinutes = Math.max(
    DEFAULT_SELF_TRANSFER_MIN_LAYOVER_MINUTES,
    Number(params.minLayoverMinutes) || DEFAULT_SELF_TRANSFER_MIN_LAYOVER_MINUTES
  );
  const maxLayoverMinutes = Math.max(
    minLayoverMinutes + 120,
    Number(params.maxLayoverMinutes) || DEFAULT_SELF_TRANSFER_MAX_LAYOVER_MINUTES
  );

  const hubsEvaluated = selectSmartSelfTransferHubs({
    originIata: params.searchParams.origin,
    destinationIata: params.searchParams.destination,
    maxHubs: params.customHubIata ? 1 : 2,
    customHubIata: params.customHubIata,
  });

  if (hubsEvaluated.length === 0) {
    return {
      hubsEvaluated: [],
      minLayoverMinutes,
      outboundCombinations: [],
      cheaperOutboundCombinations: [],
      returnCombinations: [],
      cheaperReturnCombinations: [],
    };
  }

  const isRoundTrip =
    params.searchParams.tripType === "ROUND_TRIP" &&
    Boolean(params.searchParams.returnDate);

  const [outboundCombinations, returnCombinations] = await Promise.all([
    searchSingleDirectionSelfTransfer({
      direction: "OUTBOUND",
      fromIata: params.searchParams.origin,
      toIata: params.searchParams.destination,
      departureDateIso: params.searchParams.departureDate,
      baseSearchParams: params.searchParams,
      pricingConfig: params.pricingConfig,
      hubs: hubsEvaluated,
      minLayoverMinutes,
      maxLayoverMinutes,
      baselineSingleTicketSingBrl: Number(params.baselineOutboundSingBrl || 0),
      allowLiveCreditSpend: Boolean(params.allowLiveCreditSpend),
    }),
    isRoundTrip
      ? searchSingleDirectionSelfTransfer({
          direction: "RETURN",
          fromIata: params.searchParams.destination,
          toIata: params.searchParams.origin,
          departureDateIso: params.searchParams.returnDate!,
          baseSearchParams: params.searchParams,
          pricingConfig: params.pricingConfig,
          hubs: hubsEvaluated,
          minLayoverMinutes,
          maxLayoverMinutes,
          baselineSingleTicketSingBrl: Number(params.baselineReturnSingBrl || 0),
          allowLiveCreditSpend: Boolean(params.allowLiveCreditSpend),
        })
      : Promise.resolve([] as SelfTransferCombination[]),
  ]);

  const cheaperOutboundCombinations = outboundCombinations.filter(
    (c) => c.isCheaperThanBaseline
  );
  const cheaperReturnCombinations = returnCombinations.filter(
    (c) => c.isCheaperThanBaseline
  );

  return {
    hubsEvaluated,
    minLayoverMinutes,
    outboundCombinations,
    cheaperOutboundCombinations,
    returnCombinations,
    cheaperReturnCombinations,
  };
}
