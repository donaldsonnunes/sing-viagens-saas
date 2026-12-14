import test from "node:test";
import assert from "node:assert/strict";
import {
  allocateVehiclesForDemand,
  computeTotalCargoDemand,
} from "@/lib/logistics/capacityEngine";
import {
  computeGroundQuoteCost,
  isQuoteExpired,
  resolveCombinedClassification,
} from "@/lib/logistics/costEngine";
import {
  calculateRoadRoute,
  findNearbyAlternativeAirports,
  geocodeLocation,
} from "@/lib/logistics/geoService";
import { optimizeLogisticsScenarios } from "@/lib/logistics/scenarioOptimizer";
import type {
  AirFlightOptionSnapshot,
  GroundQuoteItem,
  GroundVehicleTypeItem,
  LogisticsPlanItem,
} from "@/lib/logistics/types";

const STANDARD_VEHICLES: GroundVehicleTypeItem[] = [
  {
    id: "veh-sedan",
    modality: "CAR_RENTAL",
    name: "Carro Sedan / Executivo (4L)",
    passengerCapacity: 4,
    checkedBagsCapacity: 3,
    cargoVolumeM3: 0.48,
    cargoWeightKg: 180,
    avgFuelKmPerLiter: 12,
    notes: "",
    active: true,
  },
  {
    id: "veh-suv",
    modality: "CAR_RENTAL",
    name: "SUV / Minivan (7L)",
    passengerCapacity: 6,
    checkedBagsCapacity: 5,
    cargoVolumeM3: 0.85,
    cargoWeightKg: 320,
    avgFuelKmPerLiter: 10,
    notes: "",
    active: true,
  },
  {
    id: "veh-van-15",
    modality: "VAN_TRANSFER",
    name: "Van Executiva 15 Lugares",
    passengerCapacity: 15,
    checkedBagsCapacity: 15,
    cargoVolumeM3: 3.2,
    cargoWeightKg: 950,
    avgFuelKmPerLiter: 9,
    notes: "",
    active: true,
  },
  {
    id: "veh-van-cargo",
    modality: "VAN_TRANSFER",
    name: "Van Furgão Carga / Instrumentos",
    passengerCapacity: 2,
    checkedBagsCapacity: 40,
    cargoVolumeM3: 10.5,
    cargoWeightKg: 1400,
    avgFuelKmPerLiter: 8.5,
    notes: "Apoio exclusivo de instrumentos",
    active: true,
  },
  {
    id: "veh-micro-28",
    modality: "CHARTER_BUS",
    name: "Micro-ônibus Executivo 28 Lugares",
    passengerCapacity: 28,
    checkedBagsCapacity: 28,
    cargoVolumeM3: 6.5,
    cargoWeightKg: 1800,
    avgFuelKmPerLiter: 6,
    notes: "",
    active: true,
  },
  {
    id: "veh-bus-46",
    modality: "CHARTER_BUS",
    name: "Ônibus Rodoviário Fretado 46 Lugares",
    passengerCapacity: 46,
    checkedBagsCapacity: 55,
    cargoVolumeM3: 15,
    cargoWeightKg: 3800,
    avgFuelKmPerLiter: 3.5,
    notes: "",
    active: true,
  },
  {
    id: "veh-regular-bus",
    modality: "REGULAR_BUS",
    name: "Ônibus Rodoviário Regular (Linha)",
    passengerCapacity: 44,
    checkedBagsCapacity: 44,
    cargoVolumeM3: 8,
    cargoWeightKg: 1800,
    avgFuelKmPerLiter: 3.5,
    notes: "",
    active: true,
  },
];

const FUTURE_VALID_UNTIL = "2027-12-31T23:59:00-03:00";
const PAST_EXPIRED_UNTIL = "2024-01-01T10:00:00-03:00";

function makePlan(overrides: Partial<LogisticsPlanItem> = {}): LogisticsPlanItem {
  return {
    id: "plan-test-1",
    title: "Turnê Teste Sing",
    customerName: "Banda Horizonte",
    customerWhatsapp: "11998007464",
    customerEmail: "produtor@bandahorizonte.com.br",
    originCity: "São Paulo, SP",
    originAddress: "",
    eventName: "Festival Nacional",
    eventCity: "Barretos, SP",
    eventAddress: "Parque do Peão",
    tripType: "ROUND_TRIP",
    departureDate: "2027-08-20",
    returnDate: "2027-08-22",
    eventArrivalDeadline: "2027-08-20T18:00:00-03:00",
    connectionBufferMinutes: 90,
    airportSearchRadiusKm: 200,
    passengersCount: 5,
    checkedBagsCount: 5,
    specialBagsCount: 0,
    instruments: [],
    flexibilityNotes: "",
    groundMarginPercent: 10,
    airOptionsSnapshot: [],
    status: "EM_COTACAO",
    createdByEmail: "admin@singviagens.com.br",
    createdAt: "2026-12-09T12:00:00Z",
    updatedAt: "2026-12-09T12:00:00Z",
    ...overrides,
  };
}

