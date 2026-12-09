/**
 * Motor de Geração, Validação de Viabilidade e Otimização de Cenários Logísticos (A..G) — v5.0.0
 *
 * Cenários cobertos (Seção 3.4):
 * - A: Avião + Ônibus rodoviário regular
 * - B: Avião + Van / Transfer privativo
 * - C: Avião + Aluguel de veículos
 * - D: Avião + Ônibus / Micro-ônibus fretado
 * - E: Ônibus direto desde a origem
 * - F: Avião para aeroporto alternativo + Transporte terrestre
 * - G: Combinação de múltiplos veículos (ex.: Van passageiros + Van carga/instrumentos, ou 2+ ônibus)
 *
 * Regra-mãe: prioriza MENOR CUSTO TOTAL OPERACIONALMENTE VIÁVEL, com tempo como critério
 * secundário de desempate. Separa estritamente Confirmados, Cotados, Estimados e Pendentes.
 */

import { allocateVehiclesForDemand, computeTotalCargoDemand } from "@/lib/logistics/capacityEngine";
import {
  computeGroundQuoteCost,
  isQuoteExpired,
  resolveCombinedClassification,
} from "@/lib/logistics/costEngine";
import type {
  AirFlightOptionSnapshot,
  EvaluatedLogisticsScenario,
  GroundModality,
  GroundQuoteItem,
  GroundVehicleTypeItem,
  LogisticsPlanItem,
  PriceClassification,
  ScenarioCode,
  ScenarioCostItem,
  ScenarioOptimizationOutput,
  TransportLegDetail,
} from "@/lib/logistics/types";

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function estimateDaysBetween(dep?: string, ret?: string): number {
  if (!dep || !ret) return 1;
  const d1 = new Date(`${dep.slice(0, 10)}T12:00:00Z`).getTime();
  const d2 = new Date(`${ret.slice(0, 10)}T12:00:00Z`).getTime();
  if (Number.isNaN(d1) || Number.isNaN(d2) || d2 < d1) return 1;
  return Math.max(1, Math.round((d2 - d1) / 86400000) + 1);
}

function modalityToScenarioCode(
  modality: GroundModality,
  isDirectOriginGround: boolean,
  isAlternativeAirport: boolean,
  isMultiVehicle: boolean
): ScenarioCode {
  if (isDirectOriginGround) return "E";
  if (isMultiVehicle) return "G";
  if (isAlternativeAirport) return "F";
  switch (modality) {
    case "REGULAR_BUS":
      return "A";
    case "VAN_TRANSFER":
      return "B";
    case "CAR_RENTAL":
      return "C";
    case "CHARTER_BUS":
      return "D";
  }
}

function pickDefaultVehicleForQuote(
  quote: GroundQuoteItem,
  vehicles: GroundVehicleTypeItem[]
): GroundVehicleTypeItem {
  if (quote.vehicleTypeId) {
    const exact = vehicles.find((v) => v.id === quote.vehicleTypeId);
    if (exact) return exact;
  }
  const byModality = vehicles.find((v) => v.modality === quote.modality && v.active);
  if (byModality) return byModality;

  return {
    id: `fallback-${quote.modality.toLowerCase()}`,
    modality: quote.modality,
    name: quote.vehicleName || quote.modality,
    passengerCapacity: quote.modality === "CAR_RENTAL" ? 4 : quote.modality === "VAN_TRANSFER" ? 15 : 44,
    checkedBagsCapacity: quote.modality === "CAR_RENTAL" ? 3 : quote.modality === "VAN_TRANSFER" ? 15 : 44,
    cargoVolumeM3: quote.modality === "CAR_RENTAL" ? 0.5 : quote.modality === "VAN_TRANSFER" ? 3.2 : 12,
    cargoWeightKg: quote.modality === "CAR_RENTAL" ? 200 : quote.modality === "VAN_TRANSFER" ? 900 : 3000,
    avgFuelKmPerLiter: 8,
    notes: "",
    active: true,
  };
}

