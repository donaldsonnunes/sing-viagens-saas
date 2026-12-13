/**
 * Inteligência Preditiva por Casa de Show / Local de Evento — v5.2.0
 *
 * Aprende com as logísticas já propostas/executadas para cada casa (venue) e sugere
 * a mesma combinação (aeroporto + fornecedor terrestre + veículo + cenário) para as próximas.
 *
 * Regras de negócio preservadas:
 * - Histórico NUNCA vira preço confirmado: valores sugeridos são sempre "ESTIMATED" (referência).
 * - Logísticas APROVADAS/EXECUTADAS pesam mais que apenas PROPOSTAS; CANCELADAS são ignoradas.
 * - Recência importa (meia-vida de 365 dias) e grupos de tamanho parecido pesam mais.
 *
 * 100% puro (sem I/O) para ser testável e reutilizável.
 */

import type {
  EvaluatedLogisticsScenario,
  GroundModality,
  GroundQuoteItem,
  LogisticsPlanItem,
} from "@/lib/logistics/types";

export type VenueOutcome = "PROPOSED" | "APPROVED" | "CANCELLED";

export interface VenueLogisticsHistoryRecord {
  id: string;
  venueKey: string;
  venueName: string;
  eventCity: string;
  eventLat?: number | null;
  eventLon?: number | null;
  logisticsPlanId?: string | null;
  scenarioId?: string | null;
  scenarioCode: string;
  outcome: VenueOutcome;
  passengersCount: number;
  originCity: string;
  destinationIata: string;
  groundProviderName: string;
  groundVehicleName: string;
  groundModality: GroundModality | "";
  groundOriginLabel: string;
  groundDistanceKm: number;
  groundDurationMinutes: number;
  airCostBrl: number;
  groundCostBrl: number;
  totalCostBrl: number;
  costPerPaxBrl: number;
  classification: string;
  recordedByEmail: string;
  createdAt: string;
  // v5.3.0 — Aprendizado também de Hotel + Consolidadora (PassHub) + Canal Aéreo
  hotelName?: string;
  hotelConsolidatorName?: string;
  hotelNightlyBrl?: number;
  airSourceChannel?: string;
}

export interface VenueHotelSuggestion {
  hotelName: string;
  consolidatorName: string;
  timesUsed: number;
  timesApproved: number;
  avgNightlyBrl: number;
  lastUsedAt: string;
}

export interface VenueLogisticsSuggestion {
  patternKey: string;
  scenarioCode: string;
  destinationIata: string;
  groundProviderName: string;
  groundVehicleName: string;
  groundModality: GroundModality | "";
  groundOriginLabel: string;
  avgGroundDistanceKm: number;
  avgGroundDurationMinutes: number;
  timesUsed: number;
  timesApproved: number;
  lastUsedAt: string;
  avgCostPerPaxBrl: number;
  avgGroundCostPerPaxBrl: number;
  paxRange: [number, number];
  matchLevel: "SAME_VENUE" | "NEARBY_VENUE" | "SAME_CITY";
  /** 0..100 — confiança da recomendação com base em volume, recência, aprovação e similaridade */
  confidencePercent: number;
  reasons: string[];
}

export interface VenueInsightsResult {
  venueKey: string;
  venueLabel: string;
  totalHistoryMatches: number;
  suggestions: VenueLogisticsSuggestion[];
  recommendedHotels?: VenueHotelSuggestion[];
  headline: string | null;
}

const HALF_LIFE_DAYS = 365;
const NEARBY_VENUE_KM = 3;