function makeAir(overrides: Partial<AirFlightOptionSnapshot> = {}): AirFlightOptionSnapshot {
  return {
    id: "air-1",
    airline: "LATAM",
    flightCode: "LA3418",
    originIata: "GRU",
    destinationIata: "RAO",
    departureIso: "2027-08-20T09:00:00-03:00",
    arrivalIso: "2027-08-20T10:15:00-03:00",
    durationMinutes: 75,
    totalGroupPriceBrl: 4500,
    priceStatus: "CONFIRMED",
    checkedBagsIncludedPerPax: 1,
    source: "Motor Aéreo Sing",
    isAlternativeAirport: false,
    ...overrides,
  };
}

function makeGroundQuote(overrides: Partial<GroundQuoteItem> = {}): GroundQuoteItem {
  return {
    id: "gqt-1",
    logisticsPlanId: "plan-test-1",
    providerName: "TransEvento Brasil",
    vehicleTypeId: "veh-van-15",
    vehicleName: "Van Executiva 15 Lugares",
    modality: "VAN_TRANSFER",
    originLabel: "Aeroporto RAO",
    destinationLabel: "Parque do Peão, Barretos",
    originIata: "RAO",
    distanceKm: 130,
    durationMinutes: 110,
    pricingModel: "FIXED_PACKAGE",
    vehiclesQuantity: 1,
    daysCount: 3,
    unitPriceBrl: 0,
    basePriceBrl: 2200,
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
    totalCalculatedBrl: 2200,
    priceStatus: "CONFIRMED",
    availabilityDeclared: true,
    validUntil: FUTURE_VALID_UNTIL,
    sourceType: "MANUAL",
    sourceChannel: "WHATSAPP",
    conditionsNotes: "",
    revisionNumber: 1,
    recordedByEmail: "admin@singviagens.com.br",
    createdAt: "2026-12-09T12:00:00Z",
    ...overrides,
  };
}

// =========================================================================
// CASO 1: 5 passageiros — comparar carro vs van vs transfer
// =========================================================================
test("Logística Caso 1: 5 passageiros compara carro (SUV) vs van vs transfer e recomenda menor custo confirmado", () => {
  const plan = makePlan({ passengersCount: 5, checkedBagsCount: 5 });
  const air = makeAir({ totalGroupPriceBrl: 4000 });
  const qSuv = makeGroundQuote({
    id: "q-suv",
    vehicleTypeId: "veh-suv",
    vehicleName: "SUV 7L",
    modality: "CAR_RENTAL",
    pricingModel: "PER_DAY",
    unitPriceBrl: 350,
    daysCount: 3,
    fuelCostBrl: 220,
    tollCostBrl: 80,
    includesFuel: false,
    includesTolls: false,
    includesRoundTrip: true,
  });
  const qVan = makeGroundQuote({
    id: "q-van",
    vehicleTypeId: "veh-van-15",
    modality: "VAN_TRANSFER",
    basePriceBrl: 2400,
  });

  const result = optimizeLogisticsScenarios({
    plan,
    airOptions: [air],
    groundQuotes: [qSuv, qVan],
    vehicles: STANDARD_VEHICLES,
  });

  assert.equal(result.confirmedScenarios.length, 2);
  assert.ok(result.recommendedConfirmed, "Deve recomendar o menor cenário confirmado");
  assert.equal(result.recommendedConfirmed!.scenarioCode, "C"); // Carro (SUV) mais barato que Van
  assert.ok(result.recommendedConfirmed!.totalCostBrl < result.confirmedScenarios[1].totalCostBrl);
});

// =========================================================================
// CASO 2: 15 passageiros — comparar van vs micro-ônibus vs múltiplos veículos
// =========================================================================
test("Logística Caso 2: 15 passageiros compara van (1x) vs micro-ônibus (1x) vs múltiplos carros", () => {
  const plan = makePlan({ passengersCount: 15, checkedBagsCount: 15 });
  const air = makeAir({ totalGroupPriceBrl: 12000 });

  const qVan = makeGroundQuote({
    id: "q-van-15",
    vehicleTypeId: "veh-van-15",
    modality: "VAN_TRANSFER",
    basePriceBrl: 2600,
  });
  const qMicro = makeGroundQuote({
    id: "q-micro-28",
    vehicleTypeId: "veh-micro-28",
    modality: "CHARTER_BUS",
    basePriceBrl: 3800,
  });
  const qSuvMulti = makeGroundQuote({
    id: "q-suv-multi",
    vehicleTypeId: "veh-suv",
    modality: "CAR_RENTAL",
    pricingModel: "PER_VEHICLE",
    unitPriceBrl: 1300,
    includesRoundTrip: true,
  });

  const result = optimizeLogisticsScenarios({
    plan,
    airOptions: [air],
    groundQuotes: [qVan, qMicro, qSuvMulti],
    vehicles: STANDARD_VEHICLES,
  });

  assert.equal(result.confirmedScenarios.length, 3);
  assert.equal(result.recommendedConfirmed?.scenarioCode, "B"); // 1 Van 15L mais econômica
  const multiScenario = result.confirmedScenarios.find((s) => s.scenarioCode === "G");
  assert.ok(multiScenario, "Múltiplos SUVs para 15 pax devem ser classificados como Cenário G");
  assert.match(multiScenario!.vehiclesSummary, /3x SUV/);
});