/**
 * Avalia se a chegada do voo + margem de conexão + deslocamento terrestre respeita o horário limite do evento.
 */
function checkArrivalDeadlineFeasibility(params: {
  flightArrivalIso?: string;
  connectionBufferMinutes: number;
  groundDurationMinutes: number;
  eventArrivalDeadline?: string | null;
}): { feasible: boolean; reason?: string; estimatedEventArrivalIso?: string } {
  if (!params.flightArrivalIso || !params.eventArrivalDeadline) {
    return { feasible: true };
  }
  const arrMs = new Date(params.flightArrivalIso).getTime();
  const deadlineMs = new Date(params.eventArrivalDeadline).getTime();
  if (Number.isNaN(arrMs) || Number.isNaN(deadlineMs)) {
    return { feasible: true };
  }

  const totalArrivalMs =
    arrMs + (params.connectionBufferMinutes + params.groundDurationMinutes) * 60_000;
  const estIso = new Date(totalArrivalMs).toISOString();
  if (totalArrivalMs > deadlineMs) {
    const lateMins = Math.round((totalArrivalMs - deadlineMs) / 60_000);
    return {
      feasible: false,
      estimatedEventArrivalIso: estIso,
      reason: `Horário incompatível com o evento: chegada estimada ${lateMins} min após o limite definido (incluindo ${params.connectionBufferMinutes} min de margem de conexão + ${params.groundDurationMinutes} min de trecho terrestre).`,
    };
  }
  return { feasible: true, estimatedEventArrivalIso: estIso };
}

