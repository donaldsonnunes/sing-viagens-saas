"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { SingFlightLoadingModal } from "@/components/SingFlightLoadingModal";
import { CurrencyBrlInput } from "@/components/FormattedValueInputs";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Bus,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Clock,
  Compass,
  FileCheck2,
  MapPin,
  MessageCircle,
  Music,
  Plane,
  Plus,
  RefreshCw,
  Route,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  Truck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import type { LiveHotelOffer } from "@/lib/googleHotelsSerpService";
import {
  GROUND_MODALITY_META,
  PRICE_CLASSIFICATION_META,
  type AirFlightOptionSnapshot,
  type EvaluatedLogisticsScenario,
  type GeoPoint,
  type GroundModality,
  type GroundPricingModel,
  type GroundProviderItem,
  type GroundQuoteItem,
  type GroundVehicleTypeItem,
  type InstrumentEquipmentItem,
  type LogisticsPlanItem,
  type NearbyAirportOption,
  type PriceClassification,
  type RoadRouteEstimate,
  type ScenarioOptimizationOutput,
} from "@/lib/logistics/types";
import {
  LogisticsRouteMap,
  type AirportRoadRouteItem,
} from "@/components/LogisticsRouteMap";
import type {
  VenueInsightsResult,
  VenueLogisticsSuggestion,
} from "@/lib/logistics/venueIntelligence";
import type {
  AirChannelComparison,
  CarRentalQuoteItem,
  ConsolidatorAdapterStatus,
  HotelQuoteItem,
  TravelConsolidatorItem,
} from "@/lib/logistics/consolidatorAdapter";
import type { GroupQuoteItem } from "@/lib/db";

interface GeoAnalysisState {
  originPoint: GeoPoint | null;
  eventPoint: GeoPoint | null;
  radiusKm: number;
  originAirports: NearbyAirportOption[];
  destinationAirports: NearbyAirportOption[];
  airportRoutes: AirportRoadRouteItem[];
  directRoadRoute: RoadRouteEstimate | null;
}

interface WorkspaceProps {
  initialAssistedQuoteId?: string | null;
  initialGroupQuoteId?: string | null;
}

type WizardStep = 1 | 2 | 3 | 4 | 5;

const PRICING_MODEL_LABELS: Record<GroundPricingModel, string> = {
  FIXED_PACKAGE: "Pacote Fechado",
  PER_LEG: "Por Trecho (Ida / Volta)",
  PER_DAY: "Por Diária",
  PER_KM: "Por KM Rodado",
  PER_VEHICLE: "Por Veículo",
  PER_PASSENGER: "Por Passageiro",
};

