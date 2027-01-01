"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  findAirportByIata,
  isSameCityAirports,
  resolveHotelTownHintFromAirportSelection,
} from "@/data/airports";
import { AirportCombobox } from "@/components/AirportCombobox";
import {
  ALL_ASSISTED_QUOTE_STATUSES,
  ASSISTED_QUOTE_STATUS_META,
  buildAssistedQuoteClientWhatsApp,
  buildDirectCheckoutUrl,
  buildPassengersSummaryFromCounts,
  CONTACT_CHANNEL_OPTIONS,
  normalizeBaggageDisclosureText,
  resolveDefaultBaggageSummaryForCabin,
  type AssistedQuoteHotelInclusion,
  type AssistedQuoteItem,
  type AssistedQuotePassenger,
  type AssistedQuoteStatsSummary,
  type AssistedQuoteStatus,
} from "@/lib/assistedQuotes";
import type {
  GoogleHotelsSortBy,
  LiveHotelOffer,
} from "@/lib/googleHotelsSerpService";
import type {
  FlightFareOption,
  FlightOfferResult,
} from "@/lib/flightEngine";
import type { SerpBaggageOptionsLookupResult } from "@/lib/googleFlightsSerpService";
import type {
  MileRateAuditEvaluation,
  MileRateAuditSummaryResponse,
} from "@/lib/mileRateAudit";
import type { FixedAwardOpportunity } from "@/lib/fixedAwardTable";
import type { CostOptimizedProgramPlan } from "@/lib/flightGateway";
import type {
  SelfTransferCombination,
  SelfTransferHubCandidate,
} from "@/lib/selfTransferEngine";
import type { RankedFlexibleDatePair } from "@/lib/flexibleMonthSearch";
import {
  QuoteProposalImageModal,
  type QuoteProposalCardInput,
} from "@/components/QuoteProposalImageModal";
import { SingFlightLoadingModal } from "@/components/SingFlightLoadingModal";
import {
  AttendantMonthlyCalendar,
  type RealCalendarDayPrice,
} from "@/components/AttendantMonthlyCalendar";
import {
  CurrencyBrlInput,
  FormattedIntegerInput,
} from "@/components/FormattedValueInputs";
import {
  BRAZIL_MILES_PROGRAM_CODES,
  getMilesProgramLabel,
  MILES_PROGRAMS_CATALOG,
  normalizeSelectedMilesPrograms,
  type SelectableMilesProgramCode,
} from "@/lib/milesProgramsCatalog";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  FileText,
  GripVertical,
  Image as ImageIcon,
  KanbanSquare,
  Link2,
  ListFilter,
  MessageCircle,
  Pencil,
  Plane,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Star,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";

interface AdminOption {
  id: string;
  email: string;
  name: string;
  adminProfile: string;
}

interface CustomerOption {
  id: string;
  userId?: string | null;
  name: string;
  email: string;
  phone: string;
  cpf: string;
  sourceType?: "PENDING_QUOTE" | "PAST_QUOTE" | "CRM_ORDER" | "SITE_ACCOUNT";
  sourceLabel?: string;
  quotesCount?: number;
  openQuotesCount?: number;
  ordersCount?: number;
  lastQuoteId?: string;
  lastRoute?: string;
  frequentPassengers: Array<{
    id: string;
    firstName: string;
    lastName: string;
    fullName: string;
    birthDate: string;
    cpf: string;
    email: string;
    phone: string;
    passport: string;
    passportExpiry: string;
  }>;
}

function getAirportCityLabel(iata: string): string {
  const found = findAirportByIata(iata);
  return found ? `${found.city} (${found.iata})` : iata.toUpperCase();
}