function buildCombinedScenarioFromAirAndGround(params: {
  plan: LogisticsPlanItem;
  air: AirFlightOptionSnapshot;
  groundQuote: GroundQuoteItem;
  vehicles: GroundVehicleTypeItem[];
  cargoSupportQuote?: GroundQuoteItem | null;
  nowMs: number;
  version: number;
}): EvaluatedLogisticsScenario {
  const { plan, air, groundQuote, vehicles, cargoSupportQuote, nowMs, version } = params;
  const pax = Math.max(1, plan.passengersCount);
  const daysCount = estimateDaysBetween(plan.departureDate, plan.returnDate);
  const cargoDemand = computeTotalCargoDemand({
    passengersCount: pax,
    checkedBagsCount: plan.checkedBagsCount,
    specialBagsCount: plan.specialBagsCount,
    instruments: plan.instruments,
  });

  const primaryVehicle = pickDefaultVehicleForQuote(groundQuote, vehicles);
  const cargoSupportVehicle =
    vehicles.find((v) => v.id === "veh-van-cargo" && v.active) ||
    vehicles.find((v) => v.cargoVolumeM3 >= 8 && v.passengerCapacity <= 4 && v.active) ||
    null;

  const allocation = allocateVehiclesForDemand({
    primaryVehicle,
    demand: {
      passengersCount: pax,
      checkedBagsCount: plan.checkedBagsCount,
      specialBagsCount: plan.specialBagsCount,
      instruments: plan.instruments,
    },
    cargoSupportVehicle,
    allowMultipleVehicles: true,
  });

  const infeasibilityReasons: string[] = [];
  const warnings: string[] = [];

  // 1. Validação de capacidade aérea (assentos disponíveis se informado)
  if (
    typeof air.availableSeats === "number" &&
    air.availableSeats >= 0 &&
    air.availableSeats < pax
  ) {
    infeasibilityReasons.push(
      `Voo ${air.flightCode} possui apenas ${air.availableSeats} assento(s) disponível(is) para ${pax} passageiros.`
    );
  }

  // 2. Validação de validade da tarifa aérea
  const airExpired = isQuoteExpired(air.validUntil, nowMs);
  if (airExpired) {
    infeasibilityReasons.push(`Tarifa aérea ${air.flightCode} vencida.`);
  }

  // 3. Validação obrigatória de instrumentos no transporte aéreo (Seção 3.2)
  if (cargoDemand.instrumentsCount > 0 || plan.specialBagsCount > 0) {
    warnings.push(
      `Instrumentos/bagagens especiais (${cargoDemand.instrumentsCount} instr. / ${plan.specialBagsCount} esp.): não presumir aceitação ou inclusão na franquia aérea — confirmar regras e taxas com ${air.airline}.`
    );
  }

  // 4. Validação de capacidade terrestre (passageiros + carga separados)
  if (!allocation.feasible) {
    infeasibilityReasons.push(...allocation.reasons);
  }

  // 5. Validação de horário limite de chegada ao evento
  const deadlineCheck = checkArrivalDeadlineFeasibility({
    flightArrivalIso: air.arrivalIso,
    connectionBufferMinutes: plan.connectionBufferMinutes,
    groundDurationMinutes: groundQuote.durationMinutes || 60,
    eventArrivalDeadline: plan.eventArrivalDeadline,
  });
  if (!deadlineCheck.feasible && deadlineCheck.reason) {
    infeasibilityReasons.push(deadlineCheck.reason);
  }

  // 6. Cálculo de custos (Aéreo + Terrestre principal + Veículo de carga se Cenário G)
  const primaryAlloc = allocation.allocations[0];
  const supportAlloc = allocation.allocations.find((a) => a.role === "CARGO_SUPPORT");
  const isMultiVehicle =
    Boolean(supportAlloc) || (primaryAlloc && primaryAlloc.quantity > 1);

  const groundCalc = computeGroundQuoteCost({
    quote: groundQuote,
    passengersCount: pax,
    vehiclesNeeded: primaryAlloc ? primaryAlloc.quantity : 1,
    tripType: plan.tripType,
    distanceKmOneWay: groundQuote.distanceKm || 60,
    daysCount,
    nowMs,
  });
  warnings.push(...groundCalc.warnings);
  if (groundCalc.expired) {
    infeasibilityReasons.push(
      `Cotação terrestre vencida (${groundQuote.providerName}) — não pode ser usada como válida.`
    );
  }

  const statuses: PriceClassification[] = [
    airExpired || air.totalGroupPriceBrl <= 0 ? "PENDING" : air.priceStatus,
    groundCalc.effectiveStatus,
  ];

  const costItems: ScenarioCostItem[] = [];
  const airCostBrl = round2(Math.max(0, Number(air.totalGroupPriceBrl || 0)));

  if (airCostBrl > 0) {
    costItems.push({
      category: "AIR_TICKETS",
      label: `Passagens Aéreas (${air.airline} ${air.flightCode} • ${air.originIata} → ${air.destinationIata}${
        plan.tripType === "ROUND_TRIP" ? " • Ida e Volta" : ""
      })`,
      amountBrl: airCostBrl,
      currency: "BRL",
      source: air.source || "Motor Aéreo Sing (APIVIAGENS/EconoMilha)",
      status: airExpired ? "PENDING" : air.priceStatus,
      inclusionRule: `${pax} passageiro(s); ${air.checkedBagsIncludedPerPax} mala(s) despachada(s)/pax inclusa(s)`,
      quotedAt: plan.updatedAt || plan.createdAt,
      validUntil: air.validUntil,
    });
  } else {
    warnings.push("Preço aéreo ausente — cenário marcado como Pendente.");
  }

  costItems.push(...groundCalc.costItems);

  let supportCostBrl = 0;
  if (supportAlloc) {
    if (cargoSupportQuote) {
      const supCalc = computeGroundQuoteCost({
        quote: cargoSupportQuote,
        passengersCount: 1,
        vehiclesNeeded: supportAlloc.quantity,
        tripType: plan.tripType,
        distanceKmOneWay: groundQuote.distanceKm || 60,
        daysCount,
        nowMs,
      });
      supportCostBrl = supCalc.totalBrl;
      costItems.push(...supCalc.costItems);
      statuses.push(supCalc.effectiveStatus);
      warnings.push(...supCalc.warnings);
      if (supCalc.expired) {
        infeasibilityReasons.push("Cotação do veículo de apoio/carga vencida.");
      }
    } else {
      // Sem cotação de furgão de carga -> NUNCA assumir R$ 0! Marca cenário como PENDING
      statuses.push("PENDING");
      warnings.push(
        `Necessário ${supportAlloc.quantity}x ${supportAlloc.vehicle.name} para carga/instrumentos (${cargoDemand.requiredVolumeM3} m³ / ${cargoDemand.requiredWeightKg} kg), mas não há cotação cadastrada — cenário marcado como Pendente (nunca R$ 0).`
      );
    }
  }

  const groundBaseCostBrl = round2(groundCalc.baseGroundBrl + supportCostBrl);
  const additionalCostBrl = round2(
    groundCalc.fuelBrl + groundCalc.tollsBrl + groundCalc.parkingBrl + groundCalc.taxesBrl
  );

  const marginPct = Math.max(0, Math.min(50, Number(plan.groundMarginPercent || 0)));
  const marginBrl =
    groundBaseCostBrl + additionalCostBrl > 0 && marginPct > 0
      ? round2(((groundBaseCostBrl + additionalCostBrl) * marginPct) / 100)
      : 0;

  const classification = resolveCombinedClassification(statuses);

  if (marginBrl > 0) {
    costItems.push({
      category: "SING_MARGIN",
      label: `Gestão & Operação Logística Terrestre (${marginPct}%)`,
      amountBrl: marginBrl,
      currency: "BRL",
      source: "Regra Comercial Sing Turismo",
      status: classification,
      inclusionRule: `${marginPct}% sobre serviços terrestres`,
      quotedAt: plan.updatedAt || plan.createdAt,
    });
  }

  const totalCostBrl = round2(airCostBrl + groundBaseCostBrl + additionalCostBrl + marginBrl);
  const costPerPassengerBrl = round2(totalCostBrl / pax);

  const totalDurationMinutes =
    Number(air.durationMinutes || 0) +
    Number(plan.connectionBufferMinutes || 90) +
    Number(groundQuote.durationMinutes || 0);

  const isAlternativeAirport = Boolean(air.isAlternativeAirport);
  const scenarioCode = modalityToScenarioCode(
    groundQuote.modality,
    false,
    isAlternativeAirport,
    Boolean(isMultiVehicle)
  );

  const vehiclesSummary = allocation.allocations
    .map((a) => `${a.quantity}x ${a.vehicle.name}`)
    .join(" + ");

  const legs: TransportLegDetail[] = [
    {
      order: 1,
      direction: "OUTBOUND",
      mode: "AIR",
      originLabel: air.originIata,
      destinationLabel: air.destinationIata,
      providerName: air.airline,
      vehicleOrFlight: `${air.airline} ${air.flightCode}`,
      departureIso: air.departureIso,
      arrivalIso: air.arrivalIso,
      durationMinutes: air.durationMinutes,
      priceStatus: airExpired ? "PENDING" : air.priceStatus,
      validUntil: air.validUntil,
    },
    {
      order: 2,
      direction: "OUTBOUND",
      mode: groundQuote.modality,
      originLabel: groundQuote.originLabel || air.destinationIata,
      destinationLabel: groundQuote.destinationLabel || plan.eventCity,
      providerName: groundQuote.providerName,
      vehicleOrFlight: vehiclesSummary,
      vehiclesCount: allocation.allocations.reduce((s, a) => s + a.quantity, 0),
      distanceKm: groundQuote.distanceKm,
      durationMinutes: groundQuote.durationMinutes,
      priceStatus: groundCalc.effectiveStatus,
      validUntil: groundQuote.validUntil,
    },
  ];

  if (plan.tripType === "ROUND_TRIP") {
    legs.push(
      {
        order: 3,
        direction: "RETURN",
        mode: groundQuote.modality,
        originLabel: groundQuote.destinationLabel || plan.eventCity,
        destinationLabel: groundQuote.originLabel || air.destinationIata,
        providerName: groundQuote.providerName,
        vehicleOrFlight: vehiclesSummary,
        vehiclesCount: allocation.allocations.reduce((s, a) => s + a.quantity, 0),
        distanceKm: groundQuote.distanceKm,
        durationMinutes: groundQuote.durationMinutes,
        priceStatus: groundCalc.effectiveStatus,
        validUntil: groundQuote.validUntil,
      },
      {
        order: 4,
        direction: "RETURN",
        mode: "AIR",
        originLabel: air.destinationIata,
        destinationLabel: air.originIata,
        providerName: air.airline,
        vehicleOrFlight: `${air.airline} (Volta)`,
        departureIso: air.returnDepartureIso,
        arrivalIso: air.returnArrivalIso,
        durationMinutes: air.returnDurationMinutes || air.durationMinutes,
        priceStatus: airExpired ? "PENDING" : air.priceStatus,
        validUntil: air.validUntil,
      }
    );
  }

  return {
    id: `scn-${scenarioCode.toLowerCase()}-${air.id}-${groundQuote.id}`,
    logisticsPlanId: plan.id,
    scenarioCode,
    title: `Cenário ${scenarioCode}: Avião (${air.originIata}→${air.destinationIata}) + ${vehiclesSummary}`,
    compositionSummary: `${air.airline} ${air.flightCode} + ${vehiclesSummary} (${groundQuote.providerName})`,
    version,
    legs,
    costItems,
    airCostBrl,
    groundCostBrl: groundBaseCostBrl,
    additionalCostBrl,
    marginBrl,
    totalCostBrl,
    costPerPassengerBrl,
    totalDurationMinutes,
    classification,
    isFeasible: infeasibilityReasons.length === 0,
    infeasibilityReasons,
    warnings,
    isRecommended: false,
    vehiclesSummary,
    expiresAt: groundQuote.validUntil || air.validUntil || null,
  };
}

