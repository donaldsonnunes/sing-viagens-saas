/**
 * Camada de Consolidadoras B2B (PassHub e outras) + Motor de Hotéis — v5.3.0
 *
 * Arquitetura híbrida:
 * - Hoje opera 100% no modo Híbrido (cotação lançada do portal PassHub/consolidadoras)
 * - Já pronto para conectar credenciais de API (PASSHUB_API_BASE_URL + PASSHUB_API_KEY)
 *   sem reescrever o domínio nem a interface.
 * - REGRA DE OURO: nunca inventar tarifas nem disponibilidade quando a API não estiver conectada.
 */

import { isQuoteExpired } from "@/lib/logistics/costEngine";
import type {
  AirFlightOptionSnapshot,
  PriceClassification,
} from "@/lib/logistics/types";

export type ConsolidatorVertical = "AIR" | "HOTEL" | "CAR_RENTAL" | "REGULAR_BUS";

export interface TravelConsolidatorItem {
  id: string;
  name: string;
  adapterKey?: string | null;
  verticals: ConsolidatorVertical[];
  portalUrl: string;
  contactName: string;
  whatsapp: string;
  email: string;
  defaultCommissionPercent: number;
  notes: string;
  active: boolean;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface HotelQuoteItem {
  id: string;
  logisticsPlanId: string;
  consolidatorId?: string | null;
  consolidatorName: string;
  hotelName: string;
  hotelAddress: string;
  distanceToVenueKm: number;
  roomsCount: number;
  roomType: string;
  nightsCount: number;
  nightlyRateBrl: number;
  taxesFeesBrl: number;
  breakfastIncluded: boolean;
  freeCancellation: boolean;
  totalCalculatedBrl: number;
  priceStatus: PriceClassification;
  availabilityDeclared: boolean;
  validUntil?: string | null;
  sourceType: "MANUAL" | "API_ADAPTER";
  conditionsNotes: string;
  revisionNumber: number;
  recordedByEmail: string;
  createdAt: string;
  updatedAt?: string;
}

export interface HotelCostComputation {
  valid: boolean;
  expired: boolean;
  missingPrice: boolean;
  effectiveStatus: PriceClassification;
  roomsSubtotalBrl: number;
  taxesBrl: number;
  totalBrl: number;
  costPerPassengerBrl: number;
  warnings: string[];
}

export interface AirChannelComparison {
  hasComparison: boolean;
  bestMilesOption: AirFlightOptionSnapshot | null;
  bestConsolidatorOption: AirFlightOptionSnapshot | null;
  bestDirectOption: AirFlightOptionSnapshot | null;
  winnerChannel: "MILES" | "CONSOLIDATOR" | "DIRECT" | null;
  winnerLabel: string;
  savingsVsRunnerUpBrl: number;
}

export interface ConsolidatorAdapterStatus {
  adapterKey: string;
  name: string;
  mode: "API_LIVE" | "HYBRID_MANUAL_READY";
  configuredEnvVars: string[];
  verticals: ConsolidatorVertical[];
  message: string;
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

/**
 * Calcula o custo total de uma cotação de hospedagem (quartos × noites × diária + taxas)
 * com verificação de validade e bloqueio de preço ausente como R$ 0.
 */
export function computeHotelQuoteCost(params: {
  quote: Pick<
    HotelQuoteItem,
    | "hotelName"
    | "consolidatorName"
    | "roomsCount"
    | "nightsCount"
    | "nightlyRateBrl"
    | "taxesFeesBrl"
    | "priceStatus"
    | "availabilityDeclared"
    | "validUntil"
  >;
  passengersCount: number;
  nowMs?: number;
}): HotelCostComputation {
  const { quote } = params;
  const pax = Math.max(1, params.passengersCount);
  const rooms = Math.max(1, Math.floor(Number(quote.roomsCount || 1)));
  const nights = Math.max(1, Math.floor(Number(quote.nightsCount || 1)));
  const nightly = Math.max(0, Number(quote.nightlyRateBrl || 0));
  const taxes = Math.max(0, Number(quote.taxesFeesBrl || 0));

  const expired = isQuoteExpired(quote.validUntil, params.nowMs ?? Date.now());
  const roomsSubtotalBrl = round2(rooms * nights * nightly);
  const totalBrl = round2(roomsSubtotalBrl + taxes);
  const missingPrice = totalBrl <= 0;
  const warnings: string[] = [];

  if (expired) {
    warnings.push(
      `Cotação de hotel "${quote.hotelName}" (${quote.consolidatorName}) vencida em ${quote.validUntil}. Recotar antes de fechar.`
    );
  }
  if (missingPrice) {
    warnings.push(
      `Cotação de hotel "${quote.hotelName}" sem valor informado — marcada como Pendente (nunca R$ 0).`
    );
  }
  if (!quote.availabilityDeclared) {
    warnings.push(
      `Disponibilidade de ${rooms} quarto(s) em "${quote.hotelName}" ainda não confirmada.`
    );
  }

  let effectiveStatus: PriceClassification = quote.priceStatus;
  if (expired || missingPrice) {
    effectiveStatus = "PENDING";
  } else if (effectiveStatus === "CONFIRMED" && !quote.availabilityDeclared) {
    effectiveStatus = "QUOTED";
  }

  return {
    valid: !expired && !missingPrice,
    expired,
    missingPrice,
    effectiveStatus,
    roomsSubtotalBrl,
    taxesBrl: round2(taxes),
    totalBrl: missingPrice ? 0 : totalBrl,
    costPerPassengerBrl: missingPrice ? 0 : round2(totalBrl / pax),
    warnings,
  };
}

/**
 * Classifica o canal comercial de uma opção aérea (Milhas Sing vs Consolidadora/PassHub vs Cia Direta)
 * e calcula qual entrega o menor custo real para o grupo.
 */
export function classifyAirOptionChannel(
  opt: Pick<AirFlightOptionSnapshot, "source">
): "MILES" | "CONSOLIDATOR" | "DIRECT" {
  const s = String(opt.source || "").toLowerCase();
  if (
    s.includes("passhub") ||
    s.includes("consolidadora") ||
    s.includes("rextur") ||
    s.includes("sakura") ||
    s.includes("confianca") ||
    s.includes("confiança") ||
    s.includes("skyteam")
  ) {
    return "CONSOLIDATOR";
  }
  if (
    s.includes("milha") ||
    s.includes("economilha") ||
    s.includes("apiviagens") ||
    s.includes("motor aéreo sing")
  ) {
    return "MILES";
  }
  return "DIRECT";
}

export function compareAirChannels(
  airOptions: AirFlightOptionSnapshot[]
): AirChannelComparison {
  const valid = (airOptions || []).filter(
    (a) => Number(a.totalGroupPriceBrl || 0) > 0 && a.priceStatus !== "PENDING"
  );

  const pickCheapest = (list: AirFlightOptionSnapshot[]) =>
    list.length === 0
      ? null
      : [...list].sort((a, b) => a.totalGroupPriceBrl - b.totalGroupPriceBrl)[0];

  const bestMilesOption = pickCheapest(
    valid.filter((a) => classifyAirOptionChannel(a) === "MILES")
  );
  const bestConsolidatorOption = pickCheapest(
    valid.filter((a) => classifyAirOptionChannel(a) === "CONSOLIDATOR")
  );
  const bestDirectOption = pickCheapest(
    valid.filter((a) => classifyAirOptionChannel(a) === "DIRECT")
  );

  const ranked = [
    bestMilesOption
      ? { channel: "MILES" as const, label: "Milhas Sing", price: bestMilesOption.totalGroupPriceBrl }
      : null,
    bestConsolidatorOption
      ? {
          channel: "CONSOLIDATOR" as const,
          label: `Consolidadora (${bestConsolidatorOption.source})`,
          price: bestConsolidatorOption.totalGroupPriceBrl,
        }
      : null,
    bestDirectOption
      ? { channel: "DIRECT" as const, label: "Tarifa Direta / Grupo", price: bestDirectOption.totalGroupPriceBrl }
      : null,
  ]
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((a, b) => a.price - b.price);

  if (ranked.length === 0) {
    return {
      hasComparison: false,
      bestMilesOption: null,
      bestConsolidatorOption: null,
      bestDirectOption: null,
      winnerChannel: null,
      winnerLabel: "",
      savingsVsRunnerUpBrl: 0,
    };
  }

  const winner = ranked[0];
  const runnerUp = ranked[1] || null;

  return {
    hasComparison: ranked.length >= 2,
    bestMilesOption,
    bestConsolidatorOption,
    bestDirectOption,
    winnerChannel: winner.channel,
    winnerLabel: winner.label,
    savingsVsRunnerUpBrl: runnerUp ? round2(runnerUp.price - winner.price) : 0,
  };
}

/**
 * Inspeciona o status real da integração PassHub via variáveis de ambiente.
 * Quando PASSHUB_API_BASE_URL e PASSHUB_API_KEY forem configuradas na Vercel,
 * muda automaticamente para API_LIVE.
 */
export function getPasshubAdapterStatus(
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {}
): ConsolidatorAdapterStatus {
  const hasUrl = Boolean(env.PASSHUB_API_BASE_URL?.trim());
  const hasKey = Boolean(env.PASSHUB_API_KEY?.trim());
  const configuredEnvVars = [
    ...(hasUrl ? ["PASSHUB_API_BASE_URL"] : []),
    ...(hasKey ? ["PASSHUB_API_KEY"] : []),
  ];

  if (hasUrl && hasKey) {
    return {
      adapterKey: "passhub",
      name: "PassHub (Consolidadora B2B)",
      mode: "API_LIVE",
      configuredEnvVars,
      verticals: ["AIR", "HOTEL", "CAR_RENTAL", "REGULAR_BUS"],
      message:
        "Credenciais de API PassHub detectadas — pronto para consulta automatizada de voos, hotéis, carros e rodoviário.",
    };
  }

  return {
    adapterKey: "passhub",
    name: "PassHub (Consolidadora B2B)",
    mode: "HYBRID_MANUAL_READY",
    configuredEnvVars,
    verticals: ["AIR", "HOTEL", "CAR_RENTAL", "REGULAR_BUS"],
    message:
      "Modo Híbrido ativo: lance tarifas consultadas no portal PassHub (voos, hotéis, carros/Mobility e rodoviário/Buser). Assim que liberarem PASSHUB_API_BASE_URL e PASSHUB_API_KEY, o adaptador ativa automaticamente.",
  };
}

export interface CarRentalQuoteItem {
  id: string;
  logisticsPlanId: string;
  consolidatorId?: string | null;
  consolidatorName: string;
  rentalAgency: string;
  vehicleCategory: string;
  vehicleModel: string;
  pickupLocation: string;
  dropoffLocation: string;
  vehiclesCount: number;
  daysCount: number;
  dailyRateBrl: number;
  insuranceBrl: number;
  taxesFeesBrl: number;
  unlimitedKm: boolean;
  freeCancellation: boolean;
  totalCalculatedBrl: number;
  priceStatus: PriceClassification;
  availabilityDeclared: boolean;
  validUntil?: string | null;
  sourceType: "MANUAL" | "API_ADAPTER";
  conditionsNotes: string;
  revisionNumber: number;
  recordedByEmail: string;
  createdAt: string;
  updatedAt?: string;
}

export interface CarRentalCostComputation {
  valid: boolean;
  expired: boolean;
  missingPrice: boolean;
  effectiveStatus: PriceClassification;
  rentalSubtotalBrl: number;
  insuranceBrl: number;
  taxesBrl: number;
  totalBrl: number;
  costPerPassengerBrl: number;
  warnings: string[];
}

/**
 * Calcula o custo total de locação de veículos (veículos × diárias × valor diária + seguro + taxas)
 * com verificação de validade e bloqueio de preço zero (nunca trata R$ 0 como válido).
 */
export function computeCarRentalQuoteCost(params: {
  quote: Pick<
    CarRentalQuoteItem,
    | "rentalAgency"
    | "vehicleCategory"
    | "consolidatorName"
    | "vehiclesCount"
    | "daysCount"
    | "dailyRateBrl"
    | "insuranceBrl"
    | "taxesFeesBrl"
    | "priceStatus"
    | "availabilityDeclared"
    | "validUntil"
  >;
  passengersCount: number;
  nowMs?: number;
}): CarRentalCostComputation {
  const { quote } = params;
  const pax = Math.max(1, params.passengersCount);
  const vehicles = Math.max(1, Math.floor(Number(quote.vehiclesCount || 1)));
  const days = Math.max(1, Math.floor(Number(quote.daysCount || 1)));
  const daily = Math.max(0, Number(quote.dailyRateBrl || 0));
  const insurance = Math.max(0, Number(quote.insuranceBrl || 0));
  const taxes = Math.max(0, Number(quote.taxesFeesBrl || 0));

  const expired = isQuoteExpired(quote.validUntil, params.nowMs ?? Date.now());
  const rentalSubtotalBrl = round2(vehicles * days * daily);
  const totalBrl = round2(rentalSubtotalBrl + insurance + taxes);
  const missingPrice = totalBrl <= 0;
  const warnings: string[] = [];

  if (expired) {
    warnings.push(
      `Cotação de locação "${quote.rentalAgency} — ${quote.vehicleCategory}" (${quote.consolidatorName}) vencida em ${quote.validUntil}. Recotar antes de fechar.`
    );
  }
  if (missingPrice) {
    warnings.push(
      `Cotação de locação "${quote.rentalAgency}" sem valor informado — marcada como Pendente (nunca R$ 0).`
    );
  }
  if (!quote.availabilityDeclared) {
    warnings.push(
      `Disponibilidade de ${vehicles} veículo(s) (${quote.vehicleCategory}) na ${quote.rentalAgency} ainda não confirmada.`
    );
  }

  let effectiveStatus: PriceClassification = quote.priceStatus;
  if (expired || missingPrice) {
    effectiveStatus = "PENDING";
  } else if (effectiveStatus === "CONFIRMED" && !quote.availabilityDeclared) {
    effectiveStatus = "QUOTED";
  }

  return {
    valid: !expired && !missingPrice,
    expired,
    missingPrice,
    effectiveStatus,
    rentalSubtotalBrl,
    insuranceBrl: round2(insurance),
    taxesBrl: round2(taxes),
    totalBrl,
    costPerPassengerBrl: round2(totalBrl / pax),
    warnings,
  };
}