// =========================================================================
// CASO 3: 30 passageiros — fretamento vs ônibus regular vs rodoviário direto
// =========================================================================
test("Logística Caso 3: 30 passageiros compara fretamento vs ônibus regular vs rodoviário direto (Cenário E)", () => {
  const plan = makePlan({ passengersCount: 30, checkedBagsCount: 30 });
  const air = makeAir({ totalGroupPriceBrl: 28000 });

  const qCharterAirport = makeGroundQuote({
    id: "q-bus-airport",
    vehicleTypeId: "veh-bus-46",
    modality: "CHARTER_BUS",
    originIata: "RAO",
    basePriceBrl: 4800,
  });
  const qRegularBus = makeGroundQuote({
    id: "q-reg-bus",
    vehicleTypeId: "veh-regular-bus",
    modality: "REGULAR_BUS",
    originIata: "RAO",
    pricingModel: "PER_PASSENGER",
    unitPriceBrl: 90,
    includesRoundTrip: false,
  });
  const qDirectCharter = makeGroundQuote({
    id: "q-direct-bus",
    vehicleTypeId: "veh-bus-46",
    modality: "CHARTER_BUS",
    originIata: "",
    originLabel: "São Paulo, SP",
    destinationLabel: "Barretos, SP",
    distanceKm: 430,
    durationMinutes: 340,
    basePriceBrl: 11500,
    includesRoundTrip: true,
  });

  const result = optimizeLogisticsScenarios({
    plan,
    airOptions: [air],
    groundQuotes: [qCharterAirport, qRegularBus, qDirectCharter],
    vehicles: STANDARD_VEHICLES,
  });

  const directE = result.confirmedScenarios.find((s) => s.scenarioCode === "E");
  assert.ok(directE, "Deve gerar Cenário E (rodoviário direto desde a origem)");
  assert.equal(result.recommendedConfirmed?.scenarioCode, "E");
  assert.ok(
    directE!.totalCostBrl < 20000,
    "Ônibus fretado direto para 30 pax deve ser muito mais barato que aéreo + transfer"
  );
});

// =========================================================================
// CASO 4: 50 passageiros — distribuição em múltiplos veículos e custo por grupo
// =========================================================================
test("Logística Caso 4: 50 passageiros exige 2 ônibus (46L cada) e calcula custo por passageiro corretamente", () => {
  const plan = makePlan({ passengersCount: 50, checkedBagsCount: 50 });
  const bus46 = STANDARD_VEHICLES.find((v) => v.id === "veh-bus-46")!;

  const alloc = allocateVehiclesForDemand({
    primaryVehicle: bus46,
    demand: {
      passengersCount: 50,
      checkedBagsCount: 50,
      specialBagsCount: 0,
      instruments: [],
    },
  });

  assert.equal(alloc.feasible, true);
  assert.equal(alloc.allocations[0].quantity, 2);
  assert.equal(alloc.totalPassengerCapacity, 92);

  const qDirectBus = makeGroundQuote({
    id: "q-bus-50",
    vehicleTypeId: "veh-bus-46",
    modality: "CHARTER_BUS",
    originIata: "",
    originLabel: "São Paulo, SP",
    destinationLabel: "Barretos, SP",
    vehiclesQuantity: 1,
    basePriceBrl: 12000, // para 1 ônibus -> motor escala automaticamente para 2 ônibus!
    includesRoundTrip: true,
  });

  const result = optimizeLogisticsScenarios({
    plan,
    airOptions: [],
    groundQuotes: [qDirectBus],
    vehicles: STANDARD_VEHICLES,
  });

  assert.equal(result.confirmedScenarios.length, 1);
  const sc = result.confirmedScenarios[0];
  assert.equal(sc.groundCostBrl, 24000); // 2 x R$ 12.000
  assert.equal(sc.marginBrl, 2400); // 10% sobre R$ 24.000
  assert.equal(sc.totalCostBrl, 26400);
  assert.equal(sc.costPerPassengerBrl, 528); // 26400 / 50
});