function buildDirectGroundScenario(params: {
  plan: LogisticsPlanItem;
  groundQuote: GroundQuoteItem;
  vehicles: GroundVehicleTypeItem[];
  cargoSupportQuote?: GroundQuoteItem | null;
  nowMs: number;
  version: number;
}): EvaluatedLogisticsScenario {
  const { plan, groundQuote, vehicles, cargoSupportQuote, nowMs, version } = params;
  const pax = Math.max(1, plan.passengersCount);
  const daysCount = estimateDaysBetween(plan.departureDate, plan.returnDate);
  const primaryVehicle = pickDefaultVehicleForQuote(groundQuote, vehicles);
  const cargoSupportVehicle =
    vehicles.find((v) => v.id === "veh-van-cargo" && v.active) || null;

  const allocation = allocateVehiclesForDemand({
    primaryVehicle,
    demand: {
      passengersCount: pax,
      checkedBagsCount: plan.checkedBagsCount,
      specialBagsCount: plan.specialBagsCount,
      instruments: plan.instruments,
    },
    cargoSupportVehicle,
    allowMultipleVehicles: true,
  });

  const infeasibilityReasons: string[] = [];
  const warnings: string[] = [];
  if (!allocation.feasible) {
    infeasibilityReasons.push(...allocation.reasons);
  }

  const primaryAlloc = allocation.allocations[0];
  const supportAlloc = allocation.allocations.find((a) => a.role === "CARGO_SUPPORT");
  const isMultiVehicle = Boolean(supportAlloc) || (primaryAlloc && primaryAlloc.quantity > 1);

  const groundCalc = computeGroundQuoteCost({
    quote: groundQuote,
    passengersCount: pax,
    vehiclesNeeded: primaryAlloc ? primaryAlloc.quantity : 1,
    tripType: plan.tripType,
    distanceKmOneWay: groundQuote.distanceKm || 400,
    daysCount,
    nowMs,
  });
  warnings.push(...groundCalc.warnings);
  if (groundCalc.expired) {
    infeasibilityReasons.push(`Cotação terrestre direta vencida (${groundQuote.providerName}).`);
  }

  const statuses: PriceClassification[] = [groundCalc.effectiveStatus];
  const costItems: ScenarioCostItem[] = [...groundCalc.costItems];
  let supportCostBrl = 0;

  if (supportAlloc) {
    if (cargoSupportQuote) {
      const supCalc = computeGroundQuoteCost({
        quote: cargoSupportQuote,
        passengersCount: 1,
        vehiclesNeeded: supportAlloc.quantity,
        tripType: plan.tripType,
        distanceKmOneWay: groundQuote.distanceKm || 400,
        daysCount,
        nowMs,
      });
      supportCostBrl = supCalc.totalBrl;
      costItems.push(...supCalc.costItems);
      statuses.push(supCalc.effectiveStatus);
      warnings.push(...supCalc.warnings);
    } else {
      statuses.push("PENDING");
      warnings.push(
        `Necessário ${supportAlloc.quantity}x ${supportAlloc.vehicle.name} para carga/instrumentos, mas falta cotação — cenário marcado como Pendente.`
      );
    }
  }

  const groundCostBrl = round2(groundCalc.baseGroundBrl + supportCostBrl);
  const additionalCostBrl = round2(
    groundCalc.fuelBrl + groundCalc.tollsBrl + groundCalc.parkingBrl + groundCalc.taxesBrl
  );
  const marginPct = Math.max(0, Math.min(50, Number(plan.groundMarginPercent || 0)));
  const marginBrl =
    groundCostBrl + additionalCostBrl > 0 && marginPct > 0
      ? round2(((groundCostBrl + additionalCostBrl) * marginPct) / 100)
      : 0;
  const classification = resolveCombinedClassification(statuses);

  if (marginBrl > 0) {
    costItems.push({
      category: "SING_MARGIN",
      label: `Gestão & Operação Logística Terrestre (${marginPct}%)`,
      amountBrl: marginBrl,
      currency: "BRL",
      source: "Regra Comercial Sing Turismo",
      status: classification,
      inclusionRule: `${marginPct}% sobre serviços terrestres`,
      quotedAt: plan.updatedAt || plan.createdAt,
    });
  }

  const totalCostBrl = round2(groundCostBrl + additionalCostBrl + marginBrl);
  const scenarioCode: ScenarioCode = isMultiVehicle ? "G" : "E";
  const vehiclesSummary = allocation.allocations
    .map((a) => `${a.quantity}x ${a.vehicle.name}`)
    .join(" + ");

  const legs: TransportLegDetail[] = [
    {
      order: 1,
      direction: "OUTBOUND",
      mode: groundQuote.modality,
      originLabel: groundQuote.originLabel || plan.originCity,
      destinationLabel: groundQuote.destinationLabel || plan.eventCity,
      providerName: groundQuote.providerName,
      vehicleOrFlight: vehiclesSummary,
      vehiclesCount: allocation.allocations.reduce((s, a) => s + a.quantity, 0),
      distanceKm: groundQuote.distanceKm,
      durationMinutes: groundQuote.durationMinutes,
      priceStatus: groundCalc.effectiveStatus,
      validUntil: groundQuote.validUntil,
    },
  ];
  if (plan.tripType === "ROUND_TRIP") {
    legs.push({
      order: 2,
      direction: "RETURN",
      mode: groundQuote.modality,
      originLabel: groundQuote.destinationLabel || plan.eventCity,
      destinationLabel: groundQuote.originLabel || plan.originCity,
      providerName: groundQuote.providerName,
      vehicleOrFlight: vehiclesSummary,
      vehiclesCount: allocation.allocations.reduce((s, a) => s + a.quantity, 0),
      distanceKm: groundQuote.distanceKm,
      durationMinutes: groundQuote.durationMinutes,
      priceStatus: groundCalc.effectiveStatus,
      validUntil: groundQuote.validUntil,
    });
  }

  return {
    id: `scn-${scenarioCode.toLowerCase()}-direct-${groundQuote.id}`,
    logisticsPlanId: plan.id,
    scenarioCode,
    title: `Cenário ${scenarioCode}: Terrestre Direto da Origem (${vehiclesSummary})`,
    compositionSummary: `${vehiclesSummary} direto (${groundQuote.providerName})`,
    version,
    legs,
    costItems,
    airCostBrl: 0,
    groundCostBrl,
    additionalCostBrl,
    marginBrl,
    totalCostBrl,
    costPerPassengerBrl: round2(totalCostBrl / pax),
    totalDurationMinutes: groundQuote.durationMinutes,
    classification,
    isFeasible: infeasibilityReasons.length === 0,
    infeasibilityReasons,
    warnings,
    isRecommended: false,
    vehiclesSummary,
    expiresAt: groundQuote.validUntil || null,
  };
}