function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}min`;
  return rem === 0 ? `${h}h` : `${h}h ${rem}min`;
}

function defaultDatePlus(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function LogisticsIntelligenceWorkspace({
  initialAssistedQuoteId,
  initialGroupQuoteId,
}: WorkspaceProps) {
  // Assistente Guiado (1..5) + Gaveta/Modal de Gestão de Fornecedores e Veículos
  const [step, setStep] = useState<WizardStep>(1);
  const [showProvidersModal, setShowProvidersModal] = useState(false);
  const [providersModalTab, setProvidersModalTab] = useState<
    "PROVIDERS" | "VEHICLES" | "CONSOLIDATORS"
  >("PROVIDERS");
  const [showInlineNewProvider, setShowInlineNewProvider] = useState(false);
  const [consolidators, setConsolidators] = useState<TravelConsolidatorItem[]>([]);
  const [passhubStatus, setPasshubStatus] = useState<ConsolidatorAdapterStatus | null>(null);
  const [hotelQuotes, setHotelQuotes] = useState<HotelQuoteItem[]>([]);
  const [carRentalQuotes, setCarRentalQuotes] = useState<CarRentalQuoteItem[]>([]);
  const [airChannelComparison, setAirChannelComparison] =
    useState<AirChannelComparison | null>(null);
  const [manualAirSource, setManualAirSource] = useState("PassHub (Consolidadora B2B)");

  // Formulário de Locação de Veículos (PassHub / Locadoras) na Etapa 4
  const [carConsolidatorName, setCarConsolidatorName] = useState("PassHub (Consolidadora B2B)");
  const [carAgency, setCarAgency] = useState("Localiza");
  const [carCategory, setCarCategory] = useState("SUV / Minivan");
  const [carModel, setCarModel] = useState("");
  const [carPickup, setCarPickup] = useState("Aeroporto de Chegada");
  const [carVehiclesCount, setCarVehiclesCount] = useState(1);
  const [carDaysCount, setCarDaysCount] = useState(2);
  const [carDailyRate, setCarDailyRate] = useState(240);
  const [carInsurance, setCarInsurance] = useState(90);
  const [carTaxes, setCarTaxes] = useState(0);
  const [carUnlimitedKm, setCarUnlimitedKm] = useState(true);
  const [carFreeCancel, setCarFreeCancel] = useState(true);
  const [carPriceStatus, setCarPriceStatus] = useState<PriceClassification>("QUOTED");

  // Formulário de Hotel (PassHub / Consolidadora / Direto) na Etapa 4
  const [hConsolidatorName, setHConsolidatorName] = useState("PassHub (Consolidadora B2B)");
  const [hHotelName, setHHotelName] = useState("");
  const [hRoomType, setHRoomType] = useState("Standard Duplo");
  const [hRoomsCount, setHRoomsCount] = useState(4);
  const [hNightsCount, setHNightsCount] = useState(2);
  const [hNightlyRate, setHNightlyRate] = useState(380);
  const [hTaxes, setHTaxes] = useState(0);
  const [hDistanceKm, setHDistanceKm] = useState(3);
  const [hBreakfast, setHBreakfast] = useState(true);
  const [hFreeCancel, setHFreeCancel] = useState(true);
  const [hPriceStatus, setHPriceStatus] = useState<PriceClassification>("QUOTED");
  const [liveHotelQueryHint, setLiveHotelQueryHint] = useState("");
  const [liveHotelsLoading, setLiveHotelsLoading] = useState(false);
  const [liveHotelResults, setLiveHotelResults] = useState<LiveHotelOffer[]>([]);
  const [liveHotelFeedback, setLiveHotelFeedback] = useState("");

  // Formulário de Nova Consolidadora no Modal
  const [cName, setCName] = useState("");
  const [cPortalUrl, setCPortalUrl] = useState("");
  const [cContact, setCContact] = useState("");
  const [cWhatsapp, setCWhatsapp] = useState("");
  const [groupQuotes, setGroupQuotes] = useState<GroupQuoteItem[]>([]);
  const [showGroupInbox, setShowGroupInbox] = useState(true);
  const [venueInsights, setVenueInsights] = useState<VenueInsightsResult | null>(null);
  const [applyingSuggestionKey, setApplyingSuggestionKey] = useState<string | null>(null);
  const [approvingPlan, setApprovingPlan] = useState(false);
  const [generatingProposalLink, setGeneratingProposalLink] = useState(false);
  const [publicProposalUrl, setPublicProposalUrl] = useState<string>("");
  const [activePlanStatus, setActivePlanStatus] = useState<LogisticsPlanItem["status"]>("RASCUNHO");
  const [groupQuoteId, setGroupQuoteId] = useState<string>(initialGroupQuoteId || "");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");

  // Dados persistidos
  const [plans, setPlans] = useState<LogisticsPlanItem[]>([]);
  const [providers, setProviders] = useState<GroundProviderItem[]>([]);
  const [vehicles, setVehicles] = useState<GroundVehicleTypeItem[]>([]);
  const [quotes, setQuotes] = useState<GroundQuoteItem[]>([]);
  const [optimization, setOptimization] = useState<ScenarioOptimizationOutput | null>(
    null
  );

  // Plano ativo no formulário
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [assistedQuoteId, setAssistedQuoteId] = useState<string>(
    initialAssistedQuoteId || ""
  );
  const [title, setTitle] = useState("");
  const [eventName, setEventName] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerWhatsapp, setCustomerWhatsapp] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [originCity, setOriginCity] = useState("São Paulo, SP");
  const [originAddress, setOriginAddress] = useState("");
  const [eventCity, setEventCity] = useState("Barretos, SP");
  const [eventAddress, setEventAddress] = useState("");
  const [tripType, setTripType] = useState<"ROUND_TRIP" | "ONE_WAY">("ROUND_TRIP");
  const [departureDate, setDepartureDate] = useState(() => defaultDatePlus(25));
  const [returnDate, setReturnDate] = useState(() => defaultDatePlus(27));
  const [eventArrivalDeadline, setEventArrivalDeadline] = useState("");
  const [connectionBufferMinutes, setConnectionBufferMinutes] = useState(90);
  const [airportSearchRadiusKm, setAirportSearchRadiusKm] = useState(200);
  const [passengersCount, setPassengersCount] = useState(15);
  const [checkedBagsCount, setCheckedBagsCount] = useState(15);
  const [specialBagsCount, setSpecialBagsCount] = useState(2);
  const [groundMarginPercent, setGroundMarginPercent] = useState(12);
  const [flexibilityNotes, setFlexibilityNotes] = useState("");
  const [instruments, setInstruments] = useState<InstrumentEquipmentItem[]>([]);
  const [airOptionsSnapshot, setAirOptionsSnapshot] = useState<AirFlightOptionSnapshot[]>(
    []
  );

  // Geografia & Mapa
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoData, setGeoData] = useState<GeoAnalysisState | null>(null);
  const [importingIata, setImportingIata] = useState<string | null>(null);

  // Adição rápida de voo manual (ex.: tarifa negociada de grupo)
  const [manualAirAirline, setManualAirAirline] = useState("LATAM");
  const [manualAirCode, setManualAirCode] = useState("LA3418");
  const [manualAirOrigin, setManualAirOrigin] = useState("GRU");
  const [manualAirDest, setManualAirDest] = useState("RAO");
  const [manualAirDepTime, setManualAirDepTime] = useState("08:30");
  const [manualAirArrTime, setManualAirArrTime] = useState("09:40");
  const [manualAirPrice, setManualAirPrice] = useState("14800");
  const [manualAirStatus, setManualAirStatus] = useState<PriceClassification>("CONFIRMED");
  const [manualAirAlt, setManualAirAlt] = useState(true);

  // Detalhes de cenário expandido & proposta WhatsApp
  const [expandedScenarioId, setExpandedScenarioId] = useState<string | null>(null);
  const [selectingScenarioId, setSelectingScenarioId] = useState<string | null>(null);
  const [proposalWhatsApp, setProposalWhatsApp] = useState<string>("");
  const [copiedProposal, setCopiedProposal] = useState(false);

  // Cadastro de Fornecedor Terrestre e Veículo
  const [provName, setProvName] = useState("");
  const [provModalities, setProvModalities] = useState<GroundModality[]>([
    "VAN_TRANSFER",
    "CHARTER_BUS",
  ]);
  const [provRegions, setProvRegions] = useState("SP, MG, RJ");
  const [provContact, setProvContact] = useState("");
  const [provWhatsapp, setProvWhatsapp] = useState("");
  const [provEmail, setProvEmail] = useState("");
  const [provConditions, setProvConditions] = useState(
    "Incluso motorista, combustível e pedágios; pagamento 50% reserva + 50% 48h antes."
  );

  const [vehName, setVehName] = useState("");
  const [vehModality, setVehModality] = useState<GroundModality>("VAN_TRANSFER");
  const [vehPaxCap, setVehPaxCap] = useState(15);
  const [vehBagsCap, setVehBagsCap] = useState(15);
  const [vehVolM3, setVehVolM3] = useState(3.2);
  const [vehWeightKg, setVehWeightKg] = useState(950);
  const [vehFuelKmL, setVehFuelKmL] = useState(9.0);
  const [vehNotes, setVehNotes] = useState("");

  // Formulário de Cotação Terrestre (Etapa 4)
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [qProviderId, setQProviderId] = useState("");
  const [qProviderName, setQProviderName] = useState("");
  const [qVehicleTypeId, setQVehicleTypeId] = useState("veh-van-15");
  const [qVehicleName, setQVehicleName] = useState("Van Executiva 15 Lugares");
  const [qModality, setQModality] = useState<GroundModality>("VAN_TRANSFER");
  const [qOriginLabel, setQOriginLabel] = useState("");
  const [qDestinationLabel, setQDestinationLabel] = useState("");
  const [qOriginIata, setQOriginIata] = useState("");
  const [qDistanceKm, setQDistanceKm] = useState(130);
  const [qDurationMin, setQDurationMin] = useState(110);
  const [qPricingModel, setQPricingModel] = useState<GroundPricingModel>("FIXED_PACKAGE");
  const [qVehiclesQty, setQVehiclesQty] = useState(1);
  const [qDaysCount, setQDaysCount] = useState(2);
  const [qUnitPrice, setQUnitPrice] = useState(0);
  const [qBasePrice, setQBasePrice] = useState(3200);
  const [qFuelCost, setQFuelCost] = useState(0);
  const [qTollCost, setQTollCost] = useState(0);
  const [qParkingCost, setQParkingCost] = useState(0);
  const [qTaxesCost, setQTaxesCost] = useState(0);
  const [qIncludesFuel, setQIncludesFuel] = useState(true);
  const [qIncludesTolls, setQIncludesTolls] = useState(true);
  const [qIncludesParking, setQIncludesParking] = useState(false);
  const [qIncludesDriver, setQIncludesDriver] = useState(true);
  const [qIncludesRoundTrip, setQIncludesRoundTrip] = useState(true);
  const [qPriceStatus, setQPriceStatus] = useState<PriceClassification>("CONFIRMED");
  const [qAvailDeclared, setQAvailDeclared] = useState(true);
  const [qValidUntil, setQValidUntil] = useState(() => {
    const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [qSourceChannel, setQSourceChannel] = useState("WHATSAPP");
  const [qConditions, setQConditions] = useState("");

  const populatePlanForm = useCallback((p: LogisticsPlanItem) => {
    setActivePlanId(p.id);
    setActivePlanStatus(p.status || "RASCUNHO");
    setAssistedQuoteId(p.assistedQuoteId || "");
    setGroupQuoteId(p.groupQuoteId || "");
    setTitle(p.title);
    setEventName(p.eventName);
    setCustomerName(p.customerName);
    setCustomerWhatsapp(p.customerWhatsapp);
    setCustomerEmail(p.customerEmail);
    setOriginCity(p.originCity);
    setOriginAddress(p.originAddress);
    setEventCity(p.eventCity);
    setEventAddress(p.eventAddress);
    setTripType(p.tripType);
    setDepartureDate(p.departureDate || defaultDatePlus(25));
    setReturnDate(p.returnDate || defaultDatePlus(27));
    setEventArrivalDeadline(
      p.eventArrivalDeadline ? p.eventArrivalDeadline.slice(0, 16) : ""
    );
    setConnectionBufferMinutes(p.connectionBufferMinutes || 90);
    setAirportSearchRadiusKm(p.airportSearchRadiusKm || 200);
    setPassengersCount(p.passengersCount || 1);
    setCheckedBagsCount(p.checkedBagsCount || 0);
    setSpecialBagsCount(p.specialBagsCount || 0);
    setGroundMarginPercent(p.groundMarginPercent ?? 12);
    setFlexibilityNotes(p.flexibilityNotes || "");
    setInstruments(p.instruments || []);
    setAirOptionsSnapshot(p.airOptionsSnapshot || []);
  }, []);

  const fetchVenueInsightsForQuery = useCallback(
    async (params: {
      eventCity: string;
      eventAddress?: string;
      eventName?: string;
      passengersCount: number;
    }) => {
      if (!params.eventCity.trim() && !params.eventAddress?.trim()) return;
      try {
        const qs = new URLSearchParams({
          eventCity: params.eventCity,
          eventAddress: params.eventAddress || "",
          eventName: params.eventName || "",
          passengersCount: String(Math.max(1, params.passengersCount)),
        });
        const res = await fetch(`/api/logistics/venue-insights?${qs.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (res.ok && data.insights) {
          setVenueInsights(data.insights);
        }
      } catch {
        // não bloqueia fluxo
      }
    },
    []
  );

  const loadPlanDetails = useCallback(
    async (planId: string) => {
      const res = await fetch(`/api/logistics/plans?planId=${encodeURIComponent(planId)}`);
      const data = await res.json();
      if (res.ok && data.plan) {
        populatePlanForm(data.plan);
        setQuotes(data.quotes || []);
        setHotelQuotes(data.hotelQuotes || []);
        setCarRentalQuotes(data.carRentalQuotes || []);
        if (data.plan.proposalToken && typeof window !== "undefined") {
          setPublicProposalUrl(`${window.location.origin}/proposta-logistica/${data.plan.proposalToken}`);
        } else {
          setPublicProposalUrl("");
        }
        setOptimization(data.optimization || null);
        setVenueInsights(data.venueInsights || null);
        setAirChannelComparison(data.airChannelComparison || null);
        if (Array.isArray(data.vehicles)) setVehicles(data.vehicles);
      }
    },
    [populatePlanForm]
  );

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const [plansRes, provRes] = await Promise.all([
        fetch("/api/logistics/plans"),
        fetch("/api/logistics/providers"),
      ]);
      const plansData = await plansRes.json();
      const provData = await provRes.json();

      if (!plansRes.ok) {
        setErrorMsg(plansData.error || "Erro ao carregar planos logísticos.");
      } else {
        const list: LogisticsPlanItem[] = plansData.plans || [];
        const gqList: GroupQuoteItem[] = plansData.groupQuotes || [];
        setPlans(list);
        setGroupQuotes(gqList);
        if (Array.isArray(plansData.consolidators)) setConsolidators(plansData.consolidators);
        if (plansData.passhubStatus) setPasshubStatus(plansData.passhubStatus);

        if (initialGroupQuoteId) {
          const linkedByGroup = list.find((p) => p.groupQuoteId === initialGroupQuoteId);
          if (linkedByGroup) {
            await loadPlanDetails(linkedByGroup.id);
          } else {
            const gq = gqList.find((x) => x.id === initialGroupQuoteId);
            if (gq && gq.logisticsPlanId) {
              await loadPlanDetails(gq.logisticsPlanId);
            } else {
              setGroupQuoteId(initialGroupQuoteId);
            }
          }
        } else if (initialAssistedQuoteId) {
          const linked = list.find((p) => p.assistedQuoteId === initialAssistedQuoteId);
          if (linked) {
            await loadPlanDetails(linked.id);
          } else {
            setAssistedQuoteId(initialAssistedQuoteId);
          }
        } else if (list.length > 0 && !activePlanId) {
          await loadPlanDetails(list[0].id);
        }
      }

      if (provRes.ok) {
        setProviders(provData.providers || []);
        setVehicles(provData.vehicles || []);
      }
    } catch {
      setErrorMsg("Falha de conexão ao carregar o módulo de logística.");
    } finally {
      setLoading(false);
    }
  }, [activePlanId, initialAssistedQuoteId, initialGroupQuoteId, loadPlanDetails]);

  useEffect(() => {
    loadInitialData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cargoTotals = useMemo(() => {
    const instWeight = instruments.reduce(
      (s, i) => s + Math.max(1, i.quantity) * Math.max(0, i.unitWeightKg),
      0
    );
    const instVol = instruments.reduce(
      (s, i) => s + Math.max(1, i.quantity) * Math.max(0, i.unitVolumeM3),
      0
    );
    return {
      totalWeightKg:
        Math.round((checkedBagsCount * 20 + specialBagsCount * 25 + instWeight) * 10) / 10,
      totalVolumeM3:
        Math.round((checkedBagsCount * 0.11 + specialBagsCount * 0.25 + instVol) * 100) /
        100,
      instrumentsCount: instruments.reduce((s, i) => s + Math.max(1, i.quantity), 0),
    };
  }, [checkedBagsCount, specialBagsCount, instruments]);

  const handleResetNewPlan = () => {
    setActivePlanId(null);
    setAssistedQuoteId("");
    setTitle("");
    setEventName("");
    setCustomerName("");
    setCustomerWhatsapp("");
    setCustomerEmail("");
    setOriginCity("São Paulo, SP");
    setOriginAddress("");
    setEventCity("Barretos, SP");
    setEventAddress("");
    setTripType("ROUND_TRIP");
    setDepartureDate(defaultDatePlus(25));
    setReturnDate(defaultDatePlus(27));
    setEventArrivalDeadline("");
    setConnectionBufferMinutes(90);
    setAirportSearchRadiusKm(200);
    setPassengersCount(15);
    setCheckedBagsCount(15);
    setSpecialBagsCount(2);
    setGroundMarginPercent(12);
    setFlexibilityNotes("");
    setInstruments([]);
    setAirOptionsSnapshot([]);
    setQuotes([]);
    setOptimization(null);
    setGeoData(null);
    setVenueInsights(null);
    setGroupQuoteId("");
    setActivePlanStatus("RASCUNHO");
    setProposalWhatsApp("");
    setStep(1);
    setFeedback("Novo plano iniciado! Preencha a Etapa 1 e avance passo a passo.");
  };

  const handleSavePlan = async (overrideAir?: AirFlightOptionSnapshot[]) => {
    setSaving(true);
    setErrorMsg("");
    try {
      const payload = {
        action: "UPSERT_PLAN",
        id: activePlanId || undefined,
        assistedQuoteId: assistedQuoteId || null,
        groupQuoteId: groupQuoteId || null,
        title: title.trim() || `${eventName || eventCity} (${originCity} → ${eventCity})`,
        eventName,
        customerName,
        customerWhatsapp,
        customerEmail,
        originCity,
        originAddress,
        originLat: geoData?.originPoint?.lat ?? null,
        originLon: geoData?.originPoint?.lon ?? null,
        eventCity,
        eventAddress,
        eventLat: geoData?.eventPoint?.lat ?? null,
        eventLon: geoData?.eventPoint?.lon ?? null,
        tripType,
        departureDate,
        returnDate: tripType === "ROUND_TRIP" ? returnDate : "",
        eventArrivalDeadline: eventArrivalDeadline
          ? `${eventArrivalDeadline}:00-03:00`
          : null,
        connectionBufferMinutes,
        airportSearchRadiusKm,
        passengersCount,
        checkedBagsCount,
        specialBagsCount,
        instruments,
        flexibilityNotes,
        groundMarginPercent,
        airOptionsSnapshot: overrideAir ?? airOptionsSnapshot,
      };
      const res = await fetch("/api/logistics/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Erro ao salvar plano logístico.");
        return null;
      }
      populatePlanForm(data.plan);
      setOptimization(data.optimization || null);
      setPlans((prev) => [data.plan, ...prev.filter((p) => p.id !== data.plan.id)]);
      return data.plan as LogisticsPlanItem;
    } catch {
      setErrorMsg("Erro de rede ao salvar plano logístico.");
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleAnalyzeGeo = async (silent = false) => {
    setGeoLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/logistics/geo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originQuery: originAddress ? `${originAddress}, ${originCity}` : originCity,
          eventQuery: eventAddress ? `${eventAddress}, ${eventCity}` : eventCity,
          radiusKm: airportSearchRadiusKm,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Não foi possível localizar o destino.");
        return false;
      }
      const nextGeo: GeoAnalysisState = {
        originPoint: data.originPoint,
        eventPoint: data.eventPoint,
        radiusKm: data.radiusKm,
        originAirports: data.originAirports || [],
        destinationAirports: data.destinationAirports || [],
        airportRoutes: data.airportRoutes || [],
        directRoadRoute: data.directRoadRoute || null,
      };
      setGeoData(nextGeo);
      if (nextGeo.originAirports[0]?.iata) {
        setManualAirOrigin(nextGeo.originAirports[0].iata);
      }
      if (nextGeo.destinationAirports[0]?.iata) {
        setManualAirDest(nextGeo.destinationAirports[0].iata);
      }
      if (!silent) {
        setFeedback(
          `Mapa atualizado: ${nextGeo.destinationAirports.length} aeroporto(s) encontrado(s) num raio de ${nextGeo.radiusKm} km de ${nextGeo.eventPoint?.label}.`
        );
      }
      return true;
    } catch {
      setErrorMsg("Erro ao consultar o serviço geográfico.");
      return false;
    } finally {
      setGeoLoading(false);
    }
  };

  // Avançar Etapa 1 -> Etapa 2 (salva plano + já calcula mapa e aeroportos automaticamente!)
  const handleAdvanceFromStep1 = async () => {
    if (!originCity.trim() || !eventCity.trim()) {
      setErrorMsg("Informe a cidade de origem e a cidade do evento para avançar.");
      return;
    }
    const saved = await handleSavePlan();
    if (!saved) return;
    setStep(2);
    await Promise.all([
      handleAnalyzeGeo(true),
      fetchVenueInsightsForQuery({
        eventCity,
        eventAddress,
        eventName,
        passengersCount,
      }),
    ]);
    setFeedback(
      "Etapa 1 salva! Veja abaixo os aeroportos mais próximos e distâncias rodoviárias."
    );
  };

  const handleImportAirFromGateway = async (
    originIata: string,
    destIata: string,
    isAlt: boolean
  ) => {
    setImportingIata(destIata);
    setErrorMsg("");
    try {
      let planIdToUse = activePlanId;
      if (!planIdToUse) {
        const saved = await handleSavePlan();
        if (!saved) return;
        planIdToUse = saved.id;
      }
      const res = await fetch("/api/logistics/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "FETCH_AIR_OPTIONS",
          planId: planIdToUse,
          originIata,
          destinationIata: destIata,
          isAlternativeAirport: isAlt,
          allowLiveCreditSpend: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Erro ao importar voos do motor aéreo.");
        return;
      }
      populatePlanForm(data.plan);
      setOptimization(data.optimization || null);
      setStep(3);
      setFeedback(
        `${data.importedCount || 0} voo(s) ${originIata}→${destIata} importado(s)! Você pode importar outros aeroportos ou avançar para a Etapa 4 (Terrestre).`
      );
    } catch {
      setErrorMsg("Erro ao buscar voos no motor aéreo.");
    } finally {
      setImportingIata(null);
    }
  };

  const handleAddManualAirOption = async () => {
    const price = Number(manualAirPrice);
    if (!manualAirOrigin || !manualAirDest || !Number.isFinite(price) || price <= 0) {
      setErrorMsg("Informe origem IATA, destino IATA e valor total válido para o voo.");
      return;
    }
    const newOpt: AirFlightOptionSnapshot = {
      id: `air-man-${Date.now()}`,
      airline: manualAirAirline.trim() || "Companhia Aérea",
      flightCode: manualAirCode.trim().toUpperCase() || "VOOG",
      originIata: manualAirOrigin.trim().toUpperCase().slice(0, 3),
      destinationIata: manualAirDest.trim().toUpperCase().slice(0, 3),
      departureIso: `${departureDate}T${manualAirDepTime || "08:30"}:00-03:00`,
      arrivalIso: `${departureDate}T${manualAirArrTime || "10:00"}:00-03:00`,
      durationMinutes: 95,
      totalGroupPriceBrl: price,
      priceStatus: manualAirStatus,
      checkedBagsIncludedPerPax: 0,
      source: manualAirSource || "PassHub (Consolidadora B2B)",
      isAlternativeAirport: manualAirAlt,
    };
    const nextAir = [...airOptionsSnapshot, newOpt];
    setAirOptionsSnapshot(nextAir);
    const saved = await handleSavePlan(nextAir);
    if (saved) {
      await loadPlanDetails(saved.id);
      setFeedback(
        `Voo ${newOpt.airline} ${newOpt.flightCode} (${newOpt.source}) adicionado ao plano!`
      );
    }
  };

  const handleSearchLiveGoogleHotelsForPlan = async () => {
    const destQuery = eventCity.trim() || manualAirDest.trim();
    if (!destQuery) {
      setErrorMsg("Informe a cidade do evento na Etapa 1 para buscar hotéis reais.");
      return;
    }
    const checkIn = departureDate || defaultDatePlus(25);
    const inMs = new Date(`${checkIn}T12:00:00Z`).getTime();
    const checkOut =
      returnDate && returnDate > checkIn
        ? returnDate
        : new Date(inMs + Math.max(1, hNightsCount) * 86400000)
            .toISOString()
            .slice(0, 10);

    setLiveHotelsLoading(true);
    setLiveHotelFeedback("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/hotels/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destination: destQuery,
          locationHint:
            liveHotelQueryHint.trim() || eventAddress.trim() || eventName.trim(),
          checkInDate: checkIn,
          checkOutDate: checkOut,
          adults: Math.max(1, passengersCount),
          roomsCount: Math.max(1, hRoomsCount),
          sortBy: "RELEVANCE",
        }),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        setErrorMsg(
          data.error ||
            data.errorMessage ||
            "Não foi possível consultar o Google Hotels agora."
        );
        return;
      }
      const list: LiveHotelOffer[] = Array.isArray(data.hotels) ? data.hotels : [];
      setLiveHotelResults(list);
      if (data.nightsCount) {
        setHNightsCount(Math.max(1, data.nightsCount));
      }
      setLiveHotelFeedback(
        list.length > 0
          ? `Google Hotels Ao Vivo (${data.queryUsed}): ${list.length} hotel(is) real(is) encontrado(s) para ${data.nightsCount} noite(s) e ${data.roomsCount} quarto(s).`
          : `Nenhum hotel com tarifa disponível retornado para "${data.queryUsed}".`
      );
    } catch {
      setErrorMsg("Falha de conexão ao consultar hotéis reais no Google Hotels.");
    } finally {
      setLiveHotelsLoading(false);
    }
  };

  const handleImportLiveHotelIntoPlan = async (hotel: LiveHotelOffer) => {
    setSaving(true);
    setErrorMsg("");
    try {
      let planIdToUse = activePlanId;
      if (!planIdToUse) {
        const saved = await handleSavePlan();
        if (!saved) return;
        planIdToUse = saved.id;
      }
      const res = await fetch("/api/logistics/consolidators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPSERT_HOTEL_QUOTE",
          logisticsPlanId: planIdToUse,
          consolidatorName: `Google Hotels (${hotel.sourceProvider || "Ao Vivo"})`,
          hotelName: hotel.name,
          roomType: hRoomType || "Standard Duplo",
          roomsCount: hotel.roomsCount,
          nightsCount: hotel.nightsCount,
          nightlyRateBrl: hotel.nightlyRatePerRoomBrl,
          taxesFeesBrl: 0,
          distanceToVenueKm: hDistanceKm,
          breakfastIncluded: hotel.breakfastIncluded,
          freeCancellation: hotel.freeCancellation,
          priceStatus: "QUOTED",
          passengersCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Erro ao importar hotel para o plano.");
        return;
      }
      await loadPlanDetails(planIdToUse);
      setFeedback(
        `Hotel real "${hotel.name}" importado do Google Hotels para o plano (${formatBRL(
          data.hotelQuote.totalCalculatedBrl
        )})!`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveHotelQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    try {
      let planIdToUse = activePlanId;
      if (!planIdToUse) {
        const saved = await handleSavePlan();
        if (!saved) return;
        planIdToUse = saved.id;
      }
      const res = await fetch("/api/logistics/consolidators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPSERT_HOTEL_QUOTE",
          logisticsPlanId: planIdToUse,
          consolidatorName: hConsolidatorName,
          hotelName: hHotelName,
          roomType: hRoomType,
          roomsCount: hRoomsCount,
          nightsCount: hNightsCount,
          nightlyRateBrl: hNightlyRate,
          taxesFeesBrl: hTaxes,
          distanceToVenueKm: hDistanceKm,
          breakfastIncluded: hBreakfast,
          freeCancellation: hFreeCancel,
          priceStatus: hPriceStatus,
          passengersCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Erro ao salvar cotação de hotel.");
        return;
      }
      setHHotelName("");
      await loadPlanDetails(planIdToUse);
      setFeedback(
        `Hotel "${data.hotelQuote.hotelName}" (${data.hotelQuote.consolidatorName}) salvo: ${formatBRL(
          data.hotelQuote.totalCalculatedBrl
        )}!`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCarRentalQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    try {
      let planIdToUse = activePlanId;
      if (!planIdToUse) {
        const saved = await handleSavePlan();
        if (!saved) return;
        planIdToUse = saved.id;
      }
      const res = await fetch("/api/logistics/consolidators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPSERT_CAR_RENTAL_QUOTE",
          logisticsPlanId: planIdToUse,
          consolidatorName: carConsolidatorName,
          rentalAgency: carAgency,
          vehicleCategory: carCategory,
          vehicleModel: carModel,
          pickupLocation: carPickup,
          dropoffLocation: carPickup,
          vehiclesCount: carVehiclesCount,
          daysCount: carDaysCount,
          dailyRateBrl: carDailyRate,
          insuranceBrl: carInsurance,
          taxesFeesBrl: carTaxes,
          unlimitedKm: carUnlimitedKm,
          freeCancellation: carFreeCancel,
          priceStatus: carPriceStatus,
          passengersCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Erro ao salvar cotação de locação.");
        return;
      }
      setCarModel("");
      await loadPlanDetails(planIdToUse);
      setFeedback(
        `Locação "${data.carRentalQuote.rentalAgency} (${data.carRentalQuote.vehicleCategory})" salva: ${formatBRL(
          data.carRentalQuote.totalCalculatedBrl
        )}!`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateProposalLink = async () => {
    setGeneratingProposalLink(true);
    setErrorMsg("");
    try {
      let planIdToUse = activePlanId;
      if (!planIdToUse) {
        const saved = await handleSavePlan();
        if (!saved) return;
        planIdToUse = saved.id;
      }
      const res = await fetch("/api/logistics/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "GENERATE_PROPOSAL_LINK",
          planId: planIdToUse,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.proposalUrl) {
        setErrorMsg(data.error || "Não foi possível gerar o link público da proposta.");
        return;
      }
      setPublicProposalUrl(data.proposalUrl);
      navigator.clipboard?.writeText(data.proposalUrl).catch(() => {});
      setFeedback(`Link público da proposta gerado e copiado: ${data.proposalUrl}`);
    } finally {
      setGeneratingProposalLink(false);
    }
  };

  const handleSaveConsolidator = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/logistics/consolidators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPSERT_CONSOLIDATOR",
          name: cName,
          portalUrl: cPortalUrl,
          contactName: cContact,
          whatsapp: cWhatsapp,
          verticals: ["AIR", "HOTEL", "CAR_RENTAL"],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Erro ao salvar consolidadora.");
        return;
      }
      setConsolidators((prev) => [
        ...prev.filter((c) => c.id !== data.consolidator.id),
        data.consolidator,
      ]);
      setCName("");
      setCPortalUrl("");
      setCContact("");
      setCWhatsapp("");
      setFeedback(`Consolidadora "${data.consolidator.name}" cadastrada!`);
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveAirOption = async (airId: string) => {
    const nextAir = airOptionsSnapshot.filter((a) => a.id !== airId);
    setAirOptionsSnapshot(nextAir);
    if (activePlanId) {
      await handleSavePlan(nextAir);
    }
  };

  const handleSelectScenario = async (scenario: EvaluatedLogisticsScenario) => {
    if (!activePlanId) return;
    setSelectingScenarioId(scenario.id);
    setErrorMsg("");
    try {
      const res = await fetch("/api/logistics/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SELECT_SCENARIO",
          planId: activePlanId,
          scenarioId: scenario.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Erro ao selecionar cenário.");
        return;
      }
      setProposalWhatsApp(
        typeof data.proposalWhatsApp === "string"
          ? data.proposalWhatsApp
          : data.proposalWhatsApp?.formattedMessage || ""
      );
      setActivePlanStatus("PROPOSTA_PRONTA");
      setFeedback(
        `Cenário ${scenario.scenarioCode} selecionado e registrado na memória preditiva da casa de show! Proposta WhatsApp pronta logo abaixo.`
      );
    } catch {
      setErrorMsg("Erro ao selecionar cenário.");
    } finally {
      setSelectingScenarioId(null);
    }
  };

  const handleApprovePlan = async () => {
    if (!activePlanId) return;
    setApprovingPlan(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/logistics/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "APPROVE_PLAN", planId: activePlanId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Erro ao aprovar plano.");
        return;
      }
      setActivePlanStatus("APROVADO");
      setFeedback(
        "Plano marcado como APROVADO! Essa logística agora tem peso prioritário na inteligência preditiva para futuros eventos nesta casa de show."
      );
      await loadInitialData();
    } catch {
      setErrorMsg("Erro de rede ao aprovar plano.");
    } finally {
      setApprovingPlan(false);
    }
  };

  const handleApplyVenueSuggestion = async (suggestion: VenueLogisticsSuggestion) => {
    setApplyingSuggestionKey(suggestion.patternKey);
    setErrorMsg("");
    try {
      let planIdToUse = activePlanId;
      if (!planIdToUse) {
        const saved = await handleSavePlan();
        if (!saved) return;
        planIdToUse = saved.id;
      }
      const res = await fetch("/api/logistics/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPLY_VENUE_SUGGESTION",
          planId: planIdToUse,
          suggestion,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Não foi possível aplicar a sugestão preditiva.");
        return;
      }
      if (Array.isArray(data.quotes)) setQuotes(data.quotes);
      if (data.optimization) setOptimization(data.optimization);
      setStep(4);
      setFeedback(
        `Sugestão histórica aplicada como ESTIMATIVA (${suggestion.groundProviderName || "parceiro"} • ${suggestion.groundVehicleName || suggestion.groundModality}). Reconfirme o preço e a disponibilidade na Etapa 4!`
      );
    } catch {
      setErrorMsg("Erro ao aplicar sugestão preditiva.");
    } finally {
      setApplyingSuggestionKey(null);
    }
  };

  const handleOpenGroupQuote = async (gq: GroupQuoteItem) => {
    const linked =
      plans.find((p) => p.groupQuoteId === gq.id) ||
      (gq.logisticsPlanId ? plans.find((p) => p.id === gq.logisticsPlanId) : undefined);
    if (linked) {
      await loadPlanDetails(linked.id);
      setStep(1);
      setFeedback(`Solicitação ${gq.id} (${gq.leaderName}) carregada no assistente!`);
      return;
    }
    setActivePlanId(null);
    setGroupQuoteId(gq.id);
    setEventName(gq.eventOrDestination || "");
    setCustomerName(gq.companyName ? `${gq.leaderName} (${gq.companyName})` : gq.leaderName);
    setCustomerWhatsapp(gq.leaderWhatsapp);
    setCustomerEmail(gq.leaderEmail);
    setOriginCity(gq.originCity || gq.originIata || "São Paulo, SP");
    setEventCity(gq.eventCity || gq.destinationIata || "");
    setEventAddress(gq.eventAddress || "");
    setDepartureDate(gq.departureDate || defaultDatePlus(20));
    setReturnDate(gq.returnDate || "");
    setTripType(gq.returnDate ? "ROUND_TRIP" : "ONE_WAY");
    setPassengersCount(gq.passengersCount || 4);
    setCheckedBagsCount(gq.checkedBagsCount ?? gq.passengersCount ?? 4);
    setSpecialBagsCount(gq.specialBagsCount || 0);
    setStep(1);
    await fetchVenueInsightsForQuery({
      eventCity: gq.eventCity || gq.eventOrDestination || "",
      eventAddress: gq.eventAddress || "",
      eventName: gq.eventOrDestination || "",
      passengersCount: gq.passengersCount || 4,
    });
    setFeedback(`Dados da solicitação ${gq.id} preenchidos na Etapa 1!`);
  };

  const handleAddInstrumentPreset = (preset: {
    name: string;
    quantity: number;
    unitWeightKg: number;
    unitVolumeM3: number;
    fragile: boolean;
  }) => {
    setInstruments((prev) => [
      ...prev,
      {
        id: `inst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...preset,
        requiresAirConfirmation: true,
      },
    ]);
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/logistics/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPSERT_PROVIDER",
          name: provName,
          modalities: provModalities,
          regionsServed: provRegions,
          contactName: provContact,
          whatsapp: provWhatsapp,
          email: provEmail,
          defaultConditions: provConditions,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Erro ao salvar fornecedor.");
        return;
      }
      const created: GroundProviderItem = data.provider;
      setProviders((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      // Já seleciona o fornecedor recém-criado na cotação da Etapa 4!
      setQProviderId(created.id);
      setQProviderName(created.name);
      setProvName("");
      setProvContact("");
      setProvWhatsapp("");
      setProvEmail("");
      setShowInlineNewProvider(false);
      setFeedback(
        `Fornecedor "${created.name}" cadastrado e já selecionado para sua cotação!`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/logistics/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPSERT_VEHICLE",
          name: vehName,
          modality: vehModality,
          passengerCapacity: vehPaxCap,
          checkedBagsCapacity: vehBagsCap,
          cargoVolumeM3: vehVolM3,
          cargoWeightKg: vehWeightKg,
          avgFuelKmPerLiter: vehFuelKmL,
          notes: vehNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Erro ao salvar veículo.");
        return;
      }
      setVehicles((prev) => [...prev.filter((v) => v.id !== data.vehicle.id), data.vehicle]);
      setVehName("");
      setVehNotes("");
      setFeedback(`Veículo "${data.vehicle.name}" adicionado ao catálogo!`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGroundQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    try {
      let planIdToUse = activePlanId;
      if (!planIdToUse) {
        const saved = await handleSavePlan();
        if (!saved) return;
        planIdToUse = saved.id;
      }
      const res = await fetch("/api/logistics/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingQuoteId || undefined,
          logisticsPlanId: planIdToUse,
          providerId: qProviderId || null,
          providerName: qProviderName,
          vehicleTypeId: qVehicleTypeId || null,
          vehicleName: qVehicleName,
          modality: qModality,
          originLabel: qOriginLabel,
          destinationLabel: qDestinationLabel,
          originIata: qOriginIata,
          distanceKm: qDistanceKm,
          durationMinutes: qDurationMin,
          pricingModel: qPricingModel,
          vehiclesQuantity: qVehiclesQty,
          daysCount: qDaysCount,
          unitPriceBrl: qUnitPrice,
          basePriceBrl: qBasePrice,
          fuelCostBrl: qFuelCost,
          tollCostBrl: qTollCost,
          parkingCostBrl: qParkingCost,
          taxesFeesBrl: qTaxesCost,
          includesFuel: qIncludesFuel,
          includesTolls: qIncludesTolls,
          includesParking: qIncludesParking,
          includesDriver: qIncludesDriver,
          includesRoundTrip: qIncludesRoundTrip,
          priceStatus: qPriceStatus,
          availabilityDeclared: qAvailDeclared,
          validUntil: qValidUntil ? `${qValidUntil}:00-03:00` : null,
          sourceType: "MANUAL",
          sourceChannel: qSourceChannel,
          conditionsNotes: qConditions,
          previewPassengersCount: passengersCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Erro ao salvar cotação terrestre.");
        return;
      }
      setEditingQuoteId(null);
      await loadPlanDetails(planIdToUse);
      setFeedback(
        `Cotação de "${data.quote.providerName}" salva! Adicione outra opção para comparar ou avance para a Etapa 5 (Comparar Cenários).`
      );
    } finally {
      setSaving(false);
    }
  };

  const prefillQuoteFromRoute = (params: {
    originLabel: string;
    destinationLabel: string;
    originIata?: string;
    distanceKm: number;
    durationMinutes: number;
    goToStep4?: boolean;
  }) => {
    setEditingQuoteId(null);
    setQOriginLabel(params.originLabel);
    setQDestinationLabel(params.destinationLabel);
    setQOriginIata(params.originIata || "");
    setQDistanceKm(params.distanceKm);
    setQDurationMin(params.durationMinutes);
    if (params.goToStep4) setStep(4);
    setFeedback(
      `Trecho "${params.originLabel} → ${params.destinationLabel}" (${params.distanceKm} km) preenchido!`
    );
  };

  // Metadados das 5 etapas do Assistente
  const wizardSteps: Array<{
    num: WizardStep;
    title: string;
    subtitle: string;
    done: boolean;
  }> = [
    {
      num: 1,
      title: "Evento & Banda",
      subtitle: `${passengersCount} pax • ${eventCity.split(",")[0] || "Destino"}`,
      done: Boolean(activePlanId),
    },
    {
      num: 2,
      title: "Mapa & Aeroportos",
      subtitle: geoData
        ? `${geoData.destinationAirports.length} aero(s) no raio`
        : `Raio ${airportSearchRadiusKm} km`,
      done: Boolean(geoData),
    },
    {
      num: 3,
      title: "Voos (Aéreo)",
      subtitle:
        airOptionsSnapshot.length > 0
          ? `${airOptionsSnapshot.length} voo(s) no plano`
          : "Opcional (ou só terra)",
      done: airOptionsSnapshot.length > 0,
    },
    {
      num: 4,
      title: "Terrestre & Fornecedores",
      subtitle: `${quotes.length} cotação(ões)`,
      done: quotes.length > 0,
    },
    {
      num: 5,
      title: "Comparar & Proposta",
      subtitle: optimization?.recommendedConfirmed
        ? formatBRL(optimization.recommendedConfirmed.totalCostBrl)
        : `${optimization?.allScenarios.length || 0} cenário(s)`,
      done: Boolean(optimization?.recommendedConfirmed),
    },
  ];

  const renderScenarioCard = (sc: EvaluatedLogisticsScenario) => {
    const meta = PRICE_CLASSIFICATION_META[sc.classification];
    const isExpanded = expandedScenarioId === sc.id;
    const isPendingZero = sc.classification === "PENDING" && sc.totalCostBrl === 0;

    return (
      <div
        key={sc.id}
        className={`rounded-2xl border p-4 transition ${
          sc.isRecommended
            ? "bg-emerald-50/70 border-emerald-400 ring-2 ring-emerald-200/70 shadow-sm"
            : !sc.isFeasible
            ? "bg-rose-50/40 border-rose-200"
            : "bg-white border-slate-200 hover:border-slate-300"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-black px-2 py-0.5 rounded-lg bg-[#0B0F19] text-white">
                Cenário {sc.scenarioCode}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${meta.badgeClass}`}
              >
                {meta.label}
              </span>
              {sc.isRecommended && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold shadow-xs">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>RECOMENDADO • Menor Custo Confirmado</span>
                </span>
              )}
              {!sc.isFeasible && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">
                  <XCircle className="w-3 h-3" />
                  <span>INVIÁVEL</span>
                </span>
              )}
            </div>

            <h4 className="text-sm font-extrabold text-slate-900">{sc.title}</h4>
            <p className="text-xs text-slate-600">{sc.compositionSummary}</p>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-1">
              <span className="inline-flex items-center gap-1 font-medium">
                <Clock className="w-3.5 h-3.5 text-indigo-500" />
                Tempo total:{" "}
                <strong className="text-slate-800">
                  {formatDuration(sc.totalDurationMinutes)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 font-medium">
                <Truck className="w-3.5 h-3.5 text-slate-500" />
                Frota: <strong className="text-slate-800">{sc.vehiclesSummary}</strong>
              </span>
              {sc.expiresAt && (
                <span className="font-mono text-[10px] text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  Validade: {new Date(sc.expiresAt).toLocaleString("pt-BR")}
                </span>
              )}
            </div>
          </div>

          <div className="text-right shrink-0 space-y-1">
            {isPendingZero ? (
              <div className="text-sm font-extrabold text-slate-600">
                Aguardando Cotação
              </div>
            ) : (
              <>
                <div className="font-mono tabular-nums text-xl font-black text-slate-950">
                  {formatBRL(sc.totalCostBrl)}
                </div>
                <div className="font-mono tabular-nums text-[11px] font-semibold text-slate-500">
                  {formatBRL(sc.costPerPassengerBrl)} / passageiro
                </div>
              </>
            )}
            <div className="flex flex-wrap justify-end gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setExpandedScenarioId(isExpanded ? null : sc.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-bold text-slate-700"
              >
                {isExpanded ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>Ocultar</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>Detalhes</span>
                  </>
                )}
              </button>
              {sc.classification === "PENDING" ? (
                <button
                  type="button"
                  onClick={() => {
                    setQOriginLabel(sc.legs[0]?.originLabel || originCity);
                    setQDestinationLabel(sc.legs[0]?.destinationLabel || eventCity);
                    setStep(4);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Cotar na Etapa 4</span>
                </button>
              ) : (
                sc.isFeasible && (
                  <button
                    type="button"
                    disabled={selectingScenarioId === sc.id}
                    onClick={() => handleSelectScenario(sc)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-extrabold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>
                      {selectingScenarioId === sc.id
                        ? "Gerando..."
                        : "Gerar Proposta WhatsApp"}
                    </span>
                  </button>
                )
              )}
            </div>
          </div>
        </div>

        {sc.infeasibilityReasons.length > 0 && (
          <div className="mt-3 rounded-xl bg-rose-100/70 border border-rose-200 p-3 space-y-1">
            {sc.infeasibilityReasons.map((reason, idx) => (
              <div
                key={idx}
                className="flex items-start gap-1.5 text-[11px] font-semibold text-rose-900"
              >
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{reason}</span>
              </div>
            ))}
          </div>
        )}

        {sc.warnings.length > 0 && (
          <div className="mt-3 rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1">
            {sc.warnings.map((w, idx) => (
              <div
                key={idx}
                className="flex items-start gap-1.5 text-[11px] font-medium text-amber-900"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {isExpanded && (
          <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Trechos da Viagem ({sc.legs.length})
              </div>
              {sc.legs.map((leg) => (
                <div
                  key={`${leg.order}-${leg.direction}`}
                  className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                      {leg.mode === "AIR" ? (
                        <Plane className="w-3.5 h-3.5 text-indigo-600" />
                      ) : (
                        <Bus className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      <span>
                        #{leg.order} {leg.originLabel} → {leg.destinationLabel}
                      </span>
                    </span>
                    <span className="font-mono text-[10px] font-bold text-slate-500">
                      {formatDuration(leg.durationMinutes)}
                      {leg.distanceKm ? ` • ${leg.distanceKm} km` : ""}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {leg.providerName} • {leg.vehicleOrFlight}
                    {leg.vehiclesCount && leg.vehiclesCount > 1
                      ? ` (${leg.vehiclesCount}x veículos)`
                      : ""}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Composição Detalhada de Custos
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 divide-y divide-slate-200 text-xs">
                {sc.costItems.length === 0 ? (
                  <div className="p-3 text-slate-500">
                    Registre cotações terrestres na Etapa 4 para compor este cenário.
                  </div>
                ) : (
                  sc.costItems.map((item, idx) => (
                    <div key={idx} className="p-2.5 flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-800">{item.label}</div>
                        <div className="text-[10px] text-slate-500">
                          {item.source} • {item.inclusionRule}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono tabular-nums font-extrabold text-slate-900">
                          {formatBRL(item.amountBrl)}
                        </div>
                        <div className="text-[9px] font-bold uppercase text-slate-500">
                          {PRICE_CLASSIFICATION_META[item.status].label}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <SingFlightLoadingModal
        open={geoLoading || Boolean(importingIata)}
        origin={originCity}
        destination={importingIata || eventCity}
        variant={importingIata ? "FLIGHT_SEARCH" : "LOGISTICS"}
      />
      {/* Barra Superior Compacta: Planos Salvos + Botão Fixo de Fornecedores & Frota */}
      <div className="rounded-2xl bg-white border border-slate-200 p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activePlanId || ""}
            onChange={(e) => {
              if (e.target.value) loadPlanDetails(e.target.value);
            }}
            className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 max-w-xs"
          >
            <option value="">
              {plans.length === 0
                ? "Novo Plano (ainda não salvo)"
                : "Carregar Plano Salvo..."}
            </option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.passengersCount} pax)
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleResetNewPlan}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo Plano</span>
          </button>

          <button
            type="button"
            onClick={loadInitialData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
            title="Atualizar dados"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Botão SEMPRE VISÍVEL para gerenciar Fornecedores e Veículos */}
        <button
          type="button"
          onClick={() => {
            setProvidersModalTab("PROVIDERS");
            setShowProvidersModal(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-indigo-900 text-xs font-extrabold transition"
        >
          <Building2 className="w-4 h-4 text-indigo-600" />
          <span>
            Cadastrar / Gerenciar Fornecedores ({providers.length}) &amp; Veículos (
            {vehicles.length})
          </span>
        </button>
      </div>

      {/* Caixa de Entrada: Solicitações recebidas de /servicos/viagens-corporativas-e-grupos */}
      {groupQuotes.length > 0 && (
        <div className="rounded-2xl bg-white border border-indigo-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 bg-indigo-50/80 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-indigo-950">
              <Users className="w-4 h-4 text-indigo-600" />
              <span>
                Solicitações do Site — Viagens Corporativas, Bandas &amp; Grupos (
                {groupQuotes.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowGroupInbox((v) => !v)}
              className="text-[11px] font-bold text-indigo-700 hover:underline"
            >
              {showGroupInbox ? "Minimizar lista" : "Ver solicitações"}
            </button>
          </div>
          {showGroupInbox && (
            <div className="p-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-56 overflow-y-auto">
              {groupQuotes.slice(0, 9).map((gq) => {
                const isSelected = Boolean(groupQuoteId && groupQuoteId === gq.id);
                return (
                  <div
                    key={gq.id}
                    className={`rounded-xl border p-3 text-xs flex flex-col justify-between gap-2 transition ${
                      isSelected
                        ? "bg-indigo-50/70 border-indigo-400 ring-1 ring-indigo-300"
                        : "bg-slate-50 border-slate-200 hover:border-indigo-300"
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-slate-900 truncate">
                          {gq.leaderName}
                          {gq.companyName ? ` • ${gq.companyName}` : ""}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold shrink-0">
                          {gq.requestType || "GRUPO"} • {gq.passengersCount} pax
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-700 truncate">
                        <strong>{gq.eventOrDestination}</strong>
                        {gq.eventAddress ? ` (${gq.eventAddress})` : ""}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {gq.originCity || gq.originIata} → {gq.eventCity || gq.destinationIata} •{" "}
                        {gq.departureDate}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/80">
                      <span className="font-mono text-[10px] text-slate-500">
                        {gq.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenGroupQuote(gq)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-extrabold"
                      >
                        Abrir no Assistente
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Inteligência Preditiva por Casa de Show (sugere logísticas já usadas nessa casa) */}
      {venueInsights && venueInsights.suggestions.length > 0 && (
        <div className="rounded-2xl bg-gradient-to-r from-[#0B0F19] via-indigo-950 to-[#0B0F19] text-white border border-indigo-400/40 p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
              <div>
                <div className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-emerald-400">
                  Inteligência Preditiva • Memória da Casa de Show ({venueInsights.venueLabel})
                </div>
                <div className="text-xs font-bold text-white">
                  {venueInsights.headline}
                </div>
              </div>
            </div>
            <span className="text-[10px] font-mono text-indigo-200 bg-white/10 px-2.5 py-1 rounded-full">
              {venueInsights.totalHistoryMatches} histórico(s) compatível(is)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {venueInsights.suggestions.map((sug) => (
              <div
                key={sug.patternKey}
                className="rounded-xl bg-white/10 border border-white/15 p-3 text-xs space-y-2 flex flex-col justify-between"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-black px-2 py-0.5 rounded bg-emerald-500 text-slate-950">
                      Cenário {sug.scenarioCode} • {sug.confidencePercent}% confiança
                    </span>
                    {sug.avgCostPerPaxBrl > 0 && (
                      <span className="font-mono text-[11px] font-extrabold text-emerald-300">
                        ~{formatBRL(sug.avgCostPerPaxBrl)}/pax
                      </span>
                    )}
                  </div>
                  <div className="font-extrabold text-white">
                    {sug.destinationIata ? `Voo ${sug.destinationIata} + ` : "Rodoviário Direto • "}
                    {sug.groundVehicleName || sug.groundModality || "Transfer"}
                  </div>
                  <div className="text-[11px] text-indigo-200">
                    Fornecedor: <strong>{sug.groundProviderName || "A confirmar"}</strong>
                    {sug.avgGroundDistanceKm > 0 ? ` • ${sug.avgGroundDistanceKm} km` : ""}
                  </div>
                  <div className="text-[10px] text-slate-300">
                    {sug.reasons.join(" • ")}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={applyingSuggestionKey === sug.patternKey}
                  onClick={() => handleApplyVenueSuggestion(sug)}
                  className="w-full py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-extrabold text-[11px] transition"
                >
                  {applyingSuggestionKey === sug.patternKey
                    ? "Aplicando..."
                    : "Usar como Possibilidade (Estimativa)"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stepper Guiado em 5 Etapas */}
      <div className="rounded-2xl bg-white border border-slate-200 p-3 shadow-xs">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {wizardSteps.map((s) => {
            const isCurrent = step === s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => setStep(s.num)}
                className={`text-left rounded-xl p-3 border transition flex items-start gap-2.5 ${
                  isCurrent
                    ? "bg-[#0B0F19] text-white border-[#0B0F19] shadow-sm"
                    : s.done
                    ? "bg-emerald-50/70 text-slate-900 border-emerald-200 hover:border-emerald-400"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300"
                }`}
              >
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black shrink-0 mt-0.5 ${
                    isCurrent
                      ? "bg-indigo-500 text-white"
                      : s.done
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {s.done && !isCurrent ? <Check className="w-3.5 h-3.5" /> : s.num}
                </div>
                <div className="min-w-0">
                  <div
                    className={`text-xs font-extrabold truncate ${
                      isCurrent ? "text-white" : "text-slate-900"
                    }`}
                  >
                    {s.title}
                  </div>
                  <div
                    className={`text-[10px] truncate mt-0.5 ${
                      isCurrent ? "text-slate-300" : "text-slate-500"
                    }`}
                  >
                    {s.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Feedback & Erros */}
      {feedback && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-300 px-4 py-3 text-xs font-bold text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback("")}
            className="text-emerald-700 hover:underline text-[11px]"
          >
            Fechar
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-300 px-4 py-3 text-xs font-bold text-rose-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg("")}
            className="text-rose-700 hover:underline text-[11px]"
          >
            Fechar
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ETAPA 1: DADOS DO EVENTO, BANDA & INSTRUMENTOS                        */}
      {/* ===================================================================== */}
      {step === 1 && (
        <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-indigo-600">
                Passo 1 de 5
              </span>
              <h2 className="text-lg font-extrabold text-slate-950">
                Quem vai viajar, para qual evento e com quais equipamentos?
              </h2>
              <p className="text-xs text-slate-500">
                Preencha os dados básicos da banda/grupo. Ao avançar, salvamos o plano e já localizamos automaticamente os aeroportos próximos.
              </p>
            </div>
            {assistedQuoteId && (
              <span className="px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 font-mono text-[11px] font-bold">
                Cotação vinculada: {assistedQuoteId}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Nome do Show / Evento
              </label>
              <input
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
                placeholder="Ex.: Festa do Peão de Barretos"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Banda / Produtor Responsável
              </label>
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Ex.: Banda Horizonte / João"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                WhatsApp do Produtor
              </label>
              <input
                value={customerWhatsapp}
                onChange={(e) => setCustomerWhatsapp(e.target.value)}
                placeholder="(11) 99999-9999"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Cidade de Origem (Saída) *
              </label>
              <input
                value={originCity}
                onChange={(e) => setOriginCity(e.target.value)}
                placeholder="Ex.: São Paulo, SP"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Cidade / UF do Evento *
              </label>
              <input
                value={eventCity}
                onChange={(e) => setEventCity(e.target.value)}
                placeholder="Ex.: Barretos, SP ou Gramado, RS"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Local / Arena do Evento (Opcional)
              </label>
              <input
                value={eventAddress}
                onChange={(e) => setEventAddress(e.target.value)}
                placeholder="Ex.: Parque do Peão"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Viagem</label>
              <select
                value={tripType}
                onChange={(e) => setTripType(e.target.value as "ROUND_TRIP" | "ONE_WAY")}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 bg-white"
              >
                <option value="ROUND_TRIP">Ida e Volta</option>
                <option value="ONE_WAY">Somente Ida</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Data Ida</label>
              <input
                type="date"
                value={departureDate}
                onChange={(e) => setDepartureDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Data Volta</label>
              <input
                type="date"
                disabled={tripType === "ONE_WAY"}
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 disabled:bg-slate-100"
              />
            </div>
            <div className="col-span-2">
              <label className="block font-bold text-slate-700 mb-1">
                Horário Limite de Chegada no Evento (Opcional)
              </label>
              <input
                type="datetime-local"
                value={eventArrivalDeadline}
                onChange={(e) => setEventArrivalDeadline(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs pt-2 border-t border-slate-100">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Total de Passageiros
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={passengersCount}
                onChange={(e) =>
                  setPassengersCount(Math.max(1, Number(e.target.value) || 1))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-extrabold text-sm"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Malas Despachadas
              </label>
              <input
                type="number"
                min={0}
                value={checkedBagsCount}
                onChange={(e) =>
                  setCheckedBagsCount(Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Bagagens Especiais
              </label>
              <input
                type="number"
                min={0}
                value={specialBagsCount}
                onChange={(e) =>
                  setSpecialBagsCount(Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Raio Aeroportos (km)
              </label>
              <input
                type="number"
                min={50}
                max={400}
                step={25}
                value={airportSearchRadiusKm}
                onChange={(e) =>
                  setAirportSearchRadiusKm(
                    Math.max(50, Math.min(400, Number(e.target.value) || 200))
                  )
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Margem Sing Terrestre (%)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={groundMarginPercent}
                onChange={(e) =>
                  setGroundMarginPercent(
                    Math.max(0, Math.min(50, Number(e.target.value) || 0))
                  )
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold"
              />
            </div>
          </div>

          {/* Instrumentos Musicais */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Music className="w-4 h-4 text-purple-600" />
                <span className="text-xs font-extrabold text-slate-900">
                  Instrumentos &amp; Equipamentos ({cargoTotals.instrumentsCount} un. •{" "}
                  {cargoTotals.totalVolumeM3} m³ • {cargoTotals.totalWeightKg} kg)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    handleAddInstrumentPreset({
                      name: "Kit Bateria Completo (Hardcases)",
                      quantity: 1,
                      unitWeightKg: 65,
                      unitVolumeM3: 1.4,
                      fragile: true,
                    })
                  }
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:border-purple-400 text-[11px] font-bold text-slate-700"
                >
                  + Bateria
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleAddInstrumentPreset({
                      name: "Case Teclado / Rack Som",
                      quantity: 2,
                      unitWeightKg: 35,
                      unitVolumeM3: 0.8,
                      fragile: true,
                    })
                  }
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:border-purple-400 text-[11px] font-bold text-slate-700"
                >
                  + Cases / Racks
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleAddInstrumentPreset({
                      name: "Guitarras / Amplificadores",
                      quantity: 4,
                      unitWeightKg: 24,
                      unitVolumeM3: 0.45,
                      fragile: true,
                    })
                  }
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:border-purple-400 text-[11px] font-bold text-slate-700"
                >
                  + Guitarras / Amps
                </button>
              </div>
            </div>

            {instruments.length > 0 && (
              <div className="space-y-2">
                {instruments.map((inst) => (
                  <div
                    key={inst.id}
                    className="grid grid-cols-12 gap-2 items-center bg-white rounded-lg border border-slate-200 p-2 text-xs"
                  >
                    <input
                      value={inst.name}
                      onChange={(e) =>
                        setInstruments((prev) =>
                          prev.map((x) =>
                            x.id === inst.id ? { ...x, name: e.target.value } : x
                          )
                        )
                      }
                      className="col-span-5 rounded border border-slate-200 px-2 py-1"
                    />
                    <input
                      type="number"
                      min={1}
                      value={inst.quantity}
                      onChange={(e) =>
                        setInstruments((prev) =>
                          prev.map((x) =>
                            x.id === inst.id
                              ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) }
                              : x
                          )
                        )
                      }
                      title="Qtd"
                      className="col-span-2 rounded border border-slate-200 px-2 py-1 font-mono"
                    />
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={inst.unitWeightKg}
                      onChange={(e) =>
                        setInstruments((prev) =>
                          prev.map((x) =>
                            x.id === inst.id
                              ? {
                                  ...x,
                                  unitWeightKg: Math.max(0, Number(e.target.value) || 0),
                                }
                              : x
                          )
                        )
                      }
                      title="Peso (kg)"
                      className="col-span-2 rounded border border-slate-200 px-2 py-1 font-mono"
                    />
                    <input
                      type="number"
                      min={0}
                      step={0.05}
                      value={inst.unitVolumeM3}
                      onChange={(e) =>
                        setInstruments((prev) =>
                          prev.map((x) =>
                            x.id === inst.id
                              ? {
                                  ...x,
                                  unitVolumeM3: Math.max(0, Number(e.target.value) || 0),
                                }
                              : x
                          )
                        )
                      }
                      title="Volume (m³)"
                      className="col-span-2 rounded border border-slate-200 px-2 py-1 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setInstruments((prev) => prev.filter((x) => x.id !== inst.id))
                      }
                      className="col-span-1 flex justify-center text-rose-500 hover:text-rose-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Rodapé Etapa 1 */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={saving || geoLoading}
              onClick={handleAdvanceFromStep1}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-extrabold transition shadow-sm"
            >
              <span>
                {saving || geoLoading
                  ? "Salvando e analisando mapa..."
                  : "Salvar e Avançar para Etapa 2: Mapa & Aeroportos"}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ETAPA 2: MAPA & AEROPORTOS ALTERNATIVOS                               */}
      {/* ===================================================================== */}
      {step === 2 && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-indigo-600">
                Passo 2 de 5
              </span>
              <h2 className="text-lg font-extrabold text-slate-950">
                Mapa Logístico &amp; Aeroportos Próximos ao Evento
              </h2>
              <p className="text-xs text-slate-500">
                Veja os aeroportos dentro do raio de {airportSearchRadiusKm} km. Você pode clicar em{" "}
                <strong>Buscar Voos</strong> em um aeroporto ou avançar para cotar o transporte terrestre.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={50}
                max={400}
                step={25}
                value={airportSearchRadiusKm}
                onChange={(e) =>
                  setAirportSearchRadiusKm(
                    Math.max(50, Math.min(400, Number(e.target.value) || 200))
                  )
                }
                className="w-20 rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-mono font-bold"
              />
              <button
                type="button"
                disabled={geoLoading}
                onClick={() => handleAnalyzeGeo(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B0F19] hover:bg-slate-800 text-white text-xs font-bold"
              >
                <Compass className="w-3.5 h-3.5 text-emerald-400" />
                <span>{geoLoading ? "Buscando..." : "Reanalisar Raio (km)"}</span>
              </button>
            </div>
          </div>

          <LogisticsRouteMap
            originPoint={geoData?.originPoint || null}
            eventPoint={geoData?.eventPoint || null}
            radiusKm={geoData?.radiusKm || airportSearchRadiusKm}
            originAirports={geoData?.originAirports || []}
            destinationAirports={geoData?.destinationAirports || []}
            airportRoutes={geoData?.airportRoutes || []}
            directRoadRoute={geoData?.directRoadRoute || null}
            onImportAirForAirport={handleImportAirFromGateway}
            onPrefillGroundQuote={(p) => prefillQuoteFromRoute({ ...p, goToStep4: true })}
            importingIata={importingIata}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar à Etapa 1</span>
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-sm"
            >
              <span>Avançar para Etapa 3: Voos (Aéreo)</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ETAPA 3: VOOS (AÉREO — MOTOR SING OU TARIFA NEGOCIADA DE GRUPO)       */}
      {/* ===================================================================== */}
      {step === 3 && (
        <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-indigo-600">
                Passo 3 de 5
              </span>
              <h2 className="text-lg font-extrabold text-slate-950">
                Opções de Voos (Aéreo) — Opcional se for 100% Rodoviário
              </h2>
              <p className="text-xs text-slate-500">
                Importe voos do motor aéreo Sing ou lance uma tarifa de grupo negociada diretamente com a cia aérea.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep(4)}
              className="text-xs font-bold text-slate-500 hover:text-indigo-700 underline"
            >
              Pular aéreo (viagem 100% terrestre) →
            </button>
          </div>

          {/* Botões 1-clique para importar voos dos aeroportos achados na Etapa 2 */}
          {geoData && geoData.destinationAirports.length > 0 && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
              <div className="text-xs font-extrabold text-slate-900">
                Importar Voos do Motor Aéreo Sing (1 clique):
              </div>
              <div className="flex flex-wrap gap-2">
                {geoData.destinationAirports.slice(0, 4).map((ap, idx) => {
                  const origIata = geoData.originAirports[0]?.iata || "GRU";
                  return (
                    <button
                      key={ap.iata}
                      type="button"
                      disabled={importingIata === ap.iata}
                      onClick={() =>
                        handleImportAirFromGateway(
                          origIata,
                          ap.iata,
                          idx > 0 || ap.straightLineKm > 45
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold"
                    >
                      <Plane className="w-3.5 h-3.5" />
                      <span>
                        {importingIata === ap.iata
                          ? `Buscando ${origIata}→${ap.iata}...`
                          : `Buscar ${origIata} → ${ap.iata} (${ap.city})`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Adicionar Tarifa Aérea via Consolidadora (PassHub) ou Bloqueio de Grupo */}
          <div className="rounded-xl bg-indigo-50/60 border border-indigo-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-indigo-950">
                Lançar Tarifa Aérea de Consolidadora (PassHub) ou Bloqueio de Grupo ({passengersCount} pax):
              </div>
              <select
                value={manualAirSource}
                onChange={(e) => setManualAirSource(e.target.value)}
                className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-900"
              >
                <option value="PassHub (Consolidadora B2B)">Canal: PassHub (Consolidadora)</option>
                {consolidators
                  .filter((c) => !c.name.toLowerCase().includes("passhub"))
                  .map((c) => (
                    <option key={c.id} value={c.name}>
                      Canal: {c.name}
                    </option>
                  ))}
                <option value="Milhas Sing (Manual)">Canal: Milhas Sing</option>
                <option value="Tarifa Direta / Bloqueio Cia Aérea">
                  Canal: Bloqueio Direto Cia Aérea
                </option>
              </select>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  Cia Aérea
                </label>
                <input
                  value={manualAirAirline}
                  onChange={(e) => setManualAirAirline(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  Código Voo
                </label>
                <input
                  value={manualAirCode}
                  onChange={(e) => setManualAirCode(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  Origem → Destino IATA
                </label>
                <div className="grid grid-cols-2 gap-1">
                  <input
                    value={manualAirOrigin}
                    onChange={(e) => setManualAirOrigin(e.target.value.toUpperCase())}
                    maxLength={3}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 font-mono text-center"
                  />
                  <input
                    value={manualAirDest}
                    onChange={(e) => setManualAirDest(e.target.value.toUpperCase())}
                    maxLength={3}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 font-mono text-center"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  Total do Grupo (R$)
                </label>
                <CurrencyBrlInput
                  value={manualAirPrice}
                  onChangeValue={(raw) => setManualAirPrice(raw)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  Decolagem
                </label>
                <input
                  type="time"
                  value={manualAirDepTime}
                  onChange={(e) => setManualAirDepTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  Pouso
                </label>
                <input
                  type="time"
                  value={manualAirArrTime}
                  onChange={(e) => setManualAirArrTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  Status Tarifa
                </label>
                <select
                  value={manualAirStatus}
                  onChange={(e) => setManualAirStatus(e.target.value as PriceClassification)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                >
                  <option value="CONFIRMED">Confirmado</option>
                  <option value="QUOTED">Cotado</option>
                  <option value="ESTIMATED">Estimado</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={handleAddManualAirOption}
                  className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold"
                >
                  + Adicionar Voo
                </button>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-indigo-950 font-semibold">
              <input
                type="checkbox"
                checked={manualAirAlt}
                onChange={(e) => setManualAirAlt(e.target.checked)}
              />
              <span>Aeroporto alternativo próximo ao evento (Cenário F)</span>
            </label>
          </div>

          {/* Comparativo Automático: Milhas Sing vs. Consolidadora (PassHub) vs. Direta */}
          {airChannelComparison?.hasComparison && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="text-[10px] font-mono font-extrabold uppercase text-emerald-700">
                  Comparativo de Canais Aéreos (Milhas vs. Consolidadora PassHub)
                </div>
                <div className="font-extrabold text-emerald-950 mt-0.5">
                  Melhor canal neste plano: {airChannelComparison.winnerLabel}
                  {airChannelComparison.savingsVsRunnerUpBrl > 0
                    ? ` — Economia de ${formatBRL(airChannelComparison.savingsVsRunnerUpBrl)} frente ao 2º canal`
                    : ""}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                {airChannelComparison.bestMilesOption && (
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200">
                    Milhas: <strong>{formatBRL(airChannelComparison.bestMilesOption.totalGroupPriceBrl)}</strong>
                  </span>
                )}
                {airChannelComparison.bestConsolidatorOption && (
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200">
                    PassHub/Consol.:{" "}
                    <strong>
                      {formatBRL(airChannelComparison.bestConsolidatorOption.totalGroupPriceBrl)}
                    </strong>
                  </span>
                )}
                {airChannelComparison.bestDirectOption && (
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200">
                    Direta: <strong>{formatBRL(airChannelComparison.bestDirectOption.totalGroupPriceBrl)}</strong>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Lista de Voos Anexados */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold text-slate-800">
              Voos carregados neste plano ({airOptionsSnapshot.length}):
            </div>
            {airOptionsSnapshot.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                Nenhum voo adicionado ainda. Se a banda for 100% de ônibus/van desde {originCity}, basta avançar para a Etapa 4.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {airOptionsSnapshot.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs flex items-start justify-between gap-2"
                  >
                    <div>
                      <div className="font-extrabold text-slate-900">
                        {a.airline} {a.flightCode} • {a.originIata}→{a.destinationIata}
                      </div>
                      <div className="text-[11px] text-slate-600 font-mono">
                        <strong>{formatBRL(a.totalGroupPriceBrl)}</strong> •{" "}
                        {PRICE_CLASSIFICATION_META[a.priceStatus].label}
                      </div>
                      <div className="text-[10px] text-slate-400">{a.source}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveAirOption(a.id)}
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar à Etapa 2</span>
            </button>
            <button
              type="button"
              onClick={() => setStep(4)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-sm"
            >
              <span>Avançar para Etapa 4: Terrestre &amp; Fornecedores</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ETAPA 4: TRANSPORTE TERRESTRE & FORNECEDORES (TUDO NO MESMO LUGAR!)   */}
      {/* ===================================================================== */}
      {step === 4 && (
        <div className="space-y-5">
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-indigo-600">
                  Passo 4 de 5
                </span>
                <h2 className="text-lg font-extrabold text-slate-950">
                  Fornecedores Terrestres &amp; Cotações (Van, Ônibus, Transfer, Carro)
                </h2>
                <p className="text-xs text-slate-500">
                  Escolha um fornecedor já cadastrado (ou cadastre um novo aqui mesmo) e registre os valores recebidos para comparar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInlineNewProvider((v) => !v)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold transition"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {showInlineNewProvider
                    ? "Fechar Cadastro de Fornecedor"
                    : "Cadastrar Novo Fornecedor Aqui"}
                </span>
              </button>
            </div>

            {/* Alerta amigável quando não existe fornecedor cadastrado ainda */}
            {providers.length === 0 && !showInlineNewProvider && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-amber-950 font-semibold">
                  <Building2 className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Você ainda não tem nenhum fornecedor terrestre cadastrado. Cadastre seu primeiro parceiro de vans/ônibus em 10 segundos:
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInlineNewProvider(true)}
                  className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-extrabold"
                >
                  + Cadastrar 1º Fornecedor
                </button>
              </div>
            )}

            {/* Formulário INLINE de Cadastro Rápido de Fornecedor (sem sair da Etapa 4!) */}
            {showInlineNewProvider && (
              <form
                onSubmit={handleSaveProvider}
                className="rounded-xl bg-indigo-50/70 border border-indigo-300 p-4 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-indigo-950 flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-indigo-600" />
                    <span>Cadastro Rápido de Fornecedor Terrestre</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowInlineNewProvider(false)}
                    className="text-slate-500 hover:text-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                  <input
                    required
                    value={provName}
                    onChange={(e) => setProvName(e.target.value)}
                    placeholder="Nome da Empresa / Locadora *"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2"
                  />
                  <input
                    value={provContact}
                    onChange={(e) => setProvContact(e.target.value)}
                    placeholder="Contato (ex.: Carlos)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2"
                  />
                  <input
                    value={provWhatsapp}
                    onChange={(e) => setProvWhatsapp(e.target.value)}
                    placeholder="WhatsApp do Fornecedor"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2"
                  />
                  <input
                    value={provRegions}
                    onChange={(e) => setProvRegions(e.target.value)}
                    placeholder="Regiões (ex.: SP, MG, RJ)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(GROUND_MODALITY_META) as GroundModality[]).map((mod) => {
                      const checked = provModalities.includes(mod);
                      return (
                        <label
                          key={mod}
                          className={`cursor-pointer px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                            checked
                              ? "bg-indigo-600 border-indigo-600 text-white"
                              : "bg-white border-slate-300 text-slate-600"
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="sr-only"
                            checked={checked}
                            onChange={() =>
                              setProvModalities((prev) =>
                                prev.includes(mod)
                                  ? prev.filter((x) => x !== mod)
                                  : [...prev, mod]
                              )
                            }
                          />
                          {GROUND_MODALITY_META[mod].shortLabel}
                        </label>
                      );
                    })}
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold"
                  >
                    Salvar Fornecedor e Usar Agora
                  </button>
                </div>
              </form>
            )}

            {/* Atalhos 1-Clique dos Trechos Calculados no Mapa (Etapa 2) */}
            {geoData && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                <div className="text-[11px] font-extrabold text-slate-600">
                  Preencher trecho automaticamente com a distância do Mapa:
                </div>
                <div className="flex flex-wrap gap-2">
                  {geoData.airportRoutes.map((r) => (
                    <button
                      key={r.iata}
                      type="button"
                      onClick={() =>
                        prefillQuoteFromRoute({
                          originLabel: `Aeroporto ${r.iata} (${r.airportCity})`,
                          destinationLabel: geoData.eventPoint?.label || eventCity,
                          originIata: r.iata,
                          distanceKm: r.distanceKm,
                          durationMinutes: r.durationMinutes,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-indigo-500 text-xs font-bold text-slate-800"
                    >
                      <Car className="w-3.5 h-3.5 text-indigo-600" />
                      <span>
                        Transfer {r.iata} → Evento ({r.distanceKm} km)
                      </span>
                    </button>
                  ))}
                  {geoData.directRoadRoute && (
                    <button
                      type="button"
                      onClick={() =>
                        prefillQuoteFromRoute({
                          originLabel: geoData.originPoint?.label || originCity,
                          destinationLabel: geoData.eventPoint?.label || eventCity,
                          originIata: "",
                          distanceKm: geoData.directRoadRoute!.distanceKm,
                          durationMinutes: geoData.directRoadRoute!.durationMinutes,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-emerald-500 text-xs font-bold text-slate-800"
                    >
                      <Bus className="w-3.5 h-3.5 text-emerald-600" />
                      <span>
                        Rodoviário Direto {originCity.split(",")[0]} → Evento (
                        {geoData.directRoadRoute.distanceKm} km)
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Formulário de Cotação Terrestre */}
            <form
              onSubmit={handleSaveGroundQuote}
              className="lg:col-span-7 rounded-2xl bg-white border border-slate-200 p-5 space-y-4 text-xs shadow-xs"
            >
              <div className="font-extrabold text-sm text-slate-950">
                {editingQuoteId
                  ? `Revisando Cotação (${editingQuoteId})`
                  : "Lançar Orçamento Recebido do Fornecedor"}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Fornecedor Cadastrado
                  </label>
                  <select
                    value={qProviderId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      setQProviderId(pid);
                      const found = providers.find((p) => p.id === pid);
                      if (found) setQProviderName(found.name);
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    <option value="">Selecionar ou digitar ao lado...</option>
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Nome do Fornecedor *
                  </label>
                  <input
                    required
                    value={qProviderName}
                    onChange={(e) => setQProviderName(e.target.value)}
                    placeholder="Ex.: TransBanda Fretamentos"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Veículo ({vehicles.length} no catálogo)
                  </label>
                  <select
                    value={qVehicleTypeId}
                    onChange={(e) => {
                      const vid = e.target.value;
                      setQVehicleTypeId(vid);
                      const found = vehicles.find((v) => v.id === vid);
                      if (found) {
                        setQVehicleName(found.name);
                        setQModality(found.modality);
                      }
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    <option value="">Selecionar veículo...</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.passengerCapacity} pax / {v.cargoVolumeM3} m³)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Modalidade</label>
                  <select
                    value={qModality}
                    onChange={(e) => setQModality(e.target.value as GroundModality)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    {(Object.keys(GROUND_MODALITY_META) as GroundModality[]).map((mod) => (
                      <option key={mod} value={mod}>
                        {GROUND_MODALITY_META[mod].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Saída do Trecho *
                  </label>
                  <input
                    required
                    value={qOriginLabel}
                    onChange={(e) => setQOriginLabel(e.target.value)}
                    placeholder="Ex.: Aeroporto RAO ou São Paulo"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Destino do Trecho *
                  </label>
                  <input
                    required
                    value={qDestinationLabel}
                    onChange={(e) => setQDestinationLabel(e.target.value)}
                    placeholder="Ex.: Parque do Peão, Barretos"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    IATA do Aeroporto (deixe vazio se for rodoviário direto)
                  </label>
                  <input
                    value={qOriginIata}
                    onChange={(e) => setQOriginIata(e.target.value.toUpperCase())}
                    maxLength={3}
                    placeholder="Ex.: RAO"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Km</label>
                    <input
                      type="number"
                      min={0}
                      value={qDistanceKm}
                      onChange={(e) => setQDistanceKm(Number(e.target.value) || 0)}
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Minutos</label>
                    <input
                      type="number"
                      min={0}
                      value={qDurationMin}
                      onChange={(e) => setQDurationMin(Number(e.target.value) || 0)}
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Como o Fornecedor Cobra?
                  </label>
                  <select
                    value={qPricingModel}
                    onChange={(e) => setQPricingModel(e.target.value as GroundPricingModel)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    {(Object.keys(PRICING_MODEL_LABELS) as GroundPricingModel[]).map(
                      (pm) => (
                        <option key={pm} value={pm}>
                          {PRICING_MODEL_LABELS[pm]}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {qPricingModel === "FIXED_PACKAGE"
                      ? "Valor do Pacote (R$) *"
                      : "Valor Unitário (R$) *"}
                  </label>
                  <CurrencyBrlInput
                    value={qPricingModel === "FIXED_PACKAGE" ? qBasePrice : qUnitPrice}
                    onChangeValue={(_, val) => {
                      if (qPricingModel === "FIXED_PACKAGE") setQBasePrice(val);
                      else setQUnitPrice(val);
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-extrabold text-sm"
                  />
                </div>

                {/* O que já está incluso (anti-dupla-contagem) */}
                <div className="col-span-2 rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    O que JÁ está incluso nesse valor? (evita cobrança duplicada)
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <label className="inline-flex items-center gap-1.5 font-semibold">
                      <input
                        type="checkbox"
                        checked={qIncludesRoundTrip}
                        onChange={(e) => setQIncludesRoundTrip(e.target.checked)}
                      />
                      <span>Ida e Volta</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold">
                      <input
                        type="checkbox"
                        checked={qIncludesFuel}
                        onChange={(e) => setQIncludesFuel(e.target.checked)}
                      />
                      <span>Combustível</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold">
                      <input
                        type="checkbox"
                        checked={qIncludesTolls}
                        onChange={(e) => setQIncludesTolls(e.target.checked)}
                      />
                      <span>Pedágios</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold">
                      <input
                        type="checkbox"
                        checked={qIncludesParking}
                        onChange={(e) => setQIncludesParking(e.target.checked)}
                      />
                      <span>Estacionamento</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold">
                      <input
                        type="checkbox"
                        checked={qIncludesDriver}
                        onChange={(e) => setQIncludesDriver(e.target.checked)}
                      />
                      <span>Motorista</span>
                    </label>
                  </div>

                  {/* Extras só aparecem se NÃO estiverem inclusos */}
                  {(!qIncludesFuel || !qIncludesTolls || !qIncludesParking) && (
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200">
                      {!qIncludesFuel && (
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600">
                            Combustível extra (R$)
                          </label>
                          <CurrencyBrlInput
                            value={qFuelCost}
                            onChangeValue={(_, num) => setQFuelCost(num)}
                            emptyWhenZero
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono"
                          />
                        </div>
                      )}
                      {!qIncludesTolls && (
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600">
                            Pedágios extras (R$)
                          </label>
                          <CurrencyBrlInput
                            value={qTollCost}
                            onChangeValue={(_, num) => setQTollCost(num)}
                            emptyWhenZero
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono"
                          />
                        </div>
                      )}
                      {!qIncludesParking && (
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600">
                            Estacionamento (R$)
                          </label>
                          <CurrencyBrlInput
                            value={qParkingCost}
                            onChangeValue={(_, num) => setQParkingCost(num)}
                            emptyWhenZero
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Situação da Cotação
                  </label>
                  <select
                    value={qPriceStatus}
                    onChange={(e) =>
                      setQPriceStatus(e.target.value as PriceClassification)
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-bold"
                  >
                    <option value="CONFIRMED">Confirmado (Preço + Frota OK)</option>
                    <option value="QUOTED">Cotado (Aguardando confirmação)</option>
                    <option value="ESTIMATED">Estimado (Referência interna)</option>
                    <option value="PENDING">Pendente (Sem retorno)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Válida até
                  </label>
                  <input
                    type="datetime-local"
                    value={qValidUntil}
                    onChange={(e) => setQValidUntil(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold"
                >
                  {saving ? "Salvando..." : "+ Salvar Cotação Terrestre"}
                </button>
                {editingQuoteId && (
                  <button
                    type="button"
                    onClick={() => setEditingQuoteId(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 font-bold text-slate-700"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>

            {/* Cotações já lançadas */}
            <div className="lg:col-span-5 rounded-2xl bg-white border border-slate-200 p-5 space-y-3 shadow-xs">
              <div className="font-extrabold text-sm text-slate-950">
                Cotações Terrestres neste Plano ({quotes.length})
              </div>
              {quotes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
                  Nenhuma cotação terrestre lançada ainda. Salve ao menos 1 orçamento ao lado para ver a comparação na Etapa 5!
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
                  {quotes.map((q) => {
                    const expired =
                      Boolean(q.validUntil) &&
                      new Date(q.validUntil!).getTime() < Date.now();
                    const meta = PRICE_CLASSIFICATION_META[q.priceStatus];
                    return (
                      <div
                        key={q.id}
                        className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                          expired
                            ? "bg-amber-50 border-amber-300"
                            : "bg-slate-50 border-slate-200"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-extrabold text-slate-900">
                                {q.providerName}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                              {expired && (
                                <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">
                                  VENCIDA
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-semibold text-slate-700 mt-0.5">
                              {q.originLabel} → {q.destinationLabel}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {q.vehicleName || GROUND_MODALITY_META[q.modality]?.shortLabel} •{" "}
                              {q.distanceKm} km
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono font-black text-slate-950">
                              {formatBRL(q.totalCalculatedBrl)}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingQuoteId(q.id);
                                setQProviderId(q.providerId || "");
                                setQProviderName(q.providerName);
                                setQVehicleTypeId(q.vehicleTypeId || "");
                                setQVehicleName(q.vehicleName);
                                setQModality(q.modality);
                                setQOriginLabel(q.originLabel);
                                setQDestinationLabel(q.destinationLabel);
                                setQOriginIata(q.originIata || "");
                                setQDistanceKm(q.distanceKm);
                                setQDurationMin(q.durationMinutes);
                                setQPricingModel(q.pricingModel);
                                setQVehiclesQty(q.vehiclesQuantity);
                                setQDaysCount(q.daysCount);
                                setQUnitPrice(q.unitPriceBrl);
                                setQBasePrice(q.basePriceBrl);
                                setQFuelCost(q.fuelCostBrl);
                                setQTollCost(q.tollCostBrl);
                                setQParkingCost(q.parkingCostBrl);
                                setQTaxesCost(q.taxesFeesBrl);
                                setQIncludesFuel(q.includesFuel);
                                setQIncludesTolls(q.includesTolls);
                                setQIncludesParking(q.includesParking);
                                setQIncludesDriver(q.includesDriver);
                                setQIncludesRoundTrip(q.includesRoundTrip);
                                setQPriceStatus(q.priceStatus);
                                setQAvailDeclared(q.availabilityDeclared);
                                setQValidUntil(
                                  q.validUntil ? q.validUntil.slice(0, 16) : ""
                                );
                                setQConditions(q.conditionsNotes);
                              }}
                              className="text-[10px] font-bold text-indigo-700 hover:underline"
                            >
                              Editar / Revisar
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Bloco de Hospedagem / Hotéis (PassHub ou Hotel Direto) na Etapa 4 */}
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-950 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-indigo-600" />
                  <span>Hospedagem / Hotéis do Grupo (Google Hotels Ao Vivo, PassHub ou Hotel Direto)</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Pesquise tarifas reais ao vivo no Google Hotels para {eventCity || "o destino do evento"} ou registre cotações B2B da PassHub / hotéis parceiros.
                </p>
              </div>
              {venueInsights?.recommendedHotels &&
                venueInsights.recommendedHotels.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-bold text-indigo-700">Já usados nesta casa:</span>
                    {venueInsights.recommendedHotels.map((rh, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setHHotelName(rh.hotelName);
                          setHConsolidatorName(rh.consolidatorName || "PassHub (Consolidadora B2B)");
                          if (rh.avgNightlyBrl > 0) setHNightlyRate(rh.avgNightlyBrl);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-900 font-bold"
                      >
                        {rh.hotelName} ({rh.timesUsed}x
                        {rh.avgNightlyBrl > 0 ? ` • ~${formatBRL(rh.avgNightlyBrl)}/noite` : ""})
                      </button>
                    ))}
                  </div>
                )}
            </div>

            {/* Barra de Busca Ao Vivo Google Hotels na Logística */}
            <div className="rounded-xl bg-indigo-50/60 border border-indigo-200 p-3.5 space-y-3 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  type="text"
                  value={liveHotelQueryHint}
                  onChange={(e) => setLiveHotelQueryHint(e.target.value)}
                  placeholder={`Filtro opcional (ex.: perto de ${
                    eventName || eventAddress || eventCity || "casa de show"
                  }, Ibis, Slaviero...)`}
                  className="flex-1 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={liveHotelsLoading}
                  onClick={handleSearchLiveGoogleHotelsForPlan}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs transition disabled:opacity-60"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>
                    {liveHotelsLoading
                      ? "Buscando no Google Hotels..."
                      : `Buscar Hotéis Reais em ${eventCity || "Destino"} (${hRoomsCount} qto)`}
                  </span>
                </button>
              </div>

              {liveHotelFeedback && (
                <div className="text-[11px] font-bold text-indigo-950">
                  {liveHotelFeedback}
                </div>
              )}

              {liveHotelResults.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pr-1">
                  {liveHotelResults.slice(0, 9).map((lh) => (
                    <div
                      key={lh.id}
                      className="rounded-xl border border-indigo-200 bg-white p-2.5 flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="font-extrabold text-slate-900 line-clamp-1">
                          {lh.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-600 mt-0.5">
                          {lh.stars > 0 && (
                            <span className="font-bold text-amber-700">
                              {"★".repeat(lh.stars)}
                            </span>
                          )}
                          {lh.overallRating > 0 && (
                            <span className="inline-flex items-center gap-0.5 font-bold text-sky-800">
                              <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-500" />
                              {lh.overallRating.toFixed(1)}
                            </span>
                          )}
                          <span>• {lh.sourceProvider}</span>
                          {lh.breakfastIncluded && <span>• ☕ Café</span>}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                        <div className="font-mono">
                          <div className="text-[10px] text-slate-500">
                            {formatBRL(lh.nightlyRatePerRoomBrl)}/noite
                          </div>
                          <div className="font-black text-emerald-700">
                            {formatBRL(lh.totalStayAllRoomsBrl)} ({lh.roomsCount}q×{lh.nightsCount}n)
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setHConsolidatorName(
                                `Google Hotels (${lh.sourceProvider || "Ref."})`
                              );
                              setHHotelName(lh.name);
                              setHNightsCount(lh.nightsCount);
                              setHRoomsCount(lh.roomsCount);
                              setHNightlyRate(lh.nightlyRatePerRoomBrl);
                              setHBreakfast(lh.breakfastIncluded);
                              setHFreeCancel(lh.freeCancellation);
                            }}
                            className="px-2 py-1 rounded-lg border border-slate-300 hover:bg-slate-50 text-[10px] font-bold text-slate-700"
                          >
                            Preencher
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleImportLiveHotelIntoPlan(lh)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-extrabold"
                          >
                            + Importar
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
              <form
                onSubmit={handleSaveHotelQuote}
                className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5"
              >
                <div className="col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Consolidadora / Canal
                  </label>
                  <select
                    value={hConsolidatorName}
                    onChange={(e) => setHConsolidatorName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    <option value="PassHub (Consolidadora B2B)">PassHub (Consolidadora B2B)</option>
                    <option value="Google Hotels (Ao Vivo)">Google Hotels (Ao Vivo)</option>
                    {consolidators
                      .filter((c) => !c.name.toLowerCase().includes("passhub"))
                      .map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    <option value="Hotel Direto">Hotel Direto</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Nome do Hotel *
                  </label>
                  <input
                    required
                    value={hHotelName}
                    onChange={(e) => setHHotelName(e.target.value)}
                    placeholder="Ex.: Barretos Park Hotel"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Quartos</label>
                  <input
                    type="number"
                    min={1}
                    value={hRoomsCount}
                    onChange={(e) => setHRoomsCount(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Noites</label>
                  <input
                    type="number"
                    min={1}
                    value={hNightsCount}
                    onChange={(e) => setHNightsCount(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Diária (R$)</label>
                  <CurrencyBrlInput
                    value={hNightlyRate}
                    onChangeValue={(_, num) => setHNightlyRate(num)}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Status</label>
                  <select
                    value={hPriceStatus}
                    onChange={(e) => setHPriceStatus(e.target.value as PriceClassification)}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 bg-white"
                  >
                    <option value="CONFIRMED">Confirmado</option>
                    <option value="QUOTED">Cotado</option>
                    <option value="ESTIMATED">Estimado</option>
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-3">
                    <label className="inline-flex items-center gap-1.5 font-semibold">
                      <input
                        type="checkbox"
                        checked={hBreakfast}
                        onChange={(e) => setHBreakfast(e.target.checked)}
                      />
                      <span>Café da manhã</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold">
                      <input
                        type="checkbox"
                        checked={hFreeCancel}
                        onChange={(e) => setHFreeCancel(e.target.checked)}
                      />
                      <span>Cancelamento grátis</span>
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold"
                  >
                    + Salvar Cotação de Hotel ({formatBRL(hRoomsCount * hNightsCount * hNightlyRate + hTaxes)})
                  </button>
                </div>
              </form>

              <div className="lg:col-span-5 space-y-2 max-h-48 overflow-y-auto">
                {hotelQuotes.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-slate-500">
                    Nenhum hotel cotado neste plano ainda.
                  </div>
                ) : (
                  hotelQuotes.map((hq) => (
                    <div
                      key={hq.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-start justify-between gap-2"
                    >
                      <div>
                        <div className="font-extrabold text-slate-900">{hq.hotelName}</div>
                        <div className="text-[10px] text-slate-500">
                          {hq.consolidatorName} • {hq.roomsCount} qto(s) × {hq.nightsCount} noite(s)
                          {hq.breakfastIncluded ? " • c/ café" : ""}
                        </div>
                      </div>
                      <div className="text-right font-mono font-black text-slate-900 shrink-0">
                        {formatBRL(hq.totalCalculatedBrl)}
                        <div className="text-[9px] font-bold text-slate-500 uppercase">
                          {PRICE_CLASSIFICATION_META[hq.priceStatus]?.label}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Bloco de Locação de Veículos (PassHub / Locadoras) na Etapa 4 */}
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Car className="w-4 h-4 text-blue-600" />
                  <span>Locação de Veículos (PassHub / Locadoras)</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Lance tarifas de carros/SUVs/minivans cotados na PassHub, Localiza, Movida, Hertz ou Avis para compor o orçamento completo do grupo.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
              <form
                onSubmit={handleSaveCarRentalQuote}
                className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3.5"
              >
                <div className="col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Consolidadora / Canal
                  </label>
                  <select
                    value={carConsolidatorName}
                    onChange={(e) => setCarConsolidatorName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold"
                  >
                    <option value="PassHub (Consolidadora B2B)">PassHub (Consolidadora B2B)</option>
                    <option value="Google Hotels (Ao Vivo)">Google Hotels (Ao Vivo)</option>
                    <option value="Locadora Direta">Locadora Direta</option>
                    {consolidators
                      .filter((c) => !c.name.toLowerCase().includes("passhub"))
                      .map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Locadora
                  </label>
                  <input
                    value={carAgency}
                    onChange={(e) => setCarAgency(e.target.value)}
                    placeholder="Localiza, Movida, Avis..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Categoria
                  </label>
                  <input
                    value={carCategory}
                    onChange={(e) => setCarCategory(e.target.value)}
                    placeholder="SUV, Sedan, Minivan"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Modelo / Local Retirada
                  </label>
                  <input
                    value={carPickup}
                    onChange={(e) => setCarPickup(e.target.value)}
                    placeholder="Ex: Aeroporto GRU / MIA"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Qtd. Carros
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={carVehiclesCount}
                    onChange={(e) => setCarVehiclesCount(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Diárias
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={carDaysCount}
                    onChange={(e) => setCarDaysCount(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Diária (R$)
                  </label>
                  <CurrencyBrlInput
                    value={carDailyRate}
                    onChangeValue={(_, num) => setCarDailyRate(num)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Seguro (R$)
                  </label>
                  <CurrencyBrlInput
                    value={carInsurance}
                    onChangeValue={(_, num) => setCarInsurance(num)}
                    emptyWhenZero
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Taxas (R$)
                  </label>
                  <CurrencyBrlInput
                    value={carTaxes}
                    onChangeValue={(_, num) => setCarTaxes(num)}
                    emptyWhenZero
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Status
                  </label>
                  <select
                    value={carPriceStatus}
                    onChange={(e) => setCarPriceStatus(e.target.value as PriceClassification)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-semibold"
                  >
                    <option value="CONFIRMED">Confirmado</option>
                    <option value="QUOTED">Cotado</option>
                    <option value="ESTIMATED">Estimado</option>
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={carUnlimitedKm}
                        onChange={(e) => setCarUnlimitedKm(e.target.checked)}
                      />
                      Km Livre
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={carFreeCancel}
                        onChange={(e) => setCarFreeCancel(e.target.checked)}
                      />
                      Cancelamento grátis
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Salvar Locação</span>
                  </button>
                </div>
              </form>

              <div className="lg:col-span-5 space-y-2 max-h-52 overflow-y-auto">
                {carRentalQuotes.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-slate-500">
                    Nenhuma locação de veículo cotada neste plano ainda.
                  </div>
                ) : (
                  carRentalQuotes.map((cq) => (
                    <div
                      key={cq.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-start justify-between gap-2"
                    >
                      <div>
                        <div className="font-extrabold text-slate-900">
                          {cq.rentalAgency} • {cq.vehicleCategory}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {cq.consolidatorName} • {cq.vehiclesCount} carro(s) × {cq.daysCount} diária(s)
                          {cq.unlimitedKm ? " • Km Livre" : ""}
                          {cq.pickupLocation ? ` • ${cq.pickupLocation}` : ""}
                        </div>
                      </div>
                      <div className="text-right font-mono font-black text-slate-900 shrink-0">
                        {formatBRL(cq.totalCalculatedBrl)}
                        <div className="text-[9px] font-bold text-slate-500 uppercase">
                          {PRICE_CLASSIFICATION_META[cq.priceStatus]?.label}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar à Etapa 3</span>
            </button>
            <button
              type="button"
              onClick={() => setStep(5)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm"
            >
              <span>Ver Resultado: Comparar Cenários &amp; Proposta</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ETAPA 5: COMPARADOR DE CENÁRIOS A–G & PROPOSTA WHATSAPP               */}
      {/* ===================================================================== */}
      {step === 5 && (
        <div className="space-y-5">
          {/* Veredito no Topo */}
          <div className="rounded-2xl bg-[#0B0F19] text-white p-6 shadow-md flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-emerald-400">
                Passo 5 de 5 • Resultado da Inteligência Logística
              </span>
              <h2 className="text-xl font-extrabold">
                {optimization?.recommendedConfirmed
                  ? `Recomendação Confirmada: Cenário ${optimization.recommendedConfirmed.scenarioCode}`
                  : "Comparativo de Cenários (Faltam Cotações Confirmadas)"}
              </h2>
              <p className="text-xs text-slate-300">
                {optimization?.recommendedConfirmed
                  ? `${optimization.recommendedConfirmed.title} — ${formatBRL(
                      optimization.recommendedConfirmed.totalCostBrl
                    )} total (${formatBRL(
                      optimization.recommendedConfirmed.costPerPassengerBrl
                    )}/passageiro).`
                  : "Adicione cotações terrestres confirmadas na Etapa 4 para liberar a recomendação oficial garantida."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(4)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Ajustar Cotações (Etapa 4)</span>
              </button>
              {optimization?.recommendedConfirmed && (
                <button
                  type="button"
                  onClick={() => handleSelectScenario(optimization.recommendedConfirmed!)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Gerar Proposta WhatsApp do Recomendado</span>
                </button>
              )}
              {activePlanId && (
                <button
                  type="button"
                  disabled={generatingProposalLink}
                  onClick={handleGenerateProposalLink}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold"
                  title="Gera link público /proposta-logistica/[token] para o produtor/delegação aprovar online em 1 clique"
                >
                  <ClipboardCopy className="w-4 h-4" />
                  <span>
                    {generatingProposalLink
                      ? "Gerando Link..."
                      : publicProposalUrl
                      ? "Copiar Link Proposta Online"
                      : "Gerar Link Proposta Online"}
                  </span>
                </button>
              )}
              {activePlanId && activePlanStatus !== "APROVADO" && (
                <button
                  type="button"
                  disabled={approvingPlan}
                  onClick={handleApprovePlan}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white text-xs font-extrabold"
                  title="Confirma execução e dá peso máximo (1.5x) na memória preditiva desta casa de show"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {approvingPlan ? "Aprovando..." : "Aprovar & Fixar na Memória da Casa"}
                  </span>
                </button>
              )}
              {activePlanStatus === "APROVADO" && (
                <span className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-extrabold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Aprovado &amp; Aprendido</span>
                </span>
              )}
            </div>
          </div>

          {/* Caixa da Proposta WhatsApp Pronta */}
          {proposalWhatsApp && (
            <div className="rounded-2xl bg-emerald-950 text-white p-5 space-y-3 shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  <span className="text-sm font-extrabold">
                    Proposta Multimodal Pronta (Aéreo + Terrestre)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(proposalWhatsApp);
                      setCopiedProposal(true);
                      setTimeout(() => setCopiedProposal(false), 2500);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-emerald-950 text-xs font-extrabold"
                  >
                    {copiedProposal ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <ClipboardCopy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedProposal ? "Copiado!" : "Copiar Texto"}</span>
                  </button>
                  {customerWhatsapp && (
                    <a
                      href={`https://wa.me/55${customerWhatsapp.replace(
                        /\D/g,
                        ""
                      )}?text=${encodeURIComponent(proposalWhatsApp)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Abrir no WhatsApp</span>
                    </a>
                  )}
                </div>
              </div>
              <pre className="whitespace-pre-wrap text-xs font-mono bg-black/30 rounded-xl p-3.5 text-emerald-100 max-h-64 overflow-y-auto">
                {proposalWhatsApp}
              </pre>
            </div>
          )}

          {/* Lista de Cenários Agrupada */}
          {!optimization || optimization.allScenarios.length === 0 ? (
            <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-10 text-center space-y-3">
              <Route className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-extrabold text-slate-800">
                Ainda não há cenários calculados para este plano
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Adicione pelo menos 1 voo (Etapa 3) ou 1 cotação terrestre (Etapa 4) para o motor gerar e rankear os cenários A–G.
              </p>
              <button
                type="button"
                onClick={() => setStep(4)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-extrabold"
              >
                <span>Ir para Etapa 4 (Lançar Cotação)</span>
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {optimization.confirmedScenarios.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      Cenários Confirmados ({optimization.confirmedScenarios.length})
                    </span>
                  </h3>
                  <div className="space-y-3">
                    {optimization.confirmedScenarios.map(renderScenarioCard)}
                  </div>
                </section>
              )}

              {optimization.quotedScenarios.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-700">
                    Cenários Cotados ({optimization.quotedScenarios.length})
                  </h3>
                  <div className="space-y-3">
                    {optimization.quotedScenarios.map(renderScenarioCard)}
                  </div>
                </section>
              )}

              {optimization.estimatedScenarios.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-800">
                    Cenários Estimados ({optimization.estimatedScenarios.length})
                  </h3>
                  <div className="space-y-3">
                    {optimization.estimatedScenarios.map(renderScenarioCard)}
                  </div>
                </section>
              )}

              {optimization.pendingScenarios.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                    Cenários Pendentes ({optimization.pendingScenarios.length}) — Nunca R$ 0
                  </h3>
                  <div className="space-y-3">
                    {optimization.pendingScenarios.map(renderScenarioCard)}
                  </div>
                </section>
              )}

              {optimization.infeasibleScenarios.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-rose-700">
                    Cenários Inviáveis ({optimization.infeasibleScenarios.length})
                  </h3>
                  <div className="space-y-3">
                    {optimization.infeasibleScenarios.map(renderScenarioCard)}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL FIXO DE GESTÃO DE FORNECEDORES & CATÁLOGO DE VEÍCULOS           */}
      {/* ===================================================================== */}
      {showProvidersModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="bg-[#0B0F19] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold">
                  Base de Fornecedores Terrestres &amp; Catálogo de Veículos
                </h3>
                <p className="text-[11px] text-slate-400">
                  Cadastre suas locadoras, empresas de vans e ônibus fretados uma vez e reutilize em todos os eventos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProvidersModal(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 pt-3 border-b border-slate-200 flex gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setProvidersModalTab("PROVIDERS")}
                className={`px-4 py-2 text-xs font-extrabold border-b-2 transition ${
                  providersModalTab === "PROVIDERS"
                    ? "border-indigo-600 text-indigo-700"
                    : "border-transparent text-slate-500"
                }`}
              >
                Fornecedores ({providers.length})
              </button>
              <button
                type="button"
                onClick={() => setProvidersModalTab("VEHICLES")}
                className={`px-4 py-2 text-xs font-extrabold border-b-2 transition ${
                  providersModalTab === "VEHICLES"
                    ? "border-indigo-600 text-indigo-700"
                    : "border-transparent text-slate-500"
                }`}
              >
                Catálogo de Veículos ({vehicles.length})
              </button>
              <button
                type="button"
                onClick={() => setProvidersModalTab("CONSOLIDATORS")}
                className={`px-4 py-2 text-xs font-extrabold border-b-2 transition ${
                  providersModalTab === "CONSOLIDATORS"
                    ? "border-indigo-600 text-indigo-700"
                    : "border-transparent text-slate-500"
                }`}
              >
                Consolidadoras / PassHub ({consolidators.length})
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              {providersModalTab === "CONSOLIDATORS" ? (
                <div className="space-y-4">
                  {passhubStatus && (
                    <div
                      className={`rounded-xl border p-4 space-y-1 ${
                        passhubStatus.mode === "API_LIVE"
                          ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                          : "bg-indigo-50 border-indigo-200 text-indigo-950"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-sm">
                          {passhubStatus.name}
                        </span>
                        <span className="font-mono text-[10px] font-black px-2.5 py-0.5 rounded-full bg-white border border-indigo-300">
                          {passhubStatus.mode === "API_LIVE"
                            ? "API CONECTADA"
                            : "MODO HÍBRIDO ATIVO"}
                        </span>
                      </div>
                      <p className="text-[11px]">{passhubStatus.message}</p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <form onSubmit={handleSaveConsolidator} className="space-y-3">
                      <div className="font-extrabold text-slate-900">
                        Cadastrar Outra Consolidadora B2B
                      </div>
                      <input
                        required
                        value={cName}
                        onChange={(e) => setCName(e.target.value)}
                        placeholder="Ex.: RexturAdvance, Sakura, Confiança..."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2"
                      />
                      <input
                        value={cPortalUrl}
                        onChange={(e) => setCPortalUrl(e.target.value)}
                        placeholder="URL do portal B2B (opcional)"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          value={cContact}
                          onChange={(e) => setCContact(e.target.value)}
                          placeholder="Executivo / Contato"
                          className="rounded-xl border border-slate-300 px-3 py-2"
                        />
                        <input
                          value={cWhatsapp}
                          onChange={(e) => setCWhatsapp(e.target.value)}
                          placeholder="WhatsApp"
                          className="rounded-xl border border-slate-300 px-3 py-2"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={saving}
                        className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold"
                      >
                        Salvar Consolidadora
                      </button>
                    </form>

                    <div className="space-y-2 max-h-72 overflow-y-auto">
                      <div className="font-extrabold text-slate-900">
                        Consolidadoras Cadastradas ({consolidators.length})
                      </div>
                      {consolidators.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-extrabold text-slate-900">{c.name}</span>
                            {c.adapterKey && (
                              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold">
                                adapter: {c.adapterKey}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-600">
                            Verticais: {c.verticals.join(" • ")}
                          </div>
                          {c.portalUrl && (
                            <a
                              href={c.portalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-bold text-indigo-700 hover:underline block"
                            >
                              {c.portalUrl}
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : providersModalTab === "PROVIDERS" ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <form onSubmit={handleSaveProvider} className="space-y-3">
                    <div className="font-extrabold text-slate-900">
                      Novo Fornecedor Terrestre
                    </div>
                    <input
                      required
                      value={provName}
                      onChange={(e) => setProvName(e.target.value)}
                      placeholder="Nome da Empresa / Locadora *"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(GROUND_MODALITY_META) as GroundModality[]).map(
                        (mod) => {
                          const checked = provModalities.includes(mod);
                          return (
                            <label
                              key={mod}
                              className={`cursor-pointer px-2.5 py-1.5 rounded-lg border text-[11px] font-bold ${
                                checked
                                  ? "bg-indigo-50 border-indigo-400 text-indigo-800"
                                  : "bg-white border-slate-300 text-slate-600"
                              }`}
                            >
                              <input
                                type="checkbox"
                                className="sr-only"
                                checked={checked}
                                onChange={() =>
                                  setProvModalities((prev) =>
                                    prev.includes(mod)
                                      ? prev.filter((x) => x !== mod)
                                      : [...prev, mod]
                                  )
                                }
                              />
                              {GROUND_MODALITY_META[mod].shortLabel}
                            </label>
                          );
                        }
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={provRegions}
                        onChange={(e) => setProvRegions(e.target.value)}
                        placeholder="Regiões (ex.: SP, RJ, MG)"
                        className="rounded-xl border border-slate-300 px-3 py-2"
                      />
                      <input
                        value={provContact}
                        onChange={(e) => setProvContact(e.target.value)}
                        placeholder="Pessoa de Contato"
                        className="rounded-xl border border-slate-300 px-3 py-2"
                      />
                      <input
                        value={provWhatsapp}
                        onChange={(e) => setProvWhatsapp(e.target.value)}
                        placeholder="WhatsApp"
                        className="rounded-xl border border-slate-300 px-3 py-2"
                      />
                      <input
                        value={provEmail}
                        onChange={(e) => setProvEmail(e.target.value)}
                        placeholder="E-mail"
                        className="rounded-xl border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={provConditions}
                      onChange={(e) => setProvConditions(e.target.value)}
                      placeholder="Condições padrão"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                    <button
                      type="submit"
                      disabled={saving}
                      className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold"
                    >
                      Cadastrar Fornecedor
                    </button>
                  </form>

                  <div className="space-y-2">
                    <div className="font-extrabold text-slate-900">
                      Fornecedores Cadastrados ({providers.length})
                    </div>
                    {providers.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-slate-500">
                        Nenhum fornecedor cadastrado ainda.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-80 overflow-y-auto">
                        {providers.map((p) => (
                          <div
                            key={p.id}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1"
                          >
                            <div className="font-extrabold text-slate-900">{p.name}</div>
                            <div className="text-[11px] text-slate-600">
                              {p.modalities
                                .map((m) => GROUND_MODALITY_META[m]?.shortLabel)
                                .join(" • ")}{" "}
                              | {p.regionsServed.join(", ") || "Nacional"}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {p.contactName} • {p.whatsapp}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <form onSubmit={handleSaveVehicle} className="space-y-3">
                    <div className="font-extrabold text-slate-900">
                      Adicionar Tipo de Veículo
                    </div>
                    <input
                      required
                      value={vehName}
                      onChange={(e) => setVehName(e.target.value)}
                      placeholder="Nome (ex.: Sprinter Extra Longa)"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                    <select
                      value={vehModality}
                      onChange={(e) => setVehModality(e.target.value as GroundModality)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                    >
                      {(Object.keys(GROUND_MODALITY_META) as GroundModality[]).map(
                        (mod) => (
                          <option key={mod} value={mod}>
                            {GROUND_MODALITY_META[mod].label}
                          </option>
                        )
                      )}
                    </select>
                    <div className="grid grid-cols-4 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500">
                          Assentos
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={vehPaxCap}
                          onChange={(e) => setVehPaxCap(Number(e.target.value) || 1)}
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500">
                          Malas
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={vehBagsCap}
                          onChange={(e) => setVehBagsCap(Number(e.target.value) || 0)}
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500">
                          Vol. m³
                        </label>
                        <input
                          type="number"
                          step={0.1}
                          min={0}
                          value={vehVolM3}
                          onChange={(e) => setVehVolM3(Number(e.target.value) || 0)}
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500">
                          Carga kg
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={vehWeightKg}
                          onChange={(e) => setVehWeightKg(Number(e.target.value) || 0)}
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={saving}
                      className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold"
                    >
                      Salvar Tipo de Veículo
                    </button>
                  </form>

                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {vehicles.map((v) => (
                      <div
                        key={v.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-extrabold text-slate-900">{v.name}</div>
                          <div className="text-[10px] text-slate-500">
                            {GROUND_MODALITY_META[v.modality]?.label}
                          </div>
                        </div>
                        <div className="text-right font-mono text-[11px] text-slate-700">
                          <strong>{v.passengerCapacity}</strong> pax • {v.cargoVolumeM3} m³ •{" "}
                          {v.cargoWeightKg} kg
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