// =========================================================================
// CASO 5: Destino sem aeroporto — identificação automática de aeroportos por raio
// =========================================================================
test("Logística Caso 5: Destino sem aeroporto (Barretos e Gramado) identifica aeroportos alternativos no raio", async () => {
  const barretos = await geocodeLocation("Barretos, SP", { allowExternalApi: false });
  assert.ok(barretos, "Deve localizar Barretos no catálogo offline");

  const airportsBarretos = findNearbyAlternativeAirports(barretos!.lat, barretos!.lon, 200, 5);
  const iatasBarretos = airportsBarretos.map((a) => a.iata);
  assert.ok(
    iatasBarretos.includes("RAO") || iatasBarretos.includes("SJP"),
    `Deve sugerir RAO ou SJP para Barretos (recebido: ${iatasBarretos.join(", ")})`
  );

  const gramado = await geocodeLocation("Gramado, RS", { allowExternalApi: false });
  assert.ok(gramado, "Deve localizar Gramado no catálogo offline");
  const airportsGramado = findNearbyAlternativeAirports(gramado!.lat, gramado!.lon, 200, 5);
  const iatasGramado = airportsGramado.map((a) => a.iata);
  assert.ok(
    iatasGramado.includes("CXJ") && iatasGramado.includes("POA"),
    `Deve sugerir CXJ e POA para Gramado (recebido: ${iatasGramado.join(", ")})`
  );

  // Cenário F com aeroporto alternativo
  const plan = makePlan({ passengersCount: 10, checkedBagsCount: 10 });
  const altAir = makeAir({
    destinationIata: "RAO",
    isAlternativeAirport: true,
    totalGroupPriceBrl: 8500,
  });
  const qTransfer = makeGroundQuote({
    originIata: "RAO",
    basePriceBrl: 2500,
  });
  const opt = optimizeLogisticsScenarios({
    plan,
    airOptions: [altAir],
    groundQuotes: [qTransfer],
    vehicles: STANDARD_VEHICLES,
  });
  assert.equal(opt.confirmedScenarios[0].scenarioCode, "F");
});

// =========================================================================
// CASO 6: Instrumentos volumosos — capacidade separada e veículo de apoio (Cenário G)
// =========================================================================
test("Logística Caso 6: Instrumentos volumosos exigem veículo de carga separado (Cenário G) e alerta aéreo", () => {
  const instruments = [
    {
      id: "i1",
      name: "Kit Bateria + Cases",
      quantity: 2,
      unitWeightKg: 90,
      unitVolumeM3: 1.8,
      fragile: true,
      requiresAirConfirmation: true,
    },
    {
      id: "i2",
      name: "Racks P.A. e Amplificadores",
      quantity: 3,
      unitWeightKg: 70,
      unitVolumeM3: 1.2,
      fragile: true,
      requiresAirConfirmation: true,
    },
  ];
  const cargo = computeTotalCargoDemand({
    passengersCount: 8,
    checkedBagsCount: 8,
    specialBagsCount: 2,
    instruments,
  });

  assert.equal(cargo.hasBulkyInstruments, true);
  assert.ok(cargo.requiredVolumeM3 > 7.5, "Volume total deve exceder capacidade de 1 van de passageiros");

  const van15 = STANDARD_VEHICLES.find((v) => v.id === "veh-van-15")!;
  const cargoVan = STANDARD_VEHICLES.find((v) => v.id === "veh-van-cargo")!;
  const alloc = allocateVehiclesForDemand({
    primaryVehicle: van15,
    cargoSupportVehicle: cargoVan,
    demand: {
      passengersCount: 8,
      checkedBagsCount: 8,
      specialBagsCount: 2,
      instruments,
    },
  });

  assert.equal(alloc.feasible, true);
  assert.equal(alloc.allocations.length, 2, "Deve alocar Van Passageiros + Van Furgão de Carga");
  assert.equal(alloc.allocations[1].role, "CARGO_SUPPORT");

  const plan = makePlan({
    passengersCount: 8,
    checkedBagsCount: 8,
    specialBagsCount: 2,
    instruments,
  });
  const opt = optimizeLogisticsScenarios({
    plan,
    airOptions: [makeAir({ totalGroupPriceBrl: 6400 })],
    groundQuotes: [makeGroundQuote({ vehicleTypeId: "veh-van-15", basePriceBrl: 2200 })],
    vehicles: STANDARD_VEHICLES,
  });

  const sc = opt.allScenarios[0];
  assert.equal(sc.scenarioCode, "G");
  assert.ok(
    sc.warnings.some((w) => w.toLowerCase().includes("instrumentos")),
    "Deve alertar obrigatoriamente sobre confirmação de instrumentos com a companhia aérea"
  );
  // Sem cotação para a van de carga de apoio, não pode ser CONFIRMED!
  assert.equal(sc.classification, "PENDING");
  assert.equal(opt.recommendedConfirmed, null);
});

// =========================================================================
// CASO 7: Cotação ausente — cenário PENDING, nunca R$ 0 e nunca recomendado
// =========================================================================
test("Logística Caso 7: Ausência de cotação gera cenário PENDING, nunca R$ 0 válido e nunca recomendado", () => {
  const plan = makePlan({ passengersCount: 12, checkedBagsCount: 12 });
  const opt = optimizeLogisticsScenarios({
    plan,
    airOptions: [makeAir({ totalGroupPriceBrl: 9000 })],
    groundQuotes: [], // Sem cotação terrestre!
    vehicles: STANDARD_VEHICLES,
  });

  assert.equal(opt.recommendedConfirmed, null);
  assert.equal(opt.confirmedScenarios.length, 0);
  assert.ok(opt.pendingScenarios.length >= 1);
  assert.equal(opt.pendingScenarios[0].classification, "PENDING");
  assert.equal(opt.pendingScenarios[0].isRecommended, false);
});