function getDefaultDatePlusDays(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

const LAST_SEARCH_STORAGE_KEY = "sing_attendant_last_search_v1";

function formatSavedAtLabel(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ensureUniqueOfferIds(list: FlightOfferResult[]): FlightOfferResult[] {
  const seen = new Set<string>();
  return list.map((item, idx) => {
    const baseId = String(item.id || `offer-${idx + 1}`);
    if (!seen.has(baseId)) {
      seen.add(baseId);
      return item;
    }
    const uniqueId = `${baseId}-${item.flightNumber || "fl"}-${idx + 1}`;
    seen.add(uniqueId);
    return { ...item, id: uniqueId };
  });
}

export default function AdminAssistedQuotesPage() {
  const [quotes, setQuotes] = useState<AssistedQuoteItem[]>([]);
  const [stats, setStats] = useState<AssistedQuoteStatsSummary | null>(null);
  const [adminUsers, setAdminUsers] = useState<AdminOption[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [currentAdmin, setCurrentAdmin] = useState<{
    email: string;
    name: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [activeTab, setActiveTab] = useState<"NEW" | "LIST">("NEW");

  // Filtros da Lista & Modo Kanban de Cotações
  const [filterAdminEmail, setFilterAdminEmail] = useState("ALL");
  const [filterStatus, setFilterStatus] = useState("ALL");
  const [searchText, setSearchText] = useState("");
  const [quotesViewMode, setQuotesViewMode] = useState<"KANBAN" | "LIST">(
    "KANBAN"
  );
  const [draggedQuoteId, setDraggedQuoteId] = useState<string | null>(null);
  const [dragOverQuoteStatus, setDragOverQuoteStatus] =
    useState<AssistedQuoteStatus | null>(null);

  // Auditoria de Atualização de Milheiros nas Cotações Registradas
  const [mileAudit, setMileAudit] =
    useState<MileRateAuditSummaryResponse | null>(null);
  const [evaluatingMileAudit, setEvaluatingMileAudit] = useState(false);
  const [showMileAuditPanel, setShowMileAuditPanel] = useState(false);
  const [updatingQuoteAuditId, setUpdatingQuoteAuditId] = useState<
    string | null
  >(null);

  // Estado do Formulário de Cotação Assistida
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [originatedByAdminEmail, setOriginatedByAdminEmail] = useState("");
  const [contactChannel, setContactChannel] = useState("WHATSAPP");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [customerLookupQuery, setCustomerLookupQuery] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerCpf, setCustomerCpf] = useState("");
  const [clientRequestNotes, setClientRequestNotes] = useState("");
  const [internalNotes, setInternalNotes] = useState("");

  // Parâmetros de Busca de Voo
  const [origin, setOrigin] = useState("GRU");
  const [destination, setDestination] = useState("REC");
  const [tripType, setTripType] = useState<"ROUND_TRIP" | "ONE_WAY">("ROUND_TRIP");
  const [dateSearchMode, setDateSearchMode] = useState<
    "EXACT_DATE" | "FLEXIBLE_MONTH"
  >("EXACT_DATE");
  const [departureDate, setDepartureDate] = useState(() => getDefaultDatePlusDays(30));
  const [returnDate, setReturnDate] = useState(() => getDefaultDatePlusDays(35));
  const [flexOutboundMonth, setFlexOutboundMonth] = useState(() =>
    getDefaultDatePlusDays(30).slice(0, 7)
  );
  const [flexReturnMonth, setFlexReturnMonth] = useState(() =>
    getDefaultDatePlusDays(37).slice(0, 7)
  );
  const [flexStayDays, setFlexStayDays] = useState<number>(7);
  const [flexToleranceDays, setFlexToleranceDays] = useState<number>(0);
  const [flexibleRankedPairs, setFlexibleRankedPairs] = useState<
    RankedFlexibleDatePair[]
  >([]);
  const [flexibleMonthAverageBrl, setFlexibleMonthAverageBrl] = useState<number>(0);
  const [flexibleMonthHighestBrl, setFlexibleMonthHighestBrl] = useState<number>(0);
  const [cabinClass, setCabinClass] = useState<
    "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS"
  >("ECONOMY");
  const [adults, setAdults] = useState(1);
  const [childrenAgesInput, setChildrenAgesInput] = useState("");

  // Resultados da Busca de Voos dentro do Módulo
  const [searchingFlights, setSearchingFlights] = useState(false);
  const [searchFeedback, setSearchFeedback] = useState("");
  const [outboundOffers, setOutboundOffers] = useState<FlightOfferResult[]>([]);
  const [returnOffers, setReturnOffers] = useState<FlightOfferResult[]>([]);
  const [fixedAwardOpps, setFixedAwardOpps] = useState<FixedAwardOpportunity[]>([]);
  const [costOptimizationPlan, setCostOptimizationPlan] =
    useState<CostOptimizedProgramPlan | null>(null);
  const [realCalendarPrices, setRealCalendarPrices] = useState<
    Record<string, RealCalendarDayPrice>
  >({});
  const [realCalendarRouteKey, setRealCalendarRouteKey] = useState("");
  const [scanningNearbyDays, setScanningNearbyDays] = useState(false);
  const [scanProgressText, setScanProgressText] = useState("");
  const [lastSearchSavedAt, setLastSearchSavedAt] = useState<string | null>(null);
  const [isRestoredSnapshot, setIsRestoredSnapshot] = useState(false);
  const [selectedOutboundOfferId, setSelectedOutboundOfferId] = useState<string | null>(
    null
  );
  const [selectedReturnOfferId, setSelectedReturnOfferId] = useState<string | null>(null);
  const [selectedOutboundAirlineFilter, setSelectedOutboundAirlineFilter] =
    useState<string>("ALL");
  const [selectedReturnAirlineFilter, setSelectedReturnAirlineFilter] =
    useState<string>("ALL");
  const [milesOnlyMode, setMilesOnlyMode] = useState<boolean>(false);
  const [selectedMilesPrograms, setSelectedMilesPrograms] = useState<
    SelectableMilesProgramCode[]
  >([]);

  // Motor Inteligente de Conexão por Conta (Self-Transfer c/ margem >= 3h)
  const [searchingSelfTransfer, setSearchingSelfTransfer] = useState(false);
  const [selfTransferMinHours, setSelfTransferMinHours] = useState<number>(3);
  const [selfTransferCustomHub, setSelfTransferCustomHub] = useState<string>("AUTO");
  const [selfTransferShowAll, setSelfTransferShowAll] = useState<boolean>(false);
  const [selfTransferResult, setSelfTransferResult] = useState<{
    hubsEvaluated: SelfTransferHubCandidate[];
    minLayoverMinutes: number;
    outboundCombinations: SelfTransferCombination[];
    cheaperOutboundCombinations: SelfTransferCombination[];
    returnCombinations: SelfTransferCombination[];
    cheaperReturnCombinations: SelfTransferCombination[];
  } | null>(null);
  const [selectedSelfTransferOut, setSelectedSelfTransferOut] =
    useState<SelfTransferCombination | null>(null);
  const [selectedSelfTransferRet, setSelectedSelfTransferRet] =
    useState<SelfTransferCombination | null>(null);

  // Dados da Proposta / Voo Escolhido (auto-preenchido pela busca ou editável manualmente)
  const [airline, setAirline] = useState("");
  const [flightCode, setFlightCode] = useState("");
  const [outboundDepartureTime, setOutboundDepartureTime] = useState("");
  const [outboundArrivalTime, setOutboundArrivalTime] = useState("");
  const [returnAirline, setReturnAirline] = useState("");
  const [returnFlightCode, setReturnFlightCode] = useState("");
  const [returnDepartureTime, setReturnDepartureTime] = useState("");
  const [returnArrivalTime, setReturnArrivalTime] = useState("");
  const [totalMilesRequired, setTotalMilesRequired] = useState("");
  const [milesCostTotal, setMilesCostTotal] = useState("");
  const [singTotalPrice, setSingTotalPrice] = useState("");
  const [creditDeductionBrl, setCreditDeductionBrl] = useState("");
  const [creditDeductionReason, setCreditDeductionReason] = useState("");
  const [airlineDirectReferencePrice, setAirlineDirectReferencePrice] = useState("");
  const [baggageSummary, setBaggageSummary] = useState(() =>
    resolveDefaultBaggageSummaryForCabin("ECONOMY")
  );
  const [useCheckedBagOutbound, setUseCheckedBagOutbound] = useState(false);
  const [useCheckedBagReturn, setUseCheckedBagReturn] = useState(false);
  const [googleBaggageLoading, setGoogleBaggageLoading] = useState(false);
  const [googleBaggageResult, setGoogleBaggageResult] =
    useState<SerpBaggageOptionsLookupResult | null>(null);
  const [passengers, setPassengers] = useState<AssistedQuotePassenger[]>([]);

  // Modalidade da Cotação (Só Voo | Pacote Voo + Hotel | Só Hotel) & Busca Ao Vivo Google Hotels
  const [quoteScopeMode, setQuoteScopeMode] = useState<
    "FLIGHT_ONLY" | "FLIGHT_AND_HOTEL" | "HOTEL_ONLY"
  >("FLIGHT_ONLY");
  const [hotelLocationHint, setHotelLocationHint] = useState("");
  const [hotelCheckInDate, setHotelCheckInDate] = useState(() =>
    getDefaultDatePlusDays(30)
  );
  const [hotelCheckOutDate, setHotelCheckOutDate] = useState(() =>
    getDefaultDatePlusDays(35)
  );
  const [hotelRoomsCount, setHotelRoomsCount] = useState(1);
  const [hotelSortBy, setHotelSortBy] =
    useState<GoogleHotelsSortBy>("RELEVANCE");
  const [hotelOnlyFreeCancel, setHotelOnlyFreeCancel] = useState(false);
  const [searchingHotels, setSearchingHotels] = useState(false);
  const [hotelSearchFeedback, setHotelSearchFeedback] = useState("");
  const [liveHotelOffers, setLiveHotelOffers] = useState<LiveHotelOffer[]>([]);
  const [selectedLiveHotelId, setSelectedLiveHotelId] = useState<string | null>(
    null
  );
  const [hotelName, setHotelName] = useState("");
  const [hotelStars, setHotelStars] = useState<number>(4);
  const [hotelRating, setHotelRating] = useState<string>("");
  const [hotelLocationLabel, setHotelLocationLabel] = useState("");
  const [hotelRoomType, setHotelRoomType] = useState("Standard Duplo");
  const [hotelBreakfastIncluded, setHotelBreakfastIncluded] = useState(true);
  const [hotelFreeCancellation, setHotelFreeCancellation] = useState(true);
  const [hotelMarketRefBrl, setHotelMarketRefBrl] = useState("");
  const [hotelNetCostBrl, setHotelNetCostBrl] = useState("");
  const [hotelSingSaleBrl, setHotelSingSaleBrl] = useState("");
  const [hotelSourceProvider, setHotelSourceProvider] = useState("");
  const [hotelThumbnailUrl, setHotelThumbnailUrl] = useState("");
  const [hotelNotes, setHotelNotes] = useState("");

  // Feedback / Ações / Modais
  const [saving, setSaving] = useState(false);
  const [prefillBanner, setPrefillBanner] = useState("");
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [whatsappPreview, setWhatsappPreview] = useState<{
    quoteId: string;
    targetPhone: string;
    formattedMessage: string;
    whatsappDeepLink: string;
  } | null>(null);
  const [sendingOfficialApiQuote, setSendingOfficialApiQuote] = useState(false);
  const [proposalCardData, setProposalCardData] =
    useState<QuoteProposalCardInput | null>(null);

  // Modal de Conversão para o CRM ("Seguir Fluxo")
  const [convertingQuote, setConvertingQuote] = useState<AssistedQuoteItem | null>(null);
  const [convertPassengers, setConvertPassengers] = useState<AssistedQuotePassenger[]>(
    []
  );
  const [convertInitialStatus, setConvertInitialStatus] = useState<
    "SOLICITACAO_PENDENTE" | "SOLICITACAO_EM_ANDAMENTO"
  >("SOLICITACAO_PENDENTE");
  const [convertingBusy, setConvertingBusy] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setAuthError("");
    try {
      const [res, auditRes] = await Promise.all([
        fetch("/api/admin/assisted-quotes", { cache: "no-store" }),
        fetch("/api/admin/mile-rate-audit", { cache: "no-store" }).catch(
          () => null
        ),
      ]);
      if (res.status === 401 || res.status === 403) {
        setAuthError(
          "Acesso restrito a usuários administradores. Faça login em /conta com sua conta Admin."
        );
        return;
      }
      const data = await res.json();
      if (Array.isArray(data.quotes)) setQuotes(data.quotes);
      if (data.stats) setStats(data.stats);
      if (Array.isArray(data.adminUsers)) setAdminUsers(data.adminUsers);
      if (Array.isArray(data.customers)) setCustomers(data.customers);
      if (data.currentAdmin) {
        setCurrentAdmin(data.currentAdmin);
        setOriginatedByAdminEmail((prev) => prev || data.currentAdmin.email);
      }
      if (auditRes && auditRes.ok) {
        const auditData = await auditRes.json().catch(() => null);
        if (auditData?.audit) {
          setMileAudit(auditData.audit);
        }
      }
    } catch {
      setAuthError("Erro de conexão ao carregar o módulo de cotações.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const pOrigin = (params.get("origin") || "").trim().toUpperCase().slice(0, 3);
      const pDest = (params.get("destination") || "").trim().toUpperCase().slice(0, 3);
      const pDep = (params.get("departureDate") || "").trim();
      const pRet = (params.get("returnDate") || "").trim();
      const pName = (params.get("customerName") || "").trim();
      const pPhone = (params.get("customerPhone") || "").trim();
      const pEmail = (params.get("customerEmail") || "").trim();
      const pAdults = Number(params.get("adults") || 0);
      const pCabin = (params.get("cabinClass") || "").trim().toUpperCase();
      const pNotes = (params.get("notes") || "").trim();
      const pSource = (params.get("source") || "").trim();

      const hasPrefill = Boolean(pOrigin || pDest || pName || pPhone || pEmail || pNotes);
      if (hasPrefill) {
        setSelectedOutboundAirlineFilter("ALL");
    setSelectedReturnAirlineFilter("ALL");
    setActiveTab("NEW");
        if (pOrigin) setOrigin(pOrigin);
        if (pDest && (!pOrigin || !isSameCityAirports(pOrigin, pDest))) {
          setDestination(pDest);
        }
        if (pDep) setDepartureDate(pDep);
        if (pRet) {
          setReturnDate(pRet);
          setTripType("ROUND_TRIP");
        } else if (pDep && !pRet) {
          setTripType("ONE_WAY");
        }
        if (pName) setCustomerName(pName);
        if (pPhone) setCustomerPhone(pPhone);
        if (pEmail) setCustomerEmail(pEmail);
        if (Number.isFinite(pAdults) && pAdults >= 1 && pAdults <= 9) {
          setAdults(pAdults);
        }
        if (pCabin === "BUSINESS" || pCabin === "PREMIUM_ECONOMY" || pCabin === "ECONOMY") {
          setCabinClass(pCabin);
        }
        if (pNotes) setClientRequestNotes(pNotes);
        setPrefillBanner(
          `Dados pré-preenchidos automaticamente (${pSource || "Lead / Alerta"})${
            pOrigin && pDest ? ` — rota ${pOrigin} → ${pDest}` : ""
          }. Basta clicar em Buscar Voos para gerar a proposta!`
        );
      } else {
        // Restaura automaticamente a última pesquisa realizada (0 consumo de API ao fechar/reabrir a tela!)
        try {
          const rawSaved = window.localStorage.getItem(LAST_SEARCH_STORAGE_KEY);
          if (rawSaved) {
            const snap = JSON.parse(rawSaved);
            if (
              snap &&
              typeof snap === "object" &&
              ((Array.isArray(snap.outboundOffers) && snap.outboundOffers.length > 0) ||
                (snap.realCalendarPrices &&
                  Object.keys(snap.realCalendarPrices).length > 0))
            ) {
              if (snap.origin) setOrigin(snap.origin);
              if (snap.destination) setDestination(snap.destination);
              if (snap.tripType === "ONE_WAY" || snap.tripType === "ROUND_TRIP") {
                setTripType(snap.tripType);
              }
              if (snap.departureDate) setDepartureDate(snap.departureDate);
              if (snap.returnDate !== undefined) setReturnDate(snap.returnDate || "");
              if (
                snap.cabinClass === "ECONOMY" ||
                snap.cabinClass === "PREMIUM_ECONOMY" ||
                snap.cabinClass === "BUSINESS"
              ) {
                setCabinClass(snap.cabinClass);
              }
              if (snap.adults) setAdults(Math.max(1, Number(snap.adults) || 1));
              if (typeof snap.childrenAgesInput === "string") {
                setChildrenAgesInput(snap.childrenAgesInput);
              }
              if (typeof snap.milesOnlyMode === "boolean") {
                setMilesOnlyMode(snap.milesOnlyMode);
              }
              if (Array.isArray(snap.selectedMilesPrograms)) {
                setSelectedMilesPrograms(
                  normalizeSelectedMilesPrograms(snap.selectedMilesPrograms)
                );
              }
              if (Array.isArray(snap.outboundOffers)) {
                setOutboundOffers(ensureUniqueOfferIds(snap.outboundOffers));
              }
              if (Array.isArray(snap.returnOffers)) {
                setReturnOffers(ensureUniqueOfferIds(snap.returnOffers));
              }
              if (Array.isArray(snap.fixedAwardOpps)) {
                setFixedAwardOpps(snap.fixedAwardOpps);
              }
              if (snap.realCalendarPrices && typeof snap.realCalendarPrices === "object") {
                setRealCalendarPrices(snap.realCalendarPrices);
              }
              if (typeof snap.realCalendarRouteKey === "string") {
                setRealCalendarRouteKey(snap.realCalendarRouteKey);
              }
              setSelectedOutboundOfferId(snap.selectedOutboundOfferId || null);
              setSelectedReturnOfferId(snap.selectedReturnOfferId || null);
              if (snap.airline) setAirline(snap.airline);
              if (snap.flightCode) setFlightCode(snap.flightCode);
              if (snap.outboundDepartureTime) {
                setOutboundDepartureTime(snap.outboundDepartureTime);
              }
              if (snap.outboundArrivalTime) {
                setOutboundArrivalTime(snap.outboundArrivalTime);
              }
              if (snap.returnAirline) setReturnAirline(snap.returnAirline);
              if (snap.returnFlightCode) setReturnFlightCode(snap.returnFlightCode);
              if (snap.returnDepartureTime) {
                setReturnDepartureTime(snap.returnDepartureTime);
              }
              if (snap.returnArrivalTime) {
                setReturnArrivalTime(snap.returnArrivalTime);
              }
              if (snap.totalMilesRequired) {
                setTotalMilesRequired(String(snap.totalMilesRequired));
              }
              if (snap.milesCostTotal) setMilesCostTotal(String(snap.milesCostTotal));
              if (snap.singTotalPrice) setSingTotalPrice(String(snap.singTotalPrice));
              if (snap.airlineDirectReferencePrice) {
                setAirlineDirectReferencePrice(String(snap.airlineDirectReferencePrice));
              }
              setLastSearchSavedAt(snap.searchedAt || null);
              setIsRestoredSnapshot(true);
            }
          }
        } catch {
          // ignora JSON inválido no localStorage
        }
      }
    }
  }, []);

  const parsedChildrenAges = useMemo(() => {
    return childrenAgesInput
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => Number(s))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 17);
  }, [childrenAgesInput]);

  const passengersSummaryPreview = useMemo(
    () => buildPassengersSummaryFromCounts(adults, parsedChildrenAges),
    [adults, parsedChildrenAges]
  );

  const selectedCustomerObj = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const filteredCustomerOptions = useMemo(() => {
    const q = customerLookupQuery.trim().toLowerCase();
    if (!q) return customers;
    const qDigits = q.replace(/\D/g, "");
    return customers.filter((c) => {
      if (c.id === selectedCustomerId) return true;
      if (c.name.toLowerCase().includes(q)) return true;
      if (c.email && c.email.toLowerCase().includes(q)) return true;
      if (c.lastQuoteId && c.lastQuoteId.toLowerCase().includes(q)) return true;
      if (qDigits.length >= 3) {
        const phoneDigits = String(c.phone || "").replace(/\D/g, "");
        const cpfDigits = String(c.cpf || "").replace(/\D/g, "");
        if (phoneDigits.includes(qDigits) || cpfDigits.includes(qDigits)) {
          return true;
        }
      }
      return false;
    });
  }, [customers, customerLookupQuery, selectedCustomerId]);

  const selectedAdminObj = useMemo(
    () =>
      adminUsers.find(
        (a) => a.email.toLowerCase() === originatedByAdminEmail.toLowerCase()
      ) || null,
    [adminUsers, originatedByAdminEmail]
  );

  const formatBRL = (val: number) =>
    Number(val || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });

  const copyText = (key: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const resetForm = () => {
    setEditingQuoteId(null);
    if (currentAdmin?.email) setOriginatedByAdminEmail(currentAdmin.email);
    setContactChannel("WHATSAPP");
    setSelectedCustomerId("");
    setCustomerLookupQuery("");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerEmail("");
    setCustomerCpf("");
    setClientRequestNotes("");
    setInternalNotes("");
    setOrigin("GRU");
    setDestination("REC");
    setTripType("ROUND_TRIP");
    setDepartureDate(getDefaultDatePlusDays(30));
    setReturnDate(getDefaultDatePlusDays(35));
    setCabinClass("ECONOMY");
    setAdults(1);
    setChildrenAgesInput("");
    setOutboundOffers([]);
    setReturnOffers([]);
    setFixedAwardOpps([]);
    setRealCalendarPrices({});
    setRealCalendarRouteKey("");
    setLastSearchSavedAt(null);
    setIsRestoredSnapshot(false);
    setSelectedOutboundAirlineFilter("ALL");
    setSelectedReturnAirlineFilter("ALL");
    setMilesOnlyMode(false);
    setSelectedMilesPrograms([]);
    setSelectedOutboundOfferId(null);
    setSelectedReturnOfferId(null);
    setSearchFeedback("");
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(LAST_SEARCH_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    setAirline("");
    setFlightCode("");
    setOutboundDepartureTime("");
    setOutboundArrivalTime("");
    setReturnAirline("");
    setReturnFlightCode("");
    setReturnDepartureTime("");
    setReturnArrivalTime("");
    setTotalMilesRequired("");
    setMilesCostTotal("");
    setSingTotalPrice("");
    setCreditDeductionBrl("");
    setCreditDeductionReason("");
    setAirlineDirectReferencePrice("");
    setBaggageSummary(resolveDefaultBaggageSummaryForCabin("ECONOMY"));
    setUseCheckedBagOutbound(false);
    setUseCheckedBagReturn(false);
    setGoogleBaggageResult(null);
    setQuoteScopeMode("FLIGHT_ONLY");
    setHotelLocationHint("");
    setHotelCheckInDate(getDefaultDatePlusDays(30));
    setHotelCheckOutDate(getDefaultDatePlusDays(35));
    setHotelRoomsCount(1);
    setHotelSortBy("RELEVANCE");
    setHotelOnlyFreeCancel(false);
    setHotelSearchFeedback("");
    setLiveHotelOffers([]);
    setSelectedLiveHotelId(null);
    setHotelName("");
    setHotelStars(4);
    setHotelRating("");
    setHotelLocationLabel("");
    setHotelRoomType("Standard Duplo");
    setHotelBreakfastIncluded(true);
    setHotelFreeCancellation(true);
    setHotelMarketRefBrl("");
    setHotelNetCostBrl("");
    setHotelSingSaleBrl("");
    setHotelSourceProvider("");
    setHotelThumbnailUrl("");
    setHotelNotes("");
    setPassengers([]);
    setErrorMsg("");
  };

  const loadQuoteIntoForm = (q: AssistedQuoteItem) => {
    setEditingQuoteId(q.id);
    setOriginatedByAdminEmail(q.originatedByAdminEmail);
    setContactChannel(q.contactChannel || "WHATSAPP");
    setSelectedCustomerId(q.customerUserId || "");
    setCustomerName(q.customerName);
    setCustomerPhone(q.customerPhone);
    setCustomerEmail(q.customerEmail);
    setCustomerCpf(q.customerCpf);
    setClientRequestNotes(q.clientRequestNotes);
    setInternalNotes(q.internalNotes);
    setOrigin(q.origin);
    setDestination(q.destination);
    setTripType(q.tripType);
    setDepartureDate(q.departureDate);
    setReturnDate(q.returnDate || "");
    setCabinClass(q.cabinClass);
    setAdults(q.adults);
    setChildrenAgesInput((q.childrenAges || []).join(", "));
    setAirline(q.airline);
    setFlightCode(q.flightCode);
    setOutboundDepartureTime(q.outboundDepartureTime);
    setOutboundArrivalTime(q.outboundArrivalTime);
    setReturnAirline(q.returnAirline);
    setReturnFlightCode(q.returnFlightCode);
    setReturnDepartureTime(q.returnDepartureTime);
    setReturnArrivalTime(q.returnArrivalTime);
    setTotalMilesRequired(String(q.totalMilesRequired || ""));
    setMilesCostTotal(String(q.milesCostTotal || ""));

    const h = q.hotelInclusion?.included ? q.hotelInclusion : null;
    if (h) {
      setQuoteScopeMode(h.onlyHotel ? "HOTEL_ONLY" : "FLIGHT_AND_HOTEL");
      setHotelName(h.hotelName || "");
      setHotelStars(h.stars ?? 4);
      setHotelRating(h.rating ? String(h.rating) : "");
      setHotelLocationLabel(h.locationLabel || "");
      setHotelCheckInDate(h.checkInDate || q.departureDate);
      setHotelCheckOutDate(
        h.checkOutDate || q.returnDate || getDefaultDatePlusDays(33)
      );
      setHotelRoomsCount(Math.max(1, h.roomsCount || 1));
      setHotelRoomType(h.roomType || "Standard Duplo");
      setHotelBreakfastIncluded(Boolean(h.breakfastIncluded));
      setHotelFreeCancellation(Boolean(h.freeCancellation));
      setHotelMarketRefBrl(
        h.marketReferenceTotalBrl ? String(h.marketReferenceTotalBrl) : ""
      );
      setHotelNetCostBrl(h.netCostBrl ? String(h.netCostBrl) : "");
      setHotelSingSaleBrl(h.singHotelSaleBrl ? String(h.singHotelSaleBrl) : "");
      setHotelSourceProvider(h.sourceProvider || "");
      setHotelThumbnailUrl(h.thumbnailUrl || "");
      setHotelNotes(h.notes || "");

      const restoredFlightSing = h.onlyHotel
        ? 0
        : h.flightSingPriceBrl !== undefined
        ? h.flightSingPriceBrl
        : Math.max(
            0,
            Math.round(
              (Number(q.singTotalPrice || 0) - Number(h.singHotelSaleBrl || 0)) *
                100
            ) / 100
          );
      const restoredFlightRef = h.onlyHotel
        ? 0
        : h.flightReferencePriceBrl !== undefined
        ? h.flightReferencePriceBrl
        : Math.max(
            0,
            Math.round(
              (Number(q.airlineDirectReferencePrice || 0) -
                Number(h.marketReferenceTotalBrl || 0)) *
                100
            ) / 100
          );
      setSingTotalPrice(restoredFlightSing ? String(restoredFlightSing) : "");
      setAirlineDirectReferencePrice(
        restoredFlightRef ? String(restoredFlightRef) : ""
      );
    } else {
      setQuoteScopeMode("FLIGHT_ONLY");
      setHotelName("");
      setHotelStars(4);
      setHotelRating("");
      setHotelLocationLabel("");
      setHotelCheckInDate(q.departureDate);
      setHotelCheckOutDate(q.returnDate || getDefaultDatePlusDays(33));
      setHotelRoomsCount(1);
      setHotelRoomType("Standard Duplo");
      setHotelBreakfastIncluded(true);
      setHotelFreeCancellation(true);
      setHotelMarketRefBrl("");
      setHotelNetCostBrl("");
      setHotelSingSaleBrl("");
      setHotelSourceProvider("");
      setHotelThumbnailUrl("");
      setHotelNotes("");
      setSingTotalPrice(String(q.singTotalPrice || ""));
      setAirlineDirectReferencePrice(String(q.airlineDirectReferencePrice || ""));
    }
    setLiveHotelOffers(
      Array.isArray(q.selectedOptionsSnapshot?.liveHotelOffers)
        ? q.selectedOptionsSnapshot.liveHotelOffers
        : []
    );
    setSelectedLiveHotelId(
      q.selectedOptionsSnapshot?.selectedLiveHotelId || null
    );
    setCreditDeductionBrl(q.creditDeductionBrl ? String(q.creditDeductionBrl) : "");
    setCreditDeductionReason(q.creditDeductionReason || "");
    setBaggageSummary(
      normalizeBaggageDisclosureText(q.baggageSummary, q.cabinClass)
    );
    setUseCheckedBagOutbound(false);
    setUseCheckedBagReturn(false);
    setGoogleBaggageResult(null);
    setPassengers(Array.isArray(q.passengersDetails) ? q.passengersDetails : []);

    // Restaura a última pesquisa vinculada a esta cotação (Supabase selectedOptionsSnapshot ou cache local da mesma rota/data)
    let snap: any =
      q.selectedOptionsSnapshot &&
      typeof q.selectedOptionsSnapshot === "object" &&
      ((Array.isArray(q.selectedOptionsSnapshot.outboundOffers) &&
        q.selectedOptionsSnapshot.outboundOffers.length > 0) ||
        (q.selectedOptionsSnapshot.realCalendarPrices &&
          Object.keys(q.selectedOptionsSnapshot.realCalendarPrices).length > 0))
        ? q.selectedOptionsSnapshot
        : null;

    if (!snap && typeof window !== "undefined") {
      try {
        const rawLocal = window.localStorage.getItem(LAST_SEARCH_STORAGE_KEY);
        if (rawLocal) {
          const parsedLocal = JSON.parse(rawLocal);
          if (
            parsedLocal &&
            parsedLocal.origin === q.origin &&
            parsedLocal.destination === q.destination &&
            parsedLocal.departureDate === q.departureDate
          ) {
            snap = parsedLocal;
          }
        }
      } catch {
        // ignore
      }
    }

    if (snap) {
      setMilesOnlyMode(Boolean(snap.milesOnlyMode));
      setSelectedMilesPrograms(
        normalizeSelectedMilesPrograms(snap.selectedMilesPrograms)
      );
      setOutboundOffers(
        Array.isArray(snap.outboundOffers)
          ? ensureUniqueOfferIds(snap.outboundOffers)
          : []
      );
      setReturnOffers(
        Array.isArray(snap.returnOffers)
          ? ensureUniqueOfferIds(snap.returnOffers)
          : []
      );
      setFixedAwardOpps(
        Array.isArray(snap.fixedAwardOpps) ? snap.fixedAwardOpps : []
      );
      setRealCalendarPrices(
        snap.realCalendarPrices && typeof snap.realCalendarPrices === "object"
          ? snap.realCalendarPrices
          : {}
      );
      setRealCalendarRouteKey(snap.realCalendarRouteKey || "");
      setSelectedOutboundOfferId(snap.selectedOutboundOfferId || null);
      setSelectedReturnOfferId(snap.selectedReturnOfferId || null);
      setLastSearchSavedAt(snap.searchedAt || q.updatedAt || null);
      setIsRestoredSnapshot(true);
      setSearchFeedback("");
    } else {
      setMilesOnlyMode(false);
      setSelectedMilesPrograms([]);
      setOutboundOffers([]);
      setReturnOffers([]);
      setFixedAwardOpps([]);
      setRealCalendarPrices({});
      setRealCalendarRouteKey("");
      setSelectedOutboundOfferId(null);
      setSelectedReturnOfferId(null);
      setLastSearchSavedAt(null);
      setIsRestoredSnapshot(false);
    }

    setSelectedOutboundAirlineFilter("ALL");
    setSelectedReturnAirlineFilter("ALL");
    setActiveTab("NEW");
    setFeedbackMsg(`Editando cotação ${q.id}.`);
    setErrorMsg("");
  };

  const handleSelectExistingCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    if (!custId) return;
    const found = customers.find((c) => c.id === custId);
    if (!found) return;
    setCustomerName(found.name || "");
    setCustomerEmail(found.email || "");
    const cleanFoundPhone = String(found.phone || "").trim();
    const isFakePlaceholder = cleanFoundPhone
      .replace(/\D/g, "")
      .endsWith("999990000");
    setCustomerPhone(
      cleanFoundPhone && !isFakePlaceholder ? cleanFoundPhone : ""
    );
    setCustomerCpf(found.cpf || "");
  };

  const handleStartAnotherQuoteForClient = (q: AssistedQuoteItem) => {
    resetForm();
    // Localiza cliente correspondente no diretório unificado para carregar também a carteira de passageiros
    const cleanQPhone = String(q.customerPhone || "").replace(/\D/g, "");
    const cleanQCpf = String(q.customerCpf || "").replace(/\D/g, "");
    const cleanQEmail = String(q.customerEmail || "").trim().toLowerCase();
    const cleanQName = String(q.customerName || "").trim().toLowerCase();

    const matchedCustomer =
      customers.find(
        (c) =>
          (q.customerUserId &&
            (c.id === q.customerUserId || c.userId === q.customerUserId)) ||
          (cleanQCpf.length === 11 &&
            String(c.cpf || "").replace(/\D/g, "") === cleanQCpf) ||
          (cleanQEmail &&
            c.email &&
            c.email.trim().toLowerCase() === cleanQEmail) ||
          (cleanQPhone.length >= 10 &&
            String(c.phone || "").replace(/\D/g, "").endsWith(cleanQPhone.slice(-10))) ||
          (cleanQName && c.name.trim().toLowerCase() === cleanQName)
      ) || null;

    if (matchedCustomer) {
      setSelectedCustomerId(matchedCustomer.id);
    }
    if (q.originatedByAdminEmail) {
      setOriginatedByAdminEmail(q.originatedByAdminEmail);
    }
    setContactChannel(q.contactChannel || "WHATSAPP");
    setCustomerName(q.customerName || matchedCustomer?.name || "");
    setCustomerPhone(q.customerPhone || matchedCustomer?.phone || "");
    setCustomerEmail(q.customerEmail || matchedCustomer?.email || "");
    setCustomerCpf(q.customerCpf || matchedCustomer?.cpf || "");
    setAdults(q.adults || 1);
    setChildrenAgesInput((q.childrenAges || []).join(", "));
    if (Array.isArray(q.passengersDetails) && q.passengersDetails.length > 0) {
      setPassengers(q.passengersDetails);
    }
    setActiveTab("NEW");
    setFeedbackMsg(
      `Nova cotação iniciada para ${q.customerName} (cliente da cotação ${q.id})! Escolha o novo destino/datas abaixo.`
    );
  };

  const deriveBaggageSummaryFromSelection = (
    outOffer: FlightOfferResult | null,
    retOffer: FlightOfferResult | null,
    outChecked: boolean,
    retChecked: boolean
  ): string => {
    const outBags =
      outChecked && outOffer?.checkedBagOption
        ? outOffer.checkedBagOption.checkedBagsIncluded
        : outOffer?.baggagePolicy?.checkedBagsIncluded ??
          (cabinClass === "BUSINESS" ? 2 : cabinClass === "PREMIUM_ECONOMY" ? 1 : 0);
    const hasRet = tripType === "ROUND_TRIP" && Boolean(retOffer);
    const retBags = hasRet
      ? retChecked && retOffer?.checkedBagOption
        ? retOffer.checkedBagOption.checkedBagsIncluded
        : retOffer?.baggagePolicy?.checkedBagsIncluded ??
          (cabinClass === "BUSINESS" ? 2 : cabinClass === "PREMIUM_ECONOMY" ? 1 : 0)
      : outBags;

    if (outBags >= 2 && retBags >= 2) {
      return "1 item pessoal + 1 mala de mão (10kg) + 2 malas despachadas (23kg) por passageiro";
    }
    if (outBags >= 1 && retBags >= 1) {
      return "1 item pessoal + 1 mala de mão (10kg) + 1 mala despachada (23kg) por passageiro";
    }
    if (hasRet && (outBags >= 1 || retBags >= 1)) {
      return `Ida: ${
        outBags >= 1 ? "c/ 1 mala despachada (23kg)" : "mão 10kg (s/ despachada)"
      } • Volta: ${
        retBags >= 1 ? "c/ 1 mala despachada (23kg)" : "mão 10kg (s/ despachada)"
      }`;
    }
    return "1 item pessoal + 1 mala de mão (até 10kg) — sem mala despachada inclusa";
  };

  const applyLocalFareOptionToOffer = (
    offer: FlightOfferResult,
    opt: FlightFareOption
  ): FlightOfferResult => ({
    ...offer,
    activeFareOptionId: opt.id,
    baggageIncluded: opt.baggageLabel,
    baggagePolicy: offer.baggagePolicy
      ? {
          ...offer.baggagePolicy,
          checkedBagsIncluded: opt.checkedBagsIncluded,
        }
      : {
          personalItemIncluded: true,
          carryOnIncluded: true,
          checkedBagsIncluded: opt.checkedBagsIncluded,
          allowsExtraCheckedBaggage: true,
          extraCheckedBagPricePerWay: 145,
          allowsSpecialBaggage: true,
          specialBaggagePricePerWay: 250,
        },
    pricingBreakdown: {
      ...offer.pricingBreakdown,
      totalMilesRequired: opt.totalMilesRequired,
      cashCoPayTotalBrl: opt.cashCoPayTotalBrl,
      redemptionFeesTotalBrl: opt.redemptionFeesTotalBrl,
      boardingTaxesTotal: opt.boardingTaxesTotal,
      milesMonetaryCost: opt.milesMonetaryCost,
      totalMilesCostWithTaxes: opt.totalMilesCostWithTaxes,
      airlineDirectCashPriceTotal: opt.airlineDirectCashPriceTotal,
      singFinalSalePriceTotal: opt.singFinalSalePriceTotal,
      singPricePerPersonAvg: opt.singPricePerPersonAvg,
    },
  });

  const handleSelectOfferFareOption = (
    leg: "OUTBOUND" | "RETURN",
    offer: FlightOfferResult,
    opt: FlightFareOption
  ) => {
    const updatedOffer = applyLocalFareOptionToOffer(offer, opt);
    if (leg === "OUTBOUND") {
      const nextOuts = outboundOffers.map((item) =>
        item.id === offer.id ? updatedOffer : item
      );
      setOutboundOffers(nextOuts);
      setSelectedSelfTransferOut(null);
      setSelectedOutboundOfferId(updatedOffer.id);
      if (selectedSelfTransferRet) {
        const outMiles = updatedOffer.pricingBreakdown.totalMilesRequired || 0;
        const outCost =
          updatedOffer.pricingBreakdown.totalMilesCostWithTaxes || 0;
        const outSing =
          updatedOffer.pricingBreakdown.singFinalSalePriceTotal || 0;
        const outDirect =
          updatedOffer.pricingBreakdown.airlineDirectCashPriceTotal || outSing;
        setAirline(updatedOffer.operatingAirlineName);
        setFlightCode(updatedOffer.flightNumber);
        setOutboundDepartureTime(updatedOffer.departureTime);
        setOutboundArrivalTime(updatedOffer.arrivalTime);
        setTotalMilesRequired(
          String(
            Math.round(outMiles + selectedSelfTransferRet.totalMilesRequired)
          )
        );
        setMilesCostTotal(
          String(
            Math.round(
              (outCost +
                selectedSelfTransferRet.totalMilesCostWithTaxesBrl) *
                100
            ) / 100
          )
        );
        setSingTotalPrice(
          String(
            Math.round(
              (outSing + selectedSelfTransferRet.totalSingPriceBrl) * 100
            ) / 100
          )
        );
        setAirlineDirectReferencePrice(
          String(
            Math.round(
              (outDirect +
                selectedSelfTransferRet.totalAirlineDirectCashBrl) *
                100
            ) / 100
          )
        );
      } else {
        const ret =
          tripType === "ROUND_TRIP"
            ? returnOffers.find((r) => r.id === selectedReturnOfferId) ||
              returnOffers[0] ||
              null
            : null;
        applySelectedOffersToPricing(updatedOffer, ret);
      }
    } else {
      const nextRets = returnOffers.map((item) =>
        item.id === offer.id ? updatedOffer : item
      );
      setReturnOffers(nextRets);
      setSelectedSelfTransferRet(null);
      setSelectedReturnOfferId(updatedOffer.id);
      if (selectedSelfTransferOut) {
        const retMiles = updatedOffer.pricingBreakdown.totalMilesRequired || 0;
        const retCost =
          updatedOffer.pricingBreakdown.totalMilesCostWithTaxes || 0;
        const retSing =
          updatedOffer.pricingBreakdown.singFinalSalePriceTotal || 0;
        const retDirect =
          updatedOffer.pricingBreakdown.airlineDirectCashPriceTotal || retSing;
        setReturnAirline(updatedOffer.operatingAirlineName);
        setReturnFlightCode(updatedOffer.flightNumber);
        setReturnDepartureTime(updatedOffer.departureTime);
        setReturnArrivalTime(updatedOffer.arrivalTime);
        setTotalMilesRequired(
          String(
            Math.round(selectedSelfTransferOut.totalMilesRequired + retMiles)
          )
        );
        setMilesCostTotal(
          String(
            Math.round(
              (selectedSelfTransferOut.totalMilesCostWithTaxesBrl + retCost) *
                100
            ) / 100
          )
        );
        setSingTotalPrice(
          String(
            Math.round(
              (selectedSelfTransferOut.totalSingPriceBrl + retSing) * 100
            ) / 100
          )
        );
        setAirlineDirectReferencePrice(
          String(
            Math.round(
              (selectedSelfTransferOut.totalAirlineDirectCashBrl + retDirect) *
                100
            ) / 100
          )
        );
      } else {
        const out =
          outboundOffers.find((o) => o.id === selectedOutboundOfferId) ||
          outboundOffers[0] ||
          null;
        applySelectedOffersToPricing(out, updatedOffer);
      }
    }
  };

  const renderInteractiveFareOptionsPills = (
    leg: "OUTBOUND" | "RETURN",
    offer: FlightOfferResult
  ) => {
    const adv = offer.milesAndMoneyAdvantage;
    const options = Array.isArray(offer.fareOptions) ? offer.fareOptions : [];
    const hasMultipleOptions = options.length > 1;
    const showBestCostBanner = Boolean(adv?.isBestOverallCost);

    if (!hasMultipleOptions && !showBestCostBanner) {
      if (offer.checkedBagOption) {
        return (
          <div className="text-[10px] font-bold text-teal-800 mt-0.5">
            🧳 Com 1 mala 23kg (
            {offer.checkedBagOption.fareType.replace(/^LATAM_/, "")}):{" "}
            <span className="font-mono">
              {offer.checkedBagOption.totalMilesRequired > 0
                ? `${offer.checkedBagOption.totalMilesRequired.toLocaleString(
                    "pt-BR"
                  )} mi • `
                : ""}
              {formatBRL(offer.checkedBagOption.singFinalSalePriceTotal)} (+
              {formatBRL(offer.checkedBagOption.extraSingPriceTotal)})
            </span>
          </div>
        );
      }
      return null;
    }

    return (
      <div className="mt-1.5 space-y-1.5">
        {showBestCostBanner && adv && (
          <div className="rounded-lg bg-emerald-50 border border-emerald-300 px-2 py-1 text-[10px] font-bold text-emerald-950 flex flex-wrap items-center gap-1">
            <span>
              ⚡ Melhor Custo da Passagem (Milhas + Dinheiro):{" "}
              <strong className="font-mono">
                {adv.milesRequired.toLocaleString("pt-BR")} mi +{" "}
                {formatBRL(adv.cashCoPayTotalBrl)}
              </strong>{" "}
              na cia (Custo total {formatBRL(adv.combinedTotalCostBrl)})
            </span>
            {adv.savingsVsPureMilesBrl > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-emerald-700 text-white text-[9px] font-extrabold">
                Economiza {formatBRL(adv.savingsVsPureMilesBrl)} vs. só milhas
              </span>
            )}
            {adv.savingsVsPureCashBrl > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-teal-700 text-white text-[9px] font-extrabold">
                -{formatBRL(adv.savingsVsPureCashBrl)} vs. só dinheiro
              </span>
            )}
          </div>
        )}

        {hasMultipleOptions && (
          <div className="flex flex-wrap items-center gap-1.5">
            {options.map((opt) => {
              const isActiveOpt =
                offer.activeFareOptionId === opt.id ||
                (!offer.activeFareOptionId &&
                  opt.totalMilesRequired ===
                    offer.pricingBreakdown.totalMilesRequired &&
                  opt.cashCoPayTotalBrl ===
                    (offer.pricingBreakdown.cashCoPayTotalBrl || 0));
              const isSweetSpotOpt =
                Boolean(adv?.isBestOverallCost) && adv?.fareOptionId === opt.id;

              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectOfferFareOption(leg, offer, opt);
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold transition ${
                    isActiveOpt
                      ? "bg-[#172C3B] border-[#172C3B] text-white shadow-2xs"
                      : isSweetSpotOpt
                      ? "bg-emerald-50 hover:bg-emerald-100 border-emerald-400 text-emerald-950"
                      : opt.checkedBagsIncluded >= 1
                      ? "bg-teal-50/80 hover:bg-teal-100 border-teal-300 text-teal-950"
                      : "bg-gray-50 hover:bg-gray-100 border-gray-300 text-gray-800"
                  }`}
                >
                  <span>
                    {isActiveOpt ? "✓ " : ""}
                    {isSweetSpotOpt
                      ? "⚡ "
                      : opt.checkedBagsIncluded >= 1
                      ? "🧳 "
                      : "🎒 "}
                    {opt.displayLabel}
                    {opt.checkedBagsIncluded >= 1
                      ? ` (${opt.checkedBagsIncluded}x23kg)`
                      : ""}
                    :
                  </span>
                  <span className="font-mono font-extrabold">
                    {opt.totalMilesRequired > 0
                      ? `${opt.totalMilesRequired.toLocaleString("pt-BR")} mi`
                      : ""}
                    {opt.cashCoPayTotalBrl > 0
                      ? `${opt.totalMilesRequired > 0 ? " + " : ""}${formatBRL(
                          opt.cashCoPayTotalBrl
                        )}`
                      : ""}
                    {!milesOnlyMode
                      ? ` (${formatBRL(opt.singFinalSalePriceTotal)})`
                      : ""}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const applySelectedOffersToPricing = (
    outOffer: FlightOfferResult | null,
    retOffer: FlightOfferResult | null,
    baggageToggle?: { outChecked?: boolean; retChecked?: boolean }
  ) => {
    if (!outOffer && !retOffer) return;
    const outChecked = Boolean(
      baggageToggle?.outChecked && outOffer?.checkedBagOption
    );
    const retChecked = Boolean(
      baggageToggle?.retChecked && retOffer?.checkedBagOption
    );
    setUseCheckedBagOutbound(outChecked);
    setUseCheckedBagReturn(retChecked);
    setGoogleBaggageResult(null);

    const isOneWay = tripType === "ONE_WAY";
    const isCombined =
      Boolean(outOffer && outOffer.priceScope === "ROUND_TRIP_COMBINED") ||
      isOneWay;

    if (outOffer) {
      setAirline(outOffer.operatingAirlineName);
      setFlightCode(outOffer.flightNumber);
      setOutboundDepartureTime(outOffer.departureTime);
      setOutboundArrivalTime(outOffer.arrivalTime);
    }

    const outMiles = outOffer
      ? outChecked && outOffer.checkedBagOption
        ? outOffer.checkedBagOption.totalMilesRequired
        : outOffer.pricingBreakdown.totalMilesRequired || 0
      : 0;
    const outCost = outOffer
      ? outChecked && outOffer.checkedBagOption
        ? outOffer.checkedBagOption.totalMilesCostWithTaxes
        : outOffer.pricingBreakdown.totalMilesCostWithTaxes || 0
      : 0;
    const outSing = outOffer
      ? outChecked && outOffer.checkedBagOption
        ? outOffer.checkedBagOption.singFinalSalePriceTotal
        : outOffer.pricingBreakdown.singFinalSalePriceTotal || 0
      : 0;
    const outDirect = outOffer
      ? outChecked && outOffer.checkedBagOption
        ? outOffer.checkedBagOption.airlineDirectCashPriceTotal
        : outOffer.pricingBreakdown.airlineDirectCashPriceTotal || outSing
      : 0;

    if (!isCombined && retOffer) {
      setReturnAirline(retOffer.operatingAirlineName);
      setReturnFlightCode(retOffer.flightNumber);
      setReturnDepartureTime(retOffer.departureTime);
      setReturnArrivalTime(retOffer.arrivalTime);

      const retMiles =
        retChecked && retOffer.checkedBagOption
          ? retOffer.checkedBagOption.totalMilesRequired
          : retOffer.pricingBreakdown.totalMilesRequired || 0;
      const retCost =
        retChecked && retOffer.checkedBagOption
          ? retOffer.checkedBagOption.totalMilesCostWithTaxes
          : retOffer.pricingBreakdown.totalMilesCostWithTaxes || 0;
      const retSing =
        retChecked && retOffer.checkedBagOption
          ? retOffer.checkedBagOption.singFinalSalePriceTotal
          : retOffer.pricingBreakdown.singFinalSalePriceTotal || 0;
      const retDirect =
        retChecked && retOffer.checkedBagOption
          ? retOffer.checkedBagOption.airlineDirectCashPriceTotal
          : retOffer.pricingBreakdown.airlineDirectCashPriceTotal || retSing || 0;

      setTotalMilesRequired(String(outMiles + retMiles));
      setMilesCostTotal(String(Math.round((outCost + retCost) * 100) / 100));
      setSingTotalPrice(String(Math.round((outSing + retSing) * 100) / 100));
      setAirlineDirectReferencePrice(
        String(Math.round((outDirect + retDirect) * 100) / 100)
      );
    } else if (outOffer) {
      if (!isOneWay && outOffer.returnFlightNumber) {
        setReturnAirline(outOffer.operatingAirlineName);
        setReturnFlightCode(outOffer.returnFlightNumber);
      } else {
        setReturnAirline("");
        setReturnFlightCode("");
        setReturnDepartureTime("");
        setReturnArrivalTime("");
      }
      setTotalMilesRequired(String(outMiles));
      setMilesCostTotal(String(Math.round(outCost * 100) / 100));
      setSingTotalPrice(String(Math.round(outSing * 100) / 100));
      setAirlineDirectReferencePrice(String(Math.round(outDirect * 100) / 100));
    }

    const derivedBag = deriveBaggageSummaryFromSelection(
      outOffer,
      !isCombined ? retOffer : null,
      outChecked,
      retChecked
    );
    setBaggageSummary(derivedBag);

    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(LAST_SEARCH_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (outOffer) {
            parsed.selectedOutboundOfferId = outOffer.id;
            parsed.airline = outOffer.operatingAirlineName;
            parsed.flightCode = outOffer.flightNumber;
            parsed.outboundDepartureTime = outOffer.departureTime;
            parsed.outboundArrivalTime = outOffer.arrivalTime;
          }
          parsed.selectedReturnOfferId = retOffer ? retOffer.id : null;
          if (!isCombined && retOffer) {
            parsed.returnAirline = retOffer.operatingAirlineName;
            parsed.returnFlightCode = retOffer.flightNumber;
            parsed.returnDepartureTime = retOffer.departureTime;
            parsed.returnArrivalTime = retOffer.arrivalTime;
            parsed.totalMilesRequired =
              outMiles + (retOffer.pricingBreakdown.totalMilesRequired || 0);
            parsed.milesCostTotal =
              Math.round(
                (outCost + (retOffer.pricingBreakdown.totalMilesCostWithTaxes || 0)) *
                  100
              ) / 100;
            parsed.singTotalPrice =
              Math.round(
                (outSing + (retOffer.pricingBreakdown.singFinalSalePriceTotal || 0)) *
                  100
              ) / 100;
            parsed.airlineDirectReferencePrice =
              Math.round(
                (outDirect +
                  (retOffer.pricingBreakdown.airlineDirectCashPriceTotal ||
                    retOffer.pricingBreakdown.singFinalSalePriceTotal ||
                    0)) *
                  100
              ) / 100;
          } else {
            parsed.totalMilesRequired = outMiles;
            parsed.milesCostTotal = Math.round(outCost * 100) / 100;
            parsed.singTotalPrice = Math.round(outSing * 100) / 100;
            parsed.airlineDirectReferencePrice = Math.round(outDirect * 100) / 100;
          }
          window.localStorage.setItem(
            LAST_SEARCH_STORAGE_KEY,
            JSON.stringify(parsed)
          );
        }
      } catch {
        // ignore
      }
    }
  };

  const handleRunFlightSearch = async (
    allowLiveCreditSpend: boolean,
    overrideDepartureDate?: string,
    overrideReturnDate?: string,
    options?: { expandAllPrograms?: boolean }
  ) => {
    const cleanOrigin = origin.trim().toUpperCase();
    const cleanDestination = destination.trim().toUpperCase();
    const targetDepartureDate = overrideDepartureDate || departureDate;
    const targetReturnDate =
      overrideReturnDate !== undefined ? overrideReturnDate : returnDate;
    if (!cleanOrigin || !cleanDestination) {
      setErrorMsg("Informe os códigos IATA de origem e destino para pesquisar.");
      return;
    }
    if (isSameCityAirports(cleanOrigin, cleanDestination)) {
      setErrorMsg(
        "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes."
      );
      return;
    }
    setSearchingFlights(true);
    setSearchFeedback("");
    setErrorMsg("");
    setSelfTransferResult(null);
    setSelectedSelfTransferOut(null);
    setSelectedSelfTransferRet(null);
    try {
      const res = await fetch("/api/flights/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: origin.trim().toUpperCase(),
          destination: destination.trim().toUpperCase(),
          departureDate: targetDepartureDate,
          returnDate: tripType === "ROUND_TRIP" ? targetReturnDate : undefined,
          tripType,
          adults,
          childrenAges: parsedChildrenAges,
          cabinClass,
          providerMode: "HYBRID",
          strategy: "SMART_ECONOMY",
          allowLiveCreditSpend,
          expandAllPrograms: Boolean(options?.expandAllPrograms),
          milesOnlyMode,
          selectedMilesPrograms: milesOnlyMode
            ? selectedMilesPrograms
            : undefined,
          saveToHistory: true,
          searchContext: "ASSISTED_QUOTE",
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "Não foi possível consultar voos agora.");
        return;
      }
      const outs: FlightOfferResult[] = Array.isArray(data.offers)
        ? ensureUniqueOfferIds(data.offers)
        : [];
      const rets: FlightOfferResult[] = Array.isArray(data.returnOffers)
        ? ensureUniqueOfferIds(data.returnOffers)
        : [];
      setOutboundOffers(outs);
      setReturnOffers(rets);
      setSelectedOutboundAirlineFilter("ALL");
    setSelectedReturnAirlineFilter("ALL");
      setFixedAwardOpps(
        Array.isArray(data.fixedAwardOpportunities) ? data.fixedAwardOpportunities : []
      );
      setCostOptimizationPlan(
        options?.expandAllPrograms
          ? null
          : data.gatewaySummary?.costOptimization || null
      );

      // Atualiza calendário 100% REAL (sem projeções fictícias)
      const currentPaidSeats = Math.max(
        1,
        adults + parsedChildrenAges.filter((a) => a >= 2).length
      );
      const nextRouteKey = `${cleanOrigin}|${cleanDestination}|${cabinClass}|${currentPaidSeats}`;
      const nextCalendarPrices: Record<string, RealCalendarDayPrice> =
        realCalendarRouteKey === nextRouteKey ? { ...realCalendarPrices } : {};

      // 1) Datas reais observadas no histórico (Supabase real ou EconoMilha History Live — gravadas p/ 1 pax, escaladas p/ grupo)
      const histSource = String(data.priceHistory?.source || "");
      const isRealHistory =
        histSource === "ECONOMILHA_API_LIVE" ||
        histSource === "SUPABASE_REAL_INVENTORY";
      if (isRealHistory && Array.isArray(data.priceHistory?.cheapestByDate)) {
        for (const entry of data.priceHistory.cheapestByDate) {
          const dIso = String(entry?.departureDate || "").slice(0, 10);
          const price = Number(entry?.estimatedBrl || 0);
          if (!dIso || price <= 0) continue;
          if (nextCalendarPrices[dIso]?.source === "LIVE") continue;
          nextCalendarPrices[dIso] = {
            date: dIso,
            priceBrl: Math.round(price * currentPaidSeats),
            miles: Number(entry?.lowestMiles || 0) * currentPaidSeats,
            providerLabel: String(entry?.airlineName || entry?.airlineCode || "Real"),
            source:
              histSource === "ECONOMILHA_API_LIVE"
                ? "ECONOMILHA_HISTORY"
                : "HISTORY_DB",
          };
        }
      }

      // 2) Preço EXATO retornado agora ao vivo para a data pesquisada (sempre prevalece!)
      if (outs.length > 0 && targetDepartureDate) {
        const cheapestOut = [...outs].sort(
          (a, b) =>
            (a.pricingBreakdown?.singFinalSalePriceTotal || 0) -
            (b.pricingBreakdown?.singFinalSalePriceTotal || 0)
        )[0];
        const exactBrl = Number(
          cheapestOut?.pricingBreakdown?.singFinalSalePriceTotal || 0
        );
        if (exactBrl > 0) {
          nextCalendarPrices[targetDepartureDate] = {
            date: targetDepartureDate,
            priceBrl: Math.round(exactBrl),
            miles: Number(cheapestOut?.pricingBreakdown?.totalMilesRequired || 0),
            providerLabel:
              cheapestOut?.operatingAirlineName ||
              cheapestOut?.operatingAirlineCode ||
              "Ao Vivo",
            source: "LIVE",
          };
        }
      }

      setRealCalendarPrices(nextCalendarPrices);
      setRealCalendarRouteKey(nextRouteKey);
      const nowIso = new Date().toISOString();
      setLastSearchSavedAt(nowIso);
      setIsRestoredSnapshot(false);

      const firstOut = outs.length > 0 ? outs[0] : null;
      const firstRet =
        outs.length > 0 && tripType === "ROUND_TRIP" && rets.length > 0
          ? rets[0]
          : null;
      const snapshotToSave = {
        searchedAt: nowIso,
        origin: cleanOrigin,
        destination: cleanDestination,
        tripType,
        departureDate: targetDepartureDate,
        returnDate: tripType === "ROUND_TRIP" ? targetReturnDate : "",
        cabinClass,
        adults,
        childrenAgesInput,
        milesOnlyMode,
        selectedMilesPrograms,
        outboundOffers: outs.slice(0, 60),
        returnOffers: rets.slice(0, 60),
        fixedAwardOpps: Array.isArray(data.fixedAwardOpportunities)
          ? data.fixedAwardOpportunities
          : [],
        realCalendarPrices: nextCalendarPrices,
        realCalendarRouteKey: nextRouteKey,
        selectedOutboundOfferId: firstOut ? firstOut.id : null,
        selectedReturnOfferId: firstRet ? firstRet.id : null,
        airline: firstOut ? firstOut.operatingAirlineName : airline,
        flightCode: firstOut ? firstOut.flightNumber : flightCode,
        outboundDepartureTime: firstOut ? firstOut.departureTime : outboundDepartureTime,
        outboundArrivalTime: firstOut ? firstOut.arrivalTime : outboundArrivalTime,
        returnAirline: firstRet ? firstRet.operatingAirlineName : returnAirline,
        returnFlightCode: firstRet ? firstRet.flightNumber : returnFlightCode,
        returnDepartureTime: firstRet ? firstRet.departureTime : returnDepartureTime,
        returnArrivalTime: firstRet ? firstRet.arrivalTime : returnArrivalTime,
        totalMilesRequired: firstOut
          ? (firstOut.pricingBreakdown.totalMilesRequired || 0) +
            (firstRet ? firstRet.pricingBreakdown.totalMilesRequired || 0 : 0)
          : Number(totalMilesRequired || 0),
        milesCostTotal: firstOut
          ? Math.round(
              ((firstOut.pricingBreakdown.totalMilesCostWithTaxes || 0) +
                (firstRet ? firstRet.pricingBreakdown.totalMilesCostWithTaxes || 0 : 0)) *
                100
            ) / 100
          : Number(milesCostTotal || 0),
        singTotalPrice: firstOut
          ? Math.round(
              ((firstOut.pricingBreakdown.singFinalSalePriceTotal || 0) +
                (firstRet ? firstRet.pricingBreakdown.singFinalSalePriceTotal || 0 : 0)) *
                100
            ) / 100
          : Number(singTotalPrice || 0),
        airlineDirectReferencePrice: firstOut
          ? Math.round(
              ((firstOut.pricingBreakdown.airlineDirectCashPriceTotal || 0) +
                (firstRet
                  ? firstRet.pricingBreakdown.airlineDirectCashPriceTotal || 0
                  : 0)) *
                100
            ) / 100
          : Number(airlineDirectReferencePrice || 0),
      };

      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            LAST_SEARCH_STORAGE_KEY,
            JSON.stringify(snapshotToSave)
          );
        } catch {
          // ignore quota exceeded
        }
      }

      if (editingQuoteId) {
        void fetch("/api/admin/assisted-quotes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "UPDATE_QUOTE",
            quoteId: editingQuoteId,
            selectedOptionsSnapshot: snapshotToSave,
          }),
        }).catch(() => {});
      }

      if (outs.length > 0) {
        const firstOut = outs[0];
        const firstRet = tripType === "ROUND_TRIP" && rets.length > 0 ? rets[0] : null;
        setSelectedOutboundOfferId(firstOut.id);
        setSelectedReturnOfferId(firstRet ? firstRet.id : null);
        applySelectedOffersToPricing(firstOut, firstRet);
        setSearchFeedback(
          `Cotação concluída (${data.gatewaySummary?.activeLabel || "Motor Híbrido"}): ${
            outs.length
          } opção(ões) de ida${
            rets.length > 0 ? ` e ${rets.length} de volta` : ""
          }. Melhor opção pré-selecionada abaixo — clique em qualquer voo para trocar.`
        );
      } else {
        setSearchFeedback(
          "Nenhum voo automático encontrado para esta combinação. Você pode ajustar as datas ou preencher os valores manualmente abaixo."
        );
      }
    } catch {
      setErrorMsg("Erro de rede ao consultar o motor de passagens.");
    } finally {
      setSearchingFlights(false);
    }
  };

  const handleRunFlexibleMonthSearch = async (allowLiveCreditSpend: boolean) => {
    const cleanOrigin = origin.trim().toUpperCase();
    const cleanDestination = destination.trim().toUpperCase();
    if (!cleanOrigin || !cleanDestination) {
      setErrorMsg("Informe os códigos IATA de origem e destino para pesquisar.");
      return;
    }
    if (isSameCityAirports(cleanOrigin, cleanDestination)) {
      setErrorMsg(
        "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes."
      );
      return;
    }
    if (!flexOutboundMonth) {
      setErrorMsg("Selecione o mês de ida para avaliar o melhor preço.");
      return;
    }
    if (tripType === "ROUND_TRIP" && !flexReturnMonth) {
      setErrorMsg("Selecione o mês de volta para avaliar o melhor preço.");
      return;
    }

    setSearchingFlights(true);
    setSearchFeedback("");
    setErrorMsg("");
    setSelfTransferResult(null);
    setSelectedSelfTransferOut(null);
    setSelectedSelfTransferRet(null);

    try {
      const res = await fetch("/api/flights/flexible-month", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: cleanOrigin,
          destination: cleanDestination,
          outboundMonth: flexOutboundMonth,
          returnMonth: tripType === "ROUND_TRIP" ? flexReturnMonth : undefined,
          tripType,
          stayDays: Math.max(1, Number(flexStayDays) || 7),
          flexToleranceDays: Math.max(0, Number(flexToleranceDays) || 0),
          adults,
          childrenAges: parsedChildrenAges,
          cabinClass,
          allowLiveCreditSpend,
          milesOnlyMode,
          selectedMilesPrograms: milesOnlyMode
            ? selectedMilesPrograms
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(
          data.error || "Não foi possível avaliar as datas flexíveis deste mês."
        );
        return;
      }

      const bestPair: RankedFlexibleDatePair | undefined = data.bestPair;
      const rankedList: RankedFlexibleDatePair[] = Array.isArray(data.rankedPairs)
        ? data.rankedPairs
        : [];
      setFlexibleRankedPairs(rankedList);
      setFlexibleMonthAverageBrl(Number(data.monthAverageBrl || 0));
      setFlexibleMonthHighestBrl(Number(data.monthHighestBrl || 0));

      const winningDep = bestPair?.outboundDate || `${flexOutboundMonth}-10`;
      const winningRet =
        tripType === "ROUND_TRIP"
          ? bestPair?.returnDate || returnDate
          : "";
      setDepartureDate(winningDep);
      if (tripType === "ROUND_TRIP" && winningRet) {
        setReturnDate(winningRet);
      }

      const outs: FlightOfferResult[] = Array.isArray(data.offers)
        ? ensureUniqueOfferIds(data.offers)
        : [];
      const rets: FlightOfferResult[] = Array.isArray(data.returnOffers)
        ? ensureUniqueOfferIds(data.returnOffers)
        : [];
      setOutboundOffers(outs);
      setReturnOffers(rets);
      setSelectedOutboundAirlineFilter("ALL");
    setSelectedReturnAirlineFilter("ALL");
      setFixedAwardOpps(
        Array.isArray(data.fixedAwardOpportunities)
          ? data.fixedAwardOpportunities
          : []
      );
      setCostOptimizationPlan(data.gatewaySummary?.costOptimization || null);

      const currentPaidSeats = Math.max(
        1,
        adults + parsedChildrenAges.filter((a) => a >= 2).length
      );
      const nextRouteKey = `${cleanOrigin}|${cleanDestination}|${cabinClass}|${currentPaidSeats}`;
      const nextCalendarPrices: Record<string, RealCalendarDayPrice> = {};

      // Preenche o calendário do mês com todos os dias reais varridos na etapa de valor
      for (const pair of rankedList) {
        if (!pair.outboundDate || pair.cashReferencePriceBrl <= 0) continue;
        // Se houver múltiplas variações de dias (±1) na mesma data de ida, preserva a mais barata
        const perLegEstimate =
          tripType === "ROUND_TRIP"
            ? Math.round(pair.cashReferencePriceBrl / 2)
            : Math.round(pair.cashReferencePriceBrl);
        const existing = nextCalendarPrices[pair.outboundDate];
        if (!existing || perLegEstimate < existing.priceBrl) {
          const retShort = pair.returnDate
            ? `${pair.returnDate.slice(8, 10)}/${pair.returnDate.slice(5, 7)}`
            : "";
          nextCalendarPrices[pair.outboundDate] = {
            date: pair.outboundDate,
            priceBrl: perLegEstimate,
            miles: 0,
            providerLabel:
              tripType === "ROUND_TRIP" && retShort
                ? `Volta ${retShort}`
                : "Tarifa Mês",
            source: "GOOGLE_CALENDAR",
          };
        }
      }

      // Sobrescreve a data campeã com o menor valor Sing ao vivo (milhas/dinheiro)
      if (outs.length > 0 && winningDep) {
        const cheapestOut = [...outs].sort(
          (a, b) =>
            (a.pricingBreakdown?.singFinalSalePriceTotal || 0) -
            (b.pricingBreakdown?.singFinalSalePriceTotal || 0)
        )[0];
        const exactBrl = Number(
          cheapestOut?.pricingBreakdown?.singFinalSalePriceTotal || 0
        );
        if (exactBrl > 0) {
          nextCalendarPrices[winningDep] = {
            date: winningDep,
            priceBrl: Math.round(exactBrl),
            miles: Number(cheapestOut?.pricingBreakdown?.totalMilesRequired || 0),
            providerLabel:
              cheapestOut?.operatingAirlineName ||
              cheapestOut?.operatingAirlineCode ||
              "Ao Vivo",
            source: "LIVE",
          };
        }
      }

      setRealCalendarPrices(nextCalendarPrices);
      setRealCalendarRouteKey(nextRouteKey);
      const nowIso = new Date().toISOString();
      setLastSearchSavedAt(nowIso);
      setIsRestoredSnapshot(false);

      if (outs.length > 0) {
        const firstOut = outs[0];
        const firstRet =
          tripType === "ROUND_TRIP" && rets.length > 0 ? rets[0] : null;
        setSelectedOutboundOfferId(firstOut.id);
        setSelectedReturnOfferId(firstRet ? firstRet.id : null);
        applySelectedOffersToPricing(firstOut, firstRet);

        const winDepBr = `${winningDep.slice(8, 10)}/${winningDep.slice(5, 7)}/${winningDep.slice(0, 4)}`;
        const winRetBr = winningRet
          ? `${winningRet.slice(8, 10)}/${winningRet.slice(5, 7)}/${winningRet.slice(0, 4)}`
          : "";
        setSearchFeedback(
          `Melhor período identificado no mês: Ida ${winDepBr}${
            winRetBr ? ` → Volta ${winRetBr} (${bestPair?.stayDays || flexStayDays} dias no destino)` : ""
          }! Cotação de milhas e cias aéreas já carregada abaixo para essa data campeã.`
        );
      } else {
        setSearchFeedback(
          "Varredura do mês concluída, porém nenhum voo detalhado retornou para a data selecionada."
        );
      }
    } catch {
      setErrorMsg("Erro de rede ao executar busca flexível no mês.");
    } finally {
      setSearchingFlights(false);
    }
  };

  const applySelfTransferToEtapa3 = (
    nextSelfOut: SelfTransferCombination | null,
    nextSelfRet: SelfTransferCombination | null
  ) => {
    setSelectedSelfTransferOut(nextSelfOut);
    setSelectedSelfTransferRet(nextSelfRet);

    const activeRegularOut =
      outboundOffers.find((o) => o.id === selectedOutboundOfferId) ||
      outboundOffers[0] ||
      null;
    const activeRegularRet =
      tripType === "ROUND_TRIP"
        ? returnOffers.find((r) => r.id === selectedReturnOfferId) ||
          returnOffers[0] ||
          null
        : null;

    let outMiles = 0;
    let outCost = 0;
    let outSing = 0;
    let outDirect = 0;

    if (nextSelfOut) {
      setSelectedOutboundOfferId(null);
      setAirline(nextSelfOut.combinedAirlineLabel);
      setFlightCode(nextSelfOut.combinedFlightCodeLabel);
      setOutboundDepartureTime(nextSelfOut.departureTimeLabel);
      setOutboundArrivalTime(nextSelfOut.finalArrivalTimeLabel);
      outMiles = nextSelfOut.totalMilesRequired;
      outCost = nextSelfOut.totalMilesCostWithTaxesBrl;
      outSing = nextSelfOut.totalSingPriceBrl;
      outDirect = nextSelfOut.totalAirlineDirectCashBrl;
    } else if (activeRegularOut) {
      setAirline(activeRegularOut.operatingAirlineName);
      setFlightCode(activeRegularOut.flightNumber);
      setOutboundDepartureTime(activeRegularOut.departureTime);
      setOutboundArrivalTime(activeRegularOut.arrivalTime);
      outMiles = activeRegularOut.pricingBreakdown.totalMilesRequired || 0;
      outCost = activeRegularOut.pricingBreakdown.totalMilesCostWithTaxes || 0;
      outSing = activeRegularOut.pricingBreakdown.singFinalSalePriceTotal || 0;
      outDirect =
        activeRegularOut.pricingBreakdown.airlineDirectCashPriceTotal || outSing;
    }

    let retMiles = 0;
    let retCost = 0;
    let retSing = 0;
    let retDirect = 0;

    if (tripType === "ROUND_TRIP") {
      if (nextSelfRet) {
        setSelectedReturnOfferId(null);
        setReturnAirline(nextSelfRet.combinedAirlineLabel);
        setReturnFlightCode(nextSelfRet.combinedFlightCodeLabel);
        setReturnDepartureTime(nextSelfRet.departureTimeLabel);
        setReturnArrivalTime(nextSelfRet.finalArrivalTimeLabel);
        retMiles = nextSelfRet.totalMilesRequired;
        retCost = nextSelfRet.totalMilesCostWithTaxesBrl;
        retSing = nextSelfRet.totalSingPriceBrl;
        retDirect = nextSelfRet.totalAirlineDirectCashBrl;
      } else if (activeRegularRet) {
        setReturnAirline(activeRegularRet.operatingAirlineName);
        setReturnFlightCode(activeRegularRet.flightNumber);
        setReturnDepartureTime(activeRegularRet.departureTime);
        setReturnArrivalTime(activeRegularRet.arrivalTime);
        retMiles = activeRegularRet.pricingBreakdown.totalMilesRequired || 0;
        retCost = activeRegularRet.pricingBreakdown.totalMilesCostWithTaxes || 0;
        retSing = activeRegularRet.pricingBreakdown.singFinalSalePriceTotal || 0;
        retDirect =
          activeRegularRet.pricingBreakdown.airlineDirectCashPriceTotal || retSing;
      }
    } else {
      setReturnAirline("");
      setReturnFlightCode("");
      setReturnDepartureTime("");
      setReturnArrivalTime("");
    }

    setTotalMilesRequired(String(Math.round(outMiles + retMiles)));
    setMilesCostTotal(String(Math.round((outCost + retCost) * 100) / 100));
    setSingTotalPrice(String(Math.round((outSing + retSing) * 100) / 100));
    setAirlineDirectReferencePrice(
      String(Math.round((outDirect + retDirect) * 100) / 100)
    );
  };

  const handleRunSelfTransferSearch = async () => {
    const cleanOrigin = origin.trim().toUpperCase();
    const cleanDestination = destination.trim().toUpperCase();
    if (!cleanOrigin || !cleanDestination) {
      setErrorMsg("Informe os códigos IATA de origem e destino antes de buscar conexões por conta.");
      return;
    }
    if (isSameCityAirports(cleanOrigin, cleanDestination)) {
      setErrorMsg("A cidade de destino não pode ser a mesma cidade de origem.");
      return;
    }

    const baselineOutboundSingBrl =
      outboundOffers.length > 0
        ? Math.min(
            ...outboundOffers
              .map((o) => Number(o.pricingBreakdown?.singFinalSalePriceTotal || 0))
              .filter((v) => v > 0)
          )
        : 0;
    const baselineReturnSingBrl =
      tripType === "ROUND_TRIP" && returnOffers.length > 0
        ? Math.min(
            ...returnOffers
              .map((r) => Number(r.pricingBreakdown?.singFinalSalePriceTotal || 0))
              .filter((v) => v > 0)
          )
        : 0;

    setSearchingSelfTransfer(true);
    setSelfTransferShowAll(false);
    setErrorMsg("");
    try {
      const res = await fetch("/api/flights/self-transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: cleanOrigin,
          destination: cleanDestination,
          departureDate,
          returnDate: tripType === "ROUND_TRIP" ? returnDate : undefined,
          tripType,
          adults,
          childrenAges: parsedChildrenAges,
          cabinClass,
          minLayoverMinutes: Math.max(3, selfTransferMinHours) * 60,
          customHubIata: selfTransferCustomHub,
          baselineOutboundSingBrl: Number.isFinite(baselineOutboundSingBrl)
            ? baselineOutboundSingBrl
            : 0,
          baselineReturnSingBrl: Number.isFinite(baselineReturnSingBrl)
            ? baselineReturnSingBrl
            : 0,
          allowLiveCreditSpend: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "Não foi possível buscar conexões por conta agora.");
        return;
      }

      const payload = {
        hubsEvaluated: Array.isArray(data.hubsEvaluated) ? data.hubsEvaluated : [],
        minLayoverMinutes: Number(data.minLayoverMinutes || 180),
        outboundCombinations: Array.isArray(data.outboundCombinations)
          ? data.outboundCombinations
          : [],
        cheaperOutboundCombinations: Array.isArray(data.cheaperOutboundCombinations)
          ? data.cheaperOutboundCombinations
          : [],
        returnCombinations: Array.isArray(data.returnCombinations)
          ? data.returnCombinations
          : [],
        cheaperReturnCombinations: Array.isArray(data.cheaperReturnCombinations)
          ? data.cheaperReturnCombinations
          : [],
      };
      setSelfTransferResult(payload);

      const cheaperOut = payload.cheaperOutboundCombinations.length;
      const cheaperRet = payload.cheaperReturnCombinations.length;
      if (cheaperOut > 0 || cheaperRet > 0) {
        const bestSaveOut =
          cheaperOut > 0
            ? payload.cheaperOutboundCombinations[0].savingsVsBaselineBrl
            : 0;
        const bestSaveRet =
          cheaperRet > 0
            ? payload.cheaperReturnCombinations[0].savingsVsBaselineBrl
            : 0;
        const totalSave = Math.round((bestSaveOut + bestSaveRet) * 100) / 100;
        setSearchFeedback(
          `Conexão por Conta concluída (margem mín. ${selfTransferMinHours}h via ${payload.hubsEvaluated
            .map((h: SelfTransferHubCandidate) => h.iata)
            .join(", ")}): encontrada(s) ${cheaperOut} opção(ões) mais barata(s) na ida${
            tripType === "ROUND_TRIP" ? ` e ${cheaperRet} na volta` : ""
          }${
            totalSave > 0
              ? ` — economia de até ${formatBRL(totalSave)} vs. bilhete único!`
              : "!"
          }`
        );
      } else {
        setSearchFeedback(
          `Busca de Conexão por Conta concluída via ${payload.hubsEvaluated
            .map((h: SelfTransferHubCandidate) => h.iata)
            .join(", ")} (mín. ${selfTransferMinHours}h): nenhuma combinação separada ficou mais barata que o bilhete único atual.`
        );
      }
    } catch {
      setErrorMsg("Erro de rede ao consultar o motor de conexão por conta.");
    } finally {
      setSearchingSelfTransfer(false);
    }
  };

  const handleSelectCalendarDate = (newDepartureIso: string) => {
    if (!newDepartureIso) return;
    let nextReturnIso = returnDate;
    if (tripType === "ROUND_TRIP" && departureDate && returnDate) {
      const oldDepMs = new Date(`${departureDate}T12:00:00`).getTime();
      const oldRetMs = new Date(`${returnDate}T12:00:00`).getTime();
      const newDepMs = new Date(`${newDepartureIso}T12:00:00`).getTime();
      if (!Number.isNaN(oldDepMs) && !Number.isNaN(oldRetMs) && !Number.isNaN(newDepMs)) {
        const stayDays = Math.max(1, Math.round((oldRetMs - oldDepMs) / 86400000));
        const shiftedRet = new Date(newDepMs + stayDays * 86400000);
        nextReturnIso = shiftedRet.toISOString().slice(0, 10);
        setReturnDate(nextReturnIso);
      }
    }
    setDepartureDate(newDepartureIso);
    handleRunFlightSearch(true, newDepartureIso, nextReturnIso);
  };

  const handleScanNearbyDays = async () => {
    const cleanOrigin = origin.trim().toUpperCase();
    const cleanDestination = destination.trim().toUpperCase();
    if (!cleanOrigin || !cleanDestination || !departureDate) return;
    const baseMs = new Date(`${departureDate}T12:00:00`).getTime();
    if (Number.isNaN(baseMs)) return;

    const todayIso = new Date().toISOString().slice(0, 10);
    const candidateDates: string[] = [];
    for (let offset = -3; offset <= 3; offset++) {
      if (offset === 0) continue;
      const dIso = new Date(baseMs + offset * 86400000).toISOString().slice(0, 10);
      if (dIso < todayIso) continue;
      if (realCalendarPrices[dIso]?.source === "LIVE") continue;
      candidateDates.push(dIso);
    }

    if (candidateDates.length === 0) {
      setSearchFeedback("Todos os dias de ±3 dias ao redor já foram cotados ao vivo!");
      return;
    }

    setScanningNearbyDays(true);
    setErrorMsg("");
    let doneCount = 0;
    setScanProgressText(`Cotando 0/${candidateDates.length} dias reais...`);

    const batchSize = 3;
    try {
      for (let i = 0; i < candidateDates.length; i += batchSize) {
        const batch = candidateDates.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async (dIso) => {
            try {
              const res = await fetch("/api/flights/search", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  origin: cleanOrigin,
                  destination: cleanDestination,
                  departureDate: dIso,
                  tripType: "ONE_WAY",
                  adults,
                  childrenAges: parsedChildrenAges,
                  cabinClass,
                  providerMode: "HYBRID",
                  strategy: "SMART_ECONOMY",
                  allowLiveCreditSpend: true,
                  milesOnlyMode,
                  selectedMilesPrograms: milesOnlyMode
                    ? selectedMilesPrograms
                    : undefined,
                  saveToHistory: false,
                }),
              });
              if (res.ok) {
                const payload = await res.json();
                const dayOffers: FlightOfferResult[] = Array.isArray(payload.offers)
                  ? payload.offers
                  : [];
                if (dayOffers.length > 0) {
                  const best = [...dayOffers].sort(
                    (a, b) =>
                      (a.pricingBreakdown?.singFinalSalePriceTotal || 0) -
                      (b.pricingBreakdown?.singFinalSalePriceTotal || 0)
                  )[0];
                  const exactBrl = Number(
                    best?.pricingBreakdown?.singFinalSalePriceTotal || 0
                  );
                  if (exactBrl > 0) {
                    setRealCalendarPrices((prev) => {
                      const updated = {
                        ...prev,
                        [dIso]: {
                          date: dIso,
                          priceBrl: Math.round(exactBrl),
                          miles: Number(best?.pricingBreakdown?.totalMilesRequired || 0),
                          providerLabel:
                            best?.operatingAirlineName ||
                            best?.operatingAirlineCode ||
                            "Ao Vivo",
                          source: "LIVE" as const,
                        },
                      };
                      if (typeof window !== "undefined") {
                        try {
                          const existingRaw = window.localStorage.getItem(
                            LAST_SEARCH_STORAGE_KEY
                          );
                          if (existingRaw) {
                            const parsed = JSON.parse(existingRaw);
                            parsed.realCalendarPrices = updated;
                            window.localStorage.setItem(
                              LAST_SEARCH_STORAGE_KEY,
                              JSON.stringify(parsed)
                            );
                          }
                        } catch {
                          // ignore
                        }
                      }
                      return updated;
                    });
                  }
                }
              }
            } catch {
              // segue nos demais dias
            } finally {
              doneCount += 1;
              setScanProgressText(
                `Cotando ${doneCount}/${candidateDates.length} dias reais...`
              );
            }
          })
        );
      }
      setSearchFeedback(
        `Varredura concluída: ${candidateDates.length} dia(s) ao redor de ${departureDate} cotados ao vivo com preços 100% reais.`
      );
    } finally {
      setScanningNearbyDays(false);
      setScanProgressText("");
    }
  };

  const computedHotelNightsCount = useMemo(() => {
    const inIso = hotelCheckInDate || departureDate;
    const outIso = hotelCheckOutDate || returnDate;
    const inMs = new Date(`${inIso}T12:00:00Z`).getTime();
    const outMs = new Date(`${outIso}T12:00:00Z`).getTime();
    if (Number.isNaN(inMs) || Number.isNaN(outMs) || outMs <= inMs) return 1;
    return Math.max(1, Math.round((outMs - inMs) / 86400000));
  }, [hotelCheckInDate, hotelCheckOutDate, departureDate, returnDate]);

  const handleRunHotelSearch = async () => {
    const cleanDest = destination.trim().toUpperCase();
    if (!cleanDest && !hotelLocationHint.trim()) {
      setErrorMsg(
        "Selecione a cidade/IATA de destino ou informe o nome/região do hotel para pesquisar."
      );
      return;
    }
    const checkIn = hotelCheckInDate || departureDate;
    if (!checkIn) {
      setErrorMsg("Informe a data de check-in para pesquisar hotéis.");
      return;
    }
    let checkOut = hotelCheckOutDate;
    if (!checkOut || checkOut <= checkIn) {
      const baseMs = new Date(`${checkIn}T12:00:00Z`).getTime();
      const fallbackOut =
        tripType === "ROUND_TRIP" && returnDate && returnDate > checkIn
          ? returnDate
          : new Date(baseMs + 3 * 86400000).toISOString().slice(0, 10);
      checkOut = fallbackOut;
      setHotelCheckOutDate(fallbackOut);
    }

    setSearchingHotels(true);
    setHotelSearchFeedback("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/hotels/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destination: cleanDest,
          locationHint: hotelLocationHint.trim(),
          checkInDate: checkIn,
          checkOutDate: checkOut,
          adults,
          childrenAges: parsedChildrenAges,
          roomsCount: Math.max(1, hotelRoomsCount),
          sortBy: hotelSortBy,
          onlyFreeCancellation: hotelOnlyFreeCancel,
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
      const list: LiveHotelOffer[] = Array.isArray(data.hotels)
        ? data.hotels
        : [];
      setLiveHotelOffers(list);
      if (list.length > 0) {
        const lowest = Math.min(...list.map((h) => h.totalStayAllRoomsBrl));
        setHotelSearchFeedback(
          `🏨 Google Hotels Ao Vivo (${data.queryUsed}${
            data.cacheHit ? " • cache 2h" : ""
          }): ${list.length} hotel(is) real(is) encontrado(s) para ${
            data.nightsCount
          } diária(s) e ${data.roomsCount} quarto(s) — a partir de ${formatBRL(
            lowest
          )}!`
        );
      } else {
        setHotelSearchFeedback(
          `Nenhum hotel com tarifa pública disponível retornado para "${data.queryUsed}" nestas datas. Você pode ajustar a busca ou lançar a tarifa B2B manualmente abaixo.`
        );
      }
    } catch {
      setErrorMsg("Erro de rede ao consultar hotéis ao vivo.");
    } finally {
      setSearchingHotels(false);
    }
  };

  const handleSelectLiveHotelOffer = (h: LiveHotelOffer) => {
    if (quoteScopeMode === "FLIGHT_ONLY") {
      setQuoteScopeMode("FLIGHT_AND_HOTEL");
    }
    setSelectedLiveHotelId(h.id);
    setHotelName(h.name);
    setHotelStars(h.stars || 0);
    setHotelRating(h.overallRating > 0 ? String(h.overallRating) : "");
    setHotelLocationLabel(
      h.neighborhood || getAirportCityLabel(destination)
    );
    setHotelBreakfastIncluded(h.breakfastIncluded);
    setHotelFreeCancellation(h.freeCancellation);
    setHotelMarketRefBrl(String(h.totalStayAllRoomsBrl));
    // Se ainda não informou tarifa B2B, inicia o valor proposto Sing com a tarifa pública real (editável p/ aplicar desconto/margem B2B)
    setHotelSingSaleBrl(String(h.totalStayAllRoomsBrl));
    if (!hotelNetCostBrl) {
      setHotelNetCostBrl(String(h.totalStayAllRoomsBrl));
    }
    setHotelSourceProvider(h.sourceProvider || "Google Hotels");
    setHotelThumbnailUrl(h.thumbnailUrl || "");
    setFeedbackMsg(
      `Hotel "${h.name}" selecionado (${h.nightsCount} diária(s) • ${formatBRL(
        h.totalStayAllRoomsBrl
      )}). Se tiver tarifa Net B2B/PassHub menor, informe o Custo Net abaixo para aumentar sua margem e a economia do cliente!`
    );
  };

  const handleSaveQuote = async (
    nextStep: "SAVE_ONLY" | "SAVE_AND_WHATSAPP" | "SAVE_AND_CONVERT"
  ) => {
    const isOnlyHotel = quoteScopeMode === "HOTEL_ONLY";
    const isHotelIncluded = quoteScopeMode !== "FLIGHT_ONLY";
    if (!isOnlyHotel && isSameCityAirports(origin, destination)) {
      setErrorMsg(
        "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes."
      );
      return;
    }
    if (isHotelIncluded && !hotelName.trim()) {
      setErrorMsg(
        "Selecione um hotel na busca ao vivo ou preencha o Nome do Hotel para incluir a hospedagem na cotação."
      );
      return;
    }
    setSaving(true);
    setErrorMsg("");
    setFeedbackMsg("");
    try {
      const originAdminEmail =
        originatedByAdminEmail || currentAdmin?.email || "";
      const originAdminName =
        selectedAdminObj?.name || currentAdmin?.name || originAdminEmail;

      const flightSingNum = isOnlyHotel ? 0 : Math.max(0, Number(singTotalPrice || 0));
      const flightRefNum = isOnlyHotel
        ? 0
        : Math.max(0, Number(airlineDirectReferencePrice || 0));
      const hotelSingNum = isHotelIncluded
        ? Math.max(0, Number(hotelSingSaleBrl || 0))
        : 0;
      const hotelRefNum = isHotelIncluded
        ? Math.max(0, Number(hotelMarketRefBrl || hotelSingNum || 0))
        : 0;
      const hotelNetNum = isHotelIncluded
        ? Math.max(0, Number(hotelNetCostBrl || 0))
        : 0;

      const singNum = Math.round((flightSingNum + hotelSingNum) * 100) / 100;
      const refNum = Math.round((flightRefNum + hotelRefNum) * 100) / 100;
      const savingsNum =
        refNum > singNum ? Math.round((refNum - singNum) * 100) / 100 : 0;

      const hotelInclusionPayload: AssistedQuoteHotelInclusion | null =
        isHotelIncluded
          ? {
              included: true,
              onlyHotel: isOnlyHotel,
              hotelName: hotelName.trim(),
              stars: hotelStars,
              rating: Number(hotelRating || 0),
              locationLabel:
                hotelLocationLabel.trim() || getAirportCityLabel(destination),
              checkInDate: hotelCheckInDate || departureDate,
              checkOutDate:
                hotelCheckOutDate ||
                returnDate ||
                getDefaultDatePlusDays(33),
              nightsCount: computedHotelNightsCount,
              roomsCount: Math.max(1, hotelRoomsCount),
              roomType: hotelRoomType.trim() || "Standard",
              breakfastIncluded: hotelBreakfastIncluded,
              freeCancellation: hotelFreeCancellation,
              marketReferenceTotalBrl: hotelRefNum,
              netCostBrl: hotelNetNum,
              singHotelSaleBrl: hotelSingNum,
              flightSingPriceBrl: flightSingNum,
              flightReferencePriceBrl: flightRefNum,
              sourceProvider: hotelSourceProvider || "Google Hotels / B2B",
              thumbnailUrl: hotelThumbnailUrl,
              notes: hotelNotes.trim(),
            }
          : null;

      const effectiveOriginIata = isOnlyHotel
        ? destination.trim().toUpperCase()
        : origin.trim().toUpperCase();
      const effectiveDepartureIso = isOnlyHotel
        ? hotelCheckInDate || departureDate
        : departureDate;
      const effectiveReturnIso = isOnlyHotel
        ? hotelCheckOutDate || returnDate || null
        : tripType === "ROUND_TRIP"
        ? returnDate
        : null;

      const payload = {
        action: editingQuoteId ? "UPDATE_QUOTE" : "CREATE_QUOTE",
        quoteId: editingQuoteId || undefined,
        originatedByAdminEmail: originAdminEmail,
        originatedByAdminName: originAdminName,
        status: nextStep === "SAVE_AND_WHATSAPP" ? "ENVIADA_CLIENTE" : "COTADA",
        customerUserId:
          selectedCustomerObj?.userId !== undefined
            ? selectedCustomerObj.userId
            : selectedCustomerId && !selectedCustomerId.includes(":")
            ? selectedCustomerId
            : null,
        customerName,
        customerEmail,
        customerPhone,
        customerCpf,
        contactChannel,
        clientRequestNotes,
        internalNotes,
        origin: effectiveOriginIata,
        destination: destination.trim().toUpperCase(),
        originCity: getAirportCityLabel(effectiveOriginIata),
        destinationCity: getAirportCityLabel(destination),
        tripType: isOnlyHotel ? "ROUND_TRIP" : tripType,
        departureDate: effectiveDepartureIso,
        returnDate: effectiveReturnIso,
        cabinClass,
        baggageSummary: normalizeBaggageDisclosureText(baggageSummary, cabinClass),
        adults,
        childrenAges: parsedChildrenAges,
        passengersSummary: passengersSummaryPreview,
        passengersDetails: passengers,
        airline: isOnlyHotel ? `Hotel: ${hotelName.trim()}` : airline,
        flightCode: isOnlyHotel ? "HOTEL" : flightCode,
        outboundDepartureTime: isOnlyHotel ? "" : outboundDepartureTime,
        outboundArrivalTime: isOnlyHotel ? "" : outboundArrivalTime,
        returnAirline:
          !isOnlyHotel && tripType === "ROUND_TRIP" ? returnAirline : "",
        returnFlightCode:
          !isOnlyHotel && tripType === "ROUND_TRIP" ? returnFlightCode : "",
        returnDepartureTime:
          !isOnlyHotel && tripType === "ROUND_TRIP" ? returnDepartureTime : "",
        returnArrivalTime:
          !isOnlyHotel && tripType === "ROUND_TRIP" ? returnArrivalTime : "",
        totalMilesRequired: isOnlyHotel ? 0 : Number(totalMilesRequired || 0),
        milesCostTotal: isOnlyHotel ? 0 : Number(milesCostTotal || 0),
        singTotalPrice: singNum,
        creditDeductionBrl: Math.max(0, Number(creditDeductionBrl || 0)),
        creditDeductionReason: creditDeductionReason.trim(),
        airlineDirectReferencePrice: refNum,
        savingsAmount: savingsNum,
        hotelInclusion: hotelInclusionPayload,
        selectedOptionsSnapshot: {
          searchedAt: lastSearchSavedAt || new Date().toISOString(),
          origin: effectiveOriginIata,
          destination: destination.trim().toUpperCase(),
          tripType,
          departureDate: effectiveDepartureIso,
          returnDate: effectiveReturnIso || "",
          cabinClass,
          adults,
          childrenAgesInput,
          outboundOffers: outboundOffers.slice(0, 60),
          returnOffers: returnOffers.slice(0, 60),
          fixedAwardOpps,
          realCalendarPrices,
          realCalendarRouteKey,
          selectedOutboundOfferId,
          selectedReturnOfferId,
          baggageSummary: normalizeBaggageDisclosureText(baggageSummary, cabinClass),
          hotelInclusion: hotelInclusionPayload,
          liveHotelOffers: liveHotelOffers.slice(0, 15),
          selectedLiveHotelId,
        },
      };

      const res = await fetch("/api/admin/assisted-quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "Não foi possível salvar a cotação.");
        return;
      }

      const savedQuote: AssistedQuoteItem = data.quote;
      await loadData();

      if (nextStep === "SAVE_AND_WHATSAPP") {
        const waRes = await fetch("/api/admin/assisted-quotes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "MARK_SENT_WHATSAPP",
            quoteId: savedQuote.id,
          }),
        });
        const waData = await waRes.json().catch(() => ({}));
        const dispatch = waData.whatsappDispatch || data.whatsappProposal;
        if (dispatch) {
          setWhatsappPreview({
            quoteId: savedQuote.id,
            targetPhone: dispatch.targetPhone,
            formattedMessage: dispatch.formattedMessage,
            whatsappDeepLink: dispatch.whatsappDeepLink,
          });
          if (!dispatch.whatsappSent && dispatch.whatsappDeepLink) {
            window.open(dispatch.whatsappDeepLink, "_blank", "noopener,noreferrer");
          }
        }
        setFeedbackMsg(
          `Cotação ${savedQuote.id} registrada e proposta pronta para envio no WhatsApp!`
        );
        setActiveTab("LIST");
        resetForm();
        return;
      }

      if (nextStep === "SAVE_AND_CONVERT") {
        resetForm();
        setActiveTab("LIST");
        openConvertModal(savedQuote);
        return;
      }

      setFeedbackMsg(
        `Cotação ${savedQuote.id} registrada com sucesso! (Originada por ${savedQuote.originatedByAdminName})`
      );
      resetForm();
      setActiveTab("LIST");
    } catch {
      setErrorMsg("Erro de rede ao salvar a cotação.");
    } finally {
      setSaving(false);
    }
  };

  const handleSendExistingWhatsApp = async (q: AssistedQuoteItem) => {
    setErrorMsg("");
    try {
      const res = await fetch("/api/admin/assisted-quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "MARK_SENT_WHATSAPP",
          quoteId: q.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "Erro ao preparar envio no WhatsApp.");
        return;
      }
      if (data.whatsappDispatch) {
        setWhatsappPreview({
          quoteId: q.id,
          targetPhone: data.whatsappDispatch.targetPhone,
          formattedMessage: data.whatsappDispatch.formattedMessage,
          whatsappDeepLink: data.whatsappDispatch.whatsappDeepLink,
        });
        if (
          !data.whatsappDispatch.whatsappSent &&
          data.whatsappDispatch.whatsappDeepLink
        ) {
          window.open(
            data.whatsappDispatch.whatsappDeepLink,
            "_blank",
            "noopener,noreferrer"
          );
        }
      }
      await loadData();
    } catch {
      setErrorMsg("Erro de rede ao enviar proposta no WhatsApp.");
    }
  };

  const handleQuickStatusChange = async (
    quoteId: string,
    status: AssistedQuoteStatus
  ) => {
    await fetch("/api/admin/assisted-quotes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "UPDATE_QUOTE", quoteId, status }),
    });
    await loadData();
  };

  const handleEvaluateQuoteMileRates = async () => {
    setEvaluatingMileAudit(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/admin/mile-rate-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "EVALUATE" }),
      });
      const data = await res.json();
      if (!res.ok || !data.audit) {
        setErrorMsg(
          data.error || "Não foi possível avaliar os valores de milheiros."
        );
        return;
      }
      setMileAudit(data.audit);
      setShowMileAuditPanel(true);
      const qCount = Number(data.audit.outdatedQuotesCount || 0);
      setFeedbackMsg(
        qCount > 0
          ? `⚠️ Atenção: ${qCount} cotação(ões) aberta(s) está(ão) com proposta inferior ao valor atual do milheiro!`
          : "✓ Todas as cotações abertas estão compatíveis com os valores atuais de milheiros."
      );
    } catch {
      setErrorMsg("Erro de rede ao avaliar tabela de milheiros.");
    } finally {
      setEvaluatingMileAudit(false);
    }
  };

  const handleUpdateQuoteMileRateAndResend = async (
    ev: MileRateAuditEvaluation,
    openWhatsAppNow: boolean
  ) => {
    setUpdatingQuoteAuditId(ev.id);
    setErrorMsg("");
    try {
      const res = await fetch("/api/admin/mile-rate-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_AND_RETURN_FOR_RESEND",
          entityType: "ASSISTED_QUOTE",
          id: ev.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(
          data.error || "Não foi possível atualizar a cotação com o novo milheiro."
        );
        return;
      }
      if (data.audit) {
        setMileAudit(data.audit);
      }
      if (data.resendWhatsApp) {
        setWhatsappPreview({
          quoteId: ev.id,
          targetPhone: data.resendWhatsApp.targetPhone,
          formattedMessage: data.resendWhatsApp.formattedMessage,
          whatsappDeepLink: data.resendWhatsApp.whatsappDeepLink,
        });
        if (openWhatsAppNow && data.resendWhatsApp.whatsappDeepLink) {
          window.open(
            data.resendWhatsApp.whatsappDeepLink,
            "_blank",
            "noopener,noreferrer"
          );
        }
      }
      await loadData();
      setFeedbackMsg(
        `Cotação ${ev.id} atualizada para ${formatBRL(
          data.newPayableBrl
        )} e retornada para "Cotada (Pronta p/ Envio)" para reenvio ao cliente!`
      );
    } catch {
      setErrorMsg("Erro de rede ao atualizar cotação.");
    } finally {
      setUpdatingQuoteAuditId(null);
    }
  };

  const handleDeleteQuote = async (quoteId: string) => {
    if (!window.confirm(`Excluir a cotação ${quoteId}?`)) return;
    const res = await fetch("/api/admin/assisted-quotes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "DELETE_QUOTE", quoteId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
      setErrorMsg(data.error || "Não foi possível excluir.");
      return;
    }
    await loadData();
  };

  const openConvertModal = (q: AssistedQuoteItem) => {
    setConvertingQuote(q);
    const totalExpected = Math.max(1, q.adults + (q.childrenAges?.length || 0));
    if (Array.isArray(q.passengersDetails) && q.passengersDetails.length > 0) {
      setConvertPassengers(q.passengersDetails);
    } else {
      const initial: AssistedQuotePassenger[] = Array.from(
        { length: totalExpected },
        (_, i) => ({
          typeLabel: i === 0 ? "Adulto 1 (Titular)" : `Passageiro ${i + 1}`,
          fullName: i === 0 ? q.customerName : "",
          cpf: i === 0 ? q.customerCpf : "",
          birthDate: "",
          phone: i === 0 ? q.customerPhone : "",
          email: i === 0 ? q.customerEmail : "",
        })
      );
      setConvertPassengers(initial);
    }
    setConvertInitialStatus("SOLICITACAO_PENDENTE");
  };

  const handleConfirmConvertToDemand = async () => {
    if (!convertingQuote) return;
    setConvertingBusy(true);
    setErrorMsg("");
    try {
      const cleanedPax = convertPassengers
        .filter((p) => p.fullName.trim().length > 0)
        .map((p, idx) => ({
          ...p,
          typeLabel: p.typeLabel || `Passageiro ${idx + 1}`,
        }));

      const res = await fetch("/api/admin/assisted-quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CONVERT_TO_DEMAND",
          quoteId: convertingQuote.id,
          initialDemandStatus: convertInitialStatus,
          passengersDetails: cleanedPax,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "Falha ao converter cotação em demanda.");
        return;
      }

      setConvertingQuote(null);
      setFeedbackMsg(
        `Fluxo iniciado! Demanda ${data.orderId} criada no CRM a partir da cotação ${convertingQuote.id}.`
      );
      await loadData();
    } catch {
      setErrorMsg("Erro de rede ao converter cotação em demanda.");
    } finally {
      setConvertingBusy(false);
    }
  };

  const filteredQuotes = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return quotes.filter((item) => {
      if (
        filterAdminEmail !== "ALL" &&
        item.originatedByAdminEmail.toLowerCase() !== filterAdminEmail.toLowerCase()
      ) {
        return false;
      }
      if (filterStatus !== "ALL" && item.status !== filterStatus) return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.customerName.toLowerCase().includes(q) ||
        item.customerPhone.toLowerCase().includes(q) ||
        item.origin.toLowerCase().includes(q) ||
        item.destination.toLowerCase().includes(q) ||
        item.airline.toLowerCase().includes(q) ||
        item.originatedByAdminName.toLowerCase().includes(q) ||
        (item.convertedOrderId || "").toLowerCase().includes(q)
      );
    });
  }, [quotes, filterAdminEmail, filterStatus, searchText]);

  const effectiveTotalSingBrl = useMemo(() => {
    const flightPart =
      quoteScopeMode === "HOTEL_ONLY"
        ? 0
        : Math.max(0, Number(singTotalPrice || 0));
    const hotelPart =
      quoteScopeMode !== "FLIGHT_ONLY"
        ? Math.max(0, Number(hotelSingSaleBrl || 0))
        : 0;
    return Math.round((flightPart + hotelPart) * 100) / 100;
  }, [quoteScopeMode, singTotalPrice, hotelSingSaleBrl]);

  const effectiveTotalReferenceBrl = useMemo(() => {
    const flightRef =
      quoteScopeMode === "HOTEL_ONLY"
        ? 0
        : Math.max(0, Number(airlineDirectReferencePrice || 0));
    const hotelRef =
      quoteScopeMode !== "FLIGHT_ONLY"
        ? Math.max(0, Number(hotelMarketRefBrl || hotelSingSaleBrl || 0))
        : 0;
    return Math.round((flightRef + hotelRef) * 100) / 100;
  }, [
    quoteScopeMode,
    airlineDirectReferencePrice,
    hotelMarketRefBrl,
    hotelSingSaleBrl,
  ]);

  const liveSavingsPreview = useMemo(() => {
    return effectiveTotalReferenceBrl > effectiveTotalSingBrl
      ? Math.round(
          (effectiveTotalReferenceBrl - effectiveTotalSingBrl) * 100
        ) / 100
      : 0;
  }, [effectiveTotalSingBrl, effectiveTotalReferenceBrl]);

  const buildAvailableAirlinesSummary = (list: FlightOfferResult[]) => {
    const map = new Map<
      string,
      { name: string; count: number; lowestBrl: number; lowestMiles: number }
    >();
    for (const o of list) {
      const name = String(
        o.operatingAirlineName || o.operatingAirlineCode || "Cia"
      ).trim();
      const price = Number(o.pricingBreakdown?.singFinalSalePriceTotal || 0);
      const miles = Number(o.pricingBreakdown?.totalMilesRequired || 0);
      const prev = map.get(name);
      if (!prev) {
        map.set(name, { name, count: 1, lowestBrl: price, lowestMiles: miles });
      } else {
        prev.count += 1;
        if (price > 0 && (prev.lowestBrl === 0 || price < prev.lowestBrl)) {
          prev.lowestBrl = price;
        }
        if (miles > 0 && (prev.lowestMiles === 0 || miles < prev.lowestMiles)) {
          prev.lowestMiles = miles;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (milesOnlyMode && a.lowestMiles > 0 && b.lowestMiles > 0) {
        return a.lowestMiles - b.lowestMiles;
      }
      return a.lowestBrl - b.lowestBrl;
    });
  };

  const availableOutboundAirlines = useMemo(
    () => buildAvailableAirlinesSummary(outboundOffers),
    [outboundOffers, milesOnlyMode]
  );

  const availableReturnAirlines = useMemo(
    () => buildAvailableAirlinesSummary(returnOffers),
    [returnOffers, milesOnlyMode]
  );

  const filteredOutboundOffers = useMemo(() => {
    if (selectedOutboundAirlineFilter === "ALL") return outboundOffers;
    const matches = outboundOffers.filter(
      (o) => o.operatingAirlineName === selectedOutboundAirlineFilter
    );
    return matches.length > 0 ? matches : outboundOffers;
  }, [outboundOffers, selectedOutboundAirlineFilter]);

  const filteredReturnOffers = useMemo(() => {
    if (selectedReturnAirlineFilter === "ALL") return returnOffers;
    const matches = returnOffers.filter(
      (r) => r.operatingAirlineName === selectedReturnAirlineFilter
    );
    return matches.length > 0 ? matches : returnOffers;
  }, [returnOffers, selectedReturnAirlineFilter]);

  const activeSelectedOutboundOffer = useMemo(
    () =>
      outboundOffers.find((o) => o.id === selectedOutboundOfferId) ||
      outboundOffers[0] ||
      null,
    [outboundOffers, selectedOutboundOfferId]
  );

  const activeSelectedReturnOffer = useMemo(
    () =>
      tripType === "ROUND_TRIP"
        ? returnOffers.find((r) => r.id === selectedReturnOfferId) ||
          returnOffers[0] ||
          null
        : null,
    [tripType, returnOffers, selectedReturnOfferId]
  );

  // Localiza token do Google Flights do próprio voo selecionado ou do voo comercial equivalente da mesma Cia/Voo
  const googleTokensForSelectedFlight = useMemo(() => {
    const cleanCode = (c?: string) =>
      String(c || "")
        .split("/")[0]
        .replace(/\s+/g, "")
        .toUpperCase();
    const outCode = cleanCode(
      activeSelectedOutboundOffer?.flightNumber || flightCode
    );
    const retCode = cleanCode(
      activeSelectedReturnOffer?.flightNumber || returnFlightCode
    );

    const gfOut =
      (activeSelectedOutboundOffer?.bookingToken ||
      activeSelectedOutboundOffer?.departureToken
        ? activeSelectedOutboundOffer
        : null) ||
      outboundOffers.find(
        (o) =>
          (o.bookingToken || o.departureToken) &&
          outCode &&
          cleanCode(o.flightNumber) === outCode
      ) ||
      outboundOffers.find(
        (o) =>
          (o.bookingToken || o.departureToken) &&
          airline &&
          o.operatingAirlineName.toLowerCase() === airline.toLowerCase()
      ) ||
      null;

    const gfRet =
      tripType === "ROUND_TRIP"
        ? (activeSelectedReturnOffer?.bookingToken
            ? activeSelectedReturnOffer
            : null) ||
          returnOffers.find(
            (r) =>
              Boolean(r.bookingToken) &&
              retCode &&
              cleanCode(r.flightNumber) === retCode
          ) ||
          returnOffers.find(
            (r) =>
              Boolean(r.bookingToken) &&
              (returnAirline || airline) &&
              r.operatingAirlineName.toLowerCase() ===
                (returnAirline || airline).toLowerCase()
          ) ||
          null
        : null;

    if (tripType === "ONE_WAY") {
      return gfOut?.bookingToken
        ? {
            bookingToken: gfOut.bookingToken,
            departureToken: undefined,
            carrierLabel: gfOut.operatingAirlineName,
          }
        : null;
    }

    // Em Ida e Volta, se o voo de volta já veio do anchor `departure_token`, usamos `gfRet.bookingToken`;
    // se o atendente trocou a Ida para outro voo, enviamos `gfOut.departureToken` + `returnFlightNumber`!
    if (gfOut?.departureToken) {
      return {
        bookingToken: undefined,
        departureToken: gfOut.departureToken,
        returnFlightNumber: retCode || gfRet?.flightNumber,
        carrierLabel: gfOut.operatingAirlineName,
      };
    }
    if (gfRet?.bookingToken) {
      return {
        bookingToken: gfRet.bookingToken,
        departureToken: undefined,
        returnFlightNumber: retCode || gfRet.flightNumber,
        carrierLabel: gfRet.operatingAirlineName,
      };
    }
    return null;
  }, [
    activeSelectedOutboundOffer,
    activeSelectedReturnOffer,
    outboundOffers,
    returnOffers,
    tripType,
    flightCode,
    returnFlightCode,
    airline,
    returnAirline,
  ]);

  const handleLookupGoogleCheckedBaggage = async () => {
    if (!googleTokensForSelectedFlight) return;
    setGoogleBaggageLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/flights/baggage-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingToken: googleTokensForSelectedFlight.bookingToken,
          departureToken: googleTokensForSelectedFlight.departureToken,
          returnFlightNumber: googleTokensForSelectedFlight.returnFlightNumber,
          origin: origin.trim().toUpperCase(),
          destination: destination.trim().toUpperCase(),
          departureDate,
          returnDate: tripType === "ROUND_TRIP" ? returnDate : undefined,
          tripType,
          adults,
          childrenAges: parsedChildrenAges,
          cabinClass,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(
          data.error ||
            "Não foi possível consultar as famílias tarifárias com mala despachada."
        );
        return;
      }
      setGoogleBaggageResult(data);
    } catch {
      setErrorMsg("Erro de conexão ao consultar tarifas com mala despachada.");
    } finally {
      setGoogleBaggageLoading(false);
    }
  };

  const liveProfitPreview = useMemo(() => {
    const flightCost =
      quoteScopeMode === "HOTEL_ONLY"
        ? 0
        : Math.max(0, Number(milesCostTotal || 0));
    const hotelCost =
      quoteScopeMode !== "FLIGHT_ONLY"
        ? Math.max(0, Number(hotelNetCostBrl || 0))
        : 0;
    const totalCost = flightCost + hotelCost;
    return effectiveTotalSingBrl > 0 && totalCost > 0
      ? Math.round((effectiveTotalSingBrl - totalCost) * 100) / 100
      : 0;
  }, [quoteScopeMode, effectiveTotalSingBrl, milesCostTotal, hotelNetCostBrl]);

  const outdatedQuoteMap = useMemo(() => {
    const map = new Map<string, MileRateAuditEvaluation>();
    if (!mileAudit) return map;
    for (const ev of mileAudit.quotesEvaluations) {
      if (ev.isOutdated) {
        map.set(ev.id, ev);
      }
    }
    return map;
  }, [mileAudit]);

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] pb-20">
      <SingFlightLoadingModal
        open={searchingFlights || searchingSelfTransfer || searchingHotels}
        origin={origin}
        destination={destination}
        variant="FLIGHT_SEARCH"
      />
      {/* Header */}
      <section className="bg-[#0E1B24] text-[#E8E2D9] border-b border-[#BD9472]/35 py-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#BD9472]">
              <FileText className="w-4 h-4" />
              <span>Módulo de Cotação Assistida via Atendente</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
              Cotações para Clientes & Conversão para o CRM
            </h1>
            <p className="text-xs sm:text-sm text-[#E8E2D9]/80 mt-1">
              Selecione o usuário administrador que originou a cotação, realize a pesquisa com os dados enviados pelo cliente, envie a proposta no WhatsApp e siga o fluxo direto para o CRM de Demandas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#BD9472]" />
              <span>Atualizar</span>
            </button>
            <Link
              href="/admin/crm?tab=whatsapp"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-[#0E1B24] text-xs font-extrabold transition"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Chat WhatsApp Oficial</span>
            </Link>
            <Link
              href="/admin/crm"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0E1B24] text-xs font-extrabold transition"
            >
              <KanbanSquare className="w-3.5 h-3.5" />
              <span>Abrir CRM de Demandas</span>
            </Link>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#BD9472] hover:bg-[#D4AF8E] text-[#0E1B24] text-xs font-extrabold transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Painel Admin</span>
            </Link>
          </div>
        </div>
      </section>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {authError ? (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-6 text-center space-y-3">
            <div className="text-sm font-bold text-red-800">{authError}</div>
            <Link
              href="/conta?redirect=/admin/cotacoes"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#172C3B] text-white text-xs font-bold"
            >
              Entrar como Administrador
            </Link>
          </div>
        ) : (
          <>
            {/* KPIs + Resumo por Administrador Originador */}
            {stats && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="rounded-2xl bg-white border border-gray-200 p-4">
                    <div className="text-[10px] font-bold uppercase text-gray-500">
                      Total de Cotações
                    </div>
                    <div className="text-2xl font-black font-mono text-[#172C3B] mt-1">
                      {stats.totalQuotes}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-sky-50 border border-sky-200 p-4">
                    <div className="text-[10px] font-bold uppercase text-sky-800">
                      Em Negociação
                    </div>
                    <div className="text-2xl font-black font-mono text-sky-900 mt-1">
                      {stats.openQuotes}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4">
                    <div className="text-[10px] font-bold uppercase text-emerald-800">
                      Convertidas p/ CRM
                    </div>
                    <div className="text-2xl font-black font-mono text-emerald-800 mt-1">
                      {stats.convertedQuotes}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-white border border-gray-200 p-4">
                    <div className="text-[10px] font-bold uppercase text-gray-500">
                      Taxa de Conversão
                    </div>
                    <div className="text-2xl font-black font-mono text-[#BD9472] mt-1">
                      {stats.conversionRatePercent}%
                    </div>
                  </div>
                  <div className="rounded-2xl bg-[#172C3B] border border-[#BD9472]/50 p-4 text-white">
                    <div className="text-[10px] font-bold uppercase text-[#BD9472]">
                      Volume Convertido
                    </div>
                    <div className="text-xl font-black font-mono mt-1">
                      {formatBRL(stats.convertedVolumeBrl)}
                    </div>
                  </div>
                </div>

                {stats.byOriginAdmin.length > 0 && (
                  <div className="rounded-2xl bg-white border border-gray-200 p-3.5 flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-extrabold text-[#172C3B] uppercase text-[10px] tracking-wider mr-1">
                      Por Admin Originador:
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setFilterAdminEmail("ALL");
                        setActiveTab("LIST");
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                        filterAdminEmail === "ALL"
                          ? "bg-[#172C3B] text-white border-[#172C3B]"
                          : "bg-gray-50 text-gray-700 border-gray-200 hover:border-[#BD9472]"
                      }`}
                    >
                      Todos ({stats.totalQuotes})
                    </button>
                    {stats.byOriginAdmin.map((row) => (
                      <button
                        key={row.adminEmail}
                        type="button"
                        onClick={() => {
                          setFilterAdminEmail(row.adminEmail);
                          setActiveTab("LIST");
                        }}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                          filterAdminEmail.toLowerCase() === row.adminEmail.toLowerCase()
                            ? "bg-[#172C3B] text-[#BD9472] border-[#BD9472]"
                            : "bg-[#FAF8F5] text-[#172C3B] border-gray-200 hover:border-[#BD9472]"
                        }`}
                      >
                        {row.adminName} • {row.total} cot. ({row.converted} no CRM)
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Abas Principais */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-2xl bg-white border border-gray-200 p-1 shadow-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab("NEW")}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition ${
                    activeTab === "NEW"
                      ? "bg-[#172C3B] text-white"
                      : "text-gray-600 hover:text-[#172C3B]"
                  }`}
                >
                  <Plus className="w-4 h-4 text-[#BD9472]" />
                  <span>
                    {editingQuoteId
                      ? `Editando Cotação ${editingQuoteId}`
                      : "Nova Cotação via Atendente"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("LIST")}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition ${
                    activeTab === "LIST"
                      ? "bg-[#172C3B] text-white"
                      : "text-gray-600 hover:text-[#172C3B]"
                  }`}
                >
                  <FileText className="w-4 h-4 text-[#BD9472]" />
                  <span>Cotações Registradas ({quotes.length})</span>
                </button>
              </div>
              {editingQuoteId && activeTab === "NEW" && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-bold text-gray-500 hover:text-[#172C3B] underline"
                >
                  Cancelar edição e iniciar nova cotação
                </button>
              )}
            </div>

            {prefillBanner && (
              <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#2563EB] shrink-0" />
                  <span>{prefillBanner}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setPrefillBanner("")}
                  className="text-blue-600 hover:text-blue-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {feedbackMsg && (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
                <span>{feedbackMsg}</span>
                <button
                  type="button"
                  onClick={() => setFeedbackMsg("")}
                  className="text-emerald-700 hover:text-emerald-950"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            {errorMsg && (
              <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
                <span>{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => setErrorMsg("")}
                  className="text-red-600 hover:text-red-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Prévia do WhatsApp gerado para o cliente */}
            {whatsappPreview && (
              <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-300 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-emerald-900">
                    Proposta WhatsApp Pronta — Cotação {whatsappPreview.quoteId}
                    {whatsappPreview.targetPhone
                      ? ` (${whatsappPreview.targetPhone})`
                      : ""}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {whatsappPreview.targetPhone && (
                      <button
                        type="button"
                        disabled={sendingOfficialApiQuote}
                        onClick={async () => {
                          setSendingOfficialApiQuote(true);
                          setErrorMsg("");
                          try {
                            const res = await fetch("/api/admin/whatsapp", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                action: "SEND_TEXT",
                                toPhone: whatsappPreview.targetPhone,
                                text: whatsappPreview.formattedMessage,
                                linkedQuoteId: whatsappPreview.quoteId,
                                fallbackTemplateIfOutside24h: true,
                              }),
                            });
                            const data = await res.json();
                            if (!res.ok || !data.ok) {
                              setErrorMsg(
                                data.error ||
                                  "Não foi possível enviar pela API Meta (você pode clicar em Abrir WhatsApp Agora ao lado)."
                              );
                            } else {
                              setFeedbackMsg(
                                `✓ Proposta ${whatsappPreview.quoteId} enviada direto via API Oficial da Meta e sincronizada no Chat do CRM!`
                              );
                            }
                          } catch {
                            setErrorMsg("Erro de rede ao enviar pela API Meta.");
                          } finally {
                            setSendingOfficialApiQuote(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#0E1B24] hover:bg-[#172C3B] text-[#25D366] border border-[#25D366]/50 text-xs font-extrabold transition disabled:opacity-60"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {sendingOfficialApiQuote
                            ? "Enviando API..."
                            : "Enviar via API Oficial Meta"}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        copyText("wa-quote", whatsappPreview.formattedMessage)
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-900 text-xs font-bold"
                    >
                      {copiedKey === "wa-quote" ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <ClipboardCopy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedKey === "wa-quote" ? "Copiado!" : "Copiar Proposta"}
                      </span>
                    </button>
                    <a
                      href={whatsappPreview.whatsappDeepLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Abrir WhatsApp Agora</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setWhatsappPreview(null)}
                      className="p-1.5 rounded-lg text-emerald-800 hover:bg-emerald-100"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <pre className="whitespace-pre-wrap text-[11px] font-sans bg-white rounded-xl border border-emerald-200 p-3 text-gray-800 max-h-60 overflow-y-auto">
                  {whatsappPreview.formattedMessage}
                </pre>
              </div>
            )}

            {/* ===============================================================
                ABA 1: NOVA / EDITAR COTAÇÃO VIA ATENDENTE
               =============================================================== */}
            {activeTab === "NEW" ? (
              <div className="space-y-6">
                {/* Bloco 1: Origem (Admin) & Dados do Cliente */}
                <div className="rounded-2xl bg-white border border-gray-200 p-6 shadow-xs space-y-4">
                  <div className="border-b border-gray-100 pb-3">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#BD9472]">
                      Etapa 1 — Origem da Cotação & Cliente
                    </div>
                    <h2 className="text-base font-extrabold text-[#172C3B]">
                      Administrador Originador e Dados Enviados ao Atendente
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    <div>
                      <label className="block text-[11px] font-extrabold text-[#172C3B] mb-1">
                        Usuário Administrador que Originou a Cotação *
                      </label>
                      <select
                        value={originatedByAdminEmail}
                        onChange={(e) => setOriginatedByAdminEmail(e.target.value)}
                        className="w-full rounded-xl border-2 border-[#BD9472]/60 bg-[#FAF8F5] px-3 py-2.5 text-xs font-bold text-[#172C3B]"
                      >
                        <option value="">Selecione o administrador...</option>
                        {adminUsers.map((adm) => (
                          <option key={adm.email} value={adm.email}>
                            {adm.name} ({adm.adminProfile}) — {adm.email}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        Canal de Entrada da Solicitação
                      </label>
                      <select
                        value={contactChannel}
                        onChange={(e) => setContactChannel(e.target.value)}
                        className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-xs font-semibold text-[#172C3B]"
                      >
                        {CONTACT_CHANNEL_OPTIONS.map((ch) => (
                          <option key={ch.value} value={ch.value}>
                            {ch.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="block text-[11px] font-bold text-gray-700">
                          Vincular Cliente já Cadastrado / Cotado ({customers.length})
                        </label>
                        {customerLookupQuery && (
                          <button
                            type="button"
                            onClick={() => setCustomerLookupQuery("")}
                            className="text-[10px] font-bold text-[#BD9472] hover:underline"
                          >
                            Limpar filtro
                          </button>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={customerLookupQuery}
                          onChange={(e) => setCustomerLookupQuery(e.target.value)}
                          placeholder="Filtrar cliente por nome, WhatsApp, CPF ou COT-..."
                          className="w-full rounded-xl border border-gray-200 bg-[#FAF8F5] px-3 py-1.5 text-[11px] text-[#172C3B]"
                        />
                        <select
                          value={selectedCustomerId}
                          onChange={(e) =>
                            handleSelectExistingCustomer(e.target.value)
                          }
                          className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs text-[#172C3B] font-semibold"
                        >
                          <option value="">
                            — Cliente novo / preencher manualmente ({filteredCustomerOptions.length} disponível/is) —
                          </option>
                          {filteredCustomerOptions.map((c) => {
                            const tag =
                              (c.openQuotesCount || 0) > 0
                                ? `⏳ ${c.sourceLabel || "Cotação Pendente"}${
                                    c.lastQuoteId
                                      ? ` (${c.lastQuoteId}${
                                          c.lastRoute ? ` ${c.lastRoute}` : ""
                                        })`
                                      : ""
                                  }`
                                : c.sourceLabel || "Cadastrado";
                            const contact = [c.phone, c.email]
                              .filter(Boolean)
                              .join(" • ");
                            return (
                              <option key={c.id} value={c.id}>
                                {c.name}
                                {contact ? ` • ${contact}` : ""} — [{tag}]
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        Nome do Cliente *
                      </label>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Ex.: Mariana Souza"
                        className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        WhatsApp do Cliente *
                      </label>
                      <input
                        type="text"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="(11) 99999-8888"
                        className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        E-mail do Cliente
                      </label>
                      <input
                        type="email"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="cliente@email.com"
                        className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        CPF do Titular (opcional)
                      </label>
                      <input
                        type="text"
                        value={customerCpf}
                        onChange={(e) => setCustomerCpf(e.target.value)}
                        placeholder="000.000.000-00"
                        className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Informações / Pedido Enviado pelo Cliente ao Atendente
                    </label>
                    <textarea
                      rows={2}
                      value={clientRequestNotes}
                      onChange={(e) => setClientRequestNotes(e.target.value)}
                      placeholder="Ex.: Cliente pediu saída de manhã, de preferência voo direto ou conexão curta, 1 mala despachada, flexibilidade de 1 dia..."
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Bloco 2: Parâmetros do Voo + Busca em Tempo Real Integrada */}
                <div className="rounded-2xl bg-white border border-gray-200 p-6 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                    <div>
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#BD9472]">
                        Etapa 2 — Realizar Cotação ({quoteScopeMode === "HOTEL_ONLY" ? "Hospedagem" : quoteScopeMode === "FLIGHT_AND_HOTEL" ? "Pacote Voo + Hotel" : "Passagem Aérea"})
                      </div>
                      <h2 className="text-base font-extrabold text-[#172C3B]">
                        Parâmetros da Viagem & Busca Integrada nos Motores Sing
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-xl bg-[#FAF8F5] border border-gray-300 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setQuoteScopeMode("FLIGHT_ONLY")}
                          className={`px-3 py-1.5 rounded-lg font-extrabold transition ${
                            quoteScopeMode === "FLIGHT_ONLY"
                              ? "bg-[#172C3B] text-white shadow-2xs"
                              : "text-gray-700 hover:text-[#172C3B]"
                          }`}
                        >
                          ✈️ Só Voo
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setQuoteScopeMode("FLIGHT_AND_HOTEL");
                            if (departureDate) setHotelCheckInDate(departureDate);
                            if (returnDate && returnDate > departureDate) {
                              setHotelCheckOutDate(returnDate);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg font-extrabold transition ${
                            quoteScopeMode === "FLIGHT_AND_HOTEL"
                              ? "bg-[#172C3B] text-[#BD9472] shadow-2xs"
                              : "text-gray-700 hover:text-[#172C3B]"
                          }`}
                        >
                          ✈️ + 🏨 Voo + Hotel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setQuoteScopeMode("HOTEL_ONLY");
                            if (departureDate) setHotelCheckInDate(departureDate);
                            if (returnDate && returnDate > departureDate) {
                              setHotelCheckOutDate(returnDate);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg font-extrabold transition ${
                            quoteScopeMode === "HOTEL_ONLY"
                              ? "bg-[#172C3B] text-[#BD9472] shadow-2xs"
                              : "text-gray-700 hover:text-[#172C3B]"
                          }`}
                        >
                          🏨 Só Hotel
                        </button>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-[#FAF8F5] border border-gray-200 text-[11px] font-bold text-[#172C3B]">
                        Resumo: {passengersSummaryPreview}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {quoteScopeMode !== "HOTEL_ONLY" && (
                      <AirportCombobox
                        label="Origem (Cidade, Aeroporto ou IATA) *"
                        placeholder="Ex.: São Paulo, Congonhas, SAO ou GRU..."
                        value={origin}
                        onChange={(iata) => {
                          setOrigin(iata);
                          if (destination && isSameCityAirports(iata, destination)) {
                            setDestination("");
                          }
                          setErrorMsg("");
                        }}
                        excludeSameCityAs={destination}
                        variant="admin"
                      />
                    )}
                    <div className={quoteScopeMode === "HOTEL_ONLY" ? "md:col-span-2" : ""}>
                      <AirportCombobox
                        label={
                          quoteScopeMode === "HOTEL_ONLY"
                            ? "Cidade / Destino da Hospedagem (Cidade, Destino ou IATA) *"
                            : "Destino (Cidade, Destino ou IATA) *"
                        }
                        placeholder="Ex.: Madri, Lisboa, Recife, Gramado, Orlando, MAD ou REC..."
                        value={destination}
                        onChange={(iata, airportObj, typedQuery) => {
                          setDestination(iata);
                          const suggestedHotelDest =
                            resolveHotelTownHintFromAirportSelection(
                              airportObj,
                              typedQuery
                            );
                          setHotelLocationHint(suggestedHotelDest);
                          if (
                            quoteScopeMode !== "HOTEL_ONLY" &&
                            origin &&
                            isSameCityAirports(origin, iata)
                          ) {
                            setOrigin("");
                          }
                          setErrorMsg("");
                        }}
                        excludeSameCityAs={
                          quoteScopeMode === "HOTEL_ONLY" ? undefined : origin
                        }
                        variant="admin"
                      />
                    </div>
                  </div>

                  {/* Seletor de Modalidade de Data: Data Exata vs. Data Flexível por Mês */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FAF8F5] border border-gray-200 px-3 py-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#172C3B]">
                      Modalidade de Data:
                    </span>
                    <div className="inline-flex rounded-xl bg-white border border-gray-300 p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setDateSearchMode("EXACT_DATE")}
                        className={`px-3 py-1.5 rounded-lg font-extrabold transition ${
                          dateSearchMode === "EXACT_DATE"
                            ? "bg-[#172C3B] text-white shadow-2xs"
                            : "text-gray-700 hover:text-[#172C3B]"
                        }`}
                      >
                        📅 Data Exata
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDateSearchMode("FLEXIBLE_MONTH");
                          if (departureDate && departureDate.length >= 7) {
                            const depYm = departureDate.slice(0, 7);
                            setFlexOutboundMonth(depYm);
                            const retYm =
                              returnDate && returnDate.length >= 7
                                ? returnDate.slice(0, 7)
                                : depYm;
                            setFlexReturnMonth(retYm >= depYm ? retYm : depYm);
                          }
                        }}
                        className={`px-3 py-1.5 rounded-lg font-extrabold transition ${
                          dateSearchMode === "FLEXIBLE_MONTH"
                            ? "bg-[#172C3B] text-white shadow-2xs"
                            : "text-gray-700 hover:text-[#172C3B]"
                        }`}
                      >
                        📆 Data Flexível (Mês + Dias no Destino)
                      </button>
                    </div>
                  </div>

                  {dateSearchMode === "EXACT_DATE" ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          Tipo
                        </label>
                        <select
                          value={tripType}
                          onChange={(e) =>
                            setTripType(e.target.value as "ROUND_TRIP" | "ONE_WAY")
                          }
                          className="w-full rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-semibold"
                        >
                          <option value="ROUND_TRIP">Ida e Volta</option>
                          <option value="ONE_WAY">Somente Ida</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          Data Ida *
                        </label>
                        <input
                          type="date"
                          value={departureDate}
                          onChange={(e) => setDepartureDate(e.target.value)}
                          className="w-full rounded-xl border border-gray-300 px-2.5 py-2 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          Data Volta
                        </label>
                        <input
                          type="date"
                          disabled={tripType === "ONE_WAY"}
                          value={returnDate}
                          onChange={(e) => setReturnDate(e.target.value)}
                          className="w-full rounded-xl border border-gray-300 px-2.5 py-2 text-xs font-mono disabled:opacity-45"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          Classe
                        </label>
                        <select
                          value={cabinClass}
                          onChange={(e) =>
                            setCabinClass(
                              e.target.value as
                                | "ECONOMY"
                                | "PREMIUM_ECONOMY"
                                | "BUSINESS"
                            )
                          }
                          className="w-full rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-semibold"
                        >
                          <option value="ECONOMY">Econômica</option>
                          <option value="PREMIUM_ECONOMY">Premium</option>
                          <option value="BUSINESS">Executiva</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          Adultos (12+)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={9}
                          value={adults}
                          onChange={(e) =>
                            setAdults(Math.max(1, Number(e.target.value) || 1))
                          }
                          className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          Idades Menores
                        </label>
                        <input
                          type="text"
                          value={childrenAgesInput}
                          onChange={(e) => setChildrenAgesInput(e.target.value)}
                          placeholder="Ex: 5, 1"
                          className="w-full rounded-xl border border-gray-300 px-2.5 py-2 text-xs font-mono"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[#BD9472]/45 bg-[#FAF8F5]/70 p-3.5 space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">
                            Tipo
                          </label>
                          <select
                            value={tripType}
                            onChange={(e) =>
                              setTripType(e.target.value as "ROUND_TRIP" | "ONE_WAY")
                            }
                            className="w-full rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-semibold"
                          >
                            <option value="ROUND_TRIP">Ida e Volta</option>
                            <option value="ONE_WAY">Somente Ida</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">
                            Mês de Ida *
                          </label>
                          <input
                            type="month"
                            value={flexOutboundMonth}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFlexOutboundMonth(val);
                              if (val && flexReturnMonth && flexReturnMonth < val) {
                                setFlexReturnMonth(val);
                              }
                            }}
                            className="w-full rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-mono font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">
                            Mês de Volta *
                          </label>
                          <input
                            type="month"
                            disabled={tripType === "ONE_WAY"}
                            min={flexOutboundMonth || undefined}
                            value={flexReturnMonth}
                            onChange={(e) => setFlexReturnMonth(e.target.value)}
                            className="w-full rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-mono font-bold disabled:opacity-45"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">
                            Dias no Destino *
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={180}
                            disabled={tripType === "ONE_WAY"}
                            value={flexStayDays}
                            onChange={(e) =>
                              setFlexStayDays(
                                Math.max(1, Math.min(180, Number(e.target.value) || 1))
                              )
                            }
                            className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-mono font-extrabold text-[#172C3B] disabled:opacity-45"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">
                            Flexibilidade Dias
                          </label>
                          <select
                            disabled={tripType === "ONE_WAY"}
                            value={flexToleranceDays}
                            onChange={(e) =>
                              setFlexToleranceDays(
                                Math.max(0, Math.min(3, Number(e.target.value) || 0))
                              )
                            }
                            className="w-full rounded-xl border border-gray-300 bg-white px-2 py-2 text-xs font-semibold disabled:opacity-45"
                          >
                            <option value={0}>Dias exatos</option>
                            <option value={1}>±1 dia</option>
                            <option value={2}>±2 dias</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">
                            Classe
                          </label>
                          <select
                            value={cabinClass}
                            onChange={(e) =>
                              setCabinClass(
                                e.target.value as
                                  | "ECONOMY"
                                  | "PREMIUM_ECONOMY"
                                  | "BUSINESS"
                              )
                            }
                            className="w-full rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-semibold"
                          >
                            <option value="ECONOMY">Econômica</option>
                            <option value="PREMIUM_ECONOMY">Premium</option>
                            <option value="BUSINESS">Executiva</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">
                            Adultos (12+)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={9}
                            value={adults}
                            onChange={(e) =>
                              setAdults(Math.max(1, Number(e.target.value) || 1))
                            }
                            className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-mono font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">
                            Idades Menores
                          </label>
                          <input
                            type="text"
                            value={childrenAgesInput}
                            onChange={(e) => setChildrenAgesInput(e.target.value)}
                            placeholder="Ex: 5, 1"
                            className="w-full rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-mono"
                          />
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong>Como funciona:</strong> varre os valores de todos os dias válidos do mês em dinheiro para descobrir o{" "}
                          <strong>melhor par de ida e volta</strong> e, em seguida, cota automaticamente as{" "}
                          <strong>milhas, cias parceiras e tabelas fixas</strong> nessa melhor data!
                        </span>
                        {departureDate && (
                          <span className="font-mono text-[11px] font-bold text-[#172C3B]">
                            Data ativa na proposta: {departureDate}
                            {tripType === "ROUND_TRIP" && returnDate
                              ? ` → ${returnDate}`
                              : ""}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Opção de Cotação Somente em Milhas (Consumo de Milhas Próprias do Cliente) + Seleção de Cia/Programa */}
                  <div
                    className={`rounded-xl border p-3.5 transition space-y-3 text-xs ${
                      milesOnlyMode
                        ? "border-2 border-indigo-400 bg-indigo-50/60"
                        : "border-gray-200 bg-[#FAF8F5]/70"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-start sm:items-center gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={milesOnlyMode}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setMilesOnlyMode(checked);
                          }}
                          className="mt-0.5 sm:mt-0 w-4 h-4 rounded accent-indigo-700 cursor-pointer"
                        />
                        <div>
                          <span className="font-extrabold text-[#172C3B] text-xs">
                            Cotar somente em milhas (consumo de milhas próprias do cliente)
                          </span>
                          <p className="text-[11px] text-gray-600 mt-0.5">
                            Pula consultas em dinheiro, ignora filtro de teto comercial vs. cia e ordena pelo{" "}
                            <strong>menor consumo de milhas + taxas de embarque</strong> nas cias escolhidas.
                          </p>
                        </div>
                      </label>

                      {milesOnlyMode && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-700 text-white text-[11px] font-extrabold shrink-0">
                          <span>🎯</span>
                          <span>
                            {selectedMilesPrograms.length > 0
                              ? `${selectedMilesPrograms.length} programa(s) • ~${
                                  selectedMilesPrograms.length *
                                  (tripType === "ROUND_TRIP" ? 2 : 1)
                                } créd. (0 em dinheiro)`
                              : "Automático da rota (0 chamadas em dinheiro)"}
                          </span>
                        </span>
                      )}
                    </div>

                    {milesOnlyMode && (
                      <div className="rounded-xl bg-white border border-indigo-200 p-3 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-2">
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-950">
                            Selecione qual(is) Cia(s) / Programa(s) deseja cotar:
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedMilesPrograms([
                                  ...BRAZIL_MILES_PROGRAM_CODES,
                                ])
                              }
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 text-[10px] font-extrabold transition"
                            >
                              🇧🇷 Principais Brasil (LATAM, Smiles, Azul)
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedMilesPrograms([])}
                              className={`px-2.5 py-1 rounded-lg border text-[10px] font-extrabold transition ${
                                selectedMilesPrograms.length === 0
                                  ? "bg-[#172C3B] border-[#172C3B] text-white"
                                  : "bg-gray-50 hover:bg-gray-100 border-gray-300 text-gray-700"
                              }`}
                            >
                              ✨ Todas Elegíveis da Rota (Auto)
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedMilesPrograms(
                                  MILES_PROGRAMS_CATALOG.map((p) => p.code)
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-gray-50 hover:bg-gray-100 border border-gray-300 text-gray-700 text-[10px] font-bold transition"
                            >
                              Marcar Todas ({MILES_PROGRAMS_CATALOG.length})
                            </button>
                          </div>
                        </div>

                        {/* Grupo 1: Programas Nacionais & Interline Brasil */}
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-gray-500">
                            Programas Brasil & Interline
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                            {MILES_PROGRAMS_CATALOG.filter(
                              (p) => p.group === "BRASIL"
                            ).map((prog) => {
                              const checked = selectedMilesPrograms.includes(
                                prog.code
                              );
                              return (
                                <label
                                  key={prog.code}
                                  title={prog.airlinesHint}
                                  className={`flex items-start gap-2 rounded-xl border px-2.5 py-2 cursor-pointer transition select-none ${
                                    checked
                                      ? "border-indigo-600 bg-indigo-50/90 text-indigo-950 ring-1 ring-indigo-500/30"
                                      : "border-gray-200 bg-white hover:border-indigo-300 text-gray-800"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => {
                                      setSelectedMilesPrograms((prev) =>
                                        prev.includes(prog.code)
                                          ? prev.filter((c) => c !== prog.code)
                                          : [...prev, prog.code]
                                      );
                                    }}
                                    className="mt-0.5 accent-indigo-700 w-3.5 h-3.5 shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-extrabold text-[11px] leading-tight">
                                      {prog.label}
                                    </div>
                                    <div className="text-[10px] text-gray-500 truncate">
                                      {prog.airlinesHint}
                                    </div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>

                        {/* Grupo 2: Programas Internacionais & Alianças */}
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-gray-500">
                            Programas Internacionais & Parceiras de Aliança
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                            {MILES_PROGRAMS_CATALOG.filter(
                              (p) => p.group === "INTERNACIONAL"
                            ).map((prog) => {
                              const checked = selectedMilesPrograms.includes(
                                prog.code
                              );
                              return (
                                <label
                                  key={prog.code}
                                  title={prog.airlinesHint}
                                  className={`flex items-start gap-2 rounded-xl border px-2.5 py-1.5 cursor-pointer transition select-none ${
                                    checked
                                      ? "border-indigo-600 bg-indigo-50/90 text-indigo-950 ring-1 ring-indigo-500/30"
                                      : "border-gray-200 bg-white hover:border-indigo-300 text-gray-800"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => {
                                      setSelectedMilesPrograms((prev) =>
                                        prev.includes(prog.code)
                                          ? prev.filter((c) => c !== prog.code)
                                          : [...prev, prog.code]
                                      );
                                    }}
                                    className="mt-0.5 accent-indigo-700 w-3.5 h-3.5 shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-bold text-[11px] leading-tight">
                                      {prog.label}
                                    </div>
                                    <div className="text-[10px] text-gray-500 truncate">
                                      {prog.airlinesHint}
                                    </div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={searchingFlights || searchingSelfTransfer}
                      onClick={() =>
                        dateSearchMode === "FLEXIBLE_MONTH"
                          ? handleRunFlexibleMonthSearch(true)
                          : handleRunFlightSearch(true)
                      }
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-white text-xs font-extrabold transition shadow-sm disabled:opacity-60"
                    >
                      <Search className="w-4 h-4 text-[#BD9472]" />
                      <span>
                        {searchingFlights
                          ? dateSearchMode === "FLEXIBLE_MONTH"
                            ? "Avaliando mês e cotando milhas..."
                            : "Cotando voos nas APIs..."
                          : dateSearchMode === "FLEXIBLE_MONTH"
                          ? "Avaliar Melhor Data no Mês & Cotar Milhas"
                          : "Realizar Cotação Ao Vivo (APIs Reais)"}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={searchingFlights || searchingSelfTransfer}
                      onClick={() =>
                        dateSearchMode === "FLEXIBLE_MONTH"
                          ? handleRunFlexibleMonthSearch(false)
                          : handleRunFlightSearch(false)
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#FAF8F5] border border-gray-300 hover:border-[#BD9472] text-[#172C3B] text-xs font-bold transition disabled:opacity-60"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#BD9472]" />
                      <span>Cotação Rápida (Cache / 0 Créditos)</span>
                    </button>

                    {/* Botão & Controles do Motor Inteligente de Conexão por Conta (Mín. 3h) */}
                    <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50/80 px-2.5 py-1.5">
                      <button
                        type="button"
                        disabled={searchingFlights || searchingSelfTransfer}
                        onClick={handleRunSelfTransferSearch}
                        title="Pesquisa 2 trechos independentes via hubs estratégicos com margem mínima segura de 3h+ e filtra opções mais baratas que o bilhete único"
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold transition shadow-2xs disabled:opacity-60"
                      >
                        <Plane className="w-3.5 h-3.5" />
                        <span>
                          {searchingSelfTransfer
                            ? "Calculando Conexão por Conta..."
                            : `Buscar Conexão por Conta (Mín. ${selfTransferMinHours}h)`}
                        </span>
                      </button>
                      <select
                        aria-label="Margem mínima entre voos na conexão por conta"
                        value={selfTransferMinHours}
                        onChange={(e) =>
                          setSelfTransferMinHours(Math.max(3, Number(e.target.value) || 3))
                        }
                        className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] font-bold text-amber-950"
                      >
                        <option value={3}>Margem ≥ 3h (Padrão)</option>
                        <option value={4}>Margem ≥ 4h (c/ Bagagem/Imigração)</option>
                        <option value={5}>Margem ≥ 5h (Folga Extra)</option>
                      </select>
                      <select
                        aria-label="Hub de conexão por conta"
                        value={selfTransferCustomHub}
                        onChange={(e) => setSelfTransferCustomHub(e.target.value)}
                        className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] font-bold text-amber-950"
                      >
                        <option value="AUTO">Hubs Inteligentes (Auto)</option>
                        <option value="GRU">Via GRU (Guarulhos)</option>
                        <option value="VCP">Via VCP (Campinas)</option>
                        <option value="BSB">Via BSB (Brasília)</option>
                        <option value="CNF">Via CNF (Confins)</option>
                        <option value="GIG">Via GIG (Galeão)</option>
                        <option value="MIA">Via MIA (Miami)</option>
                        <option value="MCO">Via MCO (Orlando)</option>
                        <option value="PTY">Via PTY (Panamá)</option>
                        <option value="LIS">Via LIS (Lisboa)</option>
                        <option value="MAD">Via MAD (Madrid)</option>
                      </select>
                    </div>
                  </div>

                  {isRestoredSnapshot &&
                    !searchingFlights &&
                    (outboundOffers.length > 0 ||
                      Object.keys(realCalendarPrices).length > 0) && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="font-extrabold flex items-center gap-1.5">
                            <RefreshCw className="w-3.5 h-3.5 text-amber-700" />
                            <span>
                              Última pesquisa restaurada para consulta
                              {lastSearchSavedAt
                                ? ` (${formatSavedAtLabel(lastSearchSavedAt)})`
                                : ""}{" "}
                              — 0 créditos de API consumidos
                            </span>
                          </div>
                          <div className="text-[11px] text-amber-800">
                            Você pode consultar todos os voos e dias cotados livremente. Quando for fechar/emitir a compra, clique em <strong>Revalidar Valores Ao Vivo</strong> para confirmar disponibilidade atualizada.
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={searchingFlights}
                          onClick={() => handleRunFlightSearch(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#172C3B] hover:bg-[#0E1B24] text-white text-[11px] font-extrabold transition shrink-0"
                        >
                          <RefreshCw className="w-3 h-3 text-[#BD9472]" />
                          <span>Revalidar Valores Ao Vivo</span>
                        </button>
                      </div>
                    )}

                  {searchFeedback && (
                    <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-semibold">
                      {searchFeedback}
                    </div>
                  )}

                  {/* Ranking das Melhores Datas Flexíveis Encontradas no Mês */}
                  {flexibleRankedPairs.length > 0 && (
                    <div className="rounded-2xl border border-emerald-300 bg-emerald-50/60 p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-extrabold text-emerald-950 flex flex-wrap items-center gap-1.5">
                          <Calendar className="w-4 h-4 text-emerald-700" />
                          <span>
                            Melhores Datas Identificadas no Mês (
                            {flexibleRankedPairs.length} combinações avaliadas em valor)
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-emerald-900 font-semibold">
                          {flexibleMonthAverageBrl > 0 && (
                            <span>
                              Média do mês:{" "}
                              <strong className="font-mono">
                                {formatBRL(flexibleMonthAverageBrl)}
                              </strong>
                            </span>
                          )}
                          {flexibleMonthHighestBrl > 0 && (
                            <span>
                              Pico do mês:{" "}
                              <strong className="font-mono">
                                {formatBRL(flexibleMonthHighestBrl)}
                              </strong>
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-emerald-900">
                        A <strong>1ª opção mais barata</strong> já foi cotada em milhas abaixo. Clique em qualquer outra combinação do ranking se o cliente preferir viajar em outro dia da semana:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                        {flexibleRankedPairs.slice(0, 8).map((pair, idx) => {
                          const isCurrentActive =
                            pair.outboundDate === departureDate &&
                            (tripType === "ONE_WAY" ||
                              !pair.returnDate ||
                              pair.returnDate === returnDate);
                          const depBr = `${pair.outboundDate.slice(8, 10)}/${pair.outboundDate.slice(5, 7)}`;
                          const retBr = pair.returnDate
                            ? `${pair.returnDate.slice(8, 10)}/${pair.returnDate.slice(5, 7)}`
                            : "";
                          return (
                            <button
                              key={`${pair.outboundDate}-${pair.returnDate || "OW"}`}
                              type="button"
                              disabled={searchingFlights}
                              onClick={() => {
                                setDepartureDate(pair.outboundDate);
                                if (pair.returnDate) setReturnDate(pair.returnDate);
                                void handleRunFlightSearch(
                                  true,
                                  pair.outboundDate,
                                  pair.returnDate
                                );
                              }}
                              className={`rounded-xl border p-2.5 text-left transition flex items-center justify-between gap-2 text-xs ${
                                isCurrentActive
                                  ? "bg-[#172C3B] border-[#172C3B] text-white shadow-sm"
                                  : pair.isCheapestInMonth
                                  ? "bg-white border-emerald-400 hover:bg-emerald-50 text-slate-900"
                                  : "bg-white border-gray-200 hover:border-[#BD9472] text-slate-800"
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-mono font-extrabold flex items-center gap-1">
                                  <span
                                    className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                                      isCurrentActive
                                        ? "bg-[#BD9472] text-[#0E1B24]"
                                        : idx === 0
                                        ? "bg-emerald-600 text-white"
                                        : "bg-gray-100 text-gray-700"
                                    }`}
                                  >
                                    {idx + 1}º
                                  </span>
                                  <span>
                                    {depBr}
                                    {retBr ? ` → ${retBr}` : ""}
                                  </span>
                                </div>
                                <div
                                  className={`text-[10px] mt-0.5 ${
                                    isCurrentActive
                                      ? "text-[#E8E2D9]/85"
                                      : "text-gray-500"
                                  }`}
                                >
                                  {tripType === "ROUND_TRIP"
                                    ? `${pair.stayDays} dias no destino`
                                    : "Somente ida"}
                                  {pair.savingsVsMonthAverageBrl > 0
                                    ? ` • -${formatBRL(pair.savingsVsMonthAverageBrl)} vs média`
                                    : ""}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div
                                  className={`font-mono font-black text-xs ${
                                    isCurrentActive
                                      ? "text-emerald-300"
                                      : "text-emerald-700"
                                  }`}
                                >
                                  {formatBRL(pair.cashReferencePriceBrl)}
                                </div>
                                <div
                                  className={`text-[9px] font-semibold ${
                                    isCurrentActive
                                      ? "text-[#BD9472]"
                                      : "text-slate-500"
                                  }`}
                                >
                                  {isCurrentActive ? "✓ Cotada abaixo" : "Cotar milhas"}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Calendário Real do Mês (100% preços reais, sem estimativa fictícia) */}
                  {(Object.keys(realCalendarPrices).length > 0 ||
                    outboundOffers.length > 0) && (
                    <AttendantMonthlyCalendar
                      selectedDate={departureDate}
                      origin={origin}
                      destination={destination}
                      paidSeatsCount={Math.max(
                        1,
                        adults + parsedChildrenAges.filter((a) => a >= 2).length
                      )}
                      realPricesByDate={realCalendarPrices}
                      loading={searchingFlights}
                      scanningRange={scanningNearbyDays}
                      scanProgressText={scanProgressText}
                      onSelectDate={handleSelectCalendarDate}
                      onScanNearbyDays={handleScanNearbyDays}
                    />
                  )}

                  {/* Painel de Resultados: Motor Inteligente de Conexão por Conta (Margem Segura >= 3h) */}
                  {selfTransferResult && (
                    <div className="rounded-2xl border-2 border-amber-400 bg-amber-50/70 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="text-xs font-extrabold text-amber-950 flex flex-wrap items-center gap-1.5">
                            <Plane className="w-4 h-4 text-amber-700" />
                            <span>
                              Conexões Inteligentes por Conta (Margem Segura ≥{" "}
                              {Math.round(selfTransferResult.minLayoverMinutes / 60)}h)
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-white border border-amber-300 font-mono text-[11px] text-amber-900">
                              Hubs avaliados:{" "}
                              {selfTransferResult.hubsEvaluated
                                .map((h) => `${h.iata} (${h.city})`)
                                .join(" • ") || "—"}
                            </span>
                          </div>
                          <div className="text-[11px] text-amber-900">
                            Combina 2 bilhetes independentes no mesmo aeroporto de conexão respeitando janela mínima de{" "}
                            <strong>
                              {Math.round(selfTransferResult.minLayoverMinutes / 60)}h00
                            </strong>{" "}
                            para desembarque, retirada e eventual redespacho de bagagem.
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {(selfTransferResult.cheaperOutboundCombinations.length > 0 ||
                            selfTransferResult.cheaperReturnCombinations.length > 0) && (
                            <button
                              type="button"
                              onClick={() => {
                                const bestOut =
                                  selfTransferResult.cheaperOutboundCombinations[0] ||
                                  selectedSelfTransferOut ||
                                  null;
                                const bestRet =
                                  tripType === "ROUND_TRIP"
                                    ? selfTransferResult.cheaperReturnCombinations[0] ||
                                      selectedSelfTransferRet ||
                                      null
                                    : null;
                                applySelfTransferToEtapa3(bestOut, bestRet);
                                setFeedbackMsg(
                                  "Melhor combinação de Conexão por Conta aplicada automaticamente na Etapa 3!"
                                );
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-extrabold transition"
                            >
                              ✓ Aplicar Melhor Economia na Etapa 3
                            </button>
                          )}
                          {(selfTransferResult.outboundCombinations.length >
                            selfTransferResult.cheaperOutboundCombinations.length ||
                            selfTransferResult.returnCombinations.length >
                              selfTransferResult.cheaperReturnCombinations.length) && (
                            <button
                              type="button"
                              onClick={() => setSelfTransferShowAll((prev) => !prev)}
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 hover:border-amber-500 text-amber-950 text-[11px] font-bold transition"
                            >
                              {selfTransferShowAll
                                ? "Mostrar apenas mais baratas"
                                : "Ver todas encontradas"}
                            </button>
                          )}
                        </div>
                      </div>

                      {(() => {
                        const visibleOut = selfTransferShowAll
                          ? selfTransferResult.outboundCombinations
                          : selfTransferResult.cheaperOutboundCombinations;
                        const visibleRet = selfTransferShowAll
                          ? selfTransferResult.returnCombinations
                          : selfTransferResult.cheaperReturnCombinations;

                        if (visibleOut.length === 0 && visibleRet.length === 0) {
                          return (
                            <div className="rounded-xl bg-white border border-amber-200 p-3 text-xs text-slate-700">
                              Nenhuma conexão por conta com margem ≥{" "}
                              {Math.round(selfTransferResult.minLayoverMinutes / 60)}h ficou mais barata que o bilhete único atual. O bilhete único já é a opção mais vantajosa nesta data!
                            </div>
                          );
                        }

                        const renderComboCard = (
                          combo: SelfTransferCombination,
                          isReturnLeg: boolean
                        ) => {
                          const isSelected = isReturnLeg
                            ? selectedSelfTransferRet?.id === combo.id
                            : selectedSelfTransferOut?.id === combo.id;
                          const nextDayLeg2 = combo.leg2DateIso > combo.leg1DateIso;
                          return (
                            <div
                              key={combo.id}
                              className={`rounded-xl border p-3 transition space-y-2 text-xs ${
                                isSelected
                                  ? "border-emerald-600 bg-emerald-50/80 ring-2 ring-emerald-500/30"
                                  : "border-amber-200 bg-white hover:border-amber-400"
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5 font-extrabold text-[#172C3B]">
                                    <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 text-[10px] font-mono">
                                      Via {combo.hubIata} ({combo.hubCity})
                                    </span>
                                    <span>
                                      {combo.departureTimeLabel} →{" "}
                                      {combo.finalArrivalTimeLabel}
                                    </span>
                                    <span className="text-[10px] font-mono text-slate-500">
                                      (Total {combo.totalJourneyFormatted})
                                    </span>
                                    {combo.savingsVsBaselineBrl > 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-extrabold">
                                        Economiza {formatBRL(combo.savingsVsBaselineBrl)} vs. bilhete único
                                      </span>
                                    )}
                                    {isSelected && (
                                      <span className="px-1.5 py-0.5 rounded bg-[#172C3B] text-white text-[9px] font-extrabold uppercase">
                                        ✓ Na Etapa 3
                                      </span>
                                    )}
                                  </div>

                                  {/* Trecho 1 */}
                                  <div className="text-[11px] text-slate-700 font-mono">
                                    <strong>1º Voo:</strong>{" "}
                                    {combo.leg1.operatingAirlineName} •{" "}
                                    <span className="text-orange-700 font-bold">
                                      {combo.leg1.flightNumber}
                                    </span>{" "}
                                    ({combo.leg1.departureTime} → {combo.leg1.arrivalTime}) •{" "}
                                    {formatBRL(
                                      combo.leg1.pricingBreakdown.singFinalSalePriceTotal
                                    )}
                                  </div>

                                  {/* Janela de Conexão Segura */}
                                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-900">
                                    <span>
                                      ⏱️ Margem em {combo.hubIata}:{" "}
                                      {combo.layoverFormatted}
                                    </span>
                                    <span>•</span>
                                    <span>Retirar/redespachar bagagem se houver</span>
                                  </div>

                                  {/* Trecho 2 */}
                                  <div className="text-[11px] text-slate-700 font-mono">
                                    <strong>2º Voo:</strong>{" "}
                                    {combo.leg2.operatingAirlineName} •{" "}
                                    <span className="text-orange-700 font-bold">
                                      {combo.leg2.flightNumber}
                                    </span>{" "}
                                    ({combo.leg2.departureTime} → {combo.leg2.arrivalTime}
                                    {nextDayLeg2 ? ` em ${combo.leg2DateIso}` : ""}) •{" "}
                                    {formatBRL(
                                      combo.leg2.pricingBreakdown.singFinalSalePriceTotal
                                    )}
                                  </div>

                                  <div className="text-[10px] text-slate-500">
                                    {combo.totalMilesRequired > 0
                                      ? `${combo.totalMilesRequired.toLocaleString(
                                          "pt-BR"
                                        )} milhas somadas • `
                                      : ""}
                                    Custo total:{" "}
                                    {formatBRL(combo.totalMilesCostWithTaxesBrl)} • Ref. Cias:{" "}
                                    {formatBRL(combo.totalAirlineDirectCashBrl)}
                                  </div>
                                </div>

                                <div className="text-right shrink-0 space-y-1.5">
                                  <div className="font-mono font-black text-sm text-emerald-700">
                                    {formatBRL(combo.totalSingPriceBrl)}
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-600">
                                    {formatBRL(combo.singPricePerPersonAvgBrl)}/pax
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isReturnLeg) {
                                        applySelfTransferToEtapa3(
                                          selectedSelfTransferOut,
                                          combo
                                        );
                                      } else {
                                        applySelfTransferToEtapa3(
                                          combo,
                                          selectedSelfTransferRet
                                        );
                                      }
                                    }}
                                    className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition ${
                                      isSelected
                                        ? "bg-emerald-700 text-white"
                                        : "bg-[#172C3B] hover:bg-[#0E1B24] text-white"
                                    }`}
                                  >
                                    {isSelected
                                      ? "✓ Aplicado"
                                      : isReturnLeg
                                      ? "Usar na Volta (Etapa 3)"
                                      : "Usar na Ida (Etapa 3)"}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        };

                        return (
                          <div
                            className={`grid grid-cols-1 ${
                              tripType === "ROUND_TRIP" && visibleRet.length > 0
                                ? "lg:grid-cols-2"
                                : ""
                            } gap-3`}
                          >
                            {visibleOut.length > 0 && (
                              <div className="space-y-2">
                                <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-950">
                                  Conexão por Conta — IDA ({origin} → Hub → {destination})
                                </div>
                                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                                  {visibleOut.map((c) => renderComboCard(c, false))}
                                </div>
                              </div>
                            )}
                            {tripType === "ROUND_TRIP" && visibleRet.length > 0 && (
                              <div className="space-y-2">
                                <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-950">
                                  Conexão por Conta — VOLTA ({destination} → Hub → {origin})
                                </div>
                                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                                  {visibleRet.map((c) => renderComboCard(c, true))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Inteligência de Tabelas Fixas / Sweet Spots (Acordos entre Cias) */}
                  {fixedAwardOpps.length > 0 && (
                    <div className="rounded-2xl border border-amber-300 bg-amber-50/75 p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-amber-600" />
                          <span>
                            Inteligência de Tabelas Fixas (Acordos entre Cias) —{" "}
                            {fixedAwardOpps.filter((o) => o.isSweetSpot).length > 0
                              ? "Sweet Spot Detectado!"
                              : "Referência de Emissão Parceira"}
                          </span>
                        </div>
                        <span className="text-[10px] font-semibold text-amber-800">
                          Uso interno • Conferir assento parceiro antes de fechar
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {fixedAwardOpps.slice(0, 4).map((opp) => (
                          <div
                            key={opp.rule.id}
                            className={`rounded-xl p-3 border text-xs flex items-start justify-between gap-2 ${
                              opp.isSweetSpot && opp.potentialSavingsBrl > 0
                                ? "bg-emerald-50 border-emerald-300"
                                : "bg-white border-amber-200"
                            }`}
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="font-extrabold text-slate-900 flex flex-wrap items-center gap-1.5">
                                <span>{opp.rule.programName}</span>
                                {opp.isSweetSpot && opp.potentialSavingsBrl > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold uppercase">
                                    Economiza ~{formatBRL(opp.potentialSavingsBrl)}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-600">
                                Opera: <strong>{opp.rule.operatingPartners}</strong>
                                {opp.rule.seasonLabel ? ` • ${opp.rule.seasonLabel}` : ""}
                              </div>
                              <div className="text-[10px] font-mono text-slate-500">
                                {opp.totalMilesRequired.toLocaleString("pt-BR")} mi (
                                {opp.rule.milesPerLegPerPax.toLocaleString("pt-BR")}/trecho) × R${" "}
                                {opp.mileCostPerThousandApplied.toFixed(2)} + taxas est.{" "}
                                {formatBRL(opp.estimatedTaxesBrl)}
                              </div>
                            </div>
                            <div className="text-right shrink-0 space-y-1">
                              <div className="font-mono font-black text-sm text-slate-900">
                                ~{formatBRL(opp.estimatedTotalCostBrl)}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setAirline(`${opp.rule.programName} (${opp.rule.operatingPartners})`);
                                  setTotalMilesRequired(String(opp.totalMilesRequired));
                                  setMilesCostTotal(String(opp.estimatedTotalCostBrl));
                                  setFeedbackMsg(
                                    `Referência Tabela Fixa "${opp.rule.programName}" aplicada (${opp.totalMilesRequired.toLocaleString(
                                      "pt-BR"
                                    )} mi • Custo est. ${formatBRL(
                                      opp.estimatedTotalCostBrl
                                    )}). Confirme disponibilidade de assento parceiro antes de enviar ao cliente.`
                                  );
                                }}
                                className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold"
                              >
                                Aplicar Referência
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Seleção Visual dos Voos Retornados */}
                  {outboundOffers.length > 0 && (
                    <div className="space-y-3 pt-2">
                      {costOptimizationPlan?.active && (
                        <div className="rounded-xl bg-emerald-50/90 border border-emerald-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
                          <div className="space-y-1">
                            <div className="font-extrabold flex flex-wrap items-center gap-1.5">
                              <span>
                                Busca Inteligente (Parceiras + Cias Locais + Tabelas Fixas) •{" "}
                                {costOptimizationPlan.selectedPrograms.length} programa(s) consultado(s)
                                {costOptimizationPlan.estimatedCreditsSaved > 0
                                  ? ` (~${costOptimizationPlan.estimatedCreditsSaved} crédito(s) poupado(s))`
                                  : ""}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {costOptimizationPlan.selectedPrograms.map((prog) => {
                                const reason = costOptimizationPlan.programReasons?.[prog];
                                return (
                                  <span
                                    key={prog}
                                    title={reason || prog}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-emerald-200 text-[11px] text-emerald-950"
                                  >
                                    <strong className="font-mono">{prog}</strong>
                                    {reason ? (
                                      <span className="text-[10px] text-emerald-700">
                                        • {reason}
                                      </span>
                                    ) : null}
                                  </span>
                                );
                              })}
                            </div>
                            {Array.isArray(costOptimizationPlan.learnedRoutePaths) &&
                              costOptimizationPlan.learnedRoutePaths.length > 0 && (
                                <div className="text-[11px] text-emerald-900 pt-0.5 flex flex-wrap items-center gap-1.5">
                                  <strong>🧠 Caminhos mais baratos aprendidos neste trecho:</strong>
                                  {costOptimizationPlan.learnedRoutePaths
                                    .slice(0, 3)
                                    .map((lp, idx) => (
                                      <span
                                        key={`${lp.gateway}-${lp.program}`}
                                        className="px-2 py-0.5 rounded bg-emerald-100/80 border border-emerald-300 font-mono text-[10px] text-emerald-950"
                                      >
                                        {idx + 1}º {getMilesProgramLabel(lp.program)} (~
                                        {formatBRL(lp.avgCostPerPaxBrl)}/pax
                                        {lp.bestOperatingCarrier
                                          ? ` • voando ${lp.bestOperatingCarrier}`
                                          : ""}
                                        {lp.winsAsCheapestCount > 0
                                          ? ` • ${lp.winsAsCheapestCount}x campeão`
                                          : ""}
                                        )
                                      </span>
                                    ))}
                                </div>
                              )}
                            {Array.isArray(
                              costOptimizationPlan.sharedCurrenciesActive
                            ) &&
                              costOptimizationPlan.sharedCurrenciesActive.length >
                                0 && (
                                <div className="text-[10px] text-indigo-900 font-semibold">
                                  💱 Moeda compartilhada 1:1 ativa:{" "}
                                  {costOptimizationPlan.sharedCurrenciesActive.join(
                                    " | "
                                  )}
                                </div>
                              )}
                          </div>
                          {costOptimizationPlan.skippedPrograms.length > 0 && (
                            <button
                              type="button"
                              disabled={searchingFlights}
                              onClick={() =>
                                handleRunFlightSearch(
                                  true,
                                  undefined,
                                  undefined,
                                  { expandAllPrograms: true }
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#172C3B] hover:bg-[#0E1B24] text-white text-[11px] font-extrabold transition shrink-0 disabled:opacity-60"
                            >
                              <Sparkles className="w-3 h-3 text-[#BD9472]" />
                              <span>
                                Consultar demais programas (+
                                {costOptimizationPlan.skippedPrograms.length})
                              </span>
                            </button>
                          )}
                        </div>
                      )}

                      {tripType === "ROUND_TRIP" && returnOffers.length > 0 && (
                        <div className="rounded-xl bg-sky-50/75 border border-sky-200 px-3 py-2 text-[11px] font-semibold text-sky-950 flex flex-wrap items-center gap-1.5">
                          <span>✈️</span>
                          <span>
                            <strong>Combinação Livre de Cias:</strong> Ida e Volta são 100% independentes — você pode selecionar uma cia/programa na Ida e outra diferente na Volta.
                          </span>
                        </div>
                      )}

                    <div
                      className={`grid grid-cols-1 ${
                        tripType === "ROUND_TRIP" && returnOffers.length > 0
                          ? "lg:grid-cols-2"
                          : ""
                      } gap-4`}
                    >
                      {/* Lista de Voos de Ida */}
                      <div className="space-y-2">
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#172C3B]">
                          Selecione o Voo de Ida ({origin} → {destination})
                          {selectedOutboundAirlineFilter !== "ALL"
                            ? ` • ${selectedOutboundAirlineFilter}`
                            : ""}
                        </div>

                        {availableOutboundAirlines.length > 0 && (
                          <div
                            role="radiogroup"
                            aria-label="Filtrar voos de ida por companhia aérea"
                            className="rounded-xl bg-[#FAF8F5] border border-gray-200 p-2 flex flex-wrap items-center gap-1.5"
                          >
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#172C3B] mr-0.5">
                              Cias na Ida:
                            </span>
                            <label
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                                selectedOutboundAirlineFilter === "ALL"
                                  ? "bg-[#172C3B] border-[#172C3B] text-white shadow-2xs"
                                  : "bg-white border-gray-300 text-gray-700 hover:border-[#BD9472]"
                              }`}
                            >
                              <input
                                type="radio"
                                name="attendant-outbound-airline-filter"
                                value="ALL"
                                checked={selectedOutboundAirlineFilter === "ALL"}
                                onChange={() =>
                                  setSelectedOutboundAirlineFilter("ALL")
                                }
                                className="accent-[#BD9472] w-3 h-3"
                              />
                              <span>Todas ({outboundOffers.length})</span>
                            </label>

                            {availableOutboundAirlines.map((air) => {
                              const isChecked =
                                selectedOutboundAirlineFilter === air.name;
                              return (
                                <label
                                  key={air.name}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                                    isChecked
                                      ? "bg-[#172C3B] border-[#172C3B] text-white shadow-2xs"
                                      : "bg-white border-gray-300 text-gray-800 hover:border-[#BD9472]"
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name="attendant-outbound-airline-filter"
                                    value={air.name}
                                    checked={isChecked}
                                    onChange={() => {
                                      setSelectedOutboundAirlineFilter(air.name);
                                      const bestOut =
                                        outboundOffers.find(
                                          (o) =>
                                            o.id === selectedOutboundOfferId &&
                                            o.operatingAirlineName === air.name
                                        ) ||
                                        outboundOffers.find(
                                          (o) =>
                                            o.operatingAirlineName === air.name
                                        ) ||
                                        null;
                                      // Mantém a Volta selecionada intacta (não atrela Ida e Volta à mesma cia!)
                                      const currentRet =
                                        tripType === "ROUND_TRIP"
                                          ? returnOffers.find(
                                              (r) =>
                                                r.id === selectedReturnOfferId
                                            ) ||
                                            returnOffers[0] ||
                                            null
                                          : null;
                                      if (bestOut) {
                                        setSelectedSelfTransferOut(null);
                                        setSelectedOutboundOfferId(bestOut.id);
                                        if (!selectedSelfTransferRet) {
                                          applySelectedOffersToPricing(
                                            bestOut,
                                            currentRet
                                          );
                                        }
                                      }
                                    }}
                                    className="accent-[#BD9472] w-3 h-3"
                                  />
                                  <span>{air.name}</span>
                                  <span
                                    className={`font-mono text-[10px] ${
                                      isChecked
                                        ? "text-[#BD9472]"
                                        : milesOnlyMode
                                        ? "text-indigo-700"
                                        : "text-emerald-700"
                                    }`}
                                  >
                                    ({air.count} •{" "}
                                    {milesOnlyMode && air.lowestMiles > 0
                                      ? `${air.lowestMiles.toLocaleString(
                                          "pt-BR"
                                        )} mi`
                                      : formatBRL(air.lowestBrl)}
                                    )
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                          {filteredOutboundOffers.slice(0, 25).map((o) => {
                            const selected = selectedOutboundOfferId === o.id;
                            const selectOutboundCard = () => {
                              setSelectedSelfTransferOut(null);
                              setSelectedOutboundOfferId(o.id);
                              if (selectedSelfTransferRet) {
                                // Mantém a Volta por Conta caso esteja selecionada, trocando apenas a Ida p/ bilhete único
                                const outMiles = o.pricingBreakdown.totalMilesRequired || 0;
                                const outCost = o.pricingBreakdown.totalMilesCostWithTaxes || 0;
                                const outSing = o.pricingBreakdown.singFinalSalePriceTotal || 0;
                                const outDirect =
                                  o.pricingBreakdown.airlineDirectCashPriceTotal || outSing;
                                setAirline(o.operatingAirlineName);
                                setFlightCode(o.flightNumber);
                                setOutboundDepartureTime(o.departureTime);
                                setOutboundArrivalTime(o.arrivalTime);
                                setTotalMilesRequired(
                                  String(Math.round(outMiles + selectedSelfTransferRet.totalMilesRequired))
                                );
                                setMilesCostTotal(
                                  String(
                                    Math.round(
                                      (outCost + selectedSelfTransferRet.totalMilesCostWithTaxesBrl) * 100
                                    ) / 100
                                  )
                                );
                                setSingTotalPrice(
                                  String(
                                    Math.round(
                                      (outSing + selectedSelfTransferRet.totalSingPriceBrl) * 100
                                    ) / 100
                                  )
                                );
                                setAirlineDirectReferencePrice(
                                  String(
                                    Math.round(
                                      (outDirect + selectedSelfTransferRet.totalAirlineDirectCashBrl) * 100
                                    ) / 100
                                  )
                                );
                              } else {
                                const ret =
                                  tripType === "ROUND_TRIP"
                                    ? returnOffers.find(
                                        (r) => r.id === selectedReturnOfferId
                                      ) ||
                                      returnOffers[0] ||
                                      null
                                    : null;
                                applySelectedOffersToPricing(o, ret);
                              }
                            };
                            const outCoPay = Number(
                              o.pricingBreakdown.cashCoPayTotalBrl || 0
                            );
                            return (
                              <div
                                key={o.id}
                                role="button"
                                tabIndex={0}
                                onClick={selectOutboundCard}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    selectOutboundCard();
                                  }
                                }}
                                className={`w-full text-left cursor-pointer rounded-xl border p-3 transition flex flex-wrap items-start justify-between gap-2 text-xs ${
                                  selected
                                    ? "border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/30"
                                    : "border-gray-200 bg-white hover:border-[#BD9472]"
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="font-extrabold text-[#172C3B] flex flex-wrap items-center gap-1.5">
                                    <span>{o.operatingAirlineName} •</span>
                                    <span className="font-mono text-orange-600">
                                      {o.flightNumber}
                                    </span>
                                    {Number(
                                      o.pricingBreakdown.totalMilesRequired || 0
                                    ) > 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-900 text-[9px] font-extrabold">
                                        🎯 {getMilesProgramLabel(o.loyaltyProgram)}
                                      </span>
                                    )}
                                    {o.milesAndMoneyAdvantage?.isBestOverallCost && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold">
                                        ⚡ Melhor Custo: Milhas + Dinheiro
                                      </span>
                                    )}
                                    {o.isSeparateTickets && (
                                      <span className="px-1.5 py-0.5 rounded bg-red-100 border border-red-300 text-red-800 text-[9px] font-extrabold uppercase">
                                        ⚠️ Escala não vinculada
                                      </span>
                                    )}
                                    {(o.baggagePolicy?.checkedBagsIncluded ?? 0) >= 1 ? (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 text-[9px] font-extrabold">
                                        🧳 Inclui {o.baggagePolicy?.checkedBagsIncluded} mala(s) 23kg
                                      </span>
                                    ) : (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[9px] font-bold">
                                        🎒 Mão 10kg (s/ despachada)
                                      </span>
                                    )}
                                    {selected && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold uppercase">
                                        ✓ Selecionado na Etapa 3
                                      </span>
                                    )}
                                  </div>
                                  <div className="font-mono text-[11px] text-gray-700">
                                    {o.departureTime} → {o.arrivalTime} •{" "}
                                    {o.stopsDescription}
                                  </div>
                                  <div className="text-[10px] text-gray-500">
                                    {Number(
                                      o.pricingBreakdown.totalMilesRequired || 0
                                    ) > 0 ? (
                                      <>
                                        <strong>
                                          {Number(
                                            o.pricingBreakdown.totalMilesRequired || 0
                                          ).toLocaleString("pt-BR")}{" "}
                                          milhas
                                          {outCoPay > 0
                                            ? ` + ${formatBRL(outCoPay)} (cia)`
                                            : ""}
                                        </strong>
                                        {Math.max(
                                          1,
                                          adults +
                                            parsedChildrenAges.filter(
                                              (a) => a >= 2
                                            ).length
                                        ) > 1
                                          ? ` (${Math.round(
                                              Number(
                                                o.pricingBreakdown
                                                  .totalMilesRequired || 0
                                              ) /
                                                Math.max(
                                                  1,
                                                  adults +
                                                    parsedChildrenAges.filter(
                                                      (a) => a >= 2
                                                    ).length
                                                )
                                            ).toLocaleString("pt-BR")} mi/pax)`
                                          : ""}{" "}
                                        • Taxas{" "}
                                        {formatBRL(
                                          o.pricingBreakdown.boardingTaxesTotal
                                        )}{" "}
                                        • Custo Sing{" "}
                                        {formatBRL(
                                          o.pricingBreakdown.totalMilesCostWithTaxes
                                        )}
                                      </>
                                    ) : (
                                      <>
                                        Tarifado (Dinheiro) • Custo{" "}
                                        {formatBRL(
                                          o.pricingBreakdown.totalMilesCostWithTaxes
                                        )}
                                      </>
                                    )}
                                  </div>
                                  {renderInteractiveFareOptionsPills("OUTBOUND", o)}
                                </div>
                                <div className="text-right shrink-0">
                                  {milesOnlyMode &&
                                  Number(
                                    o.pricingBreakdown.totalMilesRequired || 0
                                  ) > 0 ? (
                                    <>
                                      <div className="font-mono font-black text-sm text-indigo-800">
                                        {Number(
                                          o.pricingBreakdown.totalMilesRequired
                                        ).toLocaleString("pt-BR")}{" "}
                                        mi
                                      </div>
                                      {outCoPay > 0 && (
                                        <div className="text-[10px] font-mono font-extrabold text-amber-800">
                                          + {formatBRL(outCoPay)} (cia)
                                        </div>
                                      )}
                                      <div className="text-[10px] font-mono font-bold text-gray-700">
                                        + Taxas:{" "}
                                        {formatBRL(
                                          o.pricingBreakdown.boardingTaxesTotal
                                        )}
                                      </div>
                                      <div className="text-[10px] font-mono text-emerald-700">
                                        Ref. Sing:{" "}
                                        {formatBRL(
                                          o.pricingBreakdown.singFinalSalePriceTotal
                                        )}
                                      </div>
                                    </>
                                  ) : (
                                    <>
                                      <div className="font-mono font-black text-sm text-emerald-700">
                                        {formatBRL(
                                          o.pricingBreakdown.singFinalSalePriceTotal
                                        )}
                                      </div>
                                      {Math.max(
                                        1,
                                        adults +
                                          parsedChildrenAges.filter((a) => a >= 2)
                                            .length
                                      ) > 1 && (
                                        <div className="text-[10px] font-mono font-bold text-[#172C3B]">
                                          Total{" "}
                                          {adults +
                                            parsedChildrenAges.filter((a) => a >= 2)
                                              .length}{" "}
                                          pax •{" "}
                                          {formatBRL(
                                            o.pricingBreakdown.singPricePerPersonAvg ||
                                              o.pricingBreakdown
                                                .singFinalSalePriceTotal /
                                                Math.max(
                                                  1,
                                                  adults +
                                                    parsedChildrenAges.filter(
                                                      (a) => a >= 2
                                                    ).length
                                                )
                                          )}
                                          /pax
                                        </div>
                                      )}
                                      <div
                                        className={`text-[10px] ${
                                          o.pricingBreakdown.airlineCashPriceSource ===
                                            "REAL_TARIFADO" ||
                                          o.pricingBreakdown.airlineCashPriceSource ===
                                            "REAL_ECONOMILHA_MONEY" ||
                                          o.pricingBreakdown.airlineCashPriceSource ===
                                            "REAL_GOOGLE_FLIGHTS"
                                            ? "text-gray-500"
                                            : "text-amber-700 font-semibold"
                                        }`}
                                        title={
                                          o.pricingBreakdown.airlineCashPriceSource ===
                                            "REAL_TARIFADO" ||
                                          o.pricingBreakdown.airlineCashPriceSource ===
                                            "REAL_ECONOMILHA_MONEY" ||
                                          o.pricingBreakdown.airlineCashPriceSource ===
                                            "REAL_GOOGLE_FLIGHTS"
                                            ? "Tarifa em dinheiro real retornada pela Cia Aérea / Metabusca"
                                            : "Tarifa em dinheiro desta Cia não retornada pelas APIs (usando estimativa +35%). Confira na Cia e clique em Recalcular Sing (50%) na Etapa 3."
                                        }
                                      >
                                        {o.pricingBreakdown.airlineCashPriceSource ===
                                          "REAL_TARIFADO" ||
                                        o.pricingBreakdown.airlineCashPriceSource ===
                                          "REAL_ECONOMILHA_MONEY" ||
                                        o.pricingBreakdown.airlineCashPriceSource ===
                                          "REAL_GOOGLE_FLIGHTS"
                                          ? "Cia (real): "
                                          : "Cia (est. +35%): "}
                                        {formatBRL(
                                          o.pricingBreakdown
                                            .airlineDirectCashPriceTotal
                                        )}
                                      </div>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Lista de Voos de Volta */}
                      {tripType === "ROUND_TRIP" && returnOffers.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#172C3B]">
                            Selecione o Voo de Volta ({destination} → {origin})
                            {selectedReturnAirlineFilter !== "ALL"
                              ? ` • ${selectedReturnAirlineFilter}`
                              : ""}
                          </div>

                          {availableReturnAirlines.length > 0 && (
                            <div
                              role="radiogroup"
                              aria-label="Filtrar voos de volta por companhia aérea"
                              className="rounded-xl bg-[#FAF8F5] border border-gray-200 p-2 flex flex-wrap items-center gap-1.5"
                            >
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#172C3B] mr-0.5">
                                Cias na Volta:
                              </span>
                              <label
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                                  selectedReturnAirlineFilter === "ALL"
                                    ? "bg-[#172C3B] border-[#172C3B] text-white shadow-2xs"
                                    : "bg-white border-gray-300 text-gray-700 hover:border-[#BD9472]"
                                }`}
                              >
                                <input
                                  type="radio"
                                  name="attendant-return-airline-filter"
                                  value="ALL"
                                  checked={selectedReturnAirlineFilter === "ALL"}
                                  onChange={() =>
                                    setSelectedReturnAirlineFilter("ALL")
                                  }
                                  className="accent-[#BD9472] w-3 h-3"
                                />
                                <span>Todas ({returnOffers.length})</span>
                              </label>

                              {availableReturnAirlines.map((air) => {
                                const isChecked =
                                  selectedReturnAirlineFilter === air.name;
                                return (
                                  <label
                                    key={air.name}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                                      isChecked
                                        ? "bg-[#172C3B] border-[#172C3B] text-white shadow-2xs"
                                        : "bg-white border-gray-300 text-gray-800 hover:border-[#BD9472]"
                                    }`}
                                  >
                                    <input
                                      type="radio"
                                      name="attendant-return-airline-filter"
                                      value={air.name}
                                      checked={isChecked}
                                      onChange={() => {
                                        setSelectedReturnAirlineFilter(air.name);
                                        const bestRet =
                                          returnOffers.find(
                                            (r) =>
                                              r.id === selectedReturnOfferId &&
                                              r.operatingAirlineName === air.name
                                          ) ||
                                          returnOffers.find(
                                            (r) =>
                                              r.operatingAirlineName === air.name
                                          ) ||
                                          null;
                                        // Mantém a Ida selecionada intacta (não atrela Volta e Ida à mesma cia!)
                                        const currentOut =
                                          outboundOffers.find(
                                            (o) =>
                                              o.id === selectedOutboundOfferId
                                          ) ||
                                          outboundOffers[0] ||
                                          null;
                                        if (bestRet) {
                                          setSelectedSelfTransferRet(null);
                                          setSelectedReturnOfferId(bestRet.id);
                                          if (!selectedSelfTransferOut) {
                                            applySelectedOffersToPricing(
                                              currentOut,
                                              bestRet
                                            );
                                          }
                                        }
                                      }}
                                      className="accent-[#BD9472] w-3 h-3"
                                    />
                                    <span>{air.name}</span>
                                    <span
                                      className={`font-mono text-[10px] ${
                                        isChecked
                                          ? "text-[#BD9472]"
                                          : milesOnlyMode
                                          ? "text-indigo-700"
                                          : "text-emerald-700"
                                      }`}
                                    >
                                      ({air.count} •{" "}
                                      {milesOnlyMode && air.lowestMiles > 0
                                        ? `${air.lowestMiles.toLocaleString(
                                            "pt-BR"
                                          )} mi`
                                        : formatBRL(air.lowestBrl)}
                                      )
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                            {filteredReturnOffers.slice(0, 25).map((r) => {
                              const selected = selectedReturnOfferId === r.id;
                              const selectReturnCard = () => {
                                setSelectedSelfTransferRet(null);
                                setSelectedReturnOfferId(r.id);
                                if (selectedSelfTransferOut) {
                                  const retMiles = r.pricingBreakdown.totalMilesRequired || 0;
                                  const retCost = r.pricingBreakdown.totalMilesCostWithTaxes || 0;
                                  const retSing = r.pricingBreakdown.singFinalSalePriceTotal || 0;
                                  const retDirect =
                                    r.pricingBreakdown.airlineDirectCashPriceTotal || retSing;
                                  setReturnAirline(r.operatingAirlineName);
                                  setReturnFlightCode(r.flightNumber);
                                  setReturnDepartureTime(r.departureTime);
                                  setReturnArrivalTime(r.arrivalTime);
                                  setTotalMilesRequired(
                                    String(Math.round(selectedSelfTransferOut.totalMilesRequired + retMiles))
                                  );
                                  setMilesCostTotal(
                                    String(
                                      Math.round(
                                        (selectedSelfTransferOut.totalMilesCostWithTaxesBrl + retCost) * 100
                                      ) / 100
                                    )
                                  );
                                  setSingTotalPrice(
                                    String(
                                      Math.round(
                                        (selectedSelfTransferOut.totalSingPriceBrl + retSing) * 100
                                      ) / 100
                                    )
                                  );
                                  setAirlineDirectReferencePrice(
                                    String(
                                      Math.round(
                                        (selectedSelfTransferOut.totalAirlineDirectCashBrl + retDirect) * 100
                                      ) / 100
                                    )
                                  );
                                } else {
                                  const out =
                                    outboundOffers.find(
                                      (o) => o.id === selectedOutboundOfferId
                                    ) ||
                                    outboundOffers[0] ||
                                    null;
                                  applySelectedOffersToPricing(out, r);
                                }
                              };
                              const retCoPay = Number(
                                r.pricingBreakdown.cashCoPayTotalBrl || 0
                              );
                              return (
                                <div
                                  key={r.id}
                                  role="button"
                                  tabIndex={0}
                                  onClick={selectReturnCard}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.preventDefault();
                                      selectReturnCard();
                                    }
                                  }}
                                  className={`w-full text-left cursor-pointer rounded-xl border p-3 transition flex flex-wrap items-start justify-between gap-2 text-xs ${
                                    selected
                                      ? "border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/30"
                                      : "border-gray-200 bg-white hover:border-[#BD9472]"
                                  }`}
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="font-extrabold text-[#172C3B] flex flex-wrap items-center gap-1.5">
                                      <span>{r.operatingAirlineName} •</span>
                                      <span className="font-mono text-orange-600">
                                        {r.flightNumber}
                                      </span>
                                      {Number(
                                        r.pricingBreakdown.totalMilesRequired || 0
                                      ) > 0 && (
                                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-900 text-[9px] font-extrabold">
                                          🎯 {getMilesProgramLabel(r.loyaltyProgram)}
                                        </span>
                                      )}
                                      {r.milesAndMoneyAdvantage?.isBestOverallCost && (
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold">
                                          ⚡ Melhor Custo: Milhas + Dinheiro
                                        </span>
                                      )}
                                      {r.isSeparateTickets && (
                                        <span className="px-1.5 py-0.5 rounded bg-red-100 border border-red-300 text-red-800 text-[9px] font-extrabold uppercase">
                                          ⚠️ Escala não vinculada
                                        </span>
                                      )}
                                      {(r.baggagePolicy?.checkedBagsIncluded ?? 0) >= 1 ? (
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 text-[9px] font-extrabold">
                                          🧳 Inclui {r.baggagePolicy?.checkedBagsIncluded} mala(s) 23kg
                                        </span>
                                      ) : (
                                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[9px] font-bold">
                                          🎒 Mão 10kg (s/ despachada)
                                        </span>
                                      )}
                                      {selected && (
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold uppercase">
                                          ✓ Selecionado na Etapa 3
                                        </span>
                                      )}
                                    </div>
                                    <div className="font-mono text-[11px] text-gray-700">
                                      {r.departureTime} → {r.arrivalTime} •{" "}
                                      {r.stopsDescription}
                                    </div>
                                    <div className="text-[10px] text-gray-500">
                                      {Number(
                                        r.pricingBreakdown.totalMilesRequired || 0
                                      ) > 0 ? (
                                        <>
                                          <strong>
                                            {Number(
                                              r.pricingBreakdown.totalMilesRequired ||
                                                0
                                            ).toLocaleString("pt-BR")}{" "}
                                            milhas
                                            {retCoPay > 0
                                              ? ` + ${formatBRL(retCoPay)} (cia)`
                                              : ""}
                                          </strong>
                                          {Math.max(
                                            1,
                                            adults +
                                              parsedChildrenAges.filter(
                                                (a) => a >= 2
                                              ).length
                                          ) > 1
                                            ? ` (${Math.round(
                                                Number(
                                                  r.pricingBreakdown
                                                    .totalMilesRequired || 0
                                                ) /
                                                  Math.max(
                                                    1,
                                                    adults +
                                                      parsedChildrenAges.filter(
                                                        (a) => a >= 2
                                                      ).length
                                                  )
                                              ).toLocaleString("pt-BR")} mi/pax)`
                                            : ""}{" "}
                                          • Taxas{" "}
                                          {formatBRL(
                                            r.pricingBreakdown.boardingTaxesTotal
                                          )}{" "}
                                          • Custo Sing{" "}
                                          {formatBRL(
                                            r.pricingBreakdown.totalMilesCostWithTaxes
                                          )}
                                        </>
                                      ) : (
                                        <>
                                          Tarifado (Dinheiro) • Custo{" "}
                                          {formatBRL(
                                            r.pricingBreakdown.totalMilesCostWithTaxes
                                          )}
                                        </>
                                      )}
                                    </div>
                                    {renderInteractiveFareOptionsPills("RETURN", r)}
                                  </div>
                                  <div className="text-right shrink-0">
                                    {milesOnlyMode &&
                                    Number(
                                      r.pricingBreakdown.totalMilesRequired || 0
                                    ) > 0 ? (
                                      <>
                                        <div className="font-mono font-black text-sm text-indigo-800">
                                          {Number(
                                            r.pricingBreakdown.totalMilesRequired
                                          ).toLocaleString("pt-BR")}{" "}
                                          mi
                                        </div>
                                        {retCoPay > 0 && (
                                          <div className="text-[10px] font-mono font-extrabold text-amber-800">
                                            + {formatBRL(retCoPay)} (cia)
                                          </div>
                                        )}
                                        <div className="text-[10px] font-mono font-bold text-gray-700">
                                          + Taxas:{" "}
                                          {formatBRL(
                                            r.pricingBreakdown.boardingTaxesTotal
                                          )}
                                        </div>
                                        <div className="text-[10px] font-mono text-emerald-700">
                                          Ref. Sing:{" "}
                                          {formatBRL(
                                            r.pricingBreakdown
                                              .singFinalSalePriceTotal
                                          )}
                                        </div>
                                      </>
                                    ) : (
                                      <>
                                        <div className="font-mono font-black text-sm text-emerald-700">
                                          {formatBRL(
                                            r.pricingBreakdown
                                              .singFinalSalePriceTotal
                                          )}
                                        </div>
                                        {Math.max(
                                          1,
                                          adults +
                                            parsedChildrenAges.filter((a) => a >= 2)
                                              .length
                                        ) > 1 && (
                                          <div className="text-[10px] font-mono font-bold text-[#172C3B]">
                                            Total{" "}
                                            {adults +
                                              parsedChildrenAges.filter(
                                                (a) => a >= 2
                                              ).length}{" "}
                                            pax •{" "}
                                            {formatBRL(
                                              r.pricingBreakdown
                                                .singPricePerPersonAvg ||
                                                r.pricingBreakdown
                                                  .singFinalSalePriceTotal /
                                                  Math.max(
                                                    1,
                                                    adults +
                                                      parsedChildrenAges.filter(
                                                        (a) => a >= 2
                                                      ).length
                                                  )
                                            )}
                                            /pax
                                          </div>
                                        )}
                                        <div
                                          className={`text-[10px] ${
                                            r.pricingBreakdown
                                              .airlineCashPriceSource ===
                                              "REAL_TARIFADO" ||
                                            r.pricingBreakdown
                                              .airlineCashPriceSource ===
                                              "REAL_ECONOMILHA_MONEY" ||
                                            r.pricingBreakdown
                                              .airlineCashPriceSource ===
                                              "REAL_GOOGLE_FLIGHTS"
                                              ? "text-gray-500"
                                              : "text-amber-700 font-semibold"
                                          }`}
                                          title={
                                            r.pricingBreakdown
                                              .airlineCashPriceSource ===
                                              "REAL_TARIFADO" ||
                                            r.pricingBreakdown
                                              .airlineCashPriceSource ===
                                              "REAL_ECONOMILHA_MONEY" ||
                                            r.pricingBreakdown
                                              .airlineCashPriceSource ===
                                              "REAL_GOOGLE_FLIGHTS"
                                              ? "Tarifa em dinheiro real retornada pela Cia Aérea / Metabusca"
                                              : "Tarifa em dinheiro desta Cia não retornada pelas APIs (usando estimativa +35%). Confira na Cia e clique em Recalcular Sing (50%) na Etapa 3."
                                          }
                                        >
                                          {r.pricingBreakdown
                                            .airlineCashPriceSource ===
                                            "REAL_TARIFADO" ||
                                          r.pricingBreakdown
                                            .airlineCashPriceSource ===
                                            "REAL_ECONOMILHA_MONEY" ||
                                          r.pricingBreakdown
                                            .airlineCashPriceSource ===
                                            "REAL_GOOGLE_FLIGHTS"
                                            ? "Cia (real): "
                                            : "Cia (est. +35%): "}
                                          {formatBRL(
                                            r.pricingBreakdown
                                              .airlineDirectCashPriceTotal
                                          )}
                                        </div>
                                      </>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                    </div>
                  )}
                </div>

                {/* Bloco 2B: Busca Ao Vivo de Hotéis (Google Hotels) & Pacote Voo + Hotel */}
                <div className="rounded-2xl bg-white border-2 border-[#BD9472]/35 p-6 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
                    <div>
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#BD9472] flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5" />
                        <span>
                          Cotação de Hotéis Ao Vivo (Google Hotels + Tarifas B2B)
                        </span>
                      </div>
                      <h2 className="text-base font-extrabold text-[#172C3B]">
                        {quoteScopeMode === "FLIGHT_ONLY"
                          ? "Deseja incluir Hospedagem nesta proposta (Pacote Voo + Hotel)?"
                          : quoteScopeMode === "HOTEL_ONLY"
                          ? `Pesquisar Hotéis Reais em ${getAirportCityLabel(destination)}`
                          : `Hospedagem do Pacote Voo + Hotel em ${getAirportCityLabel(destination)}`}
                      </h2>
                    </div>
                    {quoteScopeMode === "FLIGHT_ONLY" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setQuoteScopeMode("FLIGHT_AND_HOTEL");
                          if (departureDate) setHotelCheckInDate(departureDate);
                          if (returnDate && returnDate > departureDate) {
                            setHotelCheckOutDate(returnDate);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-[#BD9472] text-xs font-extrabold transition shadow-2xs"
                      >
                        <Plus className="w-4 h-4" />
                        <span>+ Incluir Hotel nesta Cotação</span>
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        {quoteScopeMode === "FLIGHT_AND_HOTEL" && (
                          <button
                            type="button"
                            onClick={() => {
                              if (departureDate) setHotelCheckInDate(departureDate);
                              if (returnDate && returnDate > departureDate) {
                                setHotelCheckOutDate(returnDate);
                              }
                            }}
                            className="px-3 py-1.5 rounded-xl bg-[#FAF8F5] border border-gray-300 hover:border-[#BD9472] text-[11px] font-bold text-[#172C3B]"
                          >
                            📅 Sincronizar com datas do voo
                          </button>
                        )}
                        {quoteScopeMode === "FLIGHT_AND_HOTEL" && (
                          <button
                            type="button"
                            onClick={() => setQuoteScopeMode("FLIGHT_ONLY")}
                            className="px-3 py-1.5 rounded-xl bg-red-50 border border-red-200 hover:bg-red-100 text-[11px] font-bold text-red-700"
                          >
                            Remover Hotel da Proposta
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {quoteScopeMode !== "FLIGHT_ONLY" && (
                    <div className="space-y-4 text-xs">
                      {/* Barra de Pesquisa Ao Vivo no Google Hotels */}
                      <div className="rounded-xl bg-[#FAF8F5] border border-[#BD9472]/35 p-4 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">
                              Região, Bairro, Arena/Show ou Nome do Hotel (opcional)
                            </label>
                            <input
                              type="text"
                              value={hotelLocationHint}
                              onChange={(e) => setHotelLocationHint(e.target.value)}
                              placeholder={`Ex.: Centro, Perto do Estádio, Ibis em ${getAirportCityLabel(destination)}...`}
                              className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">
                              Check-in *
                            </label>
                            <input
                              type="date"
                              value={hotelCheckInDate}
                              onChange={(e) => setHotelCheckInDate(e.target.value)}
                              className="w-full rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">
                              Check-out * ({computedHotelNightsCount} noite
                              {computedHotelNightsCount > 1 ? "s" : ""})
                            </label>
                            <input
                              type="date"
                              value={hotelCheckOutDate}
                              onChange={(e) => setHotelCheckOutDate(e.target.value)}
                              className="w-full rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">
                              Quartos
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={20}
                              value={hotelRoomsCount}
                              onChange={(e) =>
                                setHotelRoomsCount(
                                  Math.max(1, Number(e.target.value) || 1)
                                )
                              }
                              className="w-full rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-mono font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">
                              Ordenar por
                            </label>
                            <select
                              value={hotelSortBy}
                              onChange={(e) =>
                                setHotelSortBy(
                                  e.target.value as GoogleHotelsSortBy
                                )
                              }
                              className="w-full rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-semibold"
                            >
                              <option value="RELEVANCE">Melhor Custo-Benefício</option>
                              <option value="LOWEST_PRICE">Menor Preço</option>
                              <option value="HIGHEST_RATING">Maior Nota</option>
                              <option value="MOST_REVIEWED">Mais Avaliados</option>
                            </select>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#172C3B] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={hotelOnlyFreeCancel}
                              onChange={(e) =>
                                setHotelOnlyFreeCancel(e.target.checked)
                              }
                            />
                            <span>Filtrar apenas hotéis com cancelamento gratuito</span>
                          </label>

                          <button
                            type="button"
                            disabled={searchingHotels}
                            onClick={handleRunHotelSearch}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0E1B24] hover:bg-[#172C3B] text-[#BD9472] border border-[#BD9472]/50 font-extrabold text-xs transition shadow-sm disabled:opacity-60"
                          >
                            <Search className="w-4 h-4" />
                            <span>
                              {searchingHotels
                                ? "Consultando Google Hotels Ao Vivo..."
                                : `Buscar Hotéis Reais em ${getAirportCityLabel(
                                    destination
                                  )}`}
                            </span>
                          </button>
                        </div>

                        {hotelSearchFeedback && (
                          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-bold text-emerald-950">
                            {hotelSearchFeedback}
                          </div>
                        )}
                      </div>

                      {/* Grid de Hotéis Reais Retornados pelo Google Hotels */}
                      {liveHotelOffers.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#172C3B]">
                            Hotéis Reais Encontrados ({liveHotelOffers.length}) — clique para aplicar na proposta:
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[430px] overflow-y-auto pr-1">
                            {liveHotelOffers.slice(0, 15).map((h) => {
                              const isSelected = selectedLiveHotelId === h.id;
                              return (
                                <div
                                  key={h.id}
                                  className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition ${
                                    isSelected
                                      ? "border-2 border-emerald-600 bg-emerald-50/40 shadow-sm"
                                      : "border-gray-200 bg-white hover:border-[#BD9472]"
                                  }`}
                                >
                                  <div className="flex items-start gap-2.5">
                                    {h.thumbnailUrl && (
                                      <img
                                        src={h.thumbnailUrl}
                                        alt={h.name}
                                        className="w-16 h-16 rounded-lg object-cover shrink-0 border border-gray-200"
                                      />
                                    )}
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <div className="font-extrabold text-[#172C3B] leading-snug line-clamp-2">
                                        {h.name}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                        {h.stars > 0 && (
                                          <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-bold">
                                            {"★".repeat(h.stars)}
                                          </span>
                                        )}
                                        {h.overallRating > 0 && (
                                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-900 font-bold">
                                            <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-500" />
                                            {h.overallRating.toFixed(1)}
                                            {h.reviewsCount > 0
                                              ? ` (${h.reviewsCount})`
                                              : ""}
                                          </span>
                                        )}
                                        <span className="text-gray-500 truncate">
                                          {h.sourceProvider}
                                        </span>
                                      </div>
                                      {h.neighborhood && (
                                        <div className="text-[10px] text-gray-600 truncate">
                                          📍 {h.neighborhood}
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap gap-1 text-[10px]">
                                    {h.breakfastIncluded && (
                                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                                        ☕ Café incluso
                                      </span>
                                    )}
                                    {h.freeCancellation && (
                                      <span className="px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 font-bold">
                                        ✓ Cancelamento grátis
                                      </span>
                                    )}
                                    {h.dealLabel && (
                                      <span className="px-2 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-orange-800 font-bold truncate max-w-full">
                                        🔥 {h.dealLabel}
                                      </span>
                                    )}
                                  </div>

                                  <div className="pt-2 border-t border-gray-100 flex items-end justify-between gap-2">
                                    <div>
                                      <div className="text-[10px] text-gray-500 font-mono">
                                        {formatBRL(h.nightlyRatePerRoomBrl)}/noite •{" "}
                                        {h.nightsCount}d × {h.roomsCount} qto
                                      </div>
                                      <div className="font-mono text-sm font-black text-emerald-700">
                                        Total: {formatBRL(h.totalStayAllRoomsBrl)}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1">
                                      {h.externalLink && (
                                        <a
                                          href={h.externalLink}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="p-1.5 rounded-lg border border-gray-200 hover:border-gray-400 text-gray-600"
                                          title="Abrir no site / Google Hotels"
                                        >
                                          <ExternalLink className="w-3.5 h-3.5" />
                                        </a>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleSelectLiveHotelOffer(h)
                                        }
                                        className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition ${
                                          isSelected
                                            ? "bg-emerald-600 text-white"
                                            : "bg-[#172C3B] hover:bg-[#0E1B24] text-[#BD9472]"
                                        }`}
                                      >
                                        {isSelected ? "✓ Selecionado" : "Usar Hotel"}
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Dados Editáveis do Hotel Selecionado / Tarifa B2B PassHub / Valor Proposto Sing */}
                      <div className="rounded-xl bg-indigo-50/40 border border-indigo-200 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-950">
                            🏨 Hotel Confirmado na Proposta & Precificação Sing (Google Hotels / Consolidadora B2B)
                          </div>
                          {Number(hotelMarketRefBrl || 0) >
                            Number(hotelNetCostBrl || 0) &&
                            Number(hotelNetCostBrl || 0) > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const refH = Number(hotelMarketRefBrl || 0);
                                  const costH = Number(hotelNetCostBrl || 0);
                                  const spread = refH - costH;
                                  const suggested =
                                    Math.round((costH + spread * 0.5) * 100) /
                                    100;
                                  setHotelSingSaleBrl(String(suggested));
                                }}
                                className="text-[10px] font-extrabold text-indigo-900 hover:text-[#BD9472] underline"
                              >
                                Recalcular Hotel Sing (50% sobre economia B2B)
                              </button>
                            )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">
                              Nome do Hotel *
                            </label>
                            <input
                              type="text"
                              value={hotelName}
                              onChange={(e) => setHotelName(e.target.value)}
                              placeholder="Selecione acima ou digite (ex.: Hotel Riu Plaza España)"
                              className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">
                              Tipo de Acomodação
                            </label>
                            <input
                              type="text"
                              value={hotelRoomType}
                              onChange={(e) => setHotelRoomType(e.target.value)}
                              placeholder="Ex.: Standard Duplo / Suíte"
                              className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-bold text-gray-700 mb-1">
                                Estrelas
                              </label>
                              <select
                                value={hotelStars}
                                onChange={(e) =>
                                  setHotelStars(Number(e.target.value) || 0)
                                }
                                className="w-full rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-bold"
                              >
                                <option value={0}>S/ classif.</option>
                                <option value={2}>2 ★</option>
                                <option value={3}>3 ★★★</option>
                                <option value={4}>4 ★★★★</option>
                                <option value={5}>5 ★★★★★</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-gray-700 mb-1">
                                Nota (0-5)
                              </label>
                              <input
                                type="text"
                                value={hotelRating}
                                onChange={(e) => setHotelRating(e.target.value)}
                                placeholder="4.7"
                                className="w-full rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-mono"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">
                              Localização / Região
                            </label>
                            <input
                              type="text"
                              value={hotelLocationLabel}
                              onChange={(e) =>
                                setHotelLocationLabel(e.target.value)
                              }
                              placeholder="Ex.: Gran Vía, Madri"
                              className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">
                              Tarifa Pública Referência (R$)
                            </label>
                            <CurrencyBrlInput
                              value={hotelMarketRefBrl}
                              onChangeValue={(raw) => setHotelMarketRefBrl(raw)}
                              placeholder="R$ 0,00"
                              className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-mono font-semibold"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-sky-800 mb-1">
                              Custo Net B2B / Emissão Hotel (R$)
                            </label>
                            <CurrencyBrlInput
                              value={hotelNetCostBrl}
                              onChangeValue={(raw) => setHotelNetCostBrl(raw)}
                              placeholder="R$ 0,00"
                              className="w-full rounded-xl border border-sky-300 bg-white px-3 py-2 text-xs font-mono font-bold text-sky-900"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-extrabold text-emerald-800 mb-1">
                              Valor Hospedagem Proposto Sing (R$) *
                            </label>
                            <CurrencyBrlInput
                              value={hotelSingSaleBrl}
                              onChangeValue={(raw) => setHotelSingSaleBrl(raw)}
                              placeholder="R$ 0,00"
                              className="w-full rounded-xl border-2 border-emerald-400 bg-white px-3 py-2 text-xs font-mono font-black text-emerald-800"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <div className="flex flex-wrap items-center gap-4">
                            <label className="inline-flex items-center gap-1.5 font-bold text-[#172C3B] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={hotelBreakfastIncluded}
                                onChange={(e) =>
                                  setHotelBreakfastIncluded(e.target.checked)
                                }
                              />
                              <span>☕ Café da manhã incluso</span>
                            </label>
                            <label className="inline-flex items-center gap-1.5 font-bold text-[#172C3B] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={hotelFreeCancellation}
                                onChange={(e) =>
                                  setHotelFreeCancellation(e.target.checked)
                                }
                              />
                              <span>✓ Cancelamento grátis</span>
                            </label>
                          </div>
                          <input
                            type="text"
                            value={hotelNotes}
                            onChange={(e) => setHotelNotes(e.target.value)}
                            placeholder="Observações da hospedagem p/ proposta (ex.: Cama King, vista cidade, check-in 15h)..."
                            className="flex-1 min-w-[240px] rounded-xl border border-gray-300 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Bloco 3: Valores & Detalhes Finais da Cotação (Editáveis) */}
                <div className="rounded-2xl bg-white border-2 border-[#172C3B]/15 p-6 shadow-xs space-y-4">
                  <div className="border-b border-gray-100 pb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#BD9472]">
                        Etapa 3 — Proposta & Valores da Cotação
                      </div>
                      <h2 className="text-base font-extrabold text-[#172C3B]">
                        Confirme ou Ajuste os Horários, Milhas e Valor Final Sing
                      </h2>
                    </div>
                    {airline && flightCode && (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-extrabold">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>
                          Ida: {airline} ({flightCode} • {outboundDepartureTime})
                          {tripType === "ROUND_TRIP" && returnFlightCode
                            ? ` + Volta: ${
                                returnAirline &&
                                returnAirline.trim().toLowerCase() !==
                                  airline.trim().toLowerCase()
                                  ? `${returnAirline} (`
                                  : "("
                              }${returnFlightCode} • ${returnDepartureTime})`
                            : ""}
                        </span>
                      </div>
                    )}
                  </div>

                  {quoteScopeMode !== "HOTEL_ONLY" && (
                  <>
                  {milesOnlyMode && activeSelectedOutboundOffer && (
                    (() => {
                      const paidSeats = Math.max(
                        1,
                        adults + parsedChildrenAges.filter((a) => a >= 2).length
                      );
                      const isCombinedRt =
                        activeSelectedOutboundOffer.priceScope ===
                          "ROUND_TRIP_COMBINED" || tripType === "ONE_WAY";
                      const outMiles = Number(
                        activeSelectedOutboundOffer.pricingBreakdown
                          ?.totalMilesRequired || 0
                      );
                      const retMiles =
                        !isCombinedRt && activeSelectedReturnOffer
                          ? Number(
                              activeSelectedReturnOffer.pricingBreakdown
                                ?.totalMilesRequired || 0
                            )
                          : 0;
                      const sumMiles = outMiles + retMiles;
                      const outTax = Number(
                        activeSelectedOutboundOffer.pricingBreakdown
                          ?.boardingTaxesTotal || 0
                      );
                      const retTax =
                        !isCombinedRt && activeSelectedReturnOffer
                          ? Number(
                              activeSelectedReturnOffer.pricingBreakdown
                                ?.boardingTaxesTotal || 0
                            )
                          : 0;
                      const outCoPay = Number(
                        activeSelectedOutboundOffer.pricingBreakdown
                          ?.cashCoPayTotalBrl || 0
                      );
                      const retCoPay =
                        !isCombinedRt && activeSelectedReturnOffer
                          ? Number(
                              activeSelectedReturnOffer.pricingBreakdown
                                ?.cashCoPayTotalBrl || 0
                            )
                          : 0;
                      const sumCoPay =
                        Math.round((outCoPay + retCoPay) * 100) / 100;
                      const sumTaxes =
                        Math.round((outTax + retTax) * 100) / 100;
                      const clientCashOutlay =
                        Math.round((sumTaxes + sumCoPay) * 100) / 100;
                      const outProg = getMilesProgramLabel(
                        activeSelectedOutboundOffer.loyaltyProgram
                      );
                      const retProg =
                        !isCombinedRt && activeSelectedReturnOffer
                          ? getMilesProgramLabel(
                              activeSelectedReturnOffer.loyaltyProgram
                            )
                          : "";
                      const progSummary =
                        retProg && retProg !== outProg
                          ? `Ida: ${outProg} • Volta: ${retProg}`
                          : outProg;

                      if (sumMiles <= 0) return null;

                      return (
                        <div className="rounded-xl border border-indigo-300 bg-indigo-50/75 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="space-y-0.5">
                            <div className="font-extrabold text-indigo-950 flex flex-wrap items-center gap-1.5">
                              <span>🎯 Resumo para Consumo de Milhas Próprias do Cliente</span>
                              <span className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 font-mono text-[11px] text-indigo-900">
                                {progSummary}
                              </span>
                            </div>
                            <div className="text-[11px] text-indigo-900 font-mono">
                              Total:{" "}
                              <strong>
                                {sumMiles.toLocaleString("pt-BR")} milhas
                              </strong>
                              {paidSeats > 1
                                ? ` (${Math.round(
                                    sumMiles / paidSeats
                                  ).toLocaleString("pt-BR")} mi/pax)`
                                : ""}
                              {sumCoPay > 0 && (
                                <>
                                  {" "}
                                  + Parcela Cia:{" "}
                                  <strong>{formatBRL(sumCoPay)}</strong>
                                </>
                              )}{" "}
                              + Taxas de embarque:{" "}
                              <strong>{formatBRL(sumTaxes)}</strong>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setTotalMilesRequired(String(sumMiles));
                              setMilesCostTotal(String(clientCashOutlay));
                              const summaryNote = `Emissão c/ milhas próprias (${progSummary}): ${sumMiles.toLocaleString(
                                "pt-BR"
                              )} milhas totais${
                                paidSeats > 1
                                  ? ` (${Math.round(
                                      sumMiles / paidSeats
                                    ).toLocaleString("pt-BR")} mi/pax)`
                                  : ""
                              }${
                                sumCoPay > 0
                                  ? ` + ${formatBRL(sumCoPay)} parcela em dinheiro na cia`
                                  : ""
                              } + ${formatBRL(sumTaxes)} de taxas de embarque.`;
                              if (!clientRequestNotes.includes("milhas próprias")) {
                                setClientRequestNotes((prev) =>
                                  prev.trim()
                                    ? `${prev.trim()} | ${summaryNote}`
                                    : summaryNote
                                );
                              }
                              setFeedbackMsg(
                                `Modo Milhas Próprias aplicado no custo (${formatBRL(
                                  clientCashOutlay
                                )} de desembolso em R$ na cia, sem custo de milheiro Sing). Defina em "Valor Final Proposto Sing" as taxas + assessoria ou o valor da consultoria.`
                              );
                            }}
                            className="px-3 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-extrabold transition shrink-0 shadow-2xs"
                          >
                            Aplicar Milhas Próprias (Custo ={" "}
                            {sumCoPay > 0 ? "Parcela+Taxas " : "Só Taxas "}
                            {formatBRL(clientCashOutlay)})
                          </button>
                        </div>
                      );
                    })()
                  )}

                  {!milesOnlyMode &&
                    ((Number(
                      activeSelectedOutboundOffer?.pricingBreakdown
                        ?.cashCoPayTotalBrl || 0
                    ) > 0 &&
                      activeSelectedOutboundOffer?.milesAndMoneyAdvantage
                        ?.isBestOverallCost) ||
                      (Number(
                        activeSelectedReturnOffer?.pricingBreakdown
                          ?.cashCoPayTotalBrl || 0
                      ) > 0 &&
                        activeSelectedReturnOffer?.milesAndMoneyAdvantage
                          ?.isBestOverallCost)) && (
                      <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                        <div className="font-extrabold">
                          ⚡ Melhor Custo da Passagem Detectado via Milhas + Dinheiro
                        </div>
                        <div className="text-[11px] font-mono text-emerald-900">
                          {Number(
                            activeSelectedOutboundOffer?.pricingBreakdown
                              ?.cashCoPayTotalBrl || 0
                          ) > 0 && (
                            <span>
                              Ida:{" "}
                              <strong>
                                {Number(
                                  activeSelectedOutboundOffer?.pricingBreakdown
                                    ?.totalMilesRequired || 0
                                ).toLocaleString("pt-BR")}{" "}
                                mi +{" "}
                                {formatBRL(
                                  Number(
                                    activeSelectedOutboundOffer?.pricingBreakdown
                                      ?.cashCoPayTotalBrl || 0
                                  )
                                )}
                              </strong>{" "}
                            </span>
                          )}
                          {tripType === "ROUND_TRIP" &&
                            Number(
                              activeSelectedReturnOffer?.pricingBreakdown
                                ?.cashCoPayTotalBrl || 0
                            ) > 0 && (
                              <span>
                                • Volta:{" "}
                                <strong>
                                  {Number(
                                    activeSelectedReturnOffer?.pricingBreakdown
                                      ?.totalMilesRequired || 0
                                  ).toLocaleString("pt-BR")}{" "}
                                  mi +{" "}
                                  {formatBRL(
                                    Number(
                                      activeSelectedReturnOffer?.pricingBreakdown
                                        ?.cashCoPayTotalBrl || 0
                                    )
                                  )}
                                </strong>
                              </span>
                            )}
                        </div>
                      </div>
                    )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        Cia Aérea (Ida)
                      </label>
                      <input
                        type="text"
                        value={airline}
                        onChange={(e) => setAirline(e.target.value)}
                        placeholder="Ex.: LATAM Airlines"
                        className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        Voo Ida
                      </label>
                      <input
                        type="text"
                        value={flightCode}
                        onChange={(e) => setFlightCode(e.target.value)}
                        placeholder="Ex.: LA3410"
                        className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-orange-700 mb-1">
                        Horário Ida (Saída → Chegada)
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={outboundDepartureTime}
                          onChange={(e) => setOutboundDepartureTime(e.target.value)}
                          placeholder="10:40"
                          className="w-full rounded-xl border border-orange-200 bg-orange-50/40 px-2.5 py-2 text-xs font-mono font-bold text-orange-900"
                        />
                        <input
                          type="text"
                          value={outboundArrivalTime}
                          onChange={(e) => setOutboundArrivalTime(e.target.value)}
                          placeholder="13:55"
                          className="w-full rounded-xl border border-orange-200 bg-orange-50/40 px-2.5 py-2 text-xs font-mono font-bold text-orange-900"
                        />
                      </div>
                    </div>
                    {tripType === "ROUND_TRIP" ? (
                      <div>
                        <label className="block text-[11px] font-bold text-orange-700 mb-1">
                          Horário Volta (Saída → Chegada)
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={returnDepartureTime}
                            onChange={(e) => setReturnDepartureTime(e.target.value)}
                            placeholder="16:10"
                            className="w-full rounded-xl border border-orange-200 bg-orange-50/40 px-2.5 py-2 text-xs font-mono font-bold text-orange-900"
                          />
                          <input
                            type="text"
                            value={returnArrivalTime}
                            onChange={(e) => setReturnArrivalTime(e.target.value)}
                            placeholder="19:20"
                            className="w-full rounded-xl border border-orange-200 bg-orange-50/40 px-2.5 py-2 text-xs font-mono font-bold text-orange-900"
                          />
                        </div>
                      </div>
                    ) : (
                      <div />
                    )}

                    {tripType === "ROUND_TRIP" && (
                      <>
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">
                            Cia Aérea (Volta)
                          </label>
                          <input
                            type="text"
                            value={returnAirline}
                            onChange={(e) => setReturnAirline(e.target.value)}
                            placeholder="Mesma da ida ou outra"
                            className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">
                            Voo Volta
                          </label>
                          <input
                            type="text"
                            value={returnFlightCode}
                            onChange={(e) => setReturnFlightCode(e.target.value)}
                            placeholder="Ex.: LA3415"
                            className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono"
                          />
                        </div>
                      </>
                    )}

                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        Total de Milhas Estimado
                      </label>
                      <FormattedIntegerInput
                        value={totalMilesRequired}
                        onChangeValue={(raw) => setTotalMilesRequired(raw)}
                        placeholder="Ex.: 36.000"
                        className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-sky-800 mb-1">
                        Custo Estimado Milhas + Taxas (R$)
                      </label>
                      <CurrencyBrlInput
                        value={milesCostTotal}
                        onChangeValue={(raw) => setMilesCostTotal(raw)}
                        placeholder="R$ 0,00"
                        className="w-full rounded-xl border border-sky-300 bg-sky-50/40 px-3 py-2 text-xs font-mono font-bold text-sky-900"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="block text-[11px] font-bold text-gray-700">
                          Valor Referência na Cia Aérea (R$)
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const refVal = Number(airlineDirectReferencePrice || 0);
                            const costVal = Number(milesCostTotal || 0);
                            if (refVal > costVal && costVal > 0) {
                              const spread = refVal - costVal;
                              const recalculated = Math.round((costVal + spread * 0.5) * 100) / 100;
                              setSingTotalPrice(String(recalculated));
                              setFeedbackMsg(
                                `Valor Sing recalculado (50% sobre economia real de ${formatBRL(spread)}): ${formatBRL(recalculated)}.`
                              );
                            } else {
                              setErrorMsg(
                                "Informe um Valor Referência na Cia maior que o Custo Milhas para recalcular."
                              );
                            }
                          }}
                          className="text-[10px] font-extrabold text-[#172C3B] hover:text-[#BD9472] underline"
                          title="Recalcula o Valor Final Sing usando 50% da diferença entre o preço real da Cia e o custo das milhas"
                        >
                          Recalcular Sing (50%)
                        </button>
                      </div>
                      <CurrencyBrlInput
                        value={airlineDirectReferencePrice}
                        onChangeValue={(raw) => setAirlineDirectReferencePrice(raw)}
                        placeholder="R$ 0,00"
                        className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-extrabold text-emerald-800 mb-1">
                        Valor Final Proposto Sing (R$) *
                      </label>
                      <CurrencyBrlInput
                        value={singTotalPrice}
                        onChangeValue={(raw) => setSingTotalPrice(raw)}
                        placeholder="R$ 0,00"
                        className="w-full rounded-xl border-2 border-emerald-400 bg-emerald-50/40 px-3 py-2 text-xs font-mono font-black text-emerald-800"
                      />
                    </div>
                  </div>

                  {/* Franquia de Bagagem da Cotação & Custo Real c/ Mala Despachada (23kg) */}
                  <div className="rounded-xl bg-teal-50/60 border border-teal-200 p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-teal-900">
                          🧳 Franquia de Bagagem (Exibida no Cartão PNG, WhatsApp, E-mails e Portal)
                        </div>
                        <p className="text-[11px] text-teal-800/90">
                          Confirme a regra de bagagem desta cotação ou aplique abaixo o custo real da mesma passagem já com mala despachada (23kg).
                        </p>
                      </div>
                      {googleTokensForSelectedFlight && (
                        <button
                          type="button"
                          disabled={googleBaggageLoading}
                          onClick={handleLookupGoogleCheckedBaggage}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-white text-[11px] font-extrabold transition shadow-2xs disabled:opacity-60"
                        >
                          <Search className="w-3.5 h-3.5 text-[#BD9472]" />
                          <span>
                            {googleBaggageLoading
                              ? "Consultando famílias tarifárias na Cia..."
                              : `Consultar Custo c/ Mala 23kg (${googleTokensForSelectedFlight.carrierLabel})`}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Opção exata já retornada na API EconoMilha (ex.: LATAM Standard / Full vs Light) */}
                    {(activeSelectedOutboundOffer?.checkedBagOption ||
                      activeSelectedReturnOffer?.checkedBagOption) && (
                      <div className="rounded-xl bg-white border border-teal-300 p-3 space-y-2">
                        <div className="text-[11px] font-extrabold text-teal-950">
                          ⚡ Tarifa Oficial com Mala Despachada (23kg) retornada pela API no mesmo voo:
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {activeSelectedOutboundOffer?.checkedBagOption && (
                            <button
                              type="button"
                              onClick={() =>
                                applySelectedOffersToPricing(
                                  activeSelectedOutboundOffer,
                                  activeSelectedReturnOffer,
                                  {
                                    outChecked: !useCheckedBagOutbound,
                                    retChecked: useCheckedBagReturn,
                                  }
                                )
                              }
                              className={`px-3 py-2 rounded-xl border text-[11px] font-extrabold transition ${
                                useCheckedBagOutbound
                                  ? "bg-emerald-600 text-white border-emerald-700 shadow-2xs"
                                  : "bg-teal-50 hover:bg-teal-100 text-teal-950 border-teal-300"
                              }`}
                            >
                              {useCheckedBagOutbound ? "✓ " : "+ "}
                              Ida c/ Mala 23kg (
                              {activeSelectedOutboundOffer.checkedBagOption.fareType}
                              ):{" "}
                              {formatBRL(
                                activeSelectedOutboundOffer.checkedBagOption
                                  .singFinalSalePriceTotal
                              )}{" "}
                              (+
                              {formatBRL(
                                activeSelectedOutboundOffer.checkedBagOption
                                  .extraSingPriceTotal
                              )}{" "}
                              •{" "}
                              {activeSelectedOutboundOffer.checkedBagOption.totalMilesRequired.toLocaleString(
                                "pt-BR"
                              )}{" "}
                              mi)
                            </button>
                          )}
                          {tripType === "ROUND_TRIP" &&
                            activeSelectedReturnOffer?.checkedBagOption && (
                              <button
                                type="button"
                                onClick={() =>
                                  applySelectedOffersToPricing(
                                    activeSelectedOutboundOffer,
                                    activeSelectedReturnOffer,
                                    {
                                      outChecked: useCheckedBagOutbound,
                                      retChecked: !useCheckedBagReturn,
                                    }
                                  )
                                }
                                className={`px-3 py-2 rounded-xl border text-[11px] font-extrabold transition ${
                                  useCheckedBagReturn
                                    ? "bg-emerald-600 text-white border-emerald-700 shadow-2xs"
                                    : "bg-teal-50 hover:bg-teal-100 text-teal-950 border-teal-300"
                                }`}
                              >
                                {useCheckedBagReturn ? "✓ " : "+ "}
                                Volta c/ Mala 23kg (
                                {activeSelectedReturnOffer.checkedBagOption.fareType}
                                ):{" "}
                                {formatBRL(
                                  activeSelectedReturnOffer.checkedBagOption
                                    .singFinalSalePriceTotal
                                )}{" "}
                                (+
                                {formatBRL(
                                  activeSelectedReturnOffer.checkedBagOption
                                    .extraSingPriceTotal
                                )}{" "}
                                •{" "}
                                {activeSelectedReturnOffer.checkedBagOption.totalMilesRequired.toLocaleString(
                                  "pt-BR"
                                )}{" "}
                                mi)
                              </button>
                            )}
                        </div>
                      </div>
                    )}

                    {/* Resultado da consulta sob demanda de famílias tarifárias no Google Flights */}
                    {googleBaggageResult && (
                      <div className="rounded-xl bg-white border border-sky-300 p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold text-sky-950">
                            Famílias Tarifárias & Regras de Bagagem na Cia Aérea:
                          </span>
                          <button
                            type="button"
                            onClick={() => setGoogleBaggageResult(null)}
                            className="text-[11px] text-gray-500 hover:text-gray-800"
                          >
                            Fechar
                          </button>
                        </div>

                        {googleBaggageResult.lowestCheckedBagOption ? (
                          <div className="rounded-lg bg-emerald-50 border border-emerald-300 p-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-extrabold text-emerald-950">
                                🧳 Menor tarifa c/ mala despachada:{" "}
                                {googleBaggageResult.lowestCheckedBagOption.bookWith} —{" "}
                                {googleBaggageResult.lowestCheckedBagOption.optionTitle}
                              </div>
                              <div className="text-[11px] font-mono text-emerald-800">
                                Total na Cia c/ Mala:{" "}
                                <strong>
                                  {formatBRL(
                                    googleBaggageResult.lowestCheckedBagOption
                                      .priceTotalBrl
                                  )}
                                </strong>
                                {googleBaggageResult.extraPriceForCheckedBagBrl !==
                                  null && (
                                  <span>
                                    {" "}
                                    (+
                                    {formatBRL(
                                      googleBaggageResult.extraPriceForCheckedBagBrl
                                    )}{" "}
                                    vs. tarifa básica de{" "}
                                    {formatBRL(
                                      googleBaggageResult.basePriceTotalBrl
                                    )}
                                    )
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const checkedOpt =
                                  googleBaggageResult.lowestCheckedBagOption!;
                                const currentMiles = Number(
                                  totalMilesRequired || 0
                                );
                                const currentCost = Number(milesCostTotal || 0);
                                setAirlineDirectReferencePrice(
                                  String(checkedOpt.priceTotalBrl)
                                );
                                if (currentMiles <= 0) {
                                  // Voo comercial em dinheiro: atualiza custo e venda Sing p/ a tarifa c/ mala
                                  setMilesCostTotal(
                                    String(checkedOpt.priceTotalBrl)
                                  );
                                  setSingTotalPrice(
                                    String(checkedOpt.priceTotalBrl)
                                  );
                                } else if (
                                  checkedOpt.priceTotalBrl > currentCost &&
                                  currentCost > 0
                                ) {
                                  // Voo em milhas: atualiza referência Cia c/ mala; se quiser somar a diferença de mala
                                  const extraBag =
                                    googleBaggageResult.extraPriceForCheckedBagBrl ||
                                    0;
                                  if (extraBag > 0) {
                                    const nextSing =
                                      Math.round(
                                        (Number(singTotalPrice || 0) + extraBag) *
                                          100
                                      ) / 100;
                                    setSingTotalPrice(String(nextSing));
                                  }
                                }
                                setBaggageSummary(
                                  checkedOpt.checkedBagsEstimate >= 2
                                    ? "1 item pessoal + 1 mala de mão (10kg) + 2 malas despachadas (23kg) por passageiro"
                                    : "1 item pessoal + 1 mala de mão (10kg) + 1 mala despachada (23kg) por passageiro"
                                );
                                setFeedbackMsg(
                                  `Tarifa com mala despachada (${checkedOpt.bookWith} — ${checkedOpt.optionTitle}: ${formatBRL(checkedOpt.priceTotalBrl)}) aplicada na proposta!`
                                );
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold transition"
                            >
                              Aplicar Tarifa c/ Mala 23kg na Proposta
                            </button>
                          </div>
                        ) : (
                          <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                            A companhia não retornou família tarifária fechada com mala despachada neste canal (bagagem vendida avulsa no check-in/reserva). Confira as observações tarifárias abaixo:
                          </div>
                        )}

                        {googleBaggageResult.baggagePriceNotes.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {googleBaggageResult.baggagePriceNotes.map(
                              (note, nIdx) => (
                                <span
                                  key={nIdx}
                                  className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700"
                                >
                                  {note}
                                </span>
                              )
                            )}
                          </div>
                        )}

                        {googleBaggageResult.options.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pt-1">
                            {googleBaggageResult.options.slice(0, 6).map((opt, idx) => (
                              <div
                                key={idx}
                                className={`rounded-lg border p-2 text-[11px] ${
                                  opt.includesCheckedBag
                                    ? "border-emerald-300 bg-emerald-50/50"
                                    : "border-gray-200 bg-gray-50"
                                }`}
                              >
                                <div className="font-extrabold text-[#172C3B] flex items-center justify-between gap-1">
                                  <span className="truncate">
                                    {opt.bookWith} • {opt.optionTitle}
                                  </span>
                                  <span className="font-mono text-emerald-700 shrink-0">
                                    {formatBRL(opt.priceTotalBrl)}
                                  </span>
                                </div>
                                <div className="text-[10px] text-gray-600 mt-0.5">
                                  {opt.includesCheckedBag
                                    ? `🧳 Inclui ${opt.checkedBagsEstimate} mala(s) despachada(s)`
                                    : "🎒 Sem mala despachada inclusa"}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold text-teal-900 uppercase">
                          Atalhos rápidos:
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setBaggageSummary(
                              "1 item pessoal + 1 mala de mão (até 10kg) — sem mala despachada inclusa"
                            )
                          }
                          className="px-2.5 py-1 rounded-full bg-white border border-amber-300 hover:bg-amber-50 text-[10px] font-bold text-amber-950"
                        >
                          🎒 Só Mão 10kg (s/ despachada)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setBaggageSummary(
                              "1 item pessoal + 1 mala de mão (10kg) + 1 mala despachada (23kg) por passageiro"
                            )
                          }
                          className="px-2.5 py-1 rounded-full bg-white border border-emerald-300 hover:bg-emerald-50 text-[10px] font-bold text-emerald-900"
                        >
                          🧳 Com 1 Mala Despachada (23kg)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setBaggageSummary(
                              "1 item pessoal + 1 mala de mão (10kg) + 2 malas despachadas (23kg) por passageiro"
                            )
                          }
                          className="px-2.5 py-1 rounded-full bg-white border border-emerald-300 hover:bg-emerald-50 text-[10px] font-bold text-emerald-900"
                        >
                          🧳🧳 Com 2 Malas Despachadas (23kg)
                        </button>
                      </div>
                      <input
                        type="text"
                        value={baggageSummary}
                        onChange={(e) => setBaggageSummary(e.target.value)}
                        placeholder="Ex.: 1 item pessoal + 1 mala de mão (até 10kg) — sem mala despachada inclusa"
                        className="w-full rounded-xl border border-teal-300 bg-white px-3 py-2 text-xs font-semibold text-[#172C3B]"
                      />
                    </div>
                  </div>
                  </>
                  )}

                  {/* Resumo Consolidado quando há Hospedagem (Pacote Voo + Hotel ou Só Hotel) */}
                  {quoteScopeMode !== "FLIGHT_ONLY" && (
                    <div className="rounded-xl bg-[#0E1B24] text-white border border-[#BD9472]/50 p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div className="space-y-0.5">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#BD9472]">
                          {quoteScopeMode === "HOTEL_ONLY"
                            ? "🏨 Resumo da Proposta de Hospedagem Sing"
                            : "✈️ + 🏨 Resumo Consolidado do Pacote (Voo + Hospedagem)"}
                        </div>
                        <div className="font-bold text-white">
                          {hotelName || "Hotel a definir"} ({computedHotelNightsCount}{" "}
                          diária{computedHotelNightsCount > 1 ? "s" : ""} •{" "}
                          {hotelRoomsCount} quarto{hotelRoomsCount > 1 ? "s" : ""})
                        </div>
                        {quoteScopeMode === "FLIGHT_AND_HOTEL" && (
                          <div className="text-[11px] font-mono text-[#E8E2D9]/80">
                            Aéreo Sing: {formatBRL(Number(singTotalPrice || 0))} +
                            Hotel Sing: {formatBRL(Number(hotelSingSaleBrl || 0))}
                          </div>
                        )}
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] uppercase font-bold text-[#BD9472]">
                          Valor Total Consolidado da Proposta
                        </div>
                        <div className="font-mono text-2xl font-black text-emerald-400">
                          {formatBRL(effectiveTotalSingBrl)}
                        </div>
                        {effectiveTotalReferenceBrl > effectiveTotalSingBrl && (
                          <div className="text-[11px] font-mono text-[#E8E2D9]/75">
                            Ref. Mercado: ~{formatBRL(effectiveTotalReferenceBrl)}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Abatimento de Crédito / Reembolso (Cobrar apenas a diferença) */}
                  <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-amber-900 mb-1">
                        Crédito / Reembolso a Deduzir (R$)
                      </label>
                      <CurrencyBrlInput
                        value={creditDeductionBrl}
                        onChangeValue={(raw) => setCreditDeductionBrl(raw)}
                        emptyWhenZero
                        placeholder="R$ 0,00 (opcional)"
                        className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-mono font-bold text-amber-950"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-amber-900 mb-1">
                        Motivo do Abatimento (opcional)
                      </label>
                      <input
                        type="text"
                        value={creditDeductionReason}
                        onChange={(e) => setCreditDeductionReason(e.target.value)}
                        placeholder="Ex.: Reembolso passagem anterior MCO → CNF"
                        className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs text-amber-950"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-emerald-900 mb-1">
                        Diferença Líquida a Cobrar do Cliente
                      </label>
                      <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 font-mono text-sm font-black text-emerald-800">
                        {formatBRL(
                          Math.max(
                            0,
                            effectiveTotalSingBrl -
                              Math.max(0, Number(creditDeductionBrl || 0))
                          )
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Barra de Economia & Margem */}
                  {(liveSavingsPreview > 0 || liveProfitPreview > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 flex items-center justify-between">
                        <span className="font-bold text-emerald-900">
                          Economia do Cliente vs. Cia Aérea:
                        </span>
                        <span className="font-mono font-black text-emerald-700">
                          {formatBRL(liveSavingsPreview)}
                        </span>
                      </div>
                      <div className="rounded-xl bg-[#172C3B] text-white px-4 py-2.5 flex items-center justify-between">
                        <span className="font-bold text-[#BD9472]">
                          Lucro Estimado Sing (Venda − Custo):
                        </span>
                        <span className="font-mono font-black">
                          {formatBRL(liveProfitPreview)}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Passageiros Opcionais já conhecidos */}
                  <div className="pt-3 border-t border-gray-100 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#172C3B] flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-[#BD9472]" />
                        <span>
                          Passageiros da Cotação ({passengers.length}) — opcional agora,
                          obrigatório ao converter para o CRM
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setPassengers((prev) => [
                            ...prev,
                            {
                              typeLabel: `Passageiro ${prev.length + 1}`,
                              fullName: prev.length === 0 ? customerName : "",
                              cpf: prev.length === 0 ? customerCpf : "",
                              birthDate: "",
                              phone: prev.length === 0 ? customerPhone : "",
                              email: prev.length === 0 ? customerEmail : "",
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FAF8F5] border border-gray-300 hover:border-[#BD9472] text-[11px] font-bold text-[#172C3B]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar Passageiro</span>
                      </button>
                    </div>

                    {selectedCustomerObj &&
                      selectedCustomerObj.frequentPassengers.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-gray-500 font-semibold">
                            Carteira do cliente:
                          </span>
                          {selectedCustomerObj.frequentPassengers.map((fp) => (
                            <button
                              key={fp.id}
                              type="button"
                              onClick={() => {
                                if (
                                  passengers.some(
                                    (p) => p.cpf && fp.cpf && p.cpf === fp.cpf
                                  )
                                ) {
                                  return;
                                }
                                setPassengers((prev) => [
                                  ...prev,
                                  {
                                    typeLabel: `Passageiro ${prev.length + 1}`,
                                    firstName: fp.firstName,
                                    lastName: fp.lastName,
                                    fullName: fp.fullName,
                                    cpf: fp.cpf,
                                    birthDate: fp.birthDate,
                                    phone: fp.phone,
                                    email: fp.email,
                                    passport: fp.passport,
                                    passportExpiry: fp.passportExpiry,
                                  },
                                ]);
                              }}
                              className="px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 hover:bg-sky-100 text-sky-900 font-bold"
                            >
                              + {fp.fullName}
                            </button>
                          ))}
                        </div>
                      )}

                    {passengers.length > 0 && (
                      <div className="space-y-2">
                        {passengers.map((pax, idx) => (
                          <div
                            key={idx}
                            className="grid grid-cols-1 sm:grid-cols-5 gap-2 p-2.5 rounded-xl bg-[#FAF8F5] border border-gray-200 text-xs items-center"
                          >
                            <input
                              type="text"
                              value={pax.fullName}
                              onChange={(e) =>
                                setPassengers((prev) =>
                                  prev.map((p, i) =>
                                    i === idx ? { ...p, fullName: e.target.value } : p
                                  )
                                )
                              }
                              placeholder="Nome completo"
                              className="sm:col-span-2 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs"
                            />
                            <input
                              type="text"
                              value={pax.cpf || ""}
                              onChange={(e) =>
                                setPassengers((prev) =>
                                  prev.map((p, i) =>
                                    i === idx ? { ...p, cpf: e.target.value } : p
                                  )
                                )
                              }
                              placeholder="CPF"
                              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                            />
                            <input
                              type="date"
                              value={pax.birthDate || ""}
                              onChange={(e) =>
                                setPassengers((prev) =>
                                  prev.map((p, i) =>
                                    i === idx ? { ...p, birthDate: e.target.value } : p
                                  )
                                )
                              }
                              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                            />
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={pax.phone || ""}
                                onChange={(e) =>
                                  setPassengers((prev) =>
                                    prev.map((p, i) =>
                                      i === idx ? { ...p, phone: e.target.value } : p
                                    )
                                  )
                                }
                                placeholder="WhatsApp"
                                className="flex-1 min-w-0 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setPassengers((prev) =>
                                    prev.filter((_, i) => i !== idx)
                                  )
                                }
                                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                                title="Remover"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Observações Internas da Equipe (não enviadas ao cliente)
                    </label>
                    <input
                      type="text"
                      value={internalNotes}
                      onChange={(e) => setInternalNotes(e.target.value)}
                      placeholder="Ex.: Cliente aguardando retorno do esposo até 18h, tarifa válida hoje..."
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                    />
                  </div>

                  {/* Botões de Registro & Continuação do Fluxo */}
                  <div className="pt-3 border-t border-gray-100 flex flex-col md:flex-row gap-2.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveQuote("SAVE_ONLY")}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border-2 border-[#172C3B] text-[#172C3B] hover:bg-gray-50 font-extrabold text-xs transition disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {saving
                          ? "Salvando..."
                          : editingQuoteId
                          ? "Salvar Alterações da Cotação"
                          : "Registrar Cotação"}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveQuote("SAVE_AND_WHATSAPP")}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs transition shadow-sm disabled:opacity-60"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Registrar & Enviar Proposta no WhatsApp</span>
                    </button>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveQuote("SAVE_AND_CONVERT")}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0E1B24] hover:bg-[#172C3B] text-[#BD9472] border border-[#BD9472]/50 font-extrabold text-xs transition shadow-sm disabled:opacity-60"
                    >
                      <ArrowRight className="w-4 h-4" />
                      <span>Registrar & Seguir Fluxo no CRM Agora</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* ===============================================================
                 ABA 2: COTAÇÕES REGISTRADAS & CONVERSÃO PARA O CRM
                 =============================================================== */
              <div className="space-y-4">
                {/* Barra de Filtros */}
                <div className="rounded-2xl bg-white border border-gray-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder="Buscar por protocolo COT, cliente, telefone, rota ou admin..."
                      className="w-full pl-10 pr-4 py-2 rounded-xl border border-gray-300 text-xs"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      disabled={evaluatingMileAudit}
                      onClick={handleEvaluateQuoteMileRates}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition shadow-2xs disabled:opacity-60 ${
                        outdatedQuoteMap.size > 0
                          ? "bg-red-600 hover:bg-red-700 text-white border-red-700"
                          : "bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-300"
                      }`}
                      title="Verifica se o aumento dos valores de milheiros deixou alguma cotação aberta com valor proposto inferior ao cálculo atual"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          evaluatingMileAudit ? "animate-spin" : ""
                        }`}
                      />
                      <span>
                        {evaluatingMileAudit
                          ? "Avaliando Milheiros..."
                          : "Avaliar Atualização de Milheiros"}
                      </span>
                      {outdatedQuoteMap.size > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-white text-red-700 font-mono text-[10px] font-black">
                          {outdatedQuoteMap.size}
                        </span>
                      )}
                    </button>

                    <select
                      value={filterAdminEmail}
                      onChange={(e) => setFilterAdminEmail(e.target.value)}
                      className="rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-[#172C3B]"
                    >
                      <option value="ALL">Todos os Admins Originadores</option>
                      {adminUsers.map((adm) => (
                        <option key={adm.email} value={adm.email}>
                          {adm.name} ({adm.email})
                        </option>
                      ))}
                    </select>
                    <select
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value)}
                      className="rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-[#172C3B]"
                    >
                      <option value="ALL">Todos os Status</option>
                      {ALL_ASSISTED_QUOTE_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {ASSISTED_QUOTE_STATUS_META[st].label}
                        </option>
                      ))}
                    </select>

                    <div className="inline-flex rounded-xl bg-gray-100 p-1 text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => setQuotesViewMode("KANBAN")}
                        className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1 transition ${
                          quotesViewMode === "KANBAN"
                            ? "bg-[#172C3B] text-white"
                            : "text-gray-600 hover:text-[#172C3B]"
                        }`}
                      >
                        <KanbanSquare className="w-3.5 h-3.5" />
                        <span>Kanban</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuotesViewMode("LIST")}
                        className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1 transition ${
                          quotesViewMode === "LIST"
                            ? "bg-[#172C3B] text-white"
                            : "text-gray-600 hover:text-[#172C3B]"
                        }`}
                      >
                        <ListFilter className="w-3.5 h-3.5" />
                        <span>Lista</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Painel de Auditoria de Milheiro nas Cotações */}
                {mileAudit &&
                  (showMileAuditPanel || outdatedQuoteMap.size > 0) && (
                    <div
                      className={`rounded-2xl border-2 p-4 space-y-3 ${
                        outdatedQuoteMap.size > 0
                          ? "bg-red-50/80 border-red-300"
                          : "bg-emerald-50/80 border-emerald-300"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          {outdatedQuoteMap.size > 0 ? (
                            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                          )}
                          <div>
                            <div className="font-extrabold text-[#172C3B]">
                              {outdatedQuoteMap.size > 0
                                ? `${outdatedQuoteMap.size} cotação(ões) aberta(s) com proposta inferior ao valor atual do milheiro`
                                : "Todas as cotações abertas estão compatíveis com a tabela atual de milheiros"}
                            </div>
                            <div className="text-[11px] text-gray-600 font-mono">
                              LATAM: R${" "}
                              {Number(
                                mileAudit.mileCostTable.LATAM || 0
                              ).toFixed(2)}{" "}
                              • Smiles: R${" "}
                              {Number(mileAudit.mileCostTable.GOL || 0).toFixed(
                                2
                              )}{" "}
                              • Azul: R${" "}
                              {Number(
                                mileAudit.mileCostTable.AZUL || 0
                              ).toFixed(2)}{" "}
                              • Azul Mundo: R${" "}
                              {Number(
                                mileAudit.mileCostTable.AZUL_PELO_MUNDO ||
                                  mileAudit.mileCostTable.OUTRAS ||
                                  80
                              ).toFixed(2)}{" "}
                              • TAP: R${" "}
                              {Number(mileAudit.mileCostTable.TAP || 0).toFixed(
                                2
                              )}{" "}
                              • AA: R${" "}
                              {Number(
                                mileAudit.mileCostTable.AMERICAN || 0
                              ).toFixed(2)}{" "}
                              • Iberia: R${" "}
                              {Number(
                                mileAudit.mileCostTable.IBERIA || 0
                              ).toFixed(2)}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowMileAuditPanel(false)}
                          className="p-1.5 rounded-lg text-gray-500 hover:bg-white/60"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {outdatedQuoteMap.size > 0 && (
                        <div className="space-y-2">
                          {Array.from(outdatedQuoteMap.values()).map((ev) => {
                            const busy = updatingQuoteAuditId === ev.id;
                            return (
                              <div
                                key={ev.id}
                                className="rounded-xl bg-white border border-red-300 p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs"
                              >
                                <div>
                                  <div className="font-extrabold text-[#172C3B] flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono">{ev.id}</span>
                                    <span>• {ev.customerName}</span>
                                    <span>
                                      ({ev.origin} → {ev.destination})
                                    </span>
                                    <span className="px-2 py-0.5 rounded bg-red-100 text-red-900 text-[10px] font-bold">
                                      {ev.programLabel} a R${" "}
                                      {ev.appliedCurrentMileRate.toFixed(2)}/mil
                                    </span>
                                  </div>
                                  <div className="text-[11px] font-mono text-gray-700 mt-0.5">
                                    Custo: {formatBRL(ev.recordedMilesCostBrl)}{" "}
                                    →{" "}
                                    <strong>
                                      {formatBRL(ev.recalculatedMilesCostBrl)}
                                    </strong>{" "}
                                    | Proposta:{" "}
                                    <span className="line-through text-red-600">
                                      {formatBRL(ev.currentPayableBrl)}
                                    </span>{" "}
                                    →{" "}
                                    <strong className="text-emerald-700">
                                      {formatBRL(ev.recalculatedPayableBrl)}
                                    </strong>{" "}
                                    <span className="text-red-700 font-bold">
                                      (+{formatBRL(ev.proposalShortfallBrl)})
                                    </span>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleUpdateQuoteMileRateAndResend(
                                        ev,
                                        false
                                      )
                                    }
                                    className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-[#0E1B24] text-[11px] font-extrabold transition disabled:opacity-60"
                                  >
                                    {busy
                                      ? "Atualizando..."
                                      : `Atualizar p/ ${formatBRL(
                                          ev.recalculatedPayableBrl
                                        )} & Voltar p/ Reenvio`}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleUpdateQuoteMileRateAndResend(
                                        ev,
                                        true
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold transition disabled:opacity-60"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    <span>Atualizar &amp; Reenviar Zap</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                {loading ? (
                  <div className="rounded-2xl bg-white border border-gray-200 p-10 text-center text-sm text-gray-500">
                    Carregando cotações assistidas...
                  </div>
                ) : filteredQuotes.length === 0 ? (
                  <div className="rounded-2xl bg-white border border-dashed border-gray-300 p-12 text-center space-y-3">
                    <Plane className="w-8 h-8 text-gray-300 mx-auto" />
                    <div className="text-sm font-bold text-[#172C3B]">
                      Nenhuma cotação encontrada
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("NEW")}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#172C3B] text-white text-xs font-bold"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#BD9472]" />
                      <span>Criar Primeira Cotação via Atendente</span>
                    </button>
                  </div>
                ) : quotesViewMode === "KANBAN" ? (
                  /* VISÃO KANBAN DE COTAÇÕES ASSISTIDAS */
                  <div className="space-y-2">
                    <div className="text-[11px] text-gray-500 flex items-center gap-1.5 px-1">
                      <GripVertical className="w-3.5 h-3.5 text-[#BD9472]" />
                      <span>
                        Arraste qualquer cotação entre as colunas para atualizar o status, ou use <strong>Avaliar Atualização de Milheiros</strong> para detectar propostas defasadas e retornar para <strong>Cotada (Pronta p/ Envio)</strong>.
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 items-start">
                      {(
                        [
                          "RASCUNHO",
                          "COTADA",
                          "ENVIADA_CLIENTE",
                          "APROVADA",
                          "CONVERTIDA_DEMANDA",
                          "RECUSADA",
                        ] as AssistedQuoteStatus[]
                      ).map((colSt) => {
                        const colMeta = ASSISTED_QUOTE_STATUS_META[colSt];
                        const colQuotes = filteredQuotes.filter((q) =>
                          colSt === "RECUSADA"
                            ? q.status === "RECUSADA" || q.status === "EXPIRADA"
                            : q.status === colSt
                        );
                        const isDropHere =
                          dragOverQuoteStatus === colSt &&
                          colSt !== "CONVERTIDA_DEMANDA";
                        return (
                          <div
                            key={colSt}
                            onDragOver={(e) => {
                              if (colSt === "CONVERTIDA_DEMANDA") return;
                              e.preventDefault();
                              if (dragOverQuoteStatus !== colSt) {
                                setDragOverQuoteStatus(colSt);
                              }
                            }}
                            onDragLeave={(e) => {
                              if (
                                !e.currentTarget.contains(
                                  e.relatedTarget as Node
                                )
                              ) {
                                setDragOverQuoteStatus((cur) =>
                                  cur === colSt ? null : cur
                                );
                              }
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              const qId = draggedQuoteId;
                              setDraggedQuoteId(null);
                              setDragOverQuoteStatus(null);
                              if (!qId || colSt === "CONVERTIDA_DEMANDA") return;
                              const target = quotes.find((x) => x.id === qId);
                              if (
                                !target ||
                                target.convertedOrderId ||
                                target.status === colSt
                              )
                                return;
                              void handleQuickStatusChange(qId, colSt);
                            }}
                            className={`rounded-2xl bg-white border overflow-hidden shadow-xs transition ${
                              isDropHere
                                ? "border-[#BD9472] ring-2 ring-[#BD9472]/40 bg-[#FAF8F5]"
                                : "border-gray-200"
                            }`}
                          >
                            <div className="px-3.5 py-3 border-b border-gray-200 bg-[#FAF8F5] flex items-center justify-between gap-2">
                              <div className="text-xs font-extrabold text-[#172C3B] truncate">
                                {colSt === "RECUSADA"
                                  ? "Recusada / Expirada"
                                  : colMeta.shortLabel}
                              </div>
                              <span className="px-2 py-0.5 rounded-full bg-white border border-gray-200 font-mono text-xs font-black text-[#172C3B]">
                                {colQuotes.length}
                              </span>
                            </div>

                            <div className="p-2.5 space-y-2.5 min-h-[180px] max-h-[72vh] overflow-y-auto">
                              {colQuotes.length === 0 ? (
                                <div className="p-4 rounded-xl border border-dashed border-gray-200 text-center text-[11px] text-gray-400">
                                  Sem cotações
                                </div>
                              ) : (
                                colQuotes.map((q) => {
                                  const drift = outdatedQuoteMap.get(q.id);
                                  const busyAudit =
                                    updatingQuoteAuditId === q.id;
                                  const payableVal = Math.max(
                                    0,
                                    Number(q.singTotalPrice || 0) -
                                      Number(q.creditDeductionBrl || 0)
                                  );
                                  return (
                                    <div
                                      key={q.id}
                                      draggable={!q.convertedOrderId}
                                      onDragStart={() =>
                                        setDraggedQuoteId(q.id)
                                      }
                                      onDragEnd={() => {
                                        setDraggedQuoteId(null);
                                        setDragOverQuoteStatus(null);
                                      }}
                                      className={`rounded-xl border p-3 space-y-2 text-xs transition hover:shadow-sm ${
                                        drift
                                          ? drift.severity ===
                                            "CRITICAL_BELOW_COST"
                                            ? "border-red-500 border-l-4 bg-red-50/40"
                                            : "border-amber-400 border-l-4 bg-amber-50/40"
                                          : "border-gray-200 bg-white hover:border-[#BD9472]"
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="font-mono text-[11px] font-black text-[#172C3B]">
                                          {q.id}
                                        </span>
                                        <span className="font-mono text-xs font-black text-emerald-700">
                                          {formatBRL(payableVal)}
                                        </span>
                                      </div>

                                      <div className="font-extrabold text-[#172C3B] truncate">
                                        {q.customerName}
                                      </div>

                                      <div className="text-[11px] font-bold text-orange-600">
                                        {q.hotelInclusion?.onlyHotel
                                          ? `🏨 ${q.destination} • ${q.hotelInclusion.hotelName}`
                                          : `${q.origin} → ${q.destination} • ${
                                              q.airline || "Cia"
                                            }`}
                                      </div>
                                      {q.hotelInclusion?.included &&
                                        !q.hotelInclusion.onlyHotel && (
                                          <div className="text-[10px] font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded px-1.5 py-0.5 truncate">
                                            🏨 + {q.hotelInclusion.hotelName} (
                                            {q.hotelInclusion.nightsCount}d)
                                          </div>
                                        )}

                                      <div className="text-[10px] text-gray-600 font-mono">
                                        Ida: {q.departureDate}
                                        {q.tripType === "ROUND_TRIP" &&
                                        q.returnDate
                                          ? ` • Volta: ${q.returnDate}`
                                          : ""}{" "}
                                        •{" "}
                                        {Number(
                                          q.totalMilesRequired || 0
                                        ).toLocaleString("pt-BR")}{" "}
                                        mi
                                      </div>

                                      {drift && (
                                        <div className="rounded-lg bg-red-100/80 border border-red-300 p-2 space-y-1.5 text-red-950">
                                          <div className="text-[10px] font-extrabold leading-tight flex items-center gap-1">
                                            <AlertTriangle className="w-3 h-3 text-red-600 shrink-0" />
                                            <span>
                                              Milheiro subiu: Atual{" "}
                                              {formatBRL(
                                                drift.recalculatedPayableBrl
                                              )}{" "}
                                              (+
                                              {formatBRL(
                                                drift.proposalShortfallBrl
                                              )}
                                              )
                                            </span>
                                          </div>
                                          <button
                                            type="button"
                                            disabled={busyAudit}
                                            onClick={() =>
                                              handleUpdateQuoteMileRateAndResend(
                                                drift,
                                                true
                                              )
                                            }
                                            className="w-full py-1 px-2 rounded-md bg-[#0E1B24] hover:bg-[#172C3B] text-[#BD9472] text-[10px] font-extrabold transition disabled:opacity-60"
                                          >
                                            {busyAudit
                                              ? "Atualizando..."
                                              : "Atualizar & Voltar p/ Reenvio"}
                                          </button>
                                        </div>
                                      )}

                                      <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-gray-100">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleSendExistingWhatsApp(q)
                                          }
                                          className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-extrabold"
                                        >
                                          Zap
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setProposalCardData({
                                              id: q.id,
                                              customerName: q.customerName,
                                              customerPhone: q.customerPhone,
                                              consultantName:
                                                q.originatedByAdminName ||
                                                q.originatedByAdminEmail,
                                              origin: q.origin,
                                              destination: q.destination,
                                              originCity: q.originCity,
                                              destinationCity:
                                                q.destinationCity,
                                              tripType: q.tripType,
                                              departureDate: q.departureDate,
                                              returnDate: q.returnDate,
                                              airline: q.airline,
                                              flightCode: q.flightCode,
                                              outboundDepartureTime:
                                                q.outboundDepartureTime,
                                              outboundArrivalTime:
                                                q.outboundArrivalTime,
                                              returnAirline: q.returnAirline,
                                              returnFlightCode:
                                                q.returnFlightCode,
                                              returnDepartureTime:
                                                q.returnDepartureTime,
                                              returnArrivalTime:
                                                q.returnArrivalTime,
                                              passengersSummary:
                                                q.passengersSummary,
                                              cabinClass: q.cabinClass,
                                              baggageSummary: q.baggageSummary,
                                              hotelInclusion: q.hotelInclusion,
                                              singTotalPrice: q.singTotalPrice,
                                              airlineDirectReferencePrice:
                                                q.airlineDirectReferencePrice,
                                              savingsAmount: q.savingsAmount,
                                            })
                                          }
                                          className="px-2 py-1 rounded-lg bg-[#172C3B] text-[#BD9472] text-[10px] font-extrabold"
                                        >
                                          PNG
                                        </button>
                                        {!q.convertedOrderId && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                loadQuoteIntoForm(q)
                                              }
                                              className="px-2 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-[#172C3B] text-[10px] font-bold"
                                            >
                                              Editar
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                openConvertModal(q)
                                              }
                                              className="px-2 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 text-[10px] font-extrabold"
                                            >
                                              → CRM
                                            </button>
                                          </>
                                        )}
                                        {q.convertedOrderId && (
                                          <Link
                                            href={`/admin/crm?demandId=${encodeURIComponent(
                                              q.convertedOrderId
                                            )}`}
                                            className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-900 text-[10px] font-extrabold"
                                          >
                                            {q.convertedOrderId}
                                          </Link>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredQuotes.map((q) => {
                      const meta = ASSISTED_QUOTE_STATUS_META[q.status];
                      const directCheckoutUrl = buildDirectCheckoutUrl(
                        q.id,
                        typeof window !== "undefined"
                          ? window.location.origin
                          : "https://www.singviagens.com.br"
                      );
                      const waQuick = buildAssistedQuoteClientWhatsApp({
                        ...q,
                        checkoutDirectUrl: directCheckoutUrl,
                      });
                      return (
                        <div
                          key={q.id}
                          className="rounded-2xl bg-white border border-gray-200 p-5 shadow-xs space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-black text-[#172C3B]">
                                  {q.id}
                                </span>
                                <span
                                  className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${meta.badgeClass}`}
                                >
                                  {meta.label}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-[#FAF8F5] border border-[#BD9472]/40 text-[10px] font-bold text-[#172C3B]">
                                  Originada por:{" "}
                                  {q.originatedByAdminName ||
                                    q.originatedByAdminEmail}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px] font-semibold">
                                  Canal: {q.contactChannel}
                                </span>
                                <span className="text-[10px] font-mono text-gray-400">
                                  {new Date(q.createdAt).toLocaleString("pt-BR")}
                                </span>
                              </div>
                              <div className="text-base font-extrabold text-[#172C3B]">
                                {q.customerName}{" "}
                                <span className="font-mono text-xs font-semibold text-gray-500">
                                  • {q.customerPhone || "Sem telefone"}
                                  {q.customerEmail ? ` • ${q.customerEmail}` : ""}
                                </span>
                              </div>
                            </div>

                            <div className="text-right">
                              {Number(q.creditDeductionBrl || 0) > 0 ? (
                                <>
                                  <div className="text-[10px] font-bold uppercase text-amber-700">
                                    Diferença a Cobrar
                                  </div>
                                  <div className="font-mono text-xl font-black text-emerald-700">
                                    {formatBRL(
                                      Math.max(
                                        0,
                                        Number(q.singTotalPrice || 0) -
                                          Number(q.creditDeductionBrl || 0)
                                      )
                                    )}
                                  </div>
                                  <div className="text-[10px] font-mono text-gray-500">
                                    Nova {formatBRL(q.singTotalPrice)} − Crédito{" "}
                                    {formatBRL(Number(q.creditDeductionBrl || 0))}
                                  </div>
                                </>
                              ) : (
                                <div className="font-mono text-xl font-black text-emerald-700">
                                  {formatBRL(q.singTotalPrice)}
                                </div>
                              )}
                              {q.savingsAmount > 0 && (
                                <div className="text-[11px] font-bold text-emerald-700">
                                  Economia de {formatBRL(q.savingsAmount)} vs. Cia
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 rounded-xl bg-[#FAF8F5] border border-gray-200 p-3 text-xs">
                            <div>
                              <div className="text-[10px] uppercase font-bold text-gray-400">
                                Trecho & Datas
                              </div>
                              <div className="font-extrabold text-[#172C3B]">
                                {q.originCity || q.origin} →{" "}
                                {q.destinationCity || q.destination}
                              </div>
                              <div className="text-[11px] text-gray-600 flex items-center gap-1 mt-0.5">
                                <Calendar className="w-3 h-3 text-[#BD9472]" />
                                <span>
                                  Ida: {q.departureDate}
                                  {q.outboundDepartureTime
                                    ? ` (${q.outboundDepartureTime}${
                                        q.outboundArrivalTime
                                          ? `→${q.outboundArrivalTime}`
                                          : ""
                                      })`
                                    : ""}
                                </span>
                              </div>
                              {q.tripType === "ROUND_TRIP" && q.returnDate && (
                                <div className="text-[11px] text-gray-600">
                                  Volta: {q.returnDate}
                                  {q.returnDepartureTime
                                    ? ` (${q.returnDepartureTime}${
                                        q.returnArrivalTime
                                          ? `→${q.returnArrivalTime}`
                                          : ""
                                      })`
                                    : ""}
                                </div>
                              )}
                            </div>

                            <div>
                              <div className="text-[10px] uppercase font-bold text-gray-400">
                                Cia & Voo
                              </div>
                              <div className="font-bold text-orange-600">
                                {q.airline || "A definir"}
                                {q.flightCode ? ` (${q.flightCode})` : ""}
                              </div>
                              {q.returnFlightCode && (
                                <div className="text-[11px] text-gray-600">
                                  Volta: {q.returnAirline || q.airline} (
                                  {q.returnFlightCode})
                                </div>
                              )}
                              {q.hotelInclusion?.included && (
                                <div className="mt-1 rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-1 text-[10px] font-bold text-indigo-900">
                                  🏨 {q.hotelInclusion.hotelName} (
                                  {q.hotelInclusion.nightsCount}d •{" "}
                                  {q.hotelInclusion.roomsCount} qto)
                                </div>
                              )}
                            </div>

                            <div>
                              <div className="text-[10px] uppercase font-bold text-gray-400">
                                Passageiros & Milhas
                              </div>
                              <div className="font-bold text-[#172C3B]">
                                {q.passengersSummary}
                              </div>
                              <div className="font-mono text-[11px] text-gray-600">
                                {Number(q.totalMilesRequired || 0).toLocaleString(
                                  "pt-BR"
                                )}{" "}
                                milhas • Custo {formatBRL(q.milesCostTotal)}
                              </div>
                              <div className="text-[10px] font-semibold text-teal-900 mt-0.5">
                                🧳{" "}
                                {normalizeBaggageDisclosureText(
                                  q.baggageSummary,
                                  q.cabinClass
                                )}
                              </div>
                            </div>

                            <div>
                              <div className="text-[10px] uppercase font-bold text-gray-400">
                                Pedido enviado ao atendente
                              </div>
                              <div className="text-[11px] text-gray-700 line-clamp-3">
                                {q.clientRequestNotes || "—"}
                              </div>
                            </div>
                          </div>

                          {/* Alerta na Visão Lista caso o Milheiro tenha subido */}
                          {(() => {
                            const drift = outdatedQuoteMap.get(q.id);
                            if (!drift) return null;
                            const busy = updatingQuoteAuditId === q.id;
                            return (
                              <div className="rounded-xl bg-red-50 border border-red-300 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2 text-red-950">
                                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                                  <span>
                                    <strong>
                                      Proposta defasada pelo aumento do milheiro (
                                      {drift.programLabel}: R${" "}
                                      {drift.appliedCurrentMileRate.toFixed(2)}
                                      /mil):
                                    </strong>{" "}
                                    valor proposto{" "}
                                    <span className="line-through">
                                      {formatBRL(drift.currentPayableBrl)}
                                    </span>{" "}
                                    → valor recalculado{" "}
                                    <strong>
                                      {formatBRL(drift.recalculatedPayableBrl)}
                                    </strong>{" "}
                                    (+{formatBRL(drift.proposalShortfallBrl)})
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    handleUpdateQuoteMileRateAndResend(
                                      drift,
                                      true
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold transition disabled:opacity-60"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>
                                    {busy
                                      ? "Atualizando..."
                                      : "Atualizar Valor & Voltar p/ Reenvio (Zap)"}
                                  </span>
                                </button>
                              </div>
                            );
                          })()}

                          {/* Barra de Ações */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setProposalCardData({
                                    id: q.id,
                                    customerName: q.customerName,
                                    customerPhone: q.customerPhone,
                                    consultantName:
                                      q.originatedByAdminName ||
                                      q.originatedByAdminEmail,
                                    origin: q.origin,
                                    destination: q.destination,
                                    originCity: q.originCity,
                                    destinationCity: q.destinationCity,
                                    tripType: q.tripType,
                                    departureDate: q.departureDate,
                                    returnDate: q.returnDate,
                                    airline: q.airline,
                                    flightCode: q.flightCode,
                                    outboundDepartureTime: q.outboundDepartureTime,
                                    outboundArrivalTime: q.outboundArrivalTime,
                                    returnAirline: q.returnAirline,
                                    returnFlightCode: q.returnFlightCode,
                                    returnDepartureTime: q.returnDepartureTime,
                                    returnArrivalTime: q.returnArrivalTime,
                                    passengersSummary: q.passengersSummary,
                                    cabinClass: q.cabinClass,
                                    baggageSummary: q.baggageSummary,
                                    hotelInclusion: q.hotelInclusion,
                                    singTotalPrice: q.singTotalPrice,
                                    airlineDirectReferencePrice:
                                      q.airlineDirectReferencePrice,
                                    savingsAmount: q.savingsAmount,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-[#BD9472] text-xs font-extrabold transition"
                              >
                                <ImageIcon className="w-3.5 h-3.5" />
                                <span>Cartão PNG da Proposta</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSendExistingWhatsApp(q)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>Enviar Proposta no WhatsApp</span>
                              </button>
                              {!q.convertedOrderId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    copyText(`checkout-${q.id}`, directCheckoutUrl);
                                    setFeedbackMsg(
                                      `Link de Checkout Direto da cotação ${q.id} copiado! Envie ao cliente para fechar e pagar online.`
                                    );
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold transition shadow-xs"
                                >
                                  {copiedKey === `checkout-${q.id}` ? (
                                    <Check className="w-3.5 h-3.5" />
                                  ) : (
                                    <Link2 className="w-3.5 h-3.5" />
                                  )}
                                  <span>
                                    {copiedKey === `checkout-${q.id}`
                                      ? "Link Copiado!"
                                      : "Link Checkout Direto"}
                                  </span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  copyText(`copy-${q.id}`, waQuick.formattedMessage);
                                  setFeedbackMsg(
                                    `Texto da proposta ${q.id} copiado para colar no WhatsApp!`
                                  );
                                }}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-gray-300 hover:border-[#BD9472] text-xs font-bold text-[#172C3B]"
                              >
                                {copiedKey === `copy-${q.id}` ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <ClipboardCopy className="w-3.5 h-3.5" />
                                )}
                                <span>Copiar Texto</span>
                              </button>
                              <Link
                                href={`/admin/logistica?assistedQuoteId=${encodeURIComponent(q.id)}`}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-xs font-extrabold text-indigo-800 transition"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                                <span>Logística Terrestre</span>
                              </Link>
                              <button
                                type="button"
                                onClick={() =>
                                  handleStartAnotherQuoteForClient(q)
                                }
                                title="Iniciar uma nova cotação com outro destino ou data já aproveitando todos os dados deste cliente"
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 hover:bg-amber-100 text-xs font-extrabold text-amber-950 transition"
                              >
                                <Plus className="w-3.5 h-3.5 text-amber-700" />
                                <span>+ Nova Cotação p/ Cliente</span>
                              </button>
                              {!q.convertedOrderId && (
                                <button
                                  type="button"
                                  onClick={() => loadQuoteIntoForm(q)}
                                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-gray-300 hover:border-[#BD9472] text-xs font-bold text-[#172C3B]"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>Editar / Re-cotar</span>
                                </button>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {q.convertedOrderId ? (
                                <Link
                                  href={`/admin/crm?demandId=${encodeURIComponent(
                                    q.convertedOrderId
                                  )}`}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-[#BD9472] text-xs font-extrabold transition shadow-xs"
                                >
                                  <KanbanSquare className="w-3.5 h-3.5" />
                                  <span>
                                    Abrir Demanda {q.convertedOrderId} no CRM
                                  </span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </Link>
                              ) : (
                                <>
                                  <select
                                    value={q.status}
                                    onChange={(e) =>
                                      handleQuickStatusChange(
                                        q.id,
                                        e.target.value as AssistedQuoteStatus
                                      )
                                    }
                                    className="rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-[11px] font-bold text-[#172C3B]"
                                  >
                                    {ALL_ASSISTED_QUOTE_STATUSES.filter(
                                      (s) => s !== "CONVERTIDA_DEMANDA"
                                    ).map((st) => (
                                      <option key={st} value={st}>
                                        {ASSISTED_QUOTE_STATUS_META[st].shortLabel}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => openConvertModal(q)}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0E1B24] hover:bg-[#172C3B] text-[#BD9472] border border-[#BD9472]/50 text-xs font-extrabold transition shadow-xs"
                                  >
                                    <UserCheck className="w-3.5 h-3.5" />
                                    <span>Seguir Fluxo → Criar Demanda CRM</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteQuote(q.id)}
                                    title="Excluir cotação"
                                    className="p-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* MODAL DE CONVERSÃO DA COTAÇÃO EM DEMANDA NO CRM ("SEGUIR FLUXO") */}
      {convertingQuote && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-gray-200 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-[#0E1B24] text-white px-6 py-4 flex items-center justify-between border-b border-[#BD9472]/40">
              <div>
                <div className="text-[10px] font-mono uppercase text-[#BD9472] font-bold">
                  Seguir Fluxo para o CRM • Cotação {convertingQuote.id}
                </div>
                <h3 className="text-base font-extrabold mt-0.5">
                  Confirmar Passageiros & Criar Demanda de Viagem
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConvertingQuote(null)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto text-xs">
              <div className="rounded-xl bg-[#FAF8F5] border border-gray-200 p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-extrabold text-[#172C3B]">
                    {convertingQuote.origin} → {convertingQuote.destination} •{" "}
                    {convertingQuote.airline} ({convertingQuote.flightCode})
                  </div>
                  <div className="text-[11px] text-gray-600">
                    Originada por:{" "}
                    <strong>{convertingQuote.originatedByAdminName}</strong> •
                    Cliente: <strong>{convertingQuote.customerName}</strong>
                  </div>
                </div>
                <div className="font-mono font-black text-base text-emerald-700">
                  {formatBRL(convertingQuote.singTotalPrice)}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Etapa Inicial no CRM de Demandas
                </label>
                <select
                  value={convertInitialStatus}
                  onChange={(e) =>
                    setConvertInitialStatus(
                      e.target.value as
                        | "SOLICITACAO_PENDENTE"
                        | "SOLICITACAO_EM_ANDAMENTO"
                    )
                  }
                  className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-[#172C3B]"
                >
                  <option value="SOLICITACAO_PENDENTE">
                    1. Solicitação Pendente (entrada padrão do funil)
                  </option>
                  <option value="SOLICITACAO_EM_ANDAMENTO">
                    2. Solicitação em Andamento (já iniciar emissão com vendedor)
                  </option>
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase text-[#172C3B]">
                    Dados dos Passageiros (enviados ao vendedor de milhas no CRM)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setConvertPassengers((prev) => [
                        ...prev,
                        {
                          typeLabel: `Passageiro ${prev.length + 1}`,
                          fullName: "",
                          cpf: "",
                          birthDate: "",
                          phone: "",
                          email: "",
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-[11px] font-bold"
                  >
                    <Plus className="w-3 h-3" />
                    <span>+ Passageiro</span>
                  </button>
                </div>

                {convertPassengers.map((pax, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-xl bg-[#FAF8F5] border border-gray-200"
                  >
                    <input
                      type="text"
                      value={pax.fullName}
                      onChange={(e) =>
                        setConvertPassengers((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, fullName: e.target.value } : p
                          )
                        )
                      }
                      placeholder="Nome Completo do Passageiro *"
                      className="sm:col-span-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold"
                    />
                    <input
                      type="text"
                      value={pax.cpf || ""}
                      onChange={(e) =>
                        setConvertPassengers((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, cpf: e.target.value } : p
                          )
                        )
                      }
                      placeholder="CPF"
                      className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-mono"
                    />
                    <input
                      type="date"
                      value={pax.birthDate || ""}
                      onChange={(e) =>
                        setConvertPassengers((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, birthDate: e.target.value } : p
                          )
                        )
                      }
                      className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={pax.phone || ""}
                      onChange={(e) =>
                        setConvertPassengers((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, phone: e.target.value } : p
                          )
                        )
                      }
                      placeholder="WhatsApp (para envio do bilhete)"
                      className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={pax.passport || ""}
                      onChange={(e) =>
                        setConvertPassengers((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, passport: e.target.value } : p
                          )
                        )
                      }
                      placeholder="Passaporte (se internacional)"
                      className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-mono"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConvertingQuote(null)}
                className="px-4 py-2.5 rounded-xl border border-gray-300 bg-white text-xs font-bold text-gray-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={convertingBusy}
                onClick={handleConfirmConvertToDemand}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition shadow disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {convertingBusy
                    ? "Criando Demanda..."
                    : "Confirmar & Criar Demanda no CRM"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
      {proposalCardData && (
        <QuoteProposalImageModal
          proposal={proposalCardData}
          onClose={() => setProposalCardData(null)}
        />
      )}
    </div>
  );
}
