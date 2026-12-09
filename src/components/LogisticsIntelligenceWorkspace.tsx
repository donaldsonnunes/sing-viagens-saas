"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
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
  Package,
  Plane,
  Plus,
  RefreshCw,
  Route,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Truck,
  Users,
  XCircle,
} from "lucide-react";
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
}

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

export function LogisticsIntelligenceWorkspace({ initialAssistedQuoteId }: WorkspaceProps) {
  const [activeTab, setActiveTab] = useState<"SIMULATOR" | "PROVIDERS" | "QUOTES">(
    "SIMULATOR"
  );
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
  const [manualAirOpen, setManualAirOpen] = useState(false);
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

  // Tab 2: Formulário de Fornecedor Terrestre e Veículo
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

  // Tab 3: Formulário de Cotação Terrestre
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [qProviderId, setQProviderId] = useState("");
  const [qProviderName, setQProviderName] = useState("");
  const [qVehicleTypeId, setQVehicleTypeId] = useState("");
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
  const [qDeposit, setQDeposit] = useState(0);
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
    setAssistedQuoteId(p.assistedQuoteId || "");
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

  const loadPlanDetails = useCallback(
    async (planId: string) => {
      const res = await fetch(`/api/logistics/plans?planId=${encodeURIComponent(planId)}`);
      const data = await res.json();
      if (res.ok && data.plan) {
        populatePlanForm(data.plan);
        setQuotes(data.quotes || []);
        setOptimization(data.optimization || null);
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
        setPlans(list);
        if (initialAssistedQuoteId) {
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
  }, [activePlanId, initialAssistedQuoteId, loadPlanDetails]);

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
      totalWeightKg: Math.round((checkedBagsCount * 20 + specialBagsCount * 25 + instWeight) * 10) / 10,
      totalVolumeM3: Math.round((checkedBagsCount * 0.11 + specialBagsCount * 0.25 + instVol) * 100) / 100,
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
    setProposalWhatsApp("");
    setFeedback("Formulário pronto para criar um novo plano logístico.");
  };

  const handleSavePlan = async (overrideAir?: AirFlightOptionSnapshot[]) => {
    setSaving(true);
    setErrorMsg("");
    setFeedback("");
    try {
      const payload = {
        action: "UPSERT_PLAN",
        id: activePlanId || undefined,
        assistedQuoteId: assistedQuoteId || null,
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
      setFeedback(
        `Plano ${data.plan.id} salvo e cenários A–G recalculados (${
          data.optimization?.allScenarios?.length || 0
        } cenários avaliados).`
      );
      return data.plan as LogisticsPlanItem;
    } catch {
      setErrorMsg("Erro de rede ao salvar plano logístico.");
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleAnalyzeGeo = async () => {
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
        setErrorMsg(data.error || "Não foi possível geocodificar o destino.");
        return;
      }
      setGeoData({
        originPoint: data.originPoint,
        eventPoint: data.eventPoint,
        radiusKm: data.radiusKm,
        originAirports: data.originAirports || [],
        destinationAirports: data.destinationAirports || [],
        airportRoutes: data.airportRoutes || [],
        directRoadRoute: data.directRoadRoute || null,
      });
      setFeedback(
        `Geografia analisada: ${data.destinationAirports?.length || 0} aeroporto(s) encontrado(s) num raio de ${data.radiusKm} km de ${data.eventPoint?.label}.`
      );
    } catch {
      setErrorMsg("Erro ao consultar o serviço geográfico.");
    } finally {
      setGeoLoading(false);
    }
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
      setFeedback(
        `${data.importedCount || 0} opção(ões) aérea(s) ${originIata}→${destIata} importadas do Motor Aéreo Sing e cenários recalculados!`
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
      source: "Tarifa Aérea Grupo/Manual",
      isAlternativeAirport: manualAirAlt,
    };
    const nextAir = [...airOptionsSnapshot, newOpt];
    setAirOptionsSnapshot(nextAir);
    setManualAirOpen(false);
    await handleSavePlan(nextAir);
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
      setProposalWhatsApp(data.proposalWhatsApp || "");
      setFeedback(
        `Cenário ${scenario.scenarioCode} selecionado! Proposta multimodal pronta para envio ao cliente.`
      );
    } catch {
      setErrorMsg("Erro ao selecionar cenário.");
    } finally {
      setSelectingScenarioId(null);
    }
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
      setProviders((prev) => [data.provider, ...prev.filter((p) => p.id !== data.provider.id)]);
      setProvName("");
      setProvContact("");
      setProvWhatsapp("");
      setProvEmail("");
      setFeedback(`Fornecedor terrestre "${data.provider.name}" cadastrado com sucesso!`);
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
      setFeedback(`Tipo de veículo "${data.vehicle.name}" salvo no catálogo!`);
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
          depositAmountBrl: qDeposit,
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
        `Cotação terrestre ${data.quote.id} (rev. ${data.quote.revisionNumber}) salva! Cenários recalculados automaticamente.`
      );
      setActiveTab("SIMULATOR");
    } finally {
      setSaving(false);
    }
  };

  const prefillQuoteFromMap = (params: {
    originLabel: string;
    destinationLabel: string;
    originIata?: string;
    distanceKm: number;
    durationMinutes: number;
  }) => {
    setEditingQuoteId(null);
    setQOriginLabel(params.originLabel);
    setQDestinationLabel(params.destinationLabel);
    setQOriginIata(params.originIata || "");
    setQDistanceKm(params.distanceKm);
    setQDurationMin(params.durationMinutes);
    setActiveTab("QUOTES");
    setFeedback(
      `Trecho "${params.originLabel} → ${params.destinationLabel}" (${params.distanceKm} km) pré-preenchido para cotação terrestre!`
    );
  };

  const renderScenarioCard = (sc: EvaluatedLogisticsScenario) => {
    const meta = PRICE_CLASSIFICATION_META[sc.classification];
    const isExpanded = expandedScenarioId === sc.id;
    const isPendingZero = sc.classification === "PENDING" && sc.totalCostBrl === 0;

    return (
      <div
        key={sc.id}
        className={`rounded-2xl border p-4 transition ${
          sc.isRecommended
            ? "bg-emerald-50/60 border-emerald-400 ring-2 ring-emerald-200/70 shadow-sm"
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
                Tempo total: <strong className="text-slate-800">{formatDuration(sc.totalDurationMinutes)}</strong>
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
                    <span>Composição</span>
                  </>
                )}
              </button>
              {sc.classification === "PENDING" ? (
                <button
                  type="button"
                  onClick={() => {
                    setQOriginLabel(sc.legs[0]?.originLabel || originCity);
                    setQDestinationLabel(sc.legs[0]?.destinationLabel || eventCity);
                    setActiveTab("QUOTES");
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Cotar Terrestre</span>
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

        {/* Motivos de Inviabilidade */}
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

        {/* Alertas Operacionais (ex.: Instrumentos em cia aérea, tarifa não confirmada) */}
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

        {/* Detalhamento Expandido: Pernas + Itens de Custo */}
        {isExpanded && (
          <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Pernas da Viagem */}
            <div className="space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Trechos da Logística ({sc.legs.length})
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

            {/* Itens de Custo Auditáveis */}
            <div className="space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Composição Detalhada de Custos (Sem Dupla Contagem)
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 divide-y divide-slate-200 text-xs">
                {sc.costItems.length === 0 ? (
                  <div className="p-3 text-slate-500">
                    Sem itens de custo fechados — registre cotações terrestres na aba 3.
                  </div>
                ) : (
                  sc.costItems.map((item, idx) => (
                    <div key={idx} className="p-2.5 flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-800">{item.label}</div>
                        <div className="text-[10px] text-slate-500">
                          Fonte: {item.source} • Regra: {item.inclusionRule}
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
    <div className="space-y-6">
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

      {/* Barra Superior: Seleção de Plano + Abas do Módulo */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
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
                ? "Nenhum plano salvo ainda"
                : "Selecionar Plano Logístico Salvo..."}
            </option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.passengersCount} pax) • {p.status}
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
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Atualizar</span>
          </button>
        </div>

        {/* Navegação das 3 Abas */}
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab("SIMULATOR")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold transition ${
              activeTab === "SIMULATOR"
                ? "bg-[#0B0F19] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Route className="w-3.5 h-3.5" />
            <span>1. Simulador &amp; Cenários A–G</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("PROVIDERS")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold transition ${
              activeTab === "PROVIDERS"
                ? "bg-[#0B0F19] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>2. Fornecedores &amp; Veículos ({providers.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("QUOTES")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold transition ${
              activeTab === "QUOTES"
                ? "bg-[#0B0F19] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>3. Cotações Terrestres ({quotes.length})</span>
          </button>
        </div>
      </div>

      {/* ======================== ABA 1: SIMULADOR & CENÁRIOS A-G ======================== */}
      {activeTab === "SIMULATOR" && (
        <div className="space-y-6">
          {/* KPIs Rápidos da Demanda Atual */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Grupo &amp; Carga Total
              </div>
              <div className="text-lg font-extrabold text-slate-900 mt-1 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-indigo-600" />
                <span>{passengersCount} pax</span>
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                {checkedBagsCount + specialBagsCount} malas • {cargoTotals.instrumentsCount} instr. ({cargoTotals.totalVolumeM3} m³ / {cargoTotals.totalWeightKg} kg)
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Melhor Cenário Confirmado
              </div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-emerald-700 mt-1">
                {optimization?.recommendedConfirmed
                  ? formatBRL(optimization.recommendedConfirmed.totalCostBrl)
                  : "Sem confirmado"}
              </div>
              <div className="text-[11px] text-slate-500">
                {optimization?.recommendedConfirmed
                  ? `Cenário ${optimization.recommendedConfirmed.scenarioCode} (${formatBRL(
                      optimization.recommendedConfirmed.costPerPassengerBrl
                    )}/pax)`
                  : "Registre cotações confirmadas para recomendar"}
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Voos + Cotações Terrestres
              </div>
              <div className="text-lg font-extrabold text-slate-900 mt-1">
                {airOptionsSnapshot.length} aéreo(s) • {quotes.length} terrestre(s)
              </div>
              <div className="text-[11px] text-slate-500">
                Margem Sing Terrestre: <strong>{groundMarginPercent}%</strong>
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Cenários Avaliados (A–G)
              </div>
              <div className="text-lg font-extrabold text-slate-900 mt-1">
                {optimization?.allScenarios.length || 0} cenários
              </div>
              <div className="text-[11px] text-slate-500">
                {optimization?.confirmedScenarios.length || 0} conf. •{" "}
                {optimization?.quotedScenarios.length || 0} cot. •{" "}
                {optimization?.pendingScenarios.length || 0} pend.
              </div>
            </div>
          </div>

          {/* Formulário Principal do Plano Logístico */}
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-950">
                  Configuração da Viagem, Evento, Passageiros &amp; Instrumentos
                </h2>
                <p className="text-xs text-slate-500">
                  Informe origem, cidade/endereço do evento, prazo máximo de chegada, raio de aeroportos alternativos e carga separada de passageiros.
                </p>
              </div>
              {assistedQuoteId && (
                <span className="px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 font-mono text-[11px] font-bold">
                  Vinculado à Cotação Assistida: {assistedQuoteId}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5 text-xs">
              <div className="md:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">
                  Nome do Show / Evento / Turnê
                </label>
                <input
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  placeholder="Ex.: Festa do Peão de Barretos — Banda XYZ"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Cliente / Produtor Responsável
                </label>
                <input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nome da banda ou produtor"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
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
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Cidade de Origem *
                </label>
                <input
                  value={originCity}
                  onChange={(e) => setOriginCity(e.target.value)}
                  placeholder="Ex.: São Paulo, SP"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Endereço de Origem (Opcional)
                </label>
                <input
                  value={originAddress}
                  onChange={(e) => setOriginAddress(e.target.value)}
                  placeholder="Bairro, estúdio ou ponto de encontro"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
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
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Endereço do Evento / Arena (Opcional)
                </label>
                <input
                  value={eventAddress}
                  onChange={(e) => setEventAddress(e.target.value)}
                  placeholder="Ex.: Parque do Peão"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Tipo</label>
                <select
                  value={tripType}
                  onChange={(e) => setTripType(e.target.value as "ROUND_TRIP" | "ONE_WAY")}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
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
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Data Volta</label>
                <input
                  type="date"
                  disabled={tripType === "ONE_WAY"}
                  value={returnDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Prazo Máximo Chegada no Evento
                </label>
                <input
                  type="datetime-local"
                  value={eventArrivalDeadline}
                  onChange={(e) => setEventArrivalDeadline(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Passageiros (Banda + Equipe)
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={passengersCount}
                  onChange={(e) => setPassengersCount(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Malas Despachadas / Especiais
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={0}
                    value={checkedBagsCount}
                    onChange={(e) => setCheckedBagsCount(Math.max(0, Number(e.target.value) || 0))}
                    title="Malas despachadas"
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    value={specialBagsCount}
                    onChange={(e) => setSpecialBagsCount(Math.max(0, Number(e.target.value) || 0))}
                    title="Bagagens especiais"
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Raio Aeroportos ({airportSearchRadiusKm} km) / Buffer ({connectionBufferMinutes}m)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={50}
                    max={400}
                    step={25}
                    value={airportSearchRadiusKm}
                    onChange={(e) =>
                      setAirportSearchRadiusKm(Math.max(50, Math.min(400, Number(e.target.value) || 200)))
                    }
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-mono"
                  />
                  <input
                    type="number"
                    min={30}
                    max={240}
                    step={15}
                    value={connectionBufferMinutes}
                    onChange={(e) =>
                      setConnectionBufferMinutes(Math.max(30, Number(e.target.value) || 90))
                    }
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Margem Sing Terrestre (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={1}
                  value={groundMarginPercent}
                  onChange={(e) =>
                    setGroundMarginPercent(Math.max(0, Math.min(50, Number(e.target.value) || 0)))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono font-bold"
                />
              </div>
            </div>

            {/* Seção de Instrumentos Musicais e Equipamentos */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Music className="w-4 h-4 text-purple-600" />
                  <span className="text-xs font-extrabold text-slate-900">
                    Instrumentos &amp; Equipamentos de Palco (Validação Separada de m³ e kg)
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
                    + Bateria (1.4 m³)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleAddInstrumentPreset({
                        name: "Case Teclado / Rack Mesa de Som",
                        quantity: 2,
                        unitWeightKg: 35,
                        unitVolumeM3: 0.8,
                        fragile: true,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:border-purple-400 text-[11px] font-bold text-slate-700"
                  >
                    + Cases / Racks (2x 0.8 m³)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleAddInstrumentPreset({
                        name: "Guitarras / Baixos + Amplificadores",
                        quantity: 4,
                        unitWeightKg: 24,
                        unitVolumeM3: 0.45,
                        fragile: true,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:border-purple-400 text-[11px] font-bold text-slate-700"
                  >
                    + Cordas/Amps (4x 0.45 m³)
                  </button>
                </div>
              </div>

              {instruments.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Nenhum instrumento adicionado. Adicione itens acima para que o motor valide separadamente a capacidade de bagageiro/carga e acione automaticamente veículo de apoio (Cenário G) quando necessário.
                </p>
              ) : (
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
                        className="col-span-5 rounded border border-slate-200 px-2 py-1 text-xs"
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
                        title="Quantidade"
                        className="col-span-2 rounded border border-slate-200 px-2 py-1 text-xs font-mono"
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
                                ? { ...x, unitWeightKg: Math.max(0, Number(e.target.value) || 0) }
                                : x
                            )
                          )
                        }
                        title="Peso unitário (kg)"
                        className="col-span-2 rounded border border-slate-200 px-2 py-1 text-xs font-mono"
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
                                ? { ...x, unitVolumeM3: Math.max(0, Number(e.target.value) || 0) }
                                : x
                            )
                          )
                        }
                        title="Volume unitário (m³)"
                        className="col-span-2 rounded border border-slate-200 px-2 py-1 text-xs font-mono"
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

            {/* Botões de Ação do Plano */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSavePlan()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-extrabold transition shadow-xs"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? "Salvando..." : "Salvar Plano & Recalcular Cenários"}</span>
                </button>

                <button
                  type="button"
                  disabled={geoLoading}
                  onClick={handleAnalyzeGeo}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B0F19] hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold transition"
                >
                  <Compass className="w-4 h-4 text-emerald-400" />
                  <span>
                    {geoLoading
                      ? "Geocodificando..."
                      : "Analisar Geografia & Aeroportos Alternativos"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setManualAirOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800"
                >
                  <Plane className="w-3.5 h-3.5 text-indigo-600" />
                  <span>+ Tarifa Aérea Negociada / Grupo</span>
                </button>
              </div>
            </div>

            {/* Form inline para Tarifa Aérea Manual/Grupo */}
            {manualAirOpen && (
              <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 p-4 space-y-3">
                <div className="text-xs font-extrabold text-indigo-950">
                  Adicionar Opção Aérea (Bloqueio de Grupo / Tarifa Confirmada)
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
                  <input
                    value={manualAirAirline}
                    onChange={(e) => setManualAirAirline(e.target.value)}
                    placeholder="Cia Aérea"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    value={manualAirCode}
                    onChange={(e) => setManualAirCode(e.target.value)}
                    placeholder="Voo (ex.: LA3418)"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono"
                  />
                  <input
                    value={manualAirOrigin}
                    onChange={(e) => setManualAirOrigin(e.target.value.toUpperCase())}
                    placeholder="Origem IATA"
                    maxLength={3}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono"
                  />
                  <input
                    value={manualAirDest}
                    onChange={(e) => setManualAirDest(e.target.value.toUpperCase())}
                    placeholder="Destino IATA"
                    maxLength={3}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono"
                  />
                  <input
                    type="time"
                    value={manualAirDepTime}
                    onChange={(e) => setManualAirDepTime(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    type="time"
                    value={manualAirArrTime}
                    onChange={(e) => setManualAirArrTime(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    type="number"
                    value={manualAirPrice}
                    onChange={(e) => setManualAirPrice(e.target.value)}
                    placeholder="Total Grupo (R$)"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono font-bold"
                  />
                  <select
                    value={manualAirStatus}
                    onChange={(e) => setManualAirStatus(e.target.value as PriceClassification)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  >
                    <option value="CONFIRMED">Confirmado</option>
                    <option value="QUOTED">Cotado</option>
                    <option value="ESTIMATED">Estimado</option>
                  </select>
                </div>
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-2 text-xs text-indigo-950 font-semibold">
                    <input
                      type="checkbox"
                      checked={manualAirAlt}
                      onChange={(e) => setManualAirAlt(e.target.checked)}
                    />
                    <span>Tratar como Aeroporto Alternativo (Cenário B)</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleAddManualAirOption}
                    className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-extrabold hover:bg-indigo-700"
                  >
                    Adicionar Voo &amp; Recalcular
                  </button>
                </div>
              </div>
            )}

            {/* Lista de Voos Anexados ao Plano */}
            {airOptionsSnapshot.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Opções Aéreas Carregadas no Plano ({airOptionsSnapshot.length})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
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
                          Total grupo: <strong>{formatBRL(a.totalGroupPriceBrl)}</strong> •{" "}
                          {PRICE_CLASSIFICATION_META[a.priceStatus].label}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {a.source} {a.isAlternativeAirport ? "• Aero Alternativo" : ""}
                        </div>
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
              </div>
            )}
          </div>

          {/* Mapa Interativo de Rotas & Aeroportos Alternativos */}
          <LogisticsRouteMap
            originPoint={geoData?.originPoint || null}
            eventPoint={geoData?.eventPoint || null}
            radiusKm={geoData?.radiusKm || airportSearchRadiusKm}
            originAirports={geoData?.originAirports || []}
            destinationAirports={geoData?.destinationAirports || []}
            airportRoutes={geoData?.airportRoutes || []}
            directRoadRoute={geoData?.directRoadRoute || null}
            onImportAirForAirport={handleImportAirFromGateway}
            onPrefillGroundQuote={prefillQuoteFromMap}
            importingIata={importingIata}
          />

          {/* Modal / Caixa de Proposta Multimodal WhatsApp */}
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
                    <span>{copiedProposal ? "Copiado!" : "Copiar Proposta"}</span>
                  </button>
                  {customerWhatsapp && (
                    <a
                      href={`https://wa.me/55${customerWhatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(
                        proposalWhatsApp
                      )}`}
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

          {/* Comparador de Cenários A–G Agrupado por Confiabilidade */}
          {optimization && (
            <div className="space-y-6">
              {optimization.confirmedScenarios.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      Cenários Confirmados ({optimization.confirmedScenarios.length}) — Elegíveis à Recomendação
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
                    Cenários Cotados ({optimization.quotedScenarios.length}) — Sujeitos à Confirmação de Reserva
                  </h3>
                  <div className="space-y-3">
                    {optimization.quotedScenarios.map(renderScenarioCard)}
                  </div>
                </section>
              )}

              {optimization.estimatedScenarios.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-800">
                    Cenários Estimados ({optimization.estimatedScenarios.length}) — Referência Interna (Não Garantidos)
                  </h3>
                  <div className="space-y-3">
                    {optimization.estimatedScenarios.map(renderScenarioCard)}
                  </div>
                </section>
              )}

              {optimization.pendingScenarios.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                    Cenários Pendentes de Cotação ({optimization.pendingScenarios.length}) — Nunca Assumidos como R$ 0
                  </h3>
                  <div className="space-y-3">
                    {optimization.pendingScenarios.map(renderScenarioCard)}
                  </div>
                </section>
              )}

              {optimization.infeasibleScenarios.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-rose-700">
                    Cenários Inviáveis ({optimization.infeasibleScenarios.length}) — Prazo ou Capacidade Incompatível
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

      {/* ======================== ABA 2: FORNECEDORES & VEÍCULOS ======================== */}
      {activeTab === "PROVIDERS" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Fornecedores Terrestres */}
          <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-950">
              Fornecedores Terrestres (Fretamento, Vans, Transfers &amp; Locadoras)
            </h3>

            <form onSubmit={handleSaveProvider} className="space-y-3 text-xs">
              <input
                required
                value={provName}
                onChange={(e) => setProvName(e.target.value)}
                placeholder="Nome da Empresa / Locadora *"
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
              <div className="flex flex-wrap gap-2">
                {(Object.keys(GROUND_MODALITY_META) as GroundModality[]).map((mod) => {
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
                })}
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
                  placeholder="Nome do Contato"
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
                placeholder="Condições padrão de contratação"
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold"
              >
                Cadastrar Fornecedor Terrestre
              </button>
            </form>

            <div className="space-y-2 pt-2 border-t border-slate-100 max-h-80 overflow-y-auto">
              {providers.length === 0 ? (
                <div className="text-xs text-slate-500">
                  Nenhum fornecedor terrestre cadastrado ainda.
                </div>
              ) : (
                providers.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1"
                  >
                    <div className="font-extrabold text-slate-900">{p.name}</div>
                    <div className="text-[11px] text-slate-600">
                      {p.modalities.map((m) => GROUND_MODALITY_META[m]?.shortLabel).join(" • ")} | Regiões:{" "}
                      {p.regionsServed.join(", ") || "Nacional"}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {p.contactName} • {p.whatsapp} • {p.email}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Catálogo de Veículos (Capacidade de Passageiros vs Carga) */}
          <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-950">
              Catálogo de Veículos &amp; Capacidade Separada (Assentos × Bagagem × Carga)
            </h3>

            <form onSubmit={handleSaveVehicle} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  value={vehName}
                  onChange={(e) => setVehName(e.target.value)}
                  placeholder="Nome do Veículo (ex.: Sprinter Extra Longa)"
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <select
                  value={vehModality}
                  onChange={(e) => setVehModality(e.target.value as GroundModality)}
                  className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  {(Object.keys(GROUND_MODALITY_META) as GroundModality[]).map((mod) => (
                    <option key={mod} value={mod}>
                      {GROUND_MODALITY_META[mod].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-5 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500">Assentos</label>
                  <input
                    type="number"
                    min={1}
                    value={vehPaxCap}
                    onChange={(e) => setVehPaxCap(Number(e.target.value) || 1)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500">Malas</label>
                  <input
                    type="number"
                    min={0}
                    value={vehBagsCap}
                    onChange={(e) => setVehBagsCap(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500">Vol. m³</label>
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
                  <label className="block text-[10px] font-bold text-slate-500">Carga kg</label>
                  <input
                    type="number"
                    min={0}
                    value={vehWeightKg}
                    onChange={(e) => setVehWeightKg(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500">km/L</label>
                  <input
                    type="number"
                    step={0.5}
                    min={1}
                    value={vehFuelKmL}
                    onChange={(e) => setVehFuelKmL(Number(e.target.value) || 1)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold"
              >
                Adicionar Tipo de Veículo
              </button>
            </form>

            <div className="space-y-2 pt-2 border-t border-slate-100 max-h-80 overflow-y-auto">
              {vehicles.map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-extrabold text-slate-900">{v.name}</div>
                    <div className="text-[10px] text-slate-500">
                      {GROUND_MODALITY_META[v.modality]?.label}
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] text-slate-700">
                    <div>
                      <strong>{v.passengerCapacity}</strong> pax •{" "}
                      <strong>{v.checkedBagsCapacity}</strong> malas
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {v.cargoVolumeM3} m³ • {v.cargoWeightKg} kg
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ======================== ABA 3: COTAÇÕES TERRESTRES ======================== */}
      {activeTab === "QUOTES" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Formulário de Registro / Revisão de Cotação Terrestre */}
          <form
            onSubmit={handleSaveGroundQuote}
            className="lg:col-span-6 rounded-2xl bg-white border border-slate-200 p-5 space-y-4 text-xs"
          >
            <div>
              <h3 className="text-sm font-extrabold text-slate-950">
                {editingQuoteId
                  ? `Revisar Cotação Terrestre (${editingQuoteId})`
                  : "Registrar Cotação Terrestre (Manual / Híbrida)"}
              </h3>
              <p className="text-[11px] text-slate-500">
                Marque exatamente o que já está incluso no valor do fornecedor para evitar dupla contagem automática.
              </p>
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
                  Tipo de Veículo (Catálogo)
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
                  Origem do Trecho *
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
                  IATA Origem (se sair de aeroporto)
                </label>
                <input
                  value={qOriginIata}
                  onChange={(e) => setQOriginIata(e.target.value.toUpperCase())}
                  maxLength={3}
                  placeholder="Ex.: RAO (deixe vazio p/ rodoviário direto)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Dist. (km)</label>
                  <input
                    type="number"
                    min={0}
                    value={qDistanceKm}
                    onChange={(e) => setQDistanceKm(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tempo (min)</label>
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
                  Modelo de Precificação
                </label>
                <select
                  value={qPricingModel}
                  onChange={(e) => setQPricingModel(e.target.value as GroundPricingModel)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  {(Object.keys(PRICING_MODEL_LABELS) as GroundPricingModel[]).map((pm) => (
                    <option key={pm} value={pm}>
                      {PRICING_MODEL_LABELS[pm]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Qtd Veículos</label>
                  <input
                    type="number"
                    min={1}
                    value={qVehiclesQty}
                    onChange={(e) => setQVehiclesQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Diárias</label>
                  <input
                    type="number"
                    min={1}
                    value={qDaysCount}
                    onChange={(e) => setQDaysCount(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Valor Base / Pacote (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={qBasePrice}
                  onChange={(e) => setQBasePrice(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Valor Unitário (km/dia/pax/trecho R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={qUnitPrice}
                  onChange={(e) => setQUnitPrice(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                />
              </div>

              <div className="col-span-2 grid grid-cols-4 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500">Combustível</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={qFuelCost}
                    onChange={(e) => setQFuelCost(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500">Pedágios</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={qTollCost}
                    onChange={(e) => setQTollCost(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500">Estac.</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={qParkingCost}
                    onChange={(e) => setQParkingCost(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500">Taxas</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={qTaxesCost}
                    onChange={(e) => setQTaxesCost(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono"
                  />
                </div>
              </div>

              {/* Regras Anti-Dupla-Contagem */}
              <div className="col-span-2 rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  Itens Já Inclusos no Valor Acima (Evita Dupla Contagem)
                </div>
                <div className="flex flex-wrap gap-3">
                  <label className="inline-flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={qIncludesRoundTrip}
                      onChange={(e) => setQIncludesRoundTrip(e.target.checked)}
                    />
                    <span>Ida e Volta inclusas</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={qIncludesFuel}
                      onChange={(e) => setQIncludesFuel(e.target.checked)}
                    />
                    <span>Combustível incluso</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={qIncludesTolls}
                      onChange={(e) => setQIncludesTolls(e.target.checked)}
                    />
                    <span>Pedágios inclusos</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={qIncludesParking}
                      onChange={(e) => setQIncludesParking(e.target.checked)}
                    />
                    <span>Estacionamento incluso</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={qIncludesDriver}
                      onChange={(e) => setQIncludesDriver(e.target.checked)}
                    />
                    <span>Motorista incluso</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Classificação do Preço *
                </label>
                <select
                  value={qPriceStatus}
                  onChange={(e) => setQPriceStatus(e.target.value as PriceClassification)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-bold"
                >
                  <option value="CONFIRMED">Confirmado (Preço + Disponibilidade)</option>
                  <option value="QUOTED">Cotado (Aguardando confirmação)</option>
                  <option value="ESTIMATED">Estimado (Referência interna)</option>
                  <option value="PENDING">Pendente (Sem retorno)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Validade da Cotação
                </label>
                <input
                  type="datetime-local"
                  value={qValidUntil}
                  onChange={(e) => setQValidUntil(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>

              <div className="col-span-2 flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={qAvailDeclared}
                    onChange={(e) => setQAvailDeclared(e.target.checked)}
                  />
                  <span>Fornecedor confirmou disponibilidade de frota</span>
                </label>
                <input
                  value={qSourceChannel}
                  onChange={(e) => setQSourceChannel(e.target.value)}
                  placeholder="Canal (WhatsApp, E-mail)"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 w-36"
                />
              </div>

              <div className="col-span-2">
                <textarea
                  rows={2}
                  value={qConditions}
                  onChange={(e) => setQConditions(e.target.value)}
                  placeholder="Condições, franquia de km, cancelamento, observações..."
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
                {saving ? "Salvando..." : "Salvar Cotação & Recalcular Cenários"}
              </button>
              {editingQuoteId && (
                <button
                  type="button"
                  onClick={() => setEditingQuoteId(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 font-bold text-slate-700"
                >
                  Cancelar Revisão
                </button>
              )}
            </div>
          </form>

          {/* Lista de Cotações do Plano Ativo */}
          <div className="lg:col-span-6 rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-950">
              Cotações Terrestres Registradas no Plano ({quotes.length})
            </h3>
            {quotes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
                Nenhuma cotação terrestre vinculada a este plano. Registre ao lado para desbloquear cenários <strong>Confirmados</strong> e <strong>Cotados</strong>.
              </div>
            ) : (
              <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
                {quotes.map((q) => {
                  const expired =
                    Boolean(q.validUntil) &&
                    new Date(q.validUntil!).getTime() < Date.now();
                  const meta = PRICE_CLASSIFICATION_META[q.priceStatus];
                  return (
                    <div
                      key={q.id}
                      className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                        expired
                          ? "bg-amber-50/70 border-amber-300"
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
                            <span className="font-mono text-[10px] text-slate-500">
                              rev. {q.revisionNumber}
                            </span>
                            {expired && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">
                                VENCIDA
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-700 font-semibold mt-0.5">
                            {q.originLabel} → {q.destinationLabel}{" "}
                            {q.originIata ? `(Aero ${q.originIata})` : ""}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {GROUND_MODALITY_META[q.modality]?.label} • {q.vehicleName || "Veículo padrão"} • {q.distanceKm} km ({formatDuration(q.durationMinutes)})
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-mono tabular-nums text-sm font-black text-slate-950">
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
                              setQValidUntil(q.validUntil ? q.validUntil.slice(0, 16) : "");
                              setQConditions(q.conditionsNotes);
                            }}
                            className="mt-1 text-[10px] font-bold text-indigo-700 hover:underline"
                          >
                            Revisar Cotação
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-[10px] text-slate-600">
                        {q.includesRoundTrip && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200">
                            Ida/Volta inclusa
                          </span>
                        )}
                        {q.includesFuel && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200">
                            Combustível incluso
                          </span>
                        )}
                        {q.includesTolls && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200">
                            Pedágio incluso
                          </span>
                        )}
                        {q.validUntil && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono">
                            Válida até: {new Date(q.validUntil).toLocaleString("pt-BR")}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