// =========================================================================
// CASO 8: Cotação vencida — sinaliza expiração e impede apresentação como válida
// =========================================================================
test("Logística Caso 8: Cotação vencida é detectada, marcada como PENDING e bloqueada de recomendação", () => {
  assert.equal(isQuoteExpired(PAST_EXPIRED_UNTIL), true);
  assert.equal(isQuoteExpired(FUTURE_VALID_UNTIL), false);

  const expiredQuote = makeGroundQuote({
    id: "q-expired",
    priceStatus: "CONFIRMED",
    validUntil: PAST_EXPIRED_UNTIL,
  });

  const cost = computeGroundQuoteCost({
    quote: expiredQuote,
    passengersCount: 5,
    vehiclesNeeded: 1,
    tripType: "ROUND_TRIP",
    distanceKmOneWay: 130,
    daysCount: 3,
  });

  assert.equal(cost.expired, true);
  assert.equal(cost.valid, false);
  assert.equal(cost.effectiveStatus, "PENDING");
  assert.ok(cost.warnings.some((w) => w.toLowerCase().includes("vencida")));

  const opt = optimizeLogisticsScenarios({
    plan: makePlan({ passengersCount: 5 }),
    airOptions: [makeAir()],
    groundQuotes: [expiredQuote],
    vehicles: STANDARD_VEHICLES,
  });

  assert.equal(opt.confirmedScenarios.length, 0);
  assert.equal(opt.recommendedConfirmed, null);
  assert.equal(opt.infeasibleScenarios.length, 1);
  assert.equal(opt.infeasibleScenarios[0].classification, "PENDING");
  assert.equal(opt.infeasibleScenarios[0].isFeasible, false);
  assert.ok(
    opt.infeasibleScenarios[0].infeasibilityReasons.some((r) =>
      r.toLowerCase().includes("vencida")
    )
  );
});

// =========================================================================
// CASO 9: Voo incompatível com prazo do evento — marcado como inviável
// =========================================================================
test("Logística Caso 9: Voo cujo desembarque + buffer + terrestre passa do horário do evento é inviável", () => {
  const plan = makePlan({
    passengersCount: 5,
    eventArrivalDeadline: "2027-08-20T14:00:00-03:00",
    connectionBufferMinutes: 90,
  });
  // Chega 12:30 + 90min buffer (14:00) + 110min van (15:50) => 110min atrasado!
  const lateAir = makeAir({
    arrivalIso: "2027-08-20T12:30:00-03:00",
  });
  const qVan = makeGroundQuote({ durationMinutes: 110 });

  const opt = optimizeLogisticsScenarios({
    plan,
    airOptions: [lateAir],
    groundQuotes: [qVan],
    vehicles: STANDARD_VEHICLES,
  });

  assert.equal(opt.recommendedConfirmed, null);
  assert.equal(opt.infeasibleScenarios.length, 1);
  assert.equal(opt.infeasibleScenarios[0].isFeasible, false);
  assert.ok(
    opt.infeasibleScenarios[0].infeasibilityReasons.some((r) =>
      r.toLowerCase().includes("horário incompatível")
    )
  );
});

// =========================================================================
// CASO 10: Ida e volta sem dupla contagem (combustível, pedágio, estacionamento e trecho)
// =========================================================================
test("Logística Caso 10: Ida e volta soma corretamente e evita dupla contagem de itens já inclusos", () => {
  // 1) Cotação por trecho (ida apenas), sem combustível e sem pedágio inclusos -> deve dobrar ida+volta e somar extras
  const qSeparate = makeGroundQuote({
    pricingModel: "PER_LEG",
    unitPriceBrl: 1000,
    fuelCostBrl: 200,
    tollCostBrl: 50,
    parkingCostBrl: 40,
    includesRoundTrip: false,
    includesFuel: false,
    includesTolls: false,
    includesParking: false,
  });
  const c1 = computeGroundQuoteCost({
    quote: qSeparate,
    passengersCount: 5,
    vehiclesNeeded: 1,
    tripType: "ROUND_TRIP",
    distanceKmOneWay: 100,
    daysCount: 2,
  });
  // Base: 1000 * 2 = 2000; Combustível: 200 * 2 = 400; Pedágio: 50 * 2 = 100; Estac: 40 -> Total: 2540
  assert.equal(c1.baseGroundBrl, 2000);
  assert.equal(c1.fuelBrl, 400);
  assert.equal(c1.tollsBrl, 100);
  assert.equal(c1.parkingBrl, 40);
  assert.equal(c1.totalBrl, 2540);

  // 2) Cotação com ida/volta, combustível, pedágio e estacionamento JÁ INCLUSOS -> não duplica nada!
  const qInclusive = makeGroundQuote({
    pricingModel: "FIXED_PACKAGE",
    basePriceBrl: 2300,
    fuelCostBrl: 500, // preenchido por engano no formulário -> deve ser ignorado!
    tollCostBrl: 150, // deve ser ignorado!
    parkingCostBrl: 80, // deve ser ignorado!
    includesRoundTrip: true,
    includesFuel: true,
    includesTolls: true,
    includesParking: true,
  });
  const c2 = computeGroundQuoteCost({
    quote: qInclusive,
    passengersCount: 5,
    vehiclesNeeded: 1,
    tripType: "ROUND_TRIP",
    distanceKmOneWay: 100,
    daysCount: 2,
  });
  assert.equal(c2.baseGroundBrl, 2300);
  assert.equal(c2.fuelBrl, 0);
  assert.equal(c2.tollsBrl, 0);
  assert.equal(c2.parkingBrl, 0);
  assert.equal(c2.totalBrl, 2300);

  // Classificação combinada sempre herda o status menos firme
  assert.equal(resolveCombinedClassification(["CONFIRMED", "QUOTED"]), "QUOTED");
  assert.equal(resolveCombinedClassification(["CONFIRMED", "PENDING"]), "PENDING");
});

