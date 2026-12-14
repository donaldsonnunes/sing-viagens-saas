/**
 * Modelo de Domínio do Módulo de Inteligência Logística para Viagens (v5.0.0)
 * 100% independente de interface (React/Next), provedores de mapas e APIs de transporte.
 */

export type GroundModality =
  | "REGULAR_BUS"
  | "CHARTER_BUS"
  | "VAN_TRANSFER"
  | "CAR_RENTAL";

export type GroundPricingModel =
  | "PER_LEG"
  | "PER_DAY"
  | "PER_KM"
  | "PER_VEHICLE"
  | "PER_PASSENGER"
  | "FIXED_PACKAGE";

export type PriceClassification =
  | "CONFIRMED"
  | "QUOTED"
  | "ESTIMATED"
  | "PENDING";

export type ScenarioCode = "A" | "B" | "C" | "D" | "E" | "F" | "G";

export interface GeoPoint {
  label: string;
  city: string;
  state?: string;
  country?: string;
  address?: string;
  lat: number;
  lon: number;
  source: "NOMINATIM_LIVE" | "CITY_CATALOG_FALLBACK" | "AIRPORT_CATALOG" | "MANUAL";
}

export interface NearbyAirportOption {
  iata: string;
  name: string;
  city: string;
  state: string;
  country: string;
  lat: number;
  lon: number;
  straightLineKm: number;
  estimatedRoadKm: number;
  estimatedDriveMinutes: number;
  isPrimaryHub: boolean;
}

export interface RoadRouteEstimate {
  originLat: number;
  originLon: number;
  destLat: number;
  destLon: number;
  distanceKm: number;
  durationMinutes: number;
  source: "OSRM_LIVE" | "HAVERSINE_ESTIMATED";
  polyline?: Array<[number, number]>;
}

export interface InstrumentEquipmentItem {
  id: string;
  name: string;
  quantity: number;
  unitWeightKg: number;
  /** Volume unitário em m³ (calculado por dimensões ou informado diretamente) */
  unitVolumeM3: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  fragile?: boolean;
  requiresAirConfirmation?: boolean;
}