export function normalizeVenueText(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(de|da|do|das|dos|the|e|arena|estadio|parque|centro|espaco)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeCityText(raw: string): string {
  // "Barretos, SP" -> "barretos"
  return normalizeVenueText(String(raw || "").split(/[,/-]/)[0] || "");
}

/**
 * Chave estável de uma casa de show: local/arena + cidade.
 * Se não houver local informado, usa o nome do evento (ex.: "Festa do Peão") + cidade.
 */
export function buildVenueKey(params: {
  eventAddress?: string;
  eventName?: string;
  eventCity: string;
}): string {
  const city = normalizeCityText(params.eventCity);
  const place = normalizeVenueText(params.eventAddress || "") || normalizeVenueText(params.eventName || "");
  return `${place || "cidade"}|${city}`;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

/**
 * Gera recomendações preditivas para uma casa de show a partir do histórico.
 */
export function predictVenueLogistics(params: {
  venueKey: string;
  venueLabel: string;
  eventCity: string;
  eventLat?: number | null;
  eventLon?: number | null;
  passengersCount: number;
  history: VenueLogisticsHistoryRecord[];
  nowMs?: number;
  limit?: number;
}): VenueInsightsResult {
  const nowMs = params.nowMs ?? Date.now();
  const pax = Math.max(1, params.passengersCount);
  const targetCity = normalizeCityText(params.eventCity);
  const limit = params.limit ?? 3;

  type Bucket = {
    sample: VenueLogisticsHistoryRecord;
    weight: number;
    timesUsed: number;
    timesApproved: number;
    lastUsedMs: number;
    costPerPaxWeighted: number;
    groundPerPaxWeighted: number;
    distSum: number;
    durSum: number;
    paxMin: number;
    paxMax: number;
    bestMatch: VenueLogisticsSuggestion["matchLevel"];
  };
  const buckets = new Map<string, Bucket>();
  let totalMatches = 0;
  const matchRank = { SAME_VENUE: 3, NEARBY_VENUE: 2, SAME_CITY: 1 } as const;

  for (const r of params.history) {
    if (r.outcome === "CANCELLED") continue;

    let matchLevel: VenueLogisticsSuggestion["matchLevel"] | null = null;
    if (r.venueKey === params.venueKey) {
      matchLevel = "SAME_VENUE";
    } else if (
      typeof params.eventLat === "number" &&
      typeof params.eventLon === "number" &&
      typeof r.eventLat === "number" &&
      typeof r.eventLon === "number" &&
      haversineKm(params.eventLat, params.eventLon, r.eventLat, r.eventLon) <= NEARBY_VENUE_KM
    ) {
      matchLevel = "NEARBY_VENUE";
    } else if (targetCity && normalizeCityText(r.eventCity) === targetCity) {
      matchLevel = "SAME_CITY";
    }
    if (!matchLevel) continue;
    totalMatches += 1;

    const ageDays = Math.max(0, (nowMs - new Date(r.createdAt).getTime()) / 86_400_000);
    const recency = Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
    const paxSimilarity = 1 / (1 + Math.abs(Math.log(Math.max(1, r.passengersCount) / pax)));
    const matchWeight = matchLevel === "SAME_VENUE" ? 1 : matchLevel === "NEARBY_VENUE" ? 0.8 : 0.45;
    const outcomeWeight = r.outcome === "APPROVED" ? 1.5 : 1;
    const w = recency * paxSimilarity * matchWeight * outcomeWeight;

    const patternKey = [
      r.scenarioCode,
      r.destinationIata || "TERRA",
      normalizeVenueText(r.groundProviderName) || "sem-fornecedor",
      r.groundModality || "",
      normalizeVenueText(r.groundVehicleName),
    ].join("|");

    const b = buckets.get(patternKey);
    const createdMs = new Date(r.createdAt).getTime();
    const paxR = Math.max(1, r.passengersCount);
    const groundPerPax = r.groundCostBrl > 0 ? r.groundCostBrl / paxR : 0;

    if (!b) {
      buckets.set(patternKey, {
        sample: r,
        weight: w,
        timesUsed: 1,
        timesApproved: r.outcome === "APPROVED" ? 1 : 0,
        lastUsedMs: createdMs,
        costPerPaxWeighted: r.costPerPaxBrl * w,
        groundPerPaxWeighted: groundPerPax * w,
        distSum: r.groundDistanceKm,
        durSum: r.groundDurationMinutes,
        paxMin: paxR,
        paxMax: paxR,
        bestMatch: matchLevel,
      });
    } else {
      b.weight += w;
      b.timesUsed += 1;
      if (r.outcome === "APPROVED") b.timesApproved += 1;
      if (createdMs > b.lastUsedMs) {
        b.lastUsedMs = createdMs;
        b.sample = r;
      }
      b.costPerPaxWeighted += r.costPerPaxBrl * w;
      b.groundPerPaxWeighted += groundPerPax * w;
      b.distSum += r.groundDistanceKm;
      b.durSum += r.groundDurationMinutes;
      b.paxMin = Math.min(b.paxMin, paxR);
      b.paxMax = Math.max(b.paxMax, paxR);
      if (matchRank[matchLevel] > matchRank[b.bestMatch]) b.bestMatch = matchLevel;
    }
  }

  const suggestions: VenueLogisticsSuggestion[] = Array.from(buckets.entries())
    .map(([patternKey, b]) => {
      const s = b.sample;
      // Confiança: saturação pelo peso acumulado (1 uso recente na mesma casa ≈ 50%)
      const confidence = Math.round(Math.min(0.97, b.weight / (b.weight + 1)) * 100);
      const reasons: string[] = [];
      reasons.push(
        b.bestMatch === "SAME_VENUE"
          ? `Usada ${b.timesUsed}x nesta mesma casa`
          : b.bestMatch === "NEARBY_VENUE"
          ? `Usada ${b.timesUsed}x em local a menos de ${NEARBY_VENUE_KM} km`
          : `Usada ${b.timesUsed}x em eventos na mesma cidade`
      );
      if (b.timesApproved > 0) reasons.push(`${b.timesApproved} execução(ões) aprovada(s)`);
      reasons.push(`Último uso em ${new Date(b.lastUsedMs).toLocaleDateString("pt-BR")}`);
      reasons.push(
        b.paxMin === b.paxMax
          ? `Grupo de ${b.paxMin} pax (atual: ${pax})`
          : `Grupos de ${b.paxMin}–${b.paxMax} pax (atual: ${pax})`
      );

      return {
        patternKey,
        scenarioCode: s.scenarioCode,
        destinationIata: s.destinationIata,
        groundProviderName: s.groundProviderName,
        groundVehicleName: s.groundVehicleName,
        groundModality: s.groundModality,
        groundOriginLabel: s.groundOriginLabel,
        avgGroundDistanceKm: Math.round((b.distSum / b.timesUsed) * 10) / 10,
        avgGroundDurationMinutes: Math.round(b.durSum / b.timesUsed),
        timesUsed: b.timesUsed,
        timesApproved: b.timesApproved,
        lastUsedAt: new Date(b.lastUsedMs).toISOString(),
        avgCostPerPaxBrl: b.weight > 0 ? round2(b.costPerPaxWeighted / b.weight) : 0,
        avgGroundCostPerPaxBrl: b.weight > 0 ? round2(b.groundPerPaxWeighted / b.weight) : 0,
        paxRange: [b.paxMin, b.paxMax] as [number, number],
        matchLevel: b.bestMatch,
        confidencePercent: confidence,
        reasons,
        _weight: b.weight,
      };
    })
    .sort((a, b) => b._weight - a._weight)
    .slice(0, limit)
    .map(({ _weight, ...rest }) => rest);

  const top = suggestions[0];
  const headline = top
    ? `${top.matchLevel === "SAME_VENUE" ? "Nesta casa" : "Nesta região"} já usamos ${
        top.destinationIata ? `voo até ${top.destinationIata} + ` : ""
      }${top.groundVehicleName || top.groundModality || "transporte terrestre"}${
        top.groundProviderName ? ` (${top.groundProviderName})` : ""
      } — ${top.timesUsed}x, confiança ${top.confidencePercent}%.`
    : null;

  // Agrupa também hotéis já utilizados nesta casa/região (ex.: cotados via PassHub)
  const hotelMap = new Map<
    string,
    {
      hotelName: string;
      consolidatorName: string;
      timesUsed: number;
      timesApproved: number;
      nightlySum: number;
      nightlyCount: number;
      lastUsedMs: number;
    }
  >();
  for (const r of params.history) {
    if (r.outcome === "CANCELLED" || !r.hotelName?.trim()) continue;
    const isMatch =
      r.venueKey === params.venueKey ||
      (targetCity && normalizeCityText(r.eventCity) === targetCity);
    if (!isMatch) continue;
    const hKey = `${normalizeVenueText(r.hotelName)}|${normalizeVenueText(
      r.hotelConsolidatorName || ""
    )}`;
    const ms = new Date(r.createdAt).getTime();
    const cur = hotelMap.get(hKey);
    const nVal = Number(r.hotelNightlyBrl || 0);
    if (!cur) {
      hotelMap.set(hKey, {
        hotelName: r.hotelName,
        consolidatorName: r.hotelConsolidatorName || "PassHub",
        timesUsed: 1,
        timesApproved: r.outcome === "APPROVED" ? 1 : 0,
        nightlySum: nVal > 0 ? nVal : 0,
        nightlyCount: nVal > 0 ? 1 : 0,
        lastUsedMs: ms,
      });
    } else {
      cur.timesUsed += 1;
      if (r.outcome === "APPROVED") cur.timesApproved += 1;
      if (nVal > 0) {
        cur.nightlySum += nVal;
        cur.nightlyCount += 1;
      }
      if (ms > cur.lastUsedMs) cur.lastUsedMs = ms;
    }
  }
  const recommendedHotels: VenueHotelSuggestion[] = Array.from(hotelMap.values())
    .sort((a, b) => b.timesApproved * 2 + b.timesUsed - (a.timesApproved * 2 + a.timesUsed))
    .slice(0, 3)
    .map((h) => ({
      hotelName: h.hotelName,
      consolidatorName: h.consolidatorName,
      timesUsed: h.timesUsed,
      timesApproved: h.timesApproved,
      avgNightlyBrl: h.nightlyCount > 0 ? round2(h.nightlySum / h.nightlyCount) : 0,
      lastUsedAt: new Date(h.lastUsedMs).toISOString(),
    }));

  return {
    venueKey: params.venueKey,
    venueLabel: params.venueLabel,
    totalHistoryMatches: totalMatches,
    suggestions,
    recommendedHotels,
    headline,
  };
}

/**
 * Converte o cenário selecionado de um plano em um registro de memória da casa de show.
 */
export function buildVenueHistoryFromScenario(params: {
  plan: LogisticsPlanItem;
  scenario: EvaluatedLogisticsScenario;
  recordedByEmail: string;
  outcome?: VenueOutcome;
  nowIso?: string;
}): VenueLogisticsHistoryRecord {
  const { plan, scenario } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();
  const airOut = scenario.legs.find((l) => l.mode === "AIR" && l.direction === "OUTBOUND");
  const groundOut =
    scenario.legs.find((l) => l.mode !== "AIR" && l.direction === "OUTBOUND") ||
    scenario.legs.find((l) => l.mode !== "AIR");

  const iataMatch = String(airOut?.destinationLabel || "").toUpperCase().match(/\b[A-Z]{3}\b/);

  return {
    id: `vh-${plan.id}-${scenario.scenarioCode}-${Date.parse(nowIso) || Date.now()}`,
    venueKey: buildVenueKey({
      eventAddress: plan.eventAddress,
      eventName: plan.eventName,
      eventCity: plan.eventCity,
    }),
    venueName: plan.eventAddress || plan.eventName || plan.eventCity,
    eventCity: plan.eventCity,
    eventLat: plan.eventLat ?? null,
    eventLon: plan.eventLon ?? null,
    logisticsPlanId: plan.id,
    scenarioId: scenario.id,
    scenarioCode: scenario.scenarioCode,
    outcome: params.outcome ?? "PROPOSED",
    passengersCount: plan.passengersCount,
    originCity: plan.originCity,
    destinationIata: iataMatch ? iataMatch[0] : "",
    groundProviderName: groundOut?.providerName || "",
    groundVehicleName: groundOut?.vehicleOrFlight || "",
    groundModality: groundOut && groundOut.mode !== "AIR" ? groundOut.mode : "",
    groundOriginLabel: groundOut?.originLabel || "",
    groundDistanceKm: Number(groundOut?.distanceKm || 0),
    groundDurationMinutes: Number(groundOut?.durationMinutes || 0),
    airCostBrl: scenario.airCostBrl,
    groundCostBrl: scenario.groundCostBrl,
    totalCostBrl: scenario.totalCostBrl,
    costPerPaxBrl: scenario.costPerPassengerBrl,
    classification: scenario.classification,
    recordedByEmail: params.recordedByEmail,
    createdAt: nowIso,
  };
}

/**
 * Cria uma cotação terrestre ESTIMADA (nunca confirmada) a partir de uma sugestão histórica,
 * para que o motor de cenários já mostre "a logística que funcionou da última vez" como possibilidade.
 * O operador só precisa reconfirmar preço/disponibilidade com o fornecedor.
 */
export function buildEstimatedQuoteFromSuggestion(params: {
  suggestion: VenueLogisticsSuggestion;
  plan: LogisticsPlanItem;
  vehicles: Array<{ id: string; name: string; modality: string }>;
  recordedByEmail: string;
  nowIso?: string;
}): import("@/lib/logistics/types").GroundQuoteItem {
  const { suggestion: s, plan } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();
  const pax = Math.max(1, plan.passengersCount);
  const normVehicle = normalizeVenueText(s.groundVehicleName);
  const vehicle =
    params.vehicles.find((v) => normVehicle && normVehicle.includes(normalizeVenueText(v.name))) ||
    params.vehicles.find((v) => normVehicle && normalizeVenueText(v.name).includes(normVehicle)) ||
    null;
  const modality = (s.groundModality || vehicle?.modality || "VAN_TRANSFER") as GroundModality;
  const unit = round2(s.avgGroundCostPerPaxBrl);
  const isDirect = s.scenarioCode === "E" || !s.destinationIata;

  return {
    id: `gqt-hist-${plan.id}-${Date.parse(nowIso) || Date.now()}`,
    logisticsPlanId: plan.id,
    providerId: null,
    providerName: s.groundProviderName || "Fornecedor do histórico",
    vehicleTypeId: vehicle?.id || null,
    vehicleName: vehicle?.name || s.groundVehicleName,
    modality,
    originLabel: s.groundOriginLabel || (isDirect ? plan.originCity : `Aeroporto ${s.destinationIata}`),
    destinationLabel: plan.eventAddress || plan.eventName || plan.eventCity,
    originIata: isDirect ? "" : s.destinationIata,
    destinationIata: "",
    distanceKm: s.avgGroundDistanceKm,
    durationMinutes: s.avgGroundDurationMinutes,
    pricingModel: "PER_PASSENGER",
    vehiclesQuantity: 1,
    daysCount: 1,
    unitPriceBrl: unit,
    basePriceBrl: 0,
    fuelCostBrl: 0,
    tollCostBrl: 0,
    parkingCostBrl: 0,
    taxesFeesBrl: 0,
    depositAmountBrl: 0,
    currency: "BRL",
    includesFuel: true,
    includesTolls: true,
    includesParking: true,
    includesDriver: true,
    includesRoundTrip: true,
    totalCalculatedBrl: round2(unit * pax),
    // Histórico nunca é preço confirmado; sem custo histórico => pendente (nunca R$ 0)
    priceStatus: unit > 0 ? "ESTIMATED" : "PENDING",
    availabilityDeclared: false,
    validUntil: null,
    sourceType: "INTERNAL_RULE",
    sourceChannel: "HISTORICO_CASA_DE_SHOW",
    conditionsNotes: `Sugestão preditiva: ${s.reasons.join(" • ")}. Custo médio histórico ${unit.toFixed(
      2
    )}/pax — reconfirmar preço e disponibilidade com o fornecedor.`,
    revisionNumber: 1,
    recordedByEmail: params.recordedByEmail,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