// =========================================================================
// CASO 11: Falha de API externa — fallback determinístico sem quebrar o portal
// =========================================================================
test("Logística Caso 11: Falha ou indisponibilidade de API externa de mapa/rota aciona fallback seguro", async () => {
  const geo = await geocodeLocation("Jaguariúna, SP", { allowExternalApi: false });
  assert.ok(geo, "Geocodificação deve resolver via fallback local sem depender de rede externa");
  assert.equal(geo!.source, "CITY_CATALOG_FALLBACK");

  const route = await calculateRoadRoute(-23.4356, -46.4731, geo!.lat, geo!.lon, {
    allowExternalApi: false,
  });
  assert.equal(route.source, "HAVERSINE_ESTIMATED");
  assert.ok(route.distanceKm > 80 && route.distanceKm < 250);
  assert.ok(route.durationMinutes > 60);
});

// =========================================================================
// v5.1.0 & v5.2.0: Ponte Grupos/Corporativo + Inteligência Preditiva por Casa de Show
// =========================================================================
import { buildLogisticsPlanFromGroupQuote } from "@/lib/logistics/groupRequestBridge";
import {
  buildEstimatedQuoteFromSuggestion,
  buildVenueKey,
  predictVenueLogistics,
  type VenueLogisticsHistoryRecord,
} from "@/lib/logistics/venueIntelligence";

test("Logística v5.1: Solicitação de /servicos/viagens-corporativas-e-grupos gera Plano Logístico vinculado", () => {
  const plan = buildLogisticsPlanFromGroupQuote(
    {
      id: "grp-999",
      leaderName: "Carlos Produtor",
      leaderEmail: "carlos@banda.com.br",
      leaderWhatsapp: "11998007464",
      eventOrDestination: "Festa do Peão de Barretos",
      originIata: "---",
      destinationIata: "---",
      departureDate: "2027-08-20",
      returnDate: "2027-08-22",
      passengersCount: 18,
      needsHotel: true,
      splitPaymentLink: false,
      notes: "Chegar antes da passagem de som",
      status: "NOVO",
      createdAt: "2026-12-09T14:00:00Z",
      requestType: "BANDA",
      companyName: "Banda Horizonte",
      originCity: "São Paulo, SP",
      eventCity: "Barretos, SP",
      eventAddress: "Parque do Peão",
      checkedBagsCount: 18,
      specialBagsCount: 4,
      instrumentsNotes: "1 bateria + 3 racks",
      needsGroundTransport: true,
    },
    "log-999"
  );

  assert.equal(plan.id, "log-999");
  assert.equal(plan.groupQuoteId, "grp-999");
  assert.equal(plan.originCity, "São Paulo, SP");
  assert.equal(plan.eventCity, "Barretos, SP");
  assert.equal(plan.eventAddress, "Parque do Peão");
  assert.equal(plan.passengersCount, 18);
  assert.equal(plan.specialBagsCount, 4);
  assert.equal(plan.status, "RASCUNHO");
  assert.match(plan.flexibilityNotes, /TRANSPORTE TERRESTRE/);
  assert.match(plan.flexibilityNotes, /1 bateria/);
});