/**
 * Gera, valida, classifica e ordena todos os cenários possíveis (A–G).
 */
export function optimizeLogisticsScenarios(params: {
  plan: LogisticsPlanItem;
  airOptions: AirFlightOptionSnapshot[];
  groundQuotes: GroundQuoteItem[];
  vehicles: GroundVehicleTypeItem[];
  nowMs?: number;
  version?: number;
}): ScenarioOptimizationOutput {
  const { plan, airOptions, groundQuotes, vehicles } = params;
  const nowMs = params.nowMs ?? Date.now();
  const version = params.version ?? 1;

  const cargoSupportQuote =
    groundQuotes.find(
      (q) =>
        q.vehicleTypeId === "veh-van-cargo" ||
        q.vehicleName.toLowerCase().includes("carga") ||
        q.vehicleName.toLowerCase().includes("furgão")
    ) || null;

  const generated: EvaluatedLogisticsScenario[] = [];

  // Identifica cotações terrestres diretas da origem (sem aeroporto destino vinculado) vs transfer de aeroporto
  const airportGroundQuotes = groundQuotes.filter(
    (q) =>
      q.vehicleTypeId !== "veh-van-cargo" &&
      (Boolean(q.originIata) || Boolean(q.destinationIata))
  );
  const directOriginGroundQuotes = groundQuotes.filter(
    (q) =>
      q.vehicleTypeId !== "veh-van-cargo" &&
      !q.originIata &&
      !q.destinationIata
  );

  // 1. Cenários Combinados (A, B, C, D, F, G): Aéreo + Terrestre a partir do aeroporto de chegada
  for (const air of airOptions) {
    const matchingGround = airportGroundQuotes.filter(
      (q) =>
        !q.originIata ||
        q.originIata.toUpperCase() === air.destinationIata.toUpperCase()
    );

    if (matchingGround.length === 0) {
      // Sem cotação terrestre para este aeroporto -> cria cenário PENDENTE explícito (nunca custo zero!)
      generated.push({
        id: `scn-pending-${air.id}`,
        logisticsPlanId: plan.id,
        scenarioCode: air.isAlternativeAirport ? "F" : "B",
        title: `Pendente: Avião (${air.originIata}→${air.destinationIata}) + Trecho Terrestre sem cotação`,
        compositionSummary: `${air.airline} ${air.flightCode} + Transporte terrestre pendente de cotação`,
        version,
        legs: [
          {
            order: 1,
            direction: "OUTBOUND",
            mode: "AIR",
            originLabel: air.originIata,
            destinationLabel: air.destinationIata,
            providerName: air.airline,
            vehicleOrFlight: `${air.airline} ${air.flightCode}`,
            departureIso: air.departureIso,
            arrivalIso: air.arrivalIso,
            durationMinutes: air.durationMinutes,
            priceStatus: air.priceStatus,
            validUntil: air.validUntil,
          },
        ],
        costItems: [
          {
            category: "AIR_TICKETS",
            label: `Passagens Aéreas (${air.airline} ${air.flightCode})`,
            amountBrl: round2(air.totalGroupPriceBrl),
            currency: "BRL",
            source: air.source || "Motor Aéreo Sing",
            status: air.priceStatus,
            inclusionRule: `${plan.passengersCount} pax`,
            quotedAt: plan.updatedAt || plan.createdAt,
            validUntil: air.validUntil,
          },
        ],
        airCostBrl: round2(air.totalGroupPriceBrl),
        groundCostBrl: 0,
        additionalCostBrl: 0,
        marginBrl: 0,
        totalCostBrl: 0, // incompleto -> nunca anunciar valor parcial como total fechado!
        costPerPassengerBrl: 0,
        totalDurationMinutes: air.durationMinutes,
        classification: "PENDING",
        isFeasible: true,
        infeasibilityReasons: [],
        warnings: [
          `Falta cotação terrestre para o trecho ${air.destinationIata} → ${plan.eventCity}. Ausência de preço nunca é tratada como R$ 0.`,
        ],
        isRecommended: false,
        vehiclesSummary: "Pendente de cotação terrestre",
        expiresAt: air.validUntil || null,
      });
      continue;
    }

    for (const gq of matchingGround) {
      generated.push(
        buildCombinedScenarioFromAirAndGround({
          plan,
          air,
          groundQuote: gq,
          vehicles,
          cargoSupportQuote,
          nowMs,
          version,
        })
      );
    }
  }

  // 2. Cenários Terrestres Diretos desde a Origem (E / G)
  for (const dq of directOriginGroundQuotes) {
    generated.push(
      buildDirectGroundScenario({
        plan,
        groundQuote: dq,
        vehicles,
        cargoSupportQuote,
        nowMs,
        version,
      })
    );
  }

  const sortByCostThenTime = (
    a: EvaluatedLogisticsScenario,
    b: EvaluatedLogisticsScenario
  ) => {
    if (a.totalCostBrl !== b.totalCostBrl) return a.totalCostBrl - b.totalCostBrl;
    return a.totalDurationMinutes - b.totalDurationMinutes;
  };

  // Elimina cenários estritamente dominados dentro do mesmo grupo de classificação
  const pruneDominated = (
    list: EvaluatedLogisticsScenario[]
  ): EvaluatedLogisticsScenario[] => {
    const sorted = [...list].sort(sortByCostThenTime);
    return sorted.filter((cand, idx) => {
      for (let i = 0; i < idx; i++) {
        const better = sorted[i];
        if (
          better.scenarioCode === cand.scenarioCode &&
          better.totalCostBrl <= cand.totalCostBrl &&
          better.totalDurationMinutes <= cand.totalDurationMinutes &&
          better.id !== cand.id
        ) {
          return false;
        }
      }
      return true;
    });
  };

  const feasible = generated.filter((s) => s.isFeasible);
  const infeasibleScenarios = generated.filter((s) => !s.isFeasible);

  const confirmedScenarios = pruneDominated(
    feasible.filter((s) => s.classification === "CONFIRMED")
  );
  const quotedScenarios = pruneDominated(
    feasible.filter((s) => s.classification === "QUOTED")
  );
  const estimatedScenarios = pruneDominated(
    feasible.filter((s) => s.classification === "ESTIMATED")
  );
  const pendingScenarios = feasible
    .filter((s) => s.classification === "PENDING")
    .sort(sortByCostThenTime);

  // Regra Seção 7.3: primeira recomendação SOMENTE entre viáveis com TODOS componentes CONFIRMADOS!
  let recommendedConfirmed: EvaluatedLogisticsScenario | null = null;
  if (confirmedScenarios.length > 0) {
    confirmedScenarios[0].isRecommended = true;
    recommendedConfirmed = confirmedScenarios[0];
  }

  return {
    recommendedConfirmed,
    confirmedScenarios,
    quotedScenarios,
    estimatedScenarios,
    pendingScenarios,
    infeasibleScenarios,
    allScenarios: [
      ...confirmedScenarios,
      ...quotedScenarios,
      ...estimatedScenarios,
      ...pendingScenarios,
      ...infeasibleScenarios,
    ],
  };
}