export interface GroundProviderItem {
  id: string;
  name: string;
  modalities: GroundModality[];
  regionsServed: string[];
  contactName: string;
  whatsapp: string;
  email: string;
  defaultConditions: string;
  apiAdapterKey?: string | null;
  active: boolean;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface GroundVehicleTypeItem {
  id: string;
  providerId?: string | null;
  modality: GroundModality;
  name: string;
  passengerCapacity: number;
  checkedBagsCapacity: number;
  cargoVolumeM3: number;
  cargoWeightKg: number;
  avgFuelKmPerLiter: number;
  notes: string;
  active: boolean;
}

export interface AirFlightOptionSnapshot {
  id: string;
  airline: string;
  flightCode: string;
  originIata: string;
  destinationIata: string;
  departureIso: string; // ISO com fuso ou YYYY-MM-DDTHH:MM:00-03:00
  arrivalIso: string;
  returnDepartureIso?: string;
  returnArrivalIso?: string;
  durationMinutes: number;
  returnDurationMinutes?: number;
  /** Valor total do grupo (já multiplicado por passageiros) ou por passageiro conforme priceScope */
  totalGroupPriceBrl: number;
  priceStatus: PriceClassification;
  checkedBagsIncludedPerPax: number;
  availableSeats?: number | null;
  validUntil?: string | null;
  source: string;
  isAlternativeAirport?: boolean;
}

export interface GroundQuoteItem {
  id: string;
  logisticsPlanId?: string | null;
  providerId?: string | null;
  providerName: string;
  vehicleTypeId?: string | null;
  vehicleName: string;
  modality: GroundModality;
  originLabel: string;
  destinationLabel: string;
  originIata?: string;
  destinationIata?: string;
  distanceKm: number;
  durationMinutes: number;
  pricingModel: GroundPricingModel;
  vehiclesQuantity: number;
  daysCount: number;
  unitPriceBrl: number;
  basePriceBrl: number;
  fuelCostBrl: number;
  tollCostBrl: number;
  parkingCostBrl: number;
  taxesFeesBrl: number;
  depositAmountBrl: number;
  currency: string;
  includesFuel: boolean;
  includesTolls: boolean;
  includesParking: boolean;
  includesDriver: boolean;
  includesRoundTrip: boolean;
  totalCalculatedBrl: number;
  priceStatus: PriceClassification;
  availabilityDeclared: boolean;
  validUntil?: string | null;
  sourceType: "MANUAL" | "API_ADAPTER" | "INTERNAL_RULE";
  sourceChannel: string;
  conditionsNotes: string;
  revisionNumber: number;
  recordedByEmail: string;
  createdAt: string;
  updatedAt?: string;
}

export interface LogisticsPlanItem {
  id: string;
  assistedQuoteId?: string | null;
  groupQuoteId?: string | null;
  orderId?: string | null;
  title: string;
  customerName: string;
  customerWhatsapp: string;
  customerEmail: string;
  originCity: string;
  originAddress: string;
  originLat?: number | null;
  originLon?: number | null;
  eventName: string;
  eventCity: string;
  eventAddress: string;
  eventLat?: number | null;
  eventLon?: number | null;
  tripType: "ONE_WAY" | "ROUND_TRIP";
  departureDate: string;
  returnDate: string;
  eventArrivalDeadline?: string | null;
  connectionBufferMinutes: number;
  airportSearchRadiusKm: number;
  passengersCount: number;
  checkedBagsCount: number;
  specialBagsCount: number;
  instruments: InstrumentEquipmentItem[];
  flexibilityNotes: string;
  groundMarginPercent: number;
  airOptionsSnapshot: AirFlightOptionSnapshot[];
  selectedScenarioId?: string | null;
  proposalToken?: string | null;
  proposalApprovedScenarioCode?: string | null;
  proposalApprovedByName?: string | null;
  proposalApprovedByEmail?: string | null;
  proposalApprovedAt?: string | null;
  proposalClientNotes?: string | null;
  status: "RASCUNHO" | "EM_COTACAO" | "PROPOSTA_PRONTA" | "APROVADO" | "CANCELADO";
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransportLegDetail {
  order: number;
  direction: "OUTBOUND" | "RETURN";
  mode: "AIR" | GroundModality;
  originLabel: string;
  destinationLabel: string;
  originLat?: number;
  originLon?: number;
  destLat?: number;
  destLon?: number;
  providerName: string;
  vehicleOrFlight: string;
  vehiclesCount?: number;
  departureIso?: string;
  arrivalIso?: string;
  distanceKm?: number;
  durationMinutes: number;
  priceStatus: PriceClassification;
  validUntil?: string | null;
}

export interface ScenarioCostItem {
  category:
    | "AIR_TICKETS"
    | "GROUND_TRANSPORT"
    | "BAGGAGE_INSTRUMENTS"
    | "FUEL"
    | "TOLLS"
    | "PARKING"
    | "TAXES_FEES"
    | "SING_MARGIN";
  label: string;
  amountBrl: number;
  currency: "BRL";
  source: string;
  status: PriceClassification;
  inclusionRule: string;
  quotedAt: string;
  validUntil?: string | null;
}

export interface VehicleAllocationResult {
  feasible: boolean;
  allocations: Array<{
    vehicle: GroundVehicleTypeItem;
    quantity: number;
    role: "PASSENGERS_AND_CARGO" | "CARGO_SUPPORT";
  }>;
  totalPassengerCapacity: number;
  totalBagsCapacity: number;
  totalCargoVolumeM3: number;
  totalCargoWeightKg: number;
  requiredPassengers: number;
  requiredBags: number;
  requiredVolumeM3: number;
  requiredWeightKg: number;
  reasons: string[];
}

export interface EvaluatedLogisticsScenario {
  id: string;
  logisticsPlanId: string;
  scenarioCode: ScenarioCode;
  title: string;
  compositionSummary: string;
  version: number;
  legs: TransportLegDetail[];
  costItems: ScenarioCostItem[];
  airCostBrl: number;
  groundCostBrl: number;
  additionalCostBrl: number;
  marginBrl: number;
  totalCostBrl: number;
  costPerPassengerBrl: number;
  totalDurationMinutes: number;
  classification: PriceClassification;
  isFeasible: boolean;
  infeasibilityReasons: string[];
  warnings: string[];
  isRecommended: boolean;
  vehiclesSummary: string;
  expiresAt?: string | null;
}

export interface ScenarioOptimizationOutput {
  recommendedConfirmed: EvaluatedLogisticsScenario | null;
  confirmedScenarios: EvaluatedLogisticsScenario[];
  quotedScenarios: EvaluatedLogisticsScenario[];
  estimatedScenarios: EvaluatedLogisticsScenario[];
  pendingScenarios: EvaluatedLogisticsScenario[];
  infeasibleScenarios: EvaluatedLogisticsScenario[];
  allScenarios: EvaluatedLogisticsScenario[];
}

export const GROUND_MODALITY_META: Record<
  GroundModality,
  { label: string; shortLabel: string }
> = {
  REGULAR_BUS: { label: "Ônibus Rodoviário Regular", shortLabel: "Ônibus Regular" },
  CHARTER_BUS: { label: "Ônibus / Micro-ônibus Fretado", shortLabel: "Fretado" },
  VAN_TRANSFER: { label: "Van / Transfer Privativo", shortLabel: "Van / Transfer" },
  CAR_RENTAL: { label: "Aluguel de Veículos", shortLabel: "Aluguel Carro" },
};

export const PRICE_CLASSIFICATION_META: Record<
  PriceClassification,
  { label: string; badgeClass: string; description: string }
> = {
  CONFIRMED: {
    label: "Confirmado",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
    description: "Preço e disponibilidade confirmados pelo fornecedor ou fonte transacional.",
  },
  QUOTED: {
    label: "Cotado",
    badgeClass: "bg-blue-100 text-blue-800 border-blue-300",
    description: "Cotação recebida, sujeita à confirmação final de reserva.",
  },
  ESTIMATED: {
    label: "Estimado",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
    description: "Valor calculado por referência interna — não garantido como economia final.",
  },
  PENDING: {
    label: "Pendente",
    badgeClass: "bg-slate-200 text-slate-700 border-slate-300",
    description: "Falta cotação válida ou houve expiração; preço nunca assumido como zero.",
  },
};