test("Logística v5.2: Inteligência preditiva prioriza logística APROVADA da mesma casa de show e ignora CANCELADA", () => {
  const venueKey = buildVenueKey({
    eventAddress: "Parque do Peão",
    eventName: "Festa do Peão",
    eventCity: "Barretos, SP",
  });
  const nowMs = Date.parse("2026-12-13T12:00:00Z");

  const history: VenueLogisticsHistoryRecord[] = [
    {
      id: "h1",
      venueKey,
      venueName: "Parque do Peão",
      eventCity: "Barretos, SP",
      scenarioCode: "F",
      outcome: "APPROVED",
      passengersCount: 15,
      originCity: "São Paulo, SP",
      destinationIata: "RAO",
      groundProviderName: "TransBanda SP",
      groundVehicleName: "Van Executiva 15 Lugares",
      groundModality: "VAN_TRANSFER",
      groundOriginLabel: "Aeroporto RAO",
      groundDistanceKm: 130,
      groundDurationMinutes: 110,
      airCostBrl: 12000,
      groundCostBrl: 3000,
      totalCostBrl: 15000,
      costPerPaxBrl: 1000,
      classification: "CONFIRMED",
      recordedByEmail: "admin@singviagens.com.br",
      createdAt: "2026-11-01T12:00:00Z",
    },
    {
      id: "h2",
      venueKey,
      venueName: "Parque do Peão",
      eventCity: "Barretos, SP",
      scenarioCode: "F",
      outcome: "APPROVED",
      passengersCount: 14,
      originCity: "São Paulo, SP",
      destinationIata: "RAO",
      groundProviderName: "TransBanda SP",
      groundVehicleName: "Van Executiva 15 Lugares",
      groundModality: "VAN_TRANSFER",
      groundOriginLabel: "Aeroporto RAO",
      groundDistanceKm: 130,
      groundDurationMinutes: 110,
      airCostBrl: 11500,
      groundCostBrl: 2800,
      totalCostBrl: 14300,
      costPerPaxBrl: 1021.43,
      classification: "CONFIRMED",
      recordedByEmail: "admin@singviagens.com.br",
      createdAt: "2026-12-01T12:00:00Z",
    },
    {
      id: "h3-cancelled",
      venueKey,
      venueName: "Parque do Peão",
      eventCity: "Barretos, SP",
      scenarioCode: "E",
      outcome: "CANCELLED",
      passengersCount: 15,
      originCity: "São Paulo, SP",
      destinationIata: "",
      groundProviderName: "Ônibus Cancelado",
      groundVehicleName: "Ônibus 46L",
      groundModality: "CHARTER_BUS",
      groundOriginLabel: "São Paulo, SP",
      groundDistanceKm: 430,
      groundDurationMinutes: 340,
      airCostBrl: 0,
      groundCostBrl: 11000,
      totalCostBrl: 11000,
      costPerPaxBrl: 733,
      classification: "CONFIRMED",
      recordedByEmail: "admin@singviagens.com.br",
      createdAt: "2026-12-05T12:00:00Z",
    },
  ];

  const insights = predictVenueLogistics({
    venueKey,
    venueLabel: "Parque do Peão",
    eventCity: "Barretos, SP",
    passengersCount: 15,
    history,
    nowMs,
  });

  assert.equal(insights.totalHistoryMatches, 2, "Registros CANCELLED devem ser ignorados");
  assert.equal(insights.suggestions.length, 1);
  const top = insights.suggestions[0];
  assert.equal(top.destinationIata, "RAO");
  assert.equal(top.groundProviderName, "TransBanda SP");
  assert.equal(top.timesUsed, 2);
  assert.equal(top.timesApproved, 2);
  assert.ok(top.confidencePercent >= 70);

  // Ao aplicar sugestão histórica, NUNCA pode entrar como CONFIRMED (sempre ESTIMATED)
  const estQuote = buildEstimatedQuoteFromSuggestion({
    suggestion: top,
    plan: makePlan({ passengersCount: 15 }),
    vehicles: STANDARD_VEHICLES,
    recordedByEmail: "admin@singviagens.com.br",
  });
  assert.equal(estQuote.priceStatus, "ESTIMATED");
  assert.equal(estQuote.availabilityDeclared, false);
  assert.equal(estQuote.originIata, "RAO");
  assert.ok(estQuote.totalCalculatedBrl > 0);
});

// =========================================================================
// v5.3.0: Consolidadoras B2B (PassHub), Hotéis & Comparativo Milhas vs Consolidadora
// =========================================================================
import {
  compareAirChannels,
  computeHotelQuoteCost,
  getPasshubAdapterStatus,
} from "@/lib/logistics/consolidatorAdapter";

test("Logística v5.3: Comparativo Milhas Sing vs. Consolidadora (PassHub) identifica canal vencedor e economia", () => {
  const milesOpt = makeAir({
    id: "air-miles",
    totalGroupPriceBrl: 15800,
    source: "Motor Aéreo Sing (EconoMilha)",
  });
  const passhubOpt = makeAir({
    id: "air-passhub",
    totalGroupPriceBrl: 13900,
    source: "PassHub (Consolidadora B2B)",
  });

  const cmp = compareAirChannels([milesOpt, passhubOpt]);
  assert.equal(cmp.hasComparison, true);
  assert.equal(cmp.winnerChannel, "CONSOLIDATOR");
  assert.equal(cmp.savingsVsRunnerUpBrl, 1900);
  assert.equal(cmp.bestConsolidatorOption?.id, "air-passhub");
  assert.equal(cmp.bestMilesOption?.id, "air-miles");
});

test("Logística v5.3: Cálculo de cotação de hotel (PassHub) valida expiração e bloqueia preço zero", () => {
  const validHotel = computeHotelQuoteCost({
    quote: {
      hotelName: "Barretos Park Hotel",
      consolidatorName: "PassHub (Consolidadora B2B)",
      roomsCount: 5,
      nightsCount: 2,
      nightlyRateBrl: 420,
      taxesFeesBrl: 200,
      priceStatus: "CONFIRMED",
      availabilityDeclared: true,
      validUntil: FUTURE_VALID_UNTIL,
    },
    passengersCount: 10,
  });
  assert.equal(validHotel.valid, true);
  assert.equal(validHotel.roomsSubtotalBrl, 4200);
  assert.equal(validHotel.totalBrl, 4400);
  assert.equal(validHotel.costPerPassengerBrl, 440);
  assert.equal(validHotel.effectiveStatus, "CONFIRMED");

  const expiredHotel = computeHotelQuoteCost({
    quote: {
      hotelName: "Hotel Expirado",
      consolidatorName: "PassHub",
      roomsCount: 3,
      nightsCount: 2,
      nightlyRateBrl: 350,
      taxesFeesBrl: 0,
      priceStatus: "CONFIRMED",
      availabilityDeclared: true,
      validUntil: PAST_EXPIRED_UNTIL,
    },
    passengersCount: 6,
  });
  assert.equal(expiredHotel.expired, true);
  assert.equal(expiredHotel.effectiveStatus, "PENDING");
});

test("Logística v5.3: Adaptador PassHub detecta modo híbrido vs API live e memória aprende hotéis da casa", () => {
  const hybrid = getPasshubAdapterStatus({});
  assert.equal(hybrid.mode, "HYBRID_MANUAL_READY");

  const live = getPasshubAdapterStatus({
    PASSHUB_API_BASE_URL: "https://api.passhub.com.br",
    PASSHUB_API_KEY: "test-key",
  });
  assert.equal(live.mode, "API_LIVE");

  const venueKey = buildVenueKey({
    eventAddress: "Parque do Peão",
    eventCity: "Barretos, SP",
  });
  const insights = predictVenueLogistics({
    venueKey,
    venueLabel: "Parque do Peão",
    eventCity: "Barretos, SP",
    passengersCount: 15,
    history: [
      {
        id: "h-hotel-1",
        venueKey,
        venueName: "Parque do Peão",
        eventCity: "Barretos, SP",
        scenarioCode: "F",
        outcome: "APPROVED",
        passengersCount: 15,
        originCity: "São Paulo, SP",
        destinationIata: "RAO",
        groundProviderName: "TransBanda",
        groundVehicleName: "Van 15L",
        groundModality: "VAN_TRANSFER",
        groundOriginLabel: "RAO",
        groundDistanceKm: 130,
        groundDurationMinutes: 110,
        airCostBrl: 12000,
        groundCostBrl: 3000,
        totalCostBrl: 15000,
        costPerPaxBrl: 1000,
        classification: "CONFIRMED",
        recordedByEmail: "admin@singviagens.com.br",
        createdAt: "2026-12-01T12:00:00Z",
        hotelName: "Barretos Park Hotel",
        hotelConsolidatorName: "PassHub (Consolidadora B2B)",
        hotelNightlyBrl: 420,
      },
    ],
  });
  assert.equal(insights.recommendedHotels?.length, 1);
  assert.equal(insights.recommendedHotels?.[0].hotelName, "Barretos Park Hotel");
  assert.equal(insights.recommendedHotels?.[0].avgNightlyBrl, 420);
});

import { computeCarRentalQuoteCost } from "@/lib/logistics/consolidatorAdapter";

test("Logística v5.4: Cálculo de locação de veículos (PassHub/Locadoras) soma seguro+taxas e bloqueia vencida/zero", () => {
  const validCalc = computeCarRentalQuoteCost({
    quote: {
      rentalAgency: "Localiza",
      vehicleCategory: "SUV",
      consolidatorName: "PassHub",
      vehiclesCount: 2,
      daysCount: 3,
      dailyRateBrl: 250,
      insuranceBrl: 180,
      taxesFeesBrl: 120,
      priceStatus: "CONFIRMED",
      availabilityDeclared: true,
      validUntil: "2099-12-31T23:59:59Z",
    },
    passengersCount: 6,
  });
  assert.equal(validCalc.valid, true);
  assert.equal(validCalc.rentalSubtotalBrl, 1500);
  assert.equal(validCalc.totalBrl, 1800);
  assert.equal(validCalc.costPerPassengerBrl, 300);
  assert.equal(validCalc.effectiveStatus, "CONFIRMED");

  const zeroCalc = computeCarRentalQuoteCost({
    quote: {
      rentalAgency: "Movida",
      vehicleCategory: "Minivan",
      consolidatorName: "PassHub",
      vehiclesCount: 1,
      daysCount: 2,
      dailyRateBrl: 0,
      insuranceBrl: 0,
      taxesFeesBrl: 0,
      priceStatus: "QUOTED",
      availabilityDeclared: true,
      validUntil: null,
    },
    passengersCount: 5,
  });
  assert.equal(zeroCalc.valid, false);
  assert.equal(zeroCalc.effectiveStatus, "PENDING");
});
