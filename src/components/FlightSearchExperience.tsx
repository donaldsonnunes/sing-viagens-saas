"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  type Airport,
  cleanAirportCityNameForHotel,
  findAirportByIata,
  isSameCityAirports,
  resolveHotelTownHintFromAirportSelection,
} from "@/data/airports";
import { AirportCombobox } from "@/components/AirportCombobox";
import { QuickSearchPriceAlertBanner } from "@/components/QuickSearchPriceAlertBanner";
import { SingFlightLoadingModal } from "@/components/SingFlightLoadingModal";
import { ClientHotelSelectorSection } from "@/components/ClientHotelSelectorSection";
import {
  AttendantMonthlyCalendar,
  type RealCalendarDayPrice,
} from "@/components/AttendantMonthlyCalendar";
import { fetchVisitorGeoSuggestion, trackSingEvent } from "@/lib/clientTracking";
import { type FlightFareOption, type FlightOfferResult } from "@/lib/flightEngine";
import type { RankedFlexibleDatePair } from "@/lib/flexibleMonthSearch";
import type { AssistedQuoteHotelInclusion } from "@/lib/assistedQuotes";
import {
  Plane,
  PlaneTakeoff,
  PlaneLanding,
  Building2,
  Calendar,
  Users,
  ArrowRightLeft,
  Search,
  Sparkles,
  TrendingDown,
  Plus,
  Minus,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  Briefcase,
  Luggage,
  Package,
  CheckCircle2,
  XCircle,
} from "lucide-react";

interface FlightSearchExperienceProps {
  initialOrigin?: string;
  initialDestination?: string;
  initialDepartureDate?: string;
  initialReturnDate?: string;
  initialTripType?: "ROUND_TRIP" | "ONE_WAY";
  initialSearchScope?: "FLIGHT_ONLY" | "FLIGHT_AND_HOTEL" | "HOTEL_ONLY";
  initialAdults?: number;
  initialChildrenAges?: number[];
  initialCabinClass?: "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS";
  initialPassengerCpfs?: string[];
  compactHeroMode?: boolean;
}

export function FlightSearchExperience({
  initialOrigin = "",
  initialDestination = "",
  initialDepartureDate = "",
  initialReturnDate = "",
  initialTripType = "ROUND_TRIP",
  initialSearchScope = "FLIGHT_ONLY",
  initialAdults = 1,
  initialChildrenAges = [],
  initialCabinClass = "ECONOMY",
  initialPassengerCpfs = [],
  compactHeroMode = false,
}: FlightSearchExperienceProps) {
  const router = useRouter();
  const [searchScope, setSearchScope] = useState<
    "FLIGHT_ONLY" | "FLIGHT_AND_HOTEL" | "HOTEL_ONLY"
  >(initialSearchScope);
  const [tripType, setTripType] = useState<"ROUND_TRIP" | "ONE_WAY">(initialTripType);

  const [originIata, setOriginIata] = useState(initialOrigin);
  const [destinationIata, setDestinationIata] = useState(initialDestination);

  const [dateMode, setDateMode] = useState<"EXACT" | "FLEXIBLE_MONTH">("EXACT");
  const [departureDate, setDepartureDate] = useState(initialDepartureDate);
  const [returnDate, setReturnDate] = useState(initialReturnDate);
  const [flexOutboundMonth, setFlexOutboundMonth] = useState(() => {
    if (initialDepartureDate && initialDepartureDate.length >= 7) {
      return initialDepartureDate.slice(0, 7);
    }
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 7);
  });
  const [flexReturnMonth, setFlexReturnMonth] = useState(() => {
    if (initialReturnDate && initialReturnDate.length >= 7) {
      return initialReturnDate.slice(0, 7);
    }
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 7);
  });
  const [flexStayDays, setFlexStayDays] = useState<number>(7);
  const [flexibleRankedPairs, setFlexibleRankedPairs] = useState<
    RankedFlexibleDatePair[]
  >([]);

  const [adults, setAdults] = useState(Math.max(1, initialAdults));
  const [childrenAges, setChildrenAges] = useState<number[]>(initialChildrenAges);
  const [cabinClass, setCabinClass] = useState<"ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS">(
    initialCabinClass
  );
  const [preselectedPassengerCpfs] = useState<string[]>(initialPassengerCpfs);
  const [showPassengerPopover, setShowPassengerPopover] = useState(false);

  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [offers, setOffers] = useState<FlightOfferResult[]>([]);
  const [returnOffers, setReturnOffers] = useState<FlightOfferResult[]>([]);
  const [selectedAirlineFilter, setSelectedAirlineFilter] = useState<string>("ALL");
  const [expandedOfferId, setExpandedOfferId] = useState<string | null>(null);
  const [selectedOutboundOffer, setSelectedOutboundOffer] =
    useState<FlightOfferResult | null>(null);
  const [selectedReturnOffer, setSelectedReturnOffer] =
    useState<FlightOfferResult | null>(null);
  const [showOffersWhileClosedMobile, setShowOffersWhileClosedMobile] =
    useState(false);
  const [progressiveStatus, setProgressiveStatus] = useState<
    "" | "ENRICHING_OFFERS" | "LOADING_CALENDAR"
  >("");
  const resultsTopRef = useRef<HTMLDivElement | null>(null);
  const summaryPanelRef = useRef<HTMLElement | null>(null);
  const hotelSectionRef = useRef<HTMLDivElement | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const returnDateInputRef = useRef<HTMLInputElement | null>(null);
  const [extraCheckedBags, setExtraCheckedBags] = useState(0);
  const [specialBags, setSpecialBags] = useState(0);
  const [selectedHotelInclusion, setSelectedHotelInclusion] =
    useState<AssistedQuoteHotelInclusion | null>(null);
  const [hotelAutoSearchTrigger, setHotelAutoSearchTrigger] = useState(0);
  const [destinationHotelTownHint, setDestinationHotelTownHint] = useState("");
  const [searchStrategy, setSearchStrategy] = useState<
    "SMART_ECONOMY" | "CASH_FIRST" | "ALL_ELIGIBLE"
  >("SMART_ECONOMY");
  const [providerMode, setProviderMode] = useState<
    "HYBRID" | "APIVIAGENS" | "ECONOMILHA"
  >("HYBRID");
  const [telemetry, setTelemetry] = useState<any>(null);
  const [priceHistory, setPriceHistory] = useState<any>(null);
  const [gatewaySummary, setGatewaySummary] = useState<any>(null);
  const [monthlyCalendarSummary, setMonthlyCalendarSummary] = useState<any>(null);
  const [monthlyCalendarDays, setMonthlyCalendarDays] = useState<any[]>([]);
  const [liveObservedPrices, setLiveObservedPrices] = useState<
    Record<string, RealCalendarDayPrice>
  >({});
  const [routeIntelligence, setRouteIntelligence] = useState<any>(null);
  const [preSearchCalendar, setPreSearchCalendar] = useState<any[]>([]);
  const [useLiveApi, setUseLiveApi] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authRequiredPrompt, setAuthRequiredPrompt] = useState(false);
  const [geoOriginHint, setGeoOriginHint] = useState<string>("");

  useEffect(() => {
    if (initialOrigin) return;
    fetchVisitorGeoSuggestion().then((geo) => {
      if (!geo?.suggestedOriginIata) return;
      setOriginIata((prev) => {
        if (prev) return prev;
        if (destinationIata && isSameCityAirports(geo.suggestedOriginIata, destinationIata)) {
          return prev;
        }
        const locLabel = [geo.city, geo.region].filter(Boolean).join("/");
        if (locLabel) {
          setGeoOriginHint(`Origem sugerida via localização (${locLabel})`);
        }
        return geo.suggestedOriginIata;
      });
    });
  }, []);

  useEffect(() => {
    const syncRole = () => {
      try {
        const raw = localStorage.getItem("sing_user");
        if (!raw) {
          setIsLoggedIn(false);
          setIsAdmin(false);
          return;
        }
        const parsed = JSON.parse(raw);
        const logged = Boolean(parsed?.email);
        setIsLoggedIn(logged);
        if (logged) {
          setAuthRequiredPrompt(false);
        }
        setIsAdmin(
          parsed?.role === "ADMIN" ||
            parsed?.email?.toLowerCase() === "donaldson.nunes@gmail.com" ||
            parsed?.email?.toLowerCase() === "admin@singviagens.com.br"
        );
      } catch {
        setIsLoggedIn(false);
        setIsAdmin(false);
      }
    };
    syncRole();
    window.addEventListener("sing-auth-change", syncRole);
    return () => window.removeEventListener("sing-auth-change", syncRole);
  }, []);

  const selectedDestinationAirport = useMemo(
    () => (destinationIata ? findAirportByIata(destinationIata) : null),
    [destinationIata]
  );

  const handleSelectOrigin = (iata: string) => {
    const code = iata.trim().toUpperCase();
    setOriginIata(code);
    if (destinationIata && isSameCityAirports(code, destinationIata)) {
      setDestinationIata("");
    }
    setSearchError("");
  };

  const handleSelectDestination = (
    iata: string,
    airportObj?: Airport | null,
    typedQuery?: string
  ) => {
    const code = iata.trim().toUpperCase();
    setDestinationIata(code);
    setDestinationHotelTownHint(
      resolveHotelTownHintFromAirportSelection(airportObj, typedQuery)
    );
    if (originIata && isSameCityAirports(code, originIata)) {
      setOriginIata("");
    }
    setSearchError("");
  };

  const executeFlightSearch = async (
    saveHistory = true,
    overrideDepartureDate?: string,
    overrideStrategy?: "SMART_ECONOMY" | "CASH_FIRST" | "ALL_ELIGIBLE",
    overrideProviderMode?: "HYBRID" | "APIVIAGENS" | "ECONOMILHA",
    overrideReturnDate?: string
  ) => {
    const targetDepDate = overrideDepartureDate || departureDate;
    const targetRetDate =
      overrideReturnDate !== undefined ? overrideReturnDate : returnDate;
    if (!originIata || !destinationIata || !targetDepDate) {
      setSearchError("Selecione a origem, o destino e a data de ida para pesquisar.");
      return;
    }
    if (isSameCityAirports(originIata, destinationIata)) {
      setSearchError(
        "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes."
      );
      return;
    }
    if (tripType === "ROUND_TRIP" && !targetRetDate) {
      setSearchError("Informe a data de volta para voos de Ida e Volta.");
      return;
    }
    setSearchError("");
    setAuthRequiredPrompt(false);

    // Telemetria first-party de intenção de busca (mesmo antes da trava de login)
    trackSingEvent("FLIGHT_SEARCH", {
      origin: originIata,
      destination: destinationIata,
      departureDate: targetDepDate,
      returnDate: tripType === "ROUND_TRIP" ? targetRetDate : "",
      tripType,
      cabinClass,
      passengersCount: adults + childrenAges.length,
    });

    // Pesquisas em APIs/sites cobrados exigem autenticação do usuário
    const willCallPaidApi = saveHistory && useLiveApi;
    if (willCallPaidApi && !isLoggedIn) {
      setAuthRequiredPrompt(true);
      return;
    }

    // Cancela qualquer stream de busca anterior ainda em andamento
    if (searchAbortRef.current) {
      try {
        searchAbortRef.current.abort();
      } catch {
        // ignore abort
      }
    }
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setLoading(true);
    setProgressiveStatus("");
    setSelectedOutboundOffer(null);
    setSelectedReturnOffer(null);
    setSelectedAirlineFilter("ALL");
    setShowOffersWhileClosedMobile(false);
    setExtraCheckedBags(0);
    setSpecialBags(0);
    try {
      const savedUser =
        typeof window !== "undefined" ? localStorage.getItem("sing_user") : null;
      const parsedUser = savedUser ? JSON.parse(savedUser) : null;

      const res = await fetch("/api/flights/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          origin: originIata,
          destination: destinationIata,
          departureDate: targetDepDate,
          returnDate: tripType === "ROUND_TRIP" ? targetRetDate : undefined,
          tripType,
          adults,
          childrenAges,
          cabinClass,
          providerMode: overrideProviderMode || providerMode,
          strategy: overrideStrategy || searchStrategy,
          allowLiveCreditSpend: willCallPaidApi,
          saveToHistory: saveHistory,
          stream: true,
          userId: parsedUser?.id,
          userEmail: parsedUser?.email,
        }),
      });

      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || !contentType.includes("application/x-ndjson") || !res.body) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 401 && data?.requiresAuth) {
          if (typeof window !== "undefined") {
            localStorage.removeItem("sing_user");
            window.dispatchEvent(new Event("sing-auth-change"));
          }
          setIsLoggedIn(false);
          setIsAdmin(false);
          setAuthRequiredPrompt(true);
          return;
        }
        if (!res.ok) {
          setSearchError(data?.error || "Não foi possível concluir a pesquisa.");
          return;
        }
        if (data.offers) setOffers(data.offers);
        setReturnOffers(Array.isArray(data.returnOffers) ? data.returnOffers : []);
        if (data.telemetry) setTelemetry(data.telemetry);
        if (data.priceHistory) setPriceHistory(data.priceHistory);
        if (data.gatewaySummary) setGatewaySummary(data.gatewaySummary);
        if (data.monthlyCalendarSummary)
          setMonthlyCalendarSummary(data.monthlyCalendarSummary);
        if (Array.isArray(data.monthlyCalendarDays))
          setMonthlyCalendarDays(data.monthlyCalendarDays);
        if (data.routeIntelligence !== undefined)
          setRouteIntelligence(data.routeIntelligence);
        if (Array.isArray(data.preSearchCalendar))
          setPreSearchCalendar(data.preSearchCalendar);
        return;
      }

      // Consumo progressivo NDJSON: exibe voos assim que o 1º provedor responde!
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const applyStreamEvent = (ev: any) => {
        if (!ev || typeof ev !== "object") return;
        if (ev.type === "PARTIAL_OFFERS") {
          if (Array.isArray(ev.offers) && ev.offers.length > 0) {
            setOffers(ev.offers);
            setReturnOffers(Array.isArray(ev.returnOffers) ? ev.returnOffers : []);
            setLoading(false);
            setProgressiveStatus("ENRICHING_OFFERS");
          }
          if (ev.telemetry) setTelemetry(ev.telemetry);
          if (ev.priceHistory) setPriceHistory(ev.priceHistory);
        } else if (ev.type === "MERGED_OFFERS") {
          if (Array.isArray(ev.offers)) setOffers(ev.offers);
          setReturnOffers(Array.isArray(ev.returnOffers) ? ev.returnOffers : []);
          if (ev.telemetry) setTelemetry(ev.telemetry);
          if (ev.priceHistory) setPriceHistory(ev.priceHistory);
          if (ev.gatewaySummary) setGatewaySummary(ev.gatewaySummary);
          setLoading(false);
          setProgressiveStatus("LOADING_CALENDAR");
        } else if (ev.type === "CALENDAR") {
          if (Array.isArray(ev.preSearchCalendar)) {
            setPreSearchCalendar(ev.preSearchCalendar);
          }
          if (Array.isArray(ev.monthlyCalendarDays)) {
            setMonthlyCalendarDays(ev.monthlyCalendarDays);
          }
          if (ev.monthlyCalendarSummary) {
            setMonthlyCalendarSummary(ev.monthlyCalendarSummary);
          }
          if (ev.routeIntelligence !== undefined) {
            setRouteIntelligence(ev.routeIntelligence);
          }
          setProgressiveStatus("");
        } else if (ev.type === "ERROR") {
          setSearchError(ev.error || "Não foi possível concluir a pesquisa.");
          setProgressiveStatus("");
        } else if (ev.type === "DONE") {
          setLoading(false);
          setProgressiveStatus("");
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            applyStreamEvent(JSON.parse(trimmed));
          } catch {
            // ignora linha incompleta
          }
        }
      }
      if (buffer.trim()) {
        try {
          applyStreamEvent(JSON.parse(buffer.trim()));
        } catch {
          // ignora resto
        }
      }
    } catch (e: any) {
      if (e?.name !== "AbortError") {
        console.error("Failed flight search:", e);
      }
    } finally {
      if (searchAbortRef.current === controller) {
        setLoading(false);
        setProgressiveStatus("");
      }
    }
  };

  useEffect(() => {
    if (initialOrigin && initialDestination && departureDate) {
      executeFlightSearch(false);
      return;
    }
    if (typeof window !== "undefined") {
      try {
        const currentUserRaw = localStorage.getItem("sing_user");
        const currentUserEmail = currentUserRaw
          ? (JSON.parse(currentUserRaw)?.email || "guest").toLowerCase()
          : "guest";

        const savedSearch = sessionStorage.getItem("sing_active_search");
        if (savedSearch) {
          const parsed = JSON.parse(savedSearch);
          const savedOwnerEmail = (parsed.ownerEmail || "guest").toLowerCase();

          // Se trocou de usuário ou deslogou, limpa a pesquisa anterior imediatamente
          if (savedOwnerEmail !== currentUserEmail) {
            sessionStorage.removeItem("sing_active_search");
            return;
          }

          const hasSavedFlights =
            Array.isArray(parsed.offers) && parsed.offers.length > 0;
          const hasSavedHotel = Boolean(parsed.selectedHotelInclusion?.included);
          if (hasSavedFlights || hasSavedHotel) {
            if (
              parsed.searchScope === "FLIGHT_ONLY" ||
              parsed.searchScope === "FLIGHT_AND_HOTEL" ||
              parsed.searchScope === "HOTEL_ONLY"
            ) {
              setSearchScope(parsed.searchScope);
            }
            if (parsed.tripType) setTripType(parsed.tripType);
            if (parsed.originIata) setOriginIata(parsed.originIata);
            if (parsed.destinationIata) setDestinationIata(parsed.destinationIata);
            if (parsed.departureDate) setDepartureDate(parsed.departureDate);
            if (parsed.returnDate) setReturnDate(parsed.returnDate);
            if (parsed.adults) setAdults(parsed.adults);
            if (Array.isArray(parsed.childrenAges)) setChildrenAges(parsed.childrenAges);
            if (parsed.cabinClass) setCabinClass(parsed.cabinClass);
            if (hasSavedFlights) {
              setOffers(parsed.offers);
            }
            if (Array.isArray(parsed.returnOffers)) {
              setReturnOffers(parsed.returnOffers);
            }
            if (parsed.telemetry) setTelemetry(parsed.telemetry);
            if (Array.isArray(parsed.preSearchCalendar)) {
              setPreSearchCalendar(parsed.preSearchCalendar);
            }
            if (parsed.selectedOutboundOffer) {
              setSelectedOutboundOffer(parsed.selectedOutboundOffer);
            }
            if (parsed.selectedReturnOffer) {
              setSelectedReturnOffer(parsed.selectedReturnOffer);
            }
            if (parsed.selectedHotelInclusion?.included) {
              setSelectedHotelInclusion(parsed.selectedHotelInclusion);
            }
            if (typeof parsed.extraCheckedBags === "number") {
              setExtraCheckedBags(parsed.extraCheckedBags);
            }
            if (typeof parsed.specialBags === "number") {
              setSpecialBags(parsed.specialBags);
            }
          }
        }
      } catch {
        // ignore invalid session cache
      }
    }
  }, []);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      (offers.length === 0 && !selectedHotelInclusion?.included)
    ) {
      return;
    }
    try {
      const currentUserRaw = localStorage.getItem("sing_user");
      const currentUserEmail = currentUserRaw
        ? (JSON.parse(currentUserRaw)?.email || "guest").toLowerCase()
        : "guest";

      sessionStorage.setItem(
        "sing_active_search",
        JSON.stringify({
          ownerEmail: currentUserEmail,
          searchScope,
          tripType,
          originIata,
          destinationIata,
          departureDate,
          returnDate,
          adults,
          childrenAges,
          cabinClass,
          offers,
          returnOffers,
          telemetry,
          preSearchCalendar,
          selectedOutboundOffer,
          selectedReturnOffer,
          selectedHotelInclusion,
          extraCheckedBags,
          specialBags,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [
    searchScope,
    tripType,
    originIata,
    destinationIata,
    departureDate,
    returnDate,
    adults,
    childrenAges,
    cabinClass,
    offers,
    returnOffers,
    telemetry,
    preSearchCalendar,
    selectedOutboundOffer,
    selectedReturnOffer,
    selectedHotelInclusion,
    extraCheckedBags,
    specialBags,
  ]);

  const handleSwapAirports = () => {
    const temp = originIata;
    setOriginIata(destinationIata);
    setDestinationIata(temp);
  };

  const handleAddChild = () => {
    if (childrenAges.length < 6) {
      setChildrenAges([...childrenAges, 6]);
    }
  };

  const handleRemoveChild = () => {
    if (childrenAges.length > 0) {
      setChildrenAges(childrenAges.slice(0, -1));
    }
  };

  const handleChildAgeChange = (index: number, newAge: number) => {
    const updated = [...childrenAges];
    updated[index] = Math.max(0, Math.min(17, newAge));
    setChildrenAges(updated);
  };

  const resolveBaggagePolicy = (offer: FlightOfferResult) => {
    if (offer.baggagePolicy) return offer.baggagePolicy;
    const text = (offer.baggageIncluded || "").toLowerCase();
    const has2Checked = text.includes("2 bagagens despachadas");
    const has1Checked =
      !has2Checked &&
      text.includes("despachada") &&
      !text.includes("sem mala despachada") &&
      !text.includes("não");
    const isIntl =
      offer.originAirport?.isInternational ||
      offer.destinationAirport?.isInternational;

    return {
      personalItemIncluded: true,
      carryOnIncluded: !text.includes("sem bagagem de mão"),
      checkedBagsIncluded: has2Checked ? 2 : has1Checked ? 1 : 0,
      allowsExtraCheckedBaggage: true,
      extraCheckedBagPricePerWay: isIntl ? 290 : 129,
      allowsSpecialBaggage: true,
      specialBaggagePricePerWay: isIntl ? 450 : 210,
    };
  };

  const handleSelectFlightLeg = (offer: FlightOfferResult) => {
    trackSingEvent("OFFER_CLICK", {
      origin: originIata,
      destination: destinationIata,
      airline: offer.operatingAirlineName || offer.operatingAirlineCode,
      flightNumber: offer.flightNumber,
      priceBrl: offer.pricingBreakdown?.singFinalSalePriceTotal || 0,
      cabinClass,
    });
    if (tripType === "ONE_WAY") {
      setSelectedOutboundOffer(offer);
      setSelectedReturnOffer(null);
      setShowOffersWhileClosedMobile(false);
      setTimeout(() => {
        summaryPanelRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 80);
      return;
    }

    // Ida e Volta: Passo 1 seleciona Ida -> reseta filtro de cia para que a Volta permita livre escolha de qualquer outra cia!
    if (!selectedOutboundOffer) {
      setSelectedOutboundOffer(offer);
      setSelectedAirlineFilter("ALL");
      setShowOffersWhileClosedMobile(false);
      setTimeout(() => {
        resultsTopRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 80);
      return;
    }

    // Passo 2 seleciona Volta -> recolhe lista no mobile e foca direto no Resumo + Finalizar
    setSelectedReturnOffer(offer);
    setShowOffersWhileClosedMobile(false);
    setTimeout(() => {
      summaryPanelRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 80);
  };

  const handleProceedToCheckout = () => {
    if (!selectedOutboundOffer) return;
    if (tripType === "ROUND_TRIP" && !selectedReturnOffer) return;

    // Bagagem avulsa não é somada automaticamente no preço da passagem (cotada sob consulta junto à Cia Aérea)
    const legsCount = tripType === "ROUND_TRIP" ? 2 : 1;
    const baggageExtraTotal = 0;

    const isSplitPerLeg =
      tripType === "ROUND_TRIP" &&
      Boolean(selectedReturnOffer) &&
      (selectedOutboundOffer.priceScope === "PER_LEG" ||
        selectedReturnOffer?.priceScope === "PER_LEG" ||
        selectedReturnOffer?.legDirection === "RETURN");

    const outboundSingPrice =
      selectedOutboundOffer.pricingBreakdown.singFinalSalePriceTotal;
    const returnSingPrice =
      isSplitPerLeg && selectedReturnOffer
        ? selectedReturnOffer.pricingBreakdown.singFinalSalePriceTotal
        : 0;
    const baseFlightPrice = outboundSingPrice + returnSingPrice;

    const outboundAirlineRef =
      selectedOutboundOffer.airlineDirectComparison?.[0]
        ?.directWebsitePriceTotal ||
      selectedOutboundOffer.pricingBreakdown.airlineDirectCashPriceTotal;
    const returnAirlineRef =
      isSplitPerLeg && selectedReturnOffer
        ? selectedReturnOffer.airlineDirectComparison?.[0]
            ?.directWebsitePriceTotal ||
          selectedReturnOffer.pricingBreakdown.airlineDirectCashPriceTotal
        : 0;
    const baseAirlineRef = outboundAirlineRef + returnAirlineRef;

    const combinedMilesCostWithTaxes =
      selectedOutboundOffer.pricingBreakdown.totalMilesCostWithTaxes +
      (isSplitPerLeg && selectedReturnOffer
        ? selectedReturnOffer.pricingBreakdown.totalMilesCostWithTaxes
        : 0);
    const combinedSingProfit =
      selectedOutboundOffer.pricingBreakdown.singProfitAmount +
      (isSplitPerLeg && selectedReturnOffer
        ? selectedReturnOffer.pricingBreakdown.singProfitAmount
        : 0);
    const combinedBestSavings =
      selectedOutboundOffer.bestSavingsVsOperatingAirline +
      (isSplitPerLeg && selectedReturnOffer
        ? selectedReturnOffer.bestSavingsVsOperatingAirline
        : 0);

    const activeHotel =
      searchScope !== "FLIGHT_ONLY" && selectedHotelInclusion?.included
        ? {
            ...selectedHotelInclusion,
            onlyHotel: false,
            flightSingPriceBrl: baseFlightPrice,
            flightReferencePriceBrl: baseAirlineRef,
          }
        : null;
    const hotelSaleBrl = activeHotel
      ? Math.max(0, Number(activeHotel.singHotelSaleBrl || 0))
      : 0;
    const hotelRefBrl = activeHotel
      ? Math.max(
          hotelSaleBrl,
          Number(activeHotel.marketReferenceTotalBrl || hotelSaleBrl)
        )
      : 0;

    const checkoutPayload = {
      onlyHotel: false,
      hotelInclusion: activeHotel,
      hotelPriceBrl: hotelSaleBrl,
      offer: {
        ...selectedOutboundOffer,
        baggageIncluded:
          isSplitPerLeg &&
          selectedReturnOffer &&
          (selectedOutboundOffer.baggagePolicy?.checkedBagsIncluded ?? 0) !==
            (selectedReturnOffer.baggagePolicy?.checkedBagsIncluded ?? 0)
            ? `Ida: ${
                (selectedOutboundOffer.baggagePolicy?.checkedBagsIncluded ??
                  0) >= 1
                  ? `${selectedOutboundOffer.baggagePolicy?.checkedBagsIncluded}x mala despachada (23kg) + mão 10kg`
                  : "mão 10kg (sem despachada)"
              } • Volta: ${
                (selectedReturnOffer.baggagePolicy?.checkedBagsIncluded ?? 0) >=
                1
                  ? `${selectedReturnOffer.baggagePolicy?.checkedBagsIncluded}x mala despachada (23kg) + mão 10kg`
                  : "mão 10kg (sem despachada)"
              }`
            : selectedOutboundOffer.baggageIncluded,
        returnFlightNumber:
          selectedReturnOffer?.flightNumber ||
          selectedReturnOffer?.returnFlightNumber ||
          selectedOutboundOffer.returnFlightNumber,
        pricingBreakdown: {
          ...selectedOutboundOffer.pricingBreakdown,
          totalMilesCostWithTaxes: combinedMilesCostWithTaxes,
          singProfitAmount: combinedSingProfit,
          singFinalSalePriceTotal:
            baseFlightPrice + baggageExtraTotal + hotelSaleBrl,
          airlineDirectCashPriceTotal:
            baseAirlineRef + baggageExtraTotal + hotelRefBrl,
        },
        bestSavingsVsOperatingAirline: combinedBestSavings,
        airlineDirectComparison: Array.isArray(
          selectedOutboundOffer.airlineDirectComparison
        )
          ? selectedOutboundOffer.airlineDirectComparison.map((comp: any, idx: number) =>
              idx === 0
                ? {
                    ...comp,
                    directWebsitePriceTotal:
                      baseAirlineRef + baggageExtraTotal + hotelRefBrl,
                  }
                : comp
            )
          : selectedOutboundOffer.airlineDirectComparison,
      },
      outboundOffer: selectedOutboundOffer,
      returnOffer: selectedReturnOffer,
      outboundPrice: outboundSingPrice,
      returnPrice: returnSingPrice,
      baggageExtras: {
        extraCheckedBags,
        specialBags,
        legsCount,
        baggageExtraTotal,
      },
      baseFlightPrice,
      baseAirlineRef,
      searchParams: {
        origin: originIata,
        destination: destinationIata,
        departureDate,
        returnDate: tripType === "ROUND_TRIP" ? returnDate : undefined,
        tripType,
        searchScope,
        adults,
        childrenAges,
        cabinClass,
      },
      ...(preselectedPassengerCpfs.length > 0
        ? { preselectedPassengerCpfs }
        : {}),
    };
    if (typeof window !== "undefined") {
      trackSingEvent("CHECKOUT_START", {
        origin: originIata,
        destination: destinationIata,
        departureDate,
        returnDate: tripType === "ROUND_TRIP" ? returnDate : "",
        priceBrl: baseFlightPrice + baggageExtraTotal + hotelSaleBrl,
        cabinClass,
        passengersCount: adults + childrenAges.length,
      });
      localStorage.setItem("sing_selected_checkout", JSON.stringify(checkoutPayload));
      const savedUser = localStorage.getItem("sing_user");
      let hasLoggedUser = false;
      if (savedUser) {
        try {
          const parsedUser = JSON.parse(savedUser);
          hasLoggedUser = Boolean(parsedUser?.email);
        } catch {
          hasLoggedUser = false;
        }
      }
      if (!hasLoggedUser) {
        router.push("/conta?redirect=/checkout&mode=register");
        return;
      }
    }
    router.push("/checkout");
  };

  const handleProceedHotelOnlyCheckout = () => {
    if (!selectedHotelInclusion?.included) return;
    const destAirport = findAirportByIata(destinationIata) || {
      iata: destinationIata || "HTL",
      city:
        selectedHotelInclusion.locationLabel ||
        destinationIata ||
        "Destino Selecionado",
      name:
        selectedHotelInclusion.locationLabel ||
        destinationIata ||
        "Destino Selecionado",
      country: "Brasil",
      isInternational: false,
    };
    const hotelSaleBrl = Math.max(
      0,
      Number(selectedHotelInclusion.singHotelSaleBrl || 0)
    );
    const hotelRefBrl = Math.max(
      hotelSaleBrl,
      Number(selectedHotelInclusion.marketReferenceTotalBrl || hotelSaleBrl)
    );
    const hotelInclusionPayload: AssistedQuoteHotelInclusion = {
      ...selectedHotelInclusion,
      included: true,
      onlyHotel: true,
    };

    const syntheticHotelOffer = {
      id: `hotel-only-${Date.now()}`,
      offerId: "",
      sourceGateway: "GOOGLE_HOTELS",
      operatingAirlineCode: "HT",
      operatingAirlineName: `Hotel: ${selectedHotelInclusion.hotelName}`,
      flightNumber: "HOSPEDAGEM",
      originAirport: destAirport,
      destinationAirport: destAirport,
      departureTime: "Check-in 14:00",
      arrivalTime: "Check-out 12:00",
      duration: `${selectedHotelInclusion.nightsCount} diária(s)`,
      stops: 0,
      stopsDescription: `${selectedHotelInclusion.roomsCount} quarto(s) • ${selectedHotelInclusion.roomType}`,
      baggageIncluded: selectedHotelInclusion.breakfastIncluded
        ? "Café da manhã incluso conforme tarifa selecionada"
        : "Hospedagem sem café da manhã incluso na tarifa base",
      offerExpiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      bestSavingsVsOperatingAirline: Math.max(0, hotelRefBrl - hotelSaleBrl),
      pricingBreakdown: {
        singFinalSalePriceTotal: hotelSaleBrl,
        airlineDirectCashPriceTotal: hotelRefBrl,
        totalMilesCostWithTaxes: 0,
        singProfitAmount: 0,
        totalMilesRequired: 0,
      },
      airlineDirectComparison: [
        {
          airlineCode: "OTA",
          airlineName: selectedHotelInclusion.sourceProvider || "Tarifa Pública",
          flightNumber: "",
          directWebsitePriceTotal: hotelRefBrl,
          differenceVsSing: Math.max(0, hotelRefBrl - hotelSaleBrl),
          isSameOperatedFlight: true,
          baggageNote: "Referência de mercado",
        },
      ],
    };

    const checkoutPayload = {
      onlyHotel: true,
      hotelInclusion: hotelInclusionPayload,
      hotelPriceBrl: hotelSaleBrl,
      offer: syntheticHotelOffer,
      outboundOffer: syntheticHotelOffer,
      returnOffer: null,
      outboundPrice: 0,
      returnPrice: 0,
      baseFlightPrice: 0,
      baseAirlineRef: hotelRefBrl,
      searchParams: {
        origin: destAirport.iata,
        destination: destAirport.iata,
        departureDate: selectedHotelInclusion.checkInDate || departureDate,
        returnDate: selectedHotelInclusion.checkOutDate || returnDate || undefined,
        tripType: "ROUND_TRIP",
        searchScope: "HOTEL_ONLY",
        adults,
        childrenAges,
        cabinClass: "ECONOMY",
      },
      ...(preselectedPassengerCpfs.length > 0
        ? { preselectedPassengerCpfs }
        : {}),
    };

    if (typeof window !== "undefined") {
      trackSingEvent("CHECKOUT_START", {
        origin: destAirport.iata,
        destination: destAirport.iata,
        departureDate: selectedHotelInclusion.checkInDate || departureDate,
        returnDate: selectedHotelInclusion.checkOutDate || returnDate || "",
        priceBrl: hotelSaleBrl,
        cabinClass: "HOTEL_ONLY",
        passengersCount: adults + childrenAges.length,
      });
      localStorage.setItem(
        "sing_selected_checkout",
        JSON.stringify(checkoutPayload)
      );
      const savedUser = localStorage.getItem("sing_user");
      let hasLoggedUser = false;
      if (savedUser) {
        try {
          const parsedUser = JSON.parse(savedUser);
          hasLoggedUser = Boolean(parsedUser?.email);
        } catch {
          hasLoggedUser = false;
        }
      }
      if (!hasLoggedUser) {
        router.push("/conta?redirect=/checkout&mode=register");
        return;
      }
    }
    router.push("/checkout");
  };

  const executeFlexibleMonthSearch = async () => {
    if (!originIata || !destinationIata || !flexOutboundMonth) {
      setSearchError("Selecione origem, destino e mês de ida para pesquisar.");
      return;
    }
    if (isSameCityAirports(originIata, destinationIata)) {
      setSearchError(
        "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes."
      );
      return;
    }
    setSearchError("");
    setAuthRequiredPrompt(false);

    trackSingEvent("FLIGHT_SEARCH", {
      origin: originIata,
      destination: destinationIata,
      departureDate: `${flexOutboundMonth}-01`,
      returnDate:
        tripType === "ROUND_TRIP"
          ? `${flexReturnMonth || flexOutboundMonth}-08`
          : "",
      tripType,
      cabinClass,
      passengersCount: adults + childrenAges.length,
    });

    if (useLiveApi && !isLoggedIn) {
      setAuthRequiredPrompt(true);
      return;
    }

    setLoading(true);
    setProgressiveStatus("");
    setSelectedOutboundOffer(null);
    setSelectedReturnOffer(null);
    setSelectedAirlineFilter("ALL");
    setShowOffersWhileClosedMobile(false);
    setExtraCheckedBags(0);
    setSpecialBags(0);

    try {
      const res = await fetch("/api/flights/flexible-month", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: originIata,
          destination: destinationIata,
          outboundMonth: flexOutboundMonth,
          returnMonth:
            tripType === "ROUND_TRIP"
              ? flexReturnMonth || flexOutboundMonth
              : undefined,
          tripType,
          stayDays: Math.max(1, Math.min(180, Number(flexStayDays) || 7)),
          flexToleranceDays: 1,
          adults,
          childrenAges,
          cabinClass,
          allowLiveCreditSpend: useLiveApi,
          searchContext: "PUBLIC_CUSTOMER",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 && data?.requiresAuth) {
        setIsLoggedIn(false);
        setIsAdmin(false);
        setAuthRequiredPrompt(true);
        return;
      }
      if (!res.ok || data?.error) {
        setSearchError(
          data?.error || "Não foi possível avaliar o mês selecionado."
        );
        return;
      }

      const ranked: RankedFlexibleDatePair[] = Array.isArray(data.rankedPairs)
        ? data.rankedPairs
        : [];
      setFlexibleRankedPairs(ranked);

      const bestPair: RankedFlexibleDatePair | undefined = data.bestPair;
      const winDep = bestPair?.outboundDate || `${flexOutboundMonth}-10`;
      const winRet =
        tripType === "ROUND_TRIP" ? bestPair?.returnDate || returnDate : "";
      setDepartureDate(winDep);
      if (tripType === "ROUND_TRIP" && winRet) {
        setReturnDate(winRet);
      }

      const outs: FlightOfferResult[] = Array.isArray(data.offers)
        ? data.offers
        : [];
      const rets: FlightOfferResult[] = Array.isArray(data.returnOffers)
        ? data.returnOffers
        : [];
      setOffers(outs);
      setReturnOffers(rets);
      if (data.priceHistory) setPriceHistory(data.priceHistory);
      if (data.gatewaySummary) setGatewaySummary(data.gatewaySummary);

      const nextObserved: Record<string, RealCalendarDayPrice> = {};
      for (const pair of ranked) {
        if (!pair.outboundDate || pair.cashReferencePriceBrl <= 0) continue;
        const perLegEst =
          tripType === "ROUND_TRIP"
            ? Math.round(pair.cashReferencePriceBrl / 2)
            : Math.round(pair.cashReferencePriceBrl);
        const prev = nextObserved[pair.outboundDate];
        if (!prev || perLegEst < prev.priceBrl) {
          nextObserved[pair.outboundDate] = {
            date: pair.outboundDate,
            priceBrl: perLegEst,
            miles: 0,
            providerLabel: "Tarifa Mês",
            source: "GOOGLE_CALENDAR",
          };
        }
      }
      if (outs.length > 0 && winDep) {
        const minLive = Math.min(
          ...outs.map((o) => o.pricingBreakdown.singFinalSalePriceTotal)
        );
        if (minLive > 0) {
          nextObserved[winDep] = {
            date: winDep,
            priceBrl: Math.round(minLive),
            miles: 0,
            providerLabel: "Tarifa Sing",
            source: "LIVE",
          };
        }
      }
      setLiveObservedPrices(nextObserved);

      if (searchScope === "FLIGHT_AND_HOTEL" && isLoggedIn) {
        setHotelAutoSearchTrigger((n) => n + 1);
      }
    } catch {
      setSearchError("Erro de rede ao consultar o mês mais barato.");
    } finally {
      setLoading(false);
    }
  };

  const handleSelectMonthlyCalendarDate = (newDepIso: string) => {
    if (!newDepIso) return;
    let nextRetIso = returnDate;
    if (tripType === "ROUND_TRIP") {
      if (departureDate && returnDate) {
        const oldDepMs = new Date(`${departureDate}T12:00:00Z`).getTime();
        const oldRetMs = new Date(`${returnDate}T12:00:00Z`).getTime();
        const newDepMs = new Date(`${newDepIso}T12:00:00Z`).getTime();
        if (
          !Number.isNaN(oldDepMs) &&
          !Number.isNaN(oldRetMs) &&
          !Number.isNaN(newDepMs)
        ) {
          const stay = Math.max(1, Math.round((oldRetMs - oldDepMs) / 86400000));
          nextRetIso = new Date(newDepMs + stay * 86400000)
            .toISOString()
            .slice(0, 10);
          setReturnDate(nextRetIso);
        }
      } else {
        const newDepMs = new Date(`${newDepIso}T12:00:00Z`).getTime();
        if (!Number.isNaN(newDepMs)) {
          nextRetIso = new Date(
            newDepMs + Math.max(1, flexStayDays) * 86400000
          )
            .toISOString()
            .slice(0, 10);
          setReturnDate(nextRetIso);
        }
      }
    }
    setDepartureDate(newDepIso);
    void executeFlightSearch(true, newDepIso, undefined, undefined, nextRetIso);
  };

  const handlePrimarySearchClick = () => {
    if (searchScope === "HOTEL_ONLY") {
      if (!destinationIata || !departureDate) {
        setSearchError(
          "Selecione a cidade/destino e a data de check-in para pesquisar hotéis."
        );
        return;
      }
      setSearchError("");
      if (!isLoggedIn) {
        setAuthRequiredPrompt(true);
        return;
      }
      setAuthRequiredPrompt(false);
      setHotelAutoSearchTrigger((n) => n + 1);
      setTimeout(() => {
        hotelSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 80);
      return;
    }

    if (dateMode === "FLEXIBLE_MONTH") {
      void executeFlexibleMonthSearch();
      return;
    }

    setFlexibleRankedPairs([]);
    executeFlightSearch(true);
    if (
      searchScope === "FLIGHT_AND_HOTEL" &&
      isLoggedIn &&
      originIata &&
      destinationIata &&
      departureDate
    ) {
      setHotelAutoSearchTrigger((n) => n + 1);
    }
  };

  const formatBRL = (val: number) =>
    val.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  const formatPassengersLabel = (adultsCount: number, minorsCount: number) => {
    const adultLabel = `${adultsCount} ${adultsCount === 1 ? "Adulto" : "Adultos"}`;
    if (minorsCount === 0) return adultLabel;
    const minorLabel = `${minorsCount} ${minorsCount === 1 ? "Criança" : "Crianças"}`;
    return `${adultLabel}, ${minorLabel}`;
  };

  const publicMonthlyPricesMap = useMemo(() => {
    const map: Record<string, RealCalendarDayPrice> = { ...liveObservedPrices };
    const paidSeats = Math.max(
      1,
      adults + childrenAges.filter((a) => a >= 2).length
    );

    for (const d of monthlyCalendarDays) {
      const iso = String(d?.date || "").slice(0, 10);
      const val = Number(d?.estimatedLowestSingBRL || 0);
      if (!iso || val <= 0 || map[iso]?.source === "LIVE") continue;
      map[iso] = {
        date: iso,
        priceBrl: Math.round(val * paidSeats),
        miles: 0,
        providerLabel: "",
        source: "HISTORY_DB",
      };
    }

    for (const d of preSearchCalendar) {
      const iso = String(d?.date || "").slice(0, 10);
      const val = Number(d?.estimatedLowestSingBRL || 0);
      if (!iso || val <= 0 || map[iso]?.source === "LIVE") continue;
      map[iso] = {
        date: iso,
        priceBrl: Math.round(val * paidSeats),
        miles: 0,
        providerLabel: "",
        source: "HISTORY_DB",
      };
    }

    if (offers.length > 0 && departureDate) {
      const minLive = Math.min(
        ...offers
          .map((o) => Number(o.pricingBreakdown?.singFinalSalePriceTotal || 0))
          .filter((n) => n > 0)
      );
      if (Number.isFinite(minLive) && minLive > 0) {
        map[departureDate] = {
          date: departureDate,
          priceBrl: Math.round(minLive),
          miles: 0,
          providerLabel: "",
          source: "LIVE",
        };
      }
    }

    return map;
  }, [
    liveObservedPrices,
    monthlyCalendarDays,
    preSearchCalendar,
    offers,
    departureDate,
    adults,
    childrenAges,
  ]);

  type CustomerFareTier = {
    id: string;
    label: string;
    checkedBagsIncluded: number;
    baggageLabel: string;
    singFinalSalePriceTotal: number;
    singPricePerPersonAvg: number;
    totalMilesRequired: number;
    milesMonetaryCost: number;
    boardingTaxesTotal: number;
    totalMilesCostWithTaxes: number;
    airlineDirectCashPriceTotal: number;
  };

  const getCustomerFareTiers = (
    offer: FlightOfferResult,
    paidPaxCount: number
  ): CustomerFareTier[] => {
    if (Array.isArray(offer.fareOptions) && offer.fareOptions.length > 1) {
      const byBenefit = new Map<string, FlightFareOption>();
      for (const opt of offer.fareOptions) {
        const key = `${opt.checkedBagsIncluded}|${Boolean(
          opt.isRefundableOrFlex
        )}`;
        const prev = byBenefit.get(key);
        if (
          !prev ||
          opt.singFinalSalePriceTotal < prev.singFinalSalePriceTotal
        ) {
          byBenefit.set(key, opt);
        }
      }
      const list = Array.from(byBenefit.values()).sort(
        (a, b) => a.singFinalSalePriceTotal - b.singFinalSalePriceTotal
      );
      if (list.length > 1) {
        return list.map((opt) => ({
          id: opt.id,
          label:
            opt.checkedBagsIncluded >= 1
              ? opt.isRefundableOrFlex
                ? `${opt.checkedBagsIncluded}x Mala 23kg + Flex`
                : `Com ${opt.checkedBagsIncluded} mala 23kg`
              : "Sem despachada",
          checkedBagsIncluded: opt.checkedBagsIncluded,
          baggageLabel: opt.baggageLabel,
          singFinalSalePriceTotal: opt.singFinalSalePriceTotal,
          singPricePerPersonAvg:
            opt.singPricePerPersonAvg ||
            Math.round(opt.singFinalSalePriceTotal / Math.max(1, paidPaxCount)),
          totalMilesRequired: opt.totalMilesRequired,
          milesMonetaryCost: opt.milesMonetaryCost,
          boardingTaxesTotal: opt.boardingTaxesTotal,
          totalMilesCostWithTaxes: opt.totalMilesCostWithTaxes,
          airlineDirectCashPriceTotal: opt.airlineDirectCashPriceTotal,
        }));
      }
    }

    if (
      offer.checkedBagOption &&
      (offer.baggagePolicy?.checkedBagsIncluded ?? 0) === 0
    ) {
      const cb = offer.checkedBagOption;
      return [
        {
          id: "BASE_NO_BAG",
          label: "Sem despachada",
          checkedBagsIncluded: 0,
          baggageLabel: offer.baggageIncluded,
          singFinalSalePriceTotal:
            offer.pricingBreakdown.singFinalSalePriceTotal,
          singPricePerPersonAvg:
            offer.pricingBreakdown.singPricePerPersonAvg ||
            Math.round(
              offer.pricingBreakdown.singFinalSalePriceTotal /
                Math.max(1, paidPaxCount)
            ),
          totalMilesRequired: offer.pricingBreakdown.totalMilesRequired,
          milesMonetaryCost: offer.pricingBreakdown.milesMonetaryCost,
          boardingTaxesTotal: offer.pricingBreakdown.boardingTaxesTotal,
          totalMilesCostWithTaxes:
            offer.pricingBreakdown.totalMilesCostWithTaxes,
          airlineDirectCashPriceTotal:
            offer.pricingBreakdown.airlineDirectCashPriceTotal,
        },
        {
          id: `CB_${cb.fareType}`,
          label: `Com ${cb.checkedBagsIncluded} mala 23kg`,
          checkedBagsIncluded: cb.checkedBagsIncluded,
          baggageLabel: cb.baggageLabel,
          singFinalSalePriceTotal: cb.singFinalSalePriceTotal,
          singPricePerPersonAvg:
            cb.singPricePerPersonAvg ||
            Math.round(cb.singFinalSalePriceTotal / Math.max(1, paidPaxCount)),
          totalMilesRequired: cb.totalMilesRequired,
          milesMonetaryCost: cb.milesMonetaryCost,
          boardingTaxesTotal: cb.boardingTaxesTotal,
          totalMilesCostWithTaxes: cb.totalMilesCostWithTaxes,
          airlineDirectCashPriceTotal: cb.airlineDirectCashPriceTotal,
        },
      ];
    }

    return [];
  };

  const handleSelectCustomerFareTier = (
    offer: FlightOfferResult,
    tier: CustomerFareTier
  ) => {
    const baseDirect = Math.max(
      tier.airlineDirectCashPriceTotal,
      offer.pricingBreakdown.airlineDirectCashPriceTotal
    );
    const updated: FlightOfferResult = {
      ...offer,
      activeFareOptionId: tier.id,
      baggageIncluded: tier.baggageLabel,
      baggagePolicy: offer.baggagePolicy
        ? {
            ...offer.baggagePolicy,
            checkedBagsIncluded: tier.checkedBagsIncluded,
          }
        : {
            personalItemIncluded: true,
            carryOnIncluded: true,
            checkedBagsIncluded: tier.checkedBagsIncluded,
            allowsExtraCheckedBaggage: true,
            extraCheckedBagPricePerWay: 145,
            allowsSpecialBaggage: true,
            specialBaggagePricePerWay: 250,
          },
      pricingBreakdown: {
        ...offer.pricingBreakdown,
        totalMilesRequired: tier.totalMilesRequired,
        milesMonetaryCost: tier.milesMonetaryCost,
        boardingTaxesTotal: tier.boardingTaxesTotal,
        totalMilesCostWithTaxes: tier.totalMilesCostWithTaxes,
        airlineDirectCashPriceTotal: baseDirect,
        singProfitAmount: Math.max(
          0,
          tier.singFinalSalePriceTotal - tier.totalMilesCostWithTaxes
        ),
        singFinalSalePriceTotal: tier.singFinalSalePriceTotal,
        singPricePerPersonAvg: tier.singPricePerPersonAvg,
      },
      bestSavingsVsOperatingAirline: Math.max(
        0,
        baseDirect - tier.singFinalSalePriceTotal
      ),
    };

    if (isSelectingReturnStep && returnOffers.length > 0) {
      setReturnOffers((prev) =>
        prev.map((item) => (item.id === offer.id ? updated : item))
      );
      if (selectedReturnOffer?.id === offer.id) {
        setSelectedReturnOffer(updated);
      }
    } else {
      setOffers((prev) =>
        prev.map((item) => (item.id === offer.id ? updated : item))
      );
      if (selectedOutboundOffer?.id === offer.id) {
        setSelectedOutboundOffer(updated);
      }
    }
  };

  const isSelectingReturnStep =
    tripType === "ROUND_TRIP" && Boolean(selectedOutboundOffer);

  const rawStepOffers = useMemo(() => {
    if (isSelectingReturnStep && returnOffers.length > 0) {
      return returnOffers;
    }
    return offers;
  }, [isSelectingReturnStep, returnOffers, offers]);

  const availableAirlinesForStep = useMemo(() => {
    const map = new Map<string, { name: string; count: number; lowestBrl: number }>();
    for (const o of rawStepOffers) {
      const name = String(o.operatingAirlineName || o.operatingAirlineCode || "Cia").trim();
      const price = Number(o.pricingBreakdown?.singFinalSalePriceTotal || 0);
      const prev = map.get(name);
      if (!prev) {
        map.set(name, { name, count: 1, lowestBrl: price });
      } else {
        prev.count += 1;
        if (price > 0 && (prev.lowestBrl === 0 || price < prev.lowestBrl)) {
          prev.lowestBrl = price;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.lowestBrl - b.lowestBrl);
  }, [rawStepOffers]);

  const displayedOffers = useMemo(() => {
    if (selectedAirlineFilter === "ALL") return rawStepOffers;
    const matches = rawStepOffers.filter(
      (o) => o.operatingAirlineName === selectedAirlineFilter
    );
    return matches.length > 0 ? matches : rawStepOffers;
  }, [rawStepOffers, selectedAirlineFilter]);

  const recommendedOfferId = useMemo(() => {
    if (displayedOffers.length === 0) return null;
    const sorted = [...displayedOffers].sort(
      (a, b) => b.bestSavingsVsOperatingAirline - a.bestSavingsVsOperatingAirline
    );
    return sorted[0]?.id;
  }, [displayedOffers]);

  return (
    <div className="space-y-8">
      <SingFlightLoadingModal
        open={loading}
        origin={originIata}
        destination={destinationIata}
        variant="FLIGHT_SEARCH"
      />
      {/* BUSCADOR EXCLUSIVO DE PASSAGENS AÉREAS */}
      <div
        className={`rounded-3xl bg-white border border-slate-200/90 text-[#0F172A] ${
          compactHeroMode
            ? "p-5 sm:p-6 shadow-[0_24px_64px_-16px_rgba(11,15,25,0.45)]"
            : "p-5 sm:p-7 shadow-[0_18px_50px_-18px_rgba(15,23,42,0.12)]"
        }`}
      >
        {/* Topo de Controles: Modalidade (Só Passagens / Voo + Hotel / Só Hotel) + Ida e Volta + Classe */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200/80 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSearchScope("FLIGHT_ONLY");
                  setSelectedHotelInclusion(null);
                  setSearchError("");
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition ${
                  searchScope === "FLIGHT_ONLY"
                    ? "bg-[#0B0F19] text-white shadow-xs"
                    : "text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                <Plane className="w-3.5 h-3.5" />
                <span>Só Passagens</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSearchScope("FLIGHT_AND_HOTEL");
                  if (selectedHotelInclusion?.included) {
                    setSelectedHotelInclusion({
                      ...selectedHotelInclusion,
                      onlyHotel: false,
                    });
                  }
                  setSearchError("");
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition ${
                  searchScope === "FLIGHT_AND_HOTEL"
                    ? "bg-[#172C3B] text-[#BD9472] shadow-xs"
                    : "text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                <Plane className="w-3.5 h-3.5" />
                <span>+</span>
                <Building2 className="w-3.5 h-3.5" />
                <span>Voo + Hotel</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSearchScope("HOTEL_ONLY");
                  setTripType("ROUND_TRIP");
                  if (selectedHotelInclusion?.included) {
                    setSelectedHotelInclusion({
                      ...selectedHotelInclusion,
                      onlyHotel: true,
                    });
                  }
                  setSearchError("");
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition ${
                  searchScope === "HOTEL_ONLY"
                    ? "bg-[#172C3B] text-[#BD9472] shadow-xs"
                    : "text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Só Hotel</span>
              </button>
            </div>
          </div>

          {searchScope !== "HOTEL_ONLY" ? (
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200/70">
                <button
                  type="button"
                  onClick={() => setTripType("ROUND_TRIP")}
                  className={`px-3.5 py-1.5 rounded-lg font-semibold transition ${
                    tripType === "ROUND_TRIP"
                      ? "bg-white text-[#0F172A] shadow-xs"
                      : "text-slate-500 hover:text-[#0F172A]"
                  }`}
                >
                  Ida e Volta
                </button>
                <button
                  type="button"
                  onClick={() => setTripType("ONE_WAY")}
                  className={`px-3.5 py-1.5 rounded-lg font-semibold transition ${
                    tripType === "ONE_WAY"
                      ? "bg-white text-[#0F172A] shadow-xs"
                      : "text-slate-500 hover:text-[#0F172A]"
                  }`}
                >
                  Somente Ida
                </button>
              </div>

              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200/70">
                <button
                  type="button"
                  onClick={() => setDateMode("EXACT")}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                    dateMode === "EXACT"
                      ? "bg-white text-[#0F172A] shadow-xs"
                      : "text-slate-500 hover:text-[#0F172A]"
                  }`}
                >
                  Datas Exatas
                </button>
                <button
                  type="button"
                  onClick={() => setDateMode("FLEXIBLE_MONTH")}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                    dateMode === "FLEXIBLE_MONTH"
                      ? "bg-[#172C3B] text-[#BD9472] shadow-xs"
                      : "text-slate-500 hover:text-[#0F172A]"
                  }`}
                >
                  Mês Flexível
                </button>
              </div>

              <select
                value={cabinClass}
                onChange={(e) =>
                  setCabinClass(
                    e.target.value as "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS"
                  )
                }
                aria-label="Classe da Cabine"
                className="bg-slate-100 border border-slate-200/80 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              >
                <option value="ECONOMY">Classe Econômica</option>
                <option value="PREMIUM_ECONOMY">Econômica Premium</option>
                <option value="BUSINESS">Classe Executiva</option>
              </select>
            </div>
          ) : (
            <div className="text-xs font-semibold text-slate-500">
              Cotação de hospedagem com validação B2B Sing Turismo
            </div>
          )}
        </div>

        {/* Campos Principais */}
        <div className="pt-4 space-y-4">
          <div
            className={
              searchScope === "HOTEL_ONLY"
                ? "grid grid-cols-1 lg:grid-cols-[1.6fr_1.9fr_1fr] gap-2.5 items-center"
                : "grid grid-cols-1 lg:grid-cols-[1.15fr_auto_1.15fr_1.9fr_0.95fr] gap-2.5 items-center"
            }
          >
            {/* Origem + Inverter (ocultos quando Só Hotel) */}
            {searchScope !== "HOTEL_ONLY" && (
              <>
                <AirportCombobox
                  label="Origem (IATA)"
                  placeholder="Cidade, aeroporto ou código..."
                  value={originIata}
                  onChange={(iata) => handleSelectOrigin(iata)}
                  excludeSameCityAs={destinationIata}
                  variant="hero"
                  icon={<PlaneTakeoff className="w-3.5 h-3.5" />}
                  sameCityBlockHint="A cidade digitada é a mesma do destino selecionado (mesmo em outro aeroporto). Escolha uma origem em outra cidade."
                />

                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={handleSwapAirports}
                    title="Inverter Origem e Destino"
                    className="p-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-slate-600 hover:border-[#2563EB] hover:text-[#2563EB] hover:bg-blue-50/70 transition"
                  >
                    <ArrowRightLeft className="w-4 h-4" />
                  </button>
                </div>
              </>
            )}

            {/* Destino */}
            <AirportCombobox
              label={
                searchScope === "HOTEL_ONLY"
                  ? "Cidade ou Destino da Hospedagem"
                  : "Destino (IATA)"
              }
              placeholder="Cidade, show, destino ou código..."
              value={destinationIata}
              onChange={(iata, airportObj, typedQuery) => {
                if (searchScope === "HOTEL_ONLY") {
                  setDestinationIata(iata.trim().toUpperCase());
                  setDestinationHotelTownHint(
                    resolveHotelTownHintFromAirportSelection(
                      airportObj,
                      typedQuery
                    )
                  );
                  setSearchError("");
                } else {
                  handleSelectDestination(iata, airportObj, typedQuery);
                }
              }}
              excludeSameCityAs={searchScope === "HOTEL_ONLY" ? "" : originIata}
              variant="hero"
              icon={
                searchScope === "HOTEL_ONLY" ? (
                  <Building2 className="w-3.5 h-3.5" />
                ) : (
                  <PlaneLanding className="w-3.5 h-3.5" />
                )
              }
              sameCityBlockHint="A cidade digitada é a mesma da origem selecionada (mesmo em outro aeroporto). Escolha um destino em outra cidade."
            />

            {/* Datas (Datas Exatas OU Mês Flexível) */}
            {dateMode === "FLEXIBLE_MONTH" && searchScope !== "HOTEL_ONLY" ? (
              <div
                className={`grid grid-cols-1 ${
                  tripType === "ROUND_TRIP"
                    ? "sm:grid-cols-[1fr_1fr_76px]"
                    : "sm:grid-cols-1"
                } gap-2 min-w-0`}
              >
                <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 focus-within:bg-white focus-within:border-[#2563EB] px-3 py-2.5 min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                    <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Mês de Ida</span>
                  </div>
                  <input
                    type="month"
                    value={flexOutboundMonth}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFlexOutboundMonth(val);
                      if (val && flexReturnMonth < val) {
                        setFlexReturnMonth(val);
                      }
                    }}
                    className="w-full min-w-0 bg-transparent font-mono text-[11px] sm:text-xs font-bold text-[#0F172A] mt-1 focus:outline-none"
                  />
                </div>
                {tripType === "ROUND_TRIP" && (
                  <>
                    <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 focus-within:bg-white focus-within:border-[#2563EB] px-3 py-2.5 min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                        <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Mês de Volta</span>
                      </div>
                      <input
                        type="month"
                        min={flexOutboundMonth || undefined}
                        value={flexReturnMonth}
                        onChange={(e) => setFlexReturnMonth(e.target.value)}
                        className="w-full min-w-0 bg-transparent font-mono text-[11px] sm:text-xs font-bold text-[#0F172A] mt-1 focus:outline-none"
                      />
                    </div>
                    <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 focus-within:bg-white focus-within:border-[#2563EB] px-2.5 py-2.5 min-w-0">
                      <div className="text-[11px] font-semibold text-slate-500">
                        Dias
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={180}
                        value={flexStayDays}
                        onChange={(e) =>
                          setFlexStayDays(
                            Math.max(1, Math.min(180, Number(e.target.value) || 1))
                          )
                        }
                        className="w-full bg-transparent font-mono text-xs font-extrabold text-[#0F172A] mt-1 focus:outline-none"
                      />
                    </div>
                  </>
                )}
              </div>
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
              <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 hover:border-[#2563EB]/60 focus-within:bg-white focus-within:border-[#2563EB] focus-within:ring-4 focus-within:ring-[#2563EB]/15 px-3 py-2.5 transition-all min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                  <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>
                    {searchScope === "HOTEL_ONLY" ? "Check-in" : "Data de Ida"}
                  </span>
                </div>
                <input
                  type="date"
                  value={departureDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    setDepartureDate(next);
                    if (
                      (tripType === "ROUND_TRIP" || searchScope === "HOTEL_ONLY") &&
                      /^\d{4}-\d{2}-\d{2}$/.test(next)
                    ) {
                      if (!returnDate || returnDate <= next) {
                        const d = new Date(`${next}T12:00:00Z`);
                        if (!Number.isNaN(d.getTime())) {
                          d.setUTCDate(
                            d.getUTCDate() + (searchScope === "HOTEL_ONLY" ? 2 : 1)
                          );
                          setReturnDate(d.toISOString().slice(0, 10));
                        }
                      }
                      setTimeout(() => {
                        const el = returnDateInputRef.current;
                        if (el) {
                          el.focus();
                          try {
                            (el as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                          } catch {
                            // alguns navegadores bloqueiam showPicker fora de gesto direto
                          }
                        }
                      }, 60);
                    }
                  }}
                  className="w-full min-w-0 bg-transparent font-mono text-[11px] sm:text-xs font-bold text-[#0F172A] mt-1 focus:outline-none tabular-nums"
                />
              </div>
              <div
                className={`rounded-2xl bg-[#F8FAFC] border border-slate-200 hover:border-[#2563EB]/60 focus-within:bg-white focus-within:border-[#2563EB] focus-within:ring-4 focus-within:ring-[#2563EB]/15 px-3 py-2.5 transition-all min-w-0 ${
                  tripType === "ONE_WAY" && searchScope !== "HOTEL_ONLY"
                    ? "opacity-45"
                    : ""
                }`}
              >
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                  <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>
                    {searchScope === "HOTEL_ONLY" ? "Check-out" : "Data de Volta"}
                  </span>
                </div>
                <input
                  ref={returnDateInputRef}
                  type="date"
                  disabled={tripType === "ONE_WAY" && searchScope !== "HOTEL_ONLY"}
                  min={departureDate || undefined}
                  value={returnDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                  className="w-full min-w-0 bg-transparent font-mono text-[11px] sm:text-xs font-bold text-[#0F172A] mt-1 focus:outline-none tabular-nums"
                />
              </div>
            </div>
            )}

            {/* Passageiros / Hóspedes */}
            <div className="relative min-w-0">
              <button
                type="button"
                onClick={() => setShowPassengerPopover(!showPassengerPopover)}
                className="w-full text-left rounded-2xl bg-[#F8FAFC] border border-slate-200 hover:border-[#2563EB]/60 hover:bg-white px-3.5 py-2.5 transition"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                  <Users className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>
                    {searchScope === "HOTEL_ONLY" ? "Hóspedes" : "Passageiros"}
                  </span>
                </div>
                <div className="flex items-center justify-between mt-1">
                  <span className="text-xs font-bold text-[#0F172A] truncate">
                    {formatPassengersLabel(adults, childrenAges.length)}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </div>
              </button>

              {showPassengerPopover && (
                <div className="absolute right-0 top-full mt-2 w-80 z-40 bg-white border border-zinc-200 rounded-2xl shadow-2xl p-5 space-y-4 animate-fade-up">
                  <div className="text-xs font-bold text-[#09090B] border-b border-zinc-100 pb-2">
                    Quantidade de Viajantes
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-[#09090B]">Adultos</div>
                      <div className="text-[11px] text-zinc-500">12 anos ou mais</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAdults(Math.max(1, adults - 1))}
                        className="p-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono w-6 text-center text-xs font-bold">
                        {adults}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAdults(Math.min(9, adults + 1))}
                        className="p-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-[#09090B]">
                        Crianças
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        0 a 11 anos (informe a idade)
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRemoveChild}
                        className="p-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono w-6 text-center text-xs font-bold">
                        {childrenAges.length}
                      </span>
                      <button
                        type="button"
                        onClick={handleAddChild}
                        className="p-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {childrenAges.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-zinc-100">
                      <div className="text-[11px] font-semibold text-zinc-500">
                        Idade de cada criança na data do voo:
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {childrenAges.map((age, idx) => (
                          <div
                            key={idx}
                            className="bg-zinc-50 p-2 rounded-xl border border-zinc-200"
                          >
                            <label className="block text-[10px] font-bold text-[#172C3B] mb-1">
                              Criança #{idx + 1}
                            </label>
                            <select
                              value={age}
                              onChange={(e) =>
                                handleChildAgeChange(idx, Number(e.target.value))
                              }
                              className="w-full bg-white text-[#09090B] text-xs rounded-lg px-2 py-1 border border-zinc-200"
                            >
                              <option value={0}>0 ano (Bebê de colo)</option>
                              <option value={1}>1 ano (Bebê de colo)</option>
                              {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((yr) => (
                                <option key={yr} value={yr}>
                                  {yr} anos
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowPassengerPopover(false)}
                    className="w-full py-2.5 rounded-xl bg-[#09090B] text-white font-semibold text-xs"
                  >
                    Confirmar Viajantes
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Barra de Ação Inferior */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" />
              <span>
                {selectedDestinationAirport?.popularEventHub ? (
                  <>
                    Eventos e arenas em{" "}
                    <strong className="text-[#0F172A]">
                      {selectedDestinationAirport.city}
                    </strong>
                    : {selectedDestinationAirport.popularEventHub}
                  </>
                ) : selectedDestinationAirport ? (
                  <>
                    Destino selecionado:{" "}
                    <strong className="text-[#0F172A]">
                      {selectedDestinationAirport.city} ({selectedDestinationAirport.iata})
                    </strong>{" "}
                    — comparando tarifas lado a lado com as companhias aéreas.
                  </>
                ) : (
                  geoOriginHint
                    ? `${geoOriginHint} • Você pode alterar para qualquer aeroporto.`
                    : "Digite cidade, aeroporto, destino (ex.: Gramado, Disney) ou código IATA."
                )}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={handlePrimarySearchClick}
                disabled={loading}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-2xl bg-gradient-to-r from-[#2563EB] to-[#4F46E5] hover:from-[#1D4ED8] hover:to-[#4338CA] text-white font-display font-bold text-sm transition-all shadow-[0_10px_28px_rgba(37,99,235,0.38)] hover:shadow-[0_14px_34px_rgba(37,99,235,0.5)] hover:-translate-y-0.5 disabled:opacity-60"
              >
                <Search className="w-4 h-4" />
                <span>
                  {loading
                    ? "Comparando tarifas nas companhias..."
                    : searchScope === "HOTEL_ONLY"
                    ? "Buscar Hotéis Disponíveis"
                    : searchScope === "FLIGHT_AND_HOTEL"
                    ? "Buscar Passagens + Hotéis"
                    : "Buscar e Comparar Passagens"}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
          {searchError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
              {searchError}
            </div>
          )}

          {authRequiredPrompt && (
            <div className="space-y-4">
              <div className="p-5 rounded-2xl bg-gradient-to-r from-[#09090B] via-[#172C3B] to-[#0E1B24] border border-[#BD9472]/50 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
                <div className="space-y-1">
                  <div className="text-xs font-mono uppercase tracking-wider text-[#BD9472] font-bold">
                    Autenticação Necessária
                  </div>
                  <div className="font-display text-sm sm:text-base font-extrabold text-white">
                    {searchScope === "HOTEL_ONLY"
                      ? "Faça login ou crie sua conta gratuita para pesquisar hotéis em tempo real"
                      : "Faça login ou crie sua conta gratuita para pesquisar passagens e hotéis em tempo real"}
                  </div>
                  <p className="text-xs text-[#E8E2D9]/80">
                    As buscas em tempo real estão disponíveis exclusivamente para clientes autenticados. Sua cotação ({destinationIata || "Destino"}) ficará salva para continuar logo após o login.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const qs = new URLSearchParams();
                      if (originIata) qs.set("origin", originIata);
                      if (destinationIata) qs.set("destination", destinationIata);
                      if (departureDate) qs.set("departureDate", departureDate);
                      if (returnDate) qs.set("returnDate", returnDate);
                      if (searchScope !== "FLIGHT_ONLY") qs.set("scope", searchScope);
                      const returnPath = `/pesquisa${qs.toString() ? `?${qs.toString()}` : ""}`;
                      router.push(`/conta?redirect=${encodeURIComponent(returnPath)}`);
                    }}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs transition"
                  >
                    <span>Entrar na Minha Conta</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const qs = new URLSearchParams();
                      if (originIata) qs.set("origin", originIata);
                      if (destinationIata) qs.set("destination", destinationIata);
                      if (departureDate) qs.set("departureDate", departureDate);
                      if (returnDate) qs.set("returnDate", returnDate);
                      if (searchScope !== "FLIGHT_ONLY") qs.set("scope", searchScope);
                      const returnPath = `/pesquisa${qs.toString() ? `?${qs.toString()}` : ""}`;
                      router.push(
                        `/conta?mode=register&redirect=${encodeURIComponent(returnPath)}`
                      );
                    }}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#BD9472] text-[#09090B] font-extrabold text-xs hover:bg-[#D4AF8E] transition shadow-md"
                  >
                    <span>Criar Conta Gratuita</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {originIata && destinationIata && departureDate && (
                <QuickSearchPriceAlertBanner
                  originIata={originIata}
                  destinationIata={destinationIata}
                  departureDate={departureDate}
                  returnDate={tripType === "ROUND_TRIP" ? returnDate : undefined}
                  cabinClass={cabinClass}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* SEÇÃO DE HOSPEDAGEM EXCLUSIVA (QUANDO MODALIDADE = SÓ HOTEL) */}
      {searchScope === "HOTEL_ONLY" && (
        <div ref={hotelSectionRef} className="space-y-5 scroll-mt-24">
          <ClientHotelSelectorSection
            destinationIata={destinationIata}
            destinationCityLabel={
              destinationHotelTownHint
                ? destinationHotelTownHint
                : selectedDestinationAirport
                ? `${cleanAirportCityNameForHotel(
                    selectedDestinationAirport.city
                  )} (${selectedDestinationAirport.iata})`
                : destinationIata
            }
            initialLocationHint={destinationHotelTownHint}
            defaultCheckInDate={departureDate}
            defaultCheckOutDate={returnDate}
            adults={adults}
            childrenAges={childrenAges}
            onlyHotelMode={true}
            isLoggedIn={isLoggedIn}
            autoSearchTrigger={hotelAutoSearchTrigger}
            selectedHotel={selectedHotelInclusion}
            onSelectHotel={setSelectedHotelInclusion}
            onRequireAuth={() => setAuthRequiredPrompt(true)}
          />

          {selectedHotelInclusion?.included && (
            <div className="max-w-2xl mx-auto rounded-2xl bg-[#172C3B] text-[#E8E2D9] p-5 sm:p-6 border-2 border-[#BD9472]/60 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-white/15 pb-3">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-widest text-[#BD9472] font-bold">
                    Resumo da Cotação de Hospedagem
                  </span>
                  <h4 className="text-base font-extrabold text-white">
                    {selectedHotelInclusion.hotelName}
                  </h4>
                </div>
                <Building2 className="w-5 h-5 text-[#BD9472]" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-white/10 border border-white/15 space-y-1">
                  <div className="text-[11px] font-bold text-[#BD9472]">
                    Período &amp; Ocupação
                  </div>
                  <div className="font-semibold text-white">
                    Check-in {selectedHotelInclusion.checkInDate} → Check-out{" "}
                    {selectedHotelInclusion.checkOutDate}
                  </div>
                  <div className="text-[#E8E2D9]/80">
                    {selectedHotelInclusion.nightsCount} diária(s) •{" "}
                    {selectedHotelInclusion.roomsCount} quarto(s) •{" "}
                    {formatPassengersLabel(adults, childrenAges.length)}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-white/10 border border-white/15 space-y-1">
                  <div className="text-[11px] font-bold text-[#BD9472]">
                    Preferência &amp; Benefícios
                  </div>
                  <div className="font-semibold text-white">
                    {selectedHotelInclusion.roomType}
                  </div>
                  <div className="text-[#E8E2D9]/80">
                    {selectedHotelInclusion.breakfastIncluded
                      ? "☕ Café da manhã incluso"
                      : "Sem café na tarifa base"}
                    {selectedHotelInclusion.freeCancellation
                      ? " • ✓ Cancelamento grátis"
                      : ""}
                  </div>
                </div>
              </div>

              <div className="flex items-baseline justify-between pt-2 border-t border-white/15">
                <span className="text-sm font-extrabold text-white">
                  Total Estimado da Hospedagem:
                </span>
                <span className="font-mono text-2xl font-extrabold text-[#BD9472]">
                  {selectedHotelInclusion.singHotelSaleBrl > 0
                    ? formatBRL(selectedHotelInclusion.singHotelSaleBrl)
                    : "Sob consulta B2B"}
                </span>
              </div>

              <button
                type="button"
                onClick={handleProceedHotelOnlyCheckout}
                className="w-full py-3.5 px-4 rounded-xl bg-[#BD9472] hover:bg-[#D4AF8E] text-[#0E1B24] font-extrabold text-xs sm:text-sm transition shadow-lg flex items-center justify-center gap-2"
              >
                <span>Ir para Dados dos Hóspedes e Solicitar Reserva</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* PAINEL DE OTIMIZAÇÃO (ADMIN) & FAIXA DE 7 DIAS (3 ANTES • SUA DATA • 3 DEPOIS) */}
      {searchScope !== "HOTEL_ONLY" &&
        ((isAdmin && telemetry) ||
          priceHistory ||
          preSearchCalendar.length > 0 ||
          flexibleRankedPairs.length > 0 ||
          Object.keys(publicMonthlyPricesMap).length > 0) && (
        <div className="rounded-2xl bg-white border border-zinc-200/90 shadow-sm p-4 sm:p-5 space-y-4">
          {isAdmin && telemetry && (
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-zinc-100 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`font-mono text-[11px] font-bold px-2.5 py-1 rounded-lg ${
                    telemetry.cacheHit
                      ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                      : "bg-[#172C3B] text-[#E8E2D9]"
                  }`}
                >
                  {telemetry.cacheHit
                    ? `CACHE ATIVO 50m (0 CRÉDITOS GASTOS • VÁLIDO P/ RESERVA)`
                    : `APIVIAGENS (${telemetry.creditsConsumedThisCall} CRÉD. USADOS / ${telemetry.creditsSavedThisCall} POUPADOS)`}
                </span>
                <span className="text-xs text-zinc-600">
                  Consultados:{" "}
                  <strong className="text-[#09090B] uppercase font-mono">
                    {telemetry.queriedProviders?.join(", ")}
                  </strong>
                </span>
                {(() => {
                  const eligibleSkipped = (telemetry.skippedProviders || []).filter(
                    (s: any) => String(s.reason || "").startsWith("Poupado pelo")
                  );
                  if (eligibleSkipped.length === 0) return null;
                  const azulHubs = ["VCP", "CNF", "REC"];
                  const isAzulHubRoute =
                    azulHubs.includes(originIata) || azulHubs.includes(destinationIata);
                  const hasAzulCashOffer = offers.some(
                    (o) => o.operatingAirlineCode === "AZUL"
                  );
                  return (
                    <span className="inline-flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                      <span>| Elegíveis fora do filtro:</span>
                      {eligibleSkipped.map((s: any) => (
                        <span
                          key={s.provider}
                          title={s.reason}
                          className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 font-mono uppercase font-semibold border border-zinc-200"
                        >
                          {s.provider}
                        </span>
                      ))}
                      {(isAzulHubRoute || hasAzulCashOffer) &&
                        eligibleSkipped.some((s: any) => s.provider === "azul") && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                            ★ Rota c/ presença forte da Azul
                          </span>
                        )}
                      <button
                        type="button"
                        onClick={() => {
                          setSearchStrategy("ALL_ELIGIBLE");
                          executeFlightSearch(true, undefined, "ALL_ELIGIBLE");
                        }}
                        className="text-[11px] font-semibold text-[#172C3B] underline hover:text-[#BD9472] transition"
                      >
                        Incluir agora
                      </button>
                    </span>
                  );
                })()}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-zinc-500 uppercase mr-0.5">
                    Fonte:
                  </span>
                  {(
                    [
                      { id: "HYBRID", label: "Híbrido (APIVIAGENS + EconoMilha)" },
                      { id: "APIVIAGENS", label: "APIVIAGENS" },
                      { id: "ECONOMILHA", label: "EconoMilha" },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setProviderMode(p.id);
                        executeFlightSearch(true, undefined, undefined, p.id);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                        providerMode === p.id
                          ? "bg-[#172C3B] text-[#E8E2D9] ring-1 ring-[#BD9472]/60"
                          : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-zinc-500 uppercase mr-0.5">
                    Modo:
                  </span>
                  {(
                    [
                      { id: "CASH_FIRST", label: "1 Créd. (Tarifado)" },
                      { id: "SMART_ECONOMY", label: "Smart (Top 3)" },
                      { id: "ALL_ELIGIBLE", label: "Completo" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSearchStrategy(m.id);
                        executeFlightSearch(true, undefined, m.id);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                        searchStrategy === m.id
                          ? "bg-[#09090B] text-[#BD9472]"
                          : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Banner de Inteligência de Preços Sing (contadores técnicos apenas para Admin) */}
          {priceHistory && (
            <div className="rounded-xl bg-gradient-to-r from-[#09090B] via-[#172C3B] to-[#0E1B24] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 border border-[#BD9472]/30">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#BD9472]/20 text-[#BD9472] text-[10px] font-bold uppercase tracking-wider">
                  <TrendingDown className="w-3 h-3" />
                  Inteligência de Preços Sing
                </span>
                <span className="text-xs font-semibold text-white">
                  {priceHistory.recommendationBadge}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono">
                {Number(priceHistory.lowestBrl) > 0 && (
                  <>
                    <span className="text-zinc-300">
                      Menor histórico:{" "}
                      <strong className="text-emerald-400">
                        {formatBRL(priceHistory.lowestBrl)}
                      </strong>
                    </span>
                    <span className="text-zinc-300">
                      Média do trecho:{" "}
                      <strong className="text-[#E8E2D9]">
                        {formatBRL(priceHistory.averageBrl)}
                      </strong>
                    </span>
                  </>
                )}
                <span
                  className={`px-2 py-0.5 rounded-md font-bold ${
                    priceHistory.trend === "down"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : priceHistory.trend === "up"
                      ? "bg-amber-500/20 text-amber-300"
                      : "bg-white/10 text-zinc-200"
                  }`}
                >
                  {priceHistory.trendLabel}
                </span>
                {isAdmin && gatewaySummary && (
                  <span className="text-[10px] text-zinc-400">
                    APIVIAGENS: {gatewaySummary.apiViagensOffersCount} • EconoMilha:{" "}
                    {gatewaySummary.economilhaOffersCount}
                  </span>
                )}
              </div>
            </div>
          )}

          {preSearchCalendar.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#172C3B]">
                    Melhores tarifas na janela de 7 dias (3 antes e 3 depois da sua data):
                  </span>
                  {isAdmin && monthlyCalendarSummary && (
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#172C3B]/10 text-[#172C3B]">
                      Mês {monthlyCalendarSummary.yearMonth}: {monthlyCalendarSummary.daysIndexed} dias indexados
                      {monthlyCalendarSummary.fromCache ? " (Cache 0 créd.)" : " (1 chamada mensal)"}
                    </span>
                  )}
                  {isAdmin && routeIntelligence && routeIntelligence.activeAirlines?.length > 0 && (
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Rota aprendida ({routeIntelligence.routeKey}):{" "}
                      {routeIntelligence.activeAirlines.join(", ")}
                    </span>
                  )}
                </div>
                {isAdmin && telemetry && (
                  <span className="font-mono text-emerald-700 font-bold">
                    Economia na Sessão: {telemetry.totalSessionCreditsSaved} créd. (R${" "}
                    {((telemetry.totalSessionCreditsSaved || 0) * 0.01)
                      .toFixed(2)
                      .replace(".", ",")}
                    )
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
                {preSearchCalendar.map((day: any) => {
                  const [, mm, dd] = String(day.date).split("-");
                  const formattedBrDate = dd && mm ? `${dd}/${mm}` : day.date.slice(5);
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => {
                        setDepartureDate(day.date);
                        executeFlightSearch(true, day.date);
                      }}
                      className={`relative p-2.5 rounded-xl border text-left transition ${
                        day.isSelectedDate
                          ? "bg-[#09090B] text-white border-[#BD9472] ring-2 ring-[#BD9472]/40 shadow-md"
                          : day.isCheapestInWindow
                          ? "bg-emerald-50/80 border-emerald-400 hover:bg-emerald-100/80 text-[#09090B]"
                          : "bg-zinc-50 border-zinc-200 hover:bg-zinc-100 text-[#09090B]"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] opacity-85 font-mono">
                        <span>{day.dayOfWeekLabel}</span>
                        <span>{formattedBrDate}</span>
                      </div>
                      <div className="font-mono text-xs sm:text-sm font-bold mt-1">
                        {formatBRL(day.estimatedLowestSingBRL)}
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-1">
                        {day.isSelectedDate ? (
                          <span className="text-[10px] font-bold text-[#BD9472] truncate">
                            {day.isCheapestInWindow ? "Sua data • ★ Menor" : "Sua data"}
                          </span>
                        ) : day.isCheapestInWindow ? (
                          <span className="text-[10px] font-bold text-emerald-700 truncate">
                            ★ Mais barata
                          </span>
                        ) : isAdmin ? (
                          <span className="text-[10px] font-medium text-zinc-500 truncate">
                            ~{(day.estimatedLowestMiles / 1000).toFixed(1)}k mi
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Top 3 datas mais econômicas do mês inteiro (indexado em 1 única chamada mensal) */}
              {monthlyCalendarSummary?.cheapestMonthDays?.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                  <span className="font-bold text-zinc-500">
                    ★ 3 datas mais baratas em {monthlyCalendarSummary.yearMonth}:
                  </span>
                  {monthlyCalendarSummary.cheapestMonthDays.map((mDay: any) => {
                    const [, mm, dd] = String(mDay.date).split("-");
                    return (
                      <button
                        key={mDay.date}
                        type="button"
                        onClick={() => {
                          handleSelectMonthlyCalendarDate(mDay.date);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-mono font-bold transition"
                      >
                        <span>
                          {mDay.dayOfWeekLabel} {dd}/{mm}
                        </span>
                        <span className="text-[#172C3B]">
                          {formatBRL(mDay.estimatedLowestSingBRL)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Melhores Combinações do Mês Flexível */}
          {flexibleRankedPairs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
              <span className="text-[11px] font-bold text-[#172C3B] mr-1">
                Melhores datas do mês:
              </span>
              {flexibleRankedPairs.slice(0, 6).map((pair, idx) => {
                const isSelectedPair =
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
                    disabled={loading}
                    onClick={() => {
                      setDepartureDate(pair.outboundDate);
                      if (pair.returnDate) setReturnDate(pair.returnDate);
                      void executeFlightSearch(
                        true,
                        pair.outboundDate,
                        undefined,
                        undefined,
                        pair.returnDate
                      );
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-mono text-[11px] font-bold transition ${
                      isSelectedPair
                        ? "bg-[#172C3B] border-[#172C3B] text-white shadow-xs"
                        : idx === 0
                        ? "bg-emerald-50 hover:bg-emerald-100 border-emerald-400 text-emerald-950"
                        : "bg-zinc-50 hover:bg-zinc-100 border-zinc-200 text-zinc-800"
                    }`}
                  >
                    <span>
                      {idx === 0 ? "★ " : ""}
                      {depBr}
                      {retBr ? ` → ${retBr}` : ""}
                    </span>
                    <span
                      className={
                        isSelectedPair ? "text-emerald-300" : "text-emerald-700"
                      }
                    >
                      {formatBRL(pair.cashReferencePriceBrl)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Grade Completa do Calendário do Mês */}
          {departureDate && Object.keys(publicMonthlyPricesMap).length > 0 && (
            <AttendantMonthlyCalendar
              variant={isAdmin ? "ADMIN" : "PUBLIC"}
              defaultExpanded={dateMode === "FLEXIBLE_MONTH"}
              selectedDate={departureDate}
              origin={originIata}
              destination={destinationIata}
              paidSeatsCount={Math.max(
                1,
                adults + childrenAges.filter((a) => a >= 2).length
              )}
              realPricesByDate={publicMonthlyPricesMap}
              loading={loading}
              onSelectDate={handleSelectMonthlyCalendarDate}
            />
          )}
        </div>
      )}

      {/* LISTA DE VOOS & RESUMO LATERAL (IDA E VOLTA + HOSPEDAGEM OPCIONAL + BAGAGENS) */}
      {searchScope !== "HOTEL_ONLY" && offers.length > 0 && (() => {
        const isAllLegsClosedTop = Boolean(
          selectedOutboundOffer &&
            (tripType === "ONE_WAY" || Boolean(selectedReturnOffer))
        );
        // Bagagem avulsa sob consulta: nunca somada automaticamente ao preço da passagem
        const extraCheckedTotalTop = 0;
        const specialBagTotalTop = 0;
        const outboundLegTotalTop = selectedOutboundOffer
          ? selectedOutboundOffer.pricingBreakdown.singFinalSalePriceTotal
          : 0;
        const isSplitPerLegTop = Boolean(
          selectedOutboundOffer?.priceScope === "PER_LEG" ||
            selectedReturnOffer?.priceScope === "PER_LEG" ||
            selectedReturnOffer?.legDirection === "RETURN"
        );
        const returnLegTotalTop =
          tripType === "ROUND_TRIP" && selectedReturnOffer
            ? isSplitPerLegTop
              ? selectedReturnOffer.pricingBreakdown.singFinalSalePriceTotal
              : 0
            : 0;
        const hotelAddonTotalTop =
          searchScope === "FLIGHT_AND_HOTEL" && selectedHotelInclusion?.included
            ? Math.max(0, Number(selectedHotelInclusion.singHotelSaleBrl || 0))
            : 0;
        const finalPurchaseTotalTop =
          outboundLegTotalTop +
          returnLegTotalTop +
          hotelAddonTotalTop +
          extraCheckedTotalTop +
          specialBagTotalTop;

        return (
        <div
          ref={resultsTopRef}
          className={`space-y-4 scroll-mt-24 ${
            selectedOutboundOffer ? "pb-24 lg:pb-0" : ""
          }`}
        >
          {/* Indicador discreto de enriquecimento progressivo enquanto o usuário já vê os voos da data */}
          {progressiveStatus && (
            <div className="rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2.5 text-xs font-semibold text-blue-900 flex items-center gap-2.5 shadow-2xs">
              <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB] animate-ping shrink-0" />
              <span>
                {progressiveStatus === "ENRICHING_OFFERS"
                  ? "Primeiros voos da sua data já disponíveis! Comparando mais companhias e tarifas em milhas em segundo plano..."
                  : "Tarifas da sua data atualizadas! Carregando melhores datas da semana e do mês..."}
              </span>
            </div>
          )}

          {/* Alerta 1-Clique contextualizado com a rota e menor preço encontrados */}
          {originIata && destinationIata && departureDate && !selectedOutboundOffer && (
            <QuickSearchPriceAlertBanner
              originIata={originIata}
              destinationIata={destinationIata}
              departureDate={departureDate}
              returnDate={tripType === "ROUND_TRIP" ? returnDate : undefined}
              lowestOfferPriceBrl={
                offers.reduce(
                  (min, o) => {
                    const val = Number(o.pricingBreakdown?.singFinalSalePriceTotal || 0);
                    return val > 0 && (min === 0 || val < min) ? val : min;
                  },
                  0
                ) || null
              }
              cabinClass={cabinClass}
            />
          )}

          {/* Stepper Visual Mobile + Desktop (Somente Ida OU Ida e Volta) */}
          <div className="rounded-2xl bg-white border border-slate-200 p-3 sm:p-3.5 shadow-2xs space-y-2.5">
            {tripType === "ROUND_TRIP" ? (
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedOutboundOffer) {
                      setSelectedOutboundOffer(null);
                      setSelectedReturnOffer(null);
                      setShowOffersWhileClosedMobile(false);
                      setExtraCheckedBags(0);
                      setSpecialBags(0);
                    }
                  }}
                  className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl border transition ${
                    selectedOutboundOffer
                      ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                      : "bg-[#0B0F19] border-[#0B0F19] text-white"
                  }`}
                >
                  <span className="truncate">
                    {selectedOutboundOffer ? "1. Ida ✓" : "1. Escolher Ida"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!selectedOutboundOffer}
                  onClick={() => {
                    if (selectedOutboundOffer) {
                      setSelectedReturnOffer(null);
                      setShowOffersWhileClosedMobile(false);
                    }
                  }}
                  className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl border transition disabled:opacity-50 ${
                    selectedReturnOffer
                      ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                      : selectedOutboundOffer
                      ? "bg-[#2563EB] border-[#2563EB] text-white shadow-xs"
                      : "bg-slate-50 border-slate-200 text-slate-400"
                  }`}
                >
                  <span className="truncate">
                    {selectedReturnOffer ? "2. Volta ✓" : "2. Escolher Volta"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!isAllLegsClosedTop}
                  onClick={() => {
                    setShowOffersWhileClosedMobile(false);
                    summaryPanelRef.current?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    });
                  }}
                  className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl border transition disabled:opacity-50 ${
                    isAllLegsClosedTop
                      ? "bg-[#BD9472] border-[#BD9472] text-[#0B0F19] shadow-xs"
                      : "bg-slate-50 border-slate-200 text-slate-400"
                  }`}
                >
                  <span className="truncate">3. Resumo Final</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOutboundOffer(null);
                    setShowOffersWhileClosedMobile(false);
                    setExtraCheckedBags(0);
                    setSpecialBags(0);
                  }}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border transition ${
                    selectedOutboundOffer
                      ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                      : "bg-[#0B0F19] border-[#0B0F19] text-white"
                  }`}
                >
                  <span className="truncate">
                    {selectedOutboundOffer ? "1. Voo Selecionado ✓ (Trocar)" : "1. Escolher Voo de Ida"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!isAllLegsClosedTop}
                  onClick={() => {
                    setShowOffersWhileClosedMobile(false);
                    summaryPanelRef.current?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    });
                  }}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border transition disabled:opacity-50 ${
                    isAllLegsClosedTop
                      ? "bg-[#BD9472] border-[#BD9472] text-[#0B0F19] shadow-xs"
                      : "bg-slate-50 border-slate-200 text-slate-400"
                  }`}
                >
                  <span className="truncate">2. Resumo Final &amp; Passageiros</span>
                </button>
              </div>
            )}

            {/* Card Minimizado da Ida Selecionada (sempre visível no topo enquanto escolhe a Volta) */}
            {tripType === "ROUND_TRIP" && selectedOutboundOffer && !selectedReturnOffer && (
              <div className="rounded-xl bg-[#0B0F19] text-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-bold uppercase shrink-0">
                    Ida ✓
                  </span>
                  <span className="font-bold truncate">
                    {selectedOutboundOffer.operatingAirlineName}{" "}
                    {selectedOutboundOffer.flightNumber} •{" "}
                    {selectedOutboundOffer.departureTime}–
                    {selectedOutboundOffer.arrivalTime}
                  </span>
                  <span className="font-mono text-emerald-300 font-bold">
                    {formatBRL(outboundLegTotalTop)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOutboundOffer(null);
                    setSelectedReturnOffer(null);
                    setExtraCheckedBags(0);
                    setSpecialBags(0);
                  }}
                  className="text-[11px] font-bold text-[#BD9472] hover:underline shrink-0"
                >
                  Trocar Ida
                </button>
              </div>
            )}
          </div>

          {/* Radio Dinâmico com as Companhias Aéreas retornadas na pesquisa */}
          {availableAirlinesForStep.length > 1 && (
            <div
              role="radiogroup"
              aria-label="Filtrar por companhia aérea"
              className="rounded-2xl bg-white border border-slate-200 p-3 flex flex-wrap items-center gap-2 shadow-2xs"
            >
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#172C3B] mr-1">
                Cias na pesquisa:
              </span>
              <label
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                  selectedAirlineFilter === "ALL"
                    ? "bg-[#172C3B] border-[#172C3B] text-white shadow-2xs"
                    : "bg-slate-50 border-slate-200 text-slate-700 hover:border-[#BD9472]"
                }`}
              >
                <input
                  type="radio"
                  name="public-airline-filter"
                  value="ALL"
                  checked={selectedAirlineFilter === "ALL"}
                  onChange={() => setSelectedAirlineFilter("ALL")}
                  className="accent-[#BD9472] w-3.5 h-3.5"
                />
                <span>Todas ({rawStepOffers.length})</span>
              </label>

              {availableAirlinesForStep.map((air) => {
                const isChecked = selectedAirlineFilter === air.name;
                return (
                  <label
                    key={air.name}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                      isChecked
                        ? "bg-[#172C3B] border-[#172C3B] text-white shadow-2xs"
                        : "bg-slate-50 border-slate-200 text-slate-800 hover:border-[#BD9472]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="public-airline-filter"
                      value={air.name}
                      checked={isChecked}
                      onChange={() => setSelectedAirlineFilter(air.name)}
                      className="accent-[#BD9472] w-3.5 h-3.5"
                    />
                    <span>{air.name}</span>
                    <span
                      className={`font-mono text-[10px] ${
                        isChecked ? "text-[#BD9472]" : "text-emerald-700"
                      }`}
                    >
                      ({air.count} • {formatBRL(air.lowestBrl)})
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          {/* Barra de Etapa na Seleção Ida e Volta */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-[#172C3B] text-[#E8E2D9]">
                {displayedOffers.length} VOOS{" "}
                {isSelectingReturnStep ? "DE VOLTA" : tripType === "ROUND_TRIP" ? "DE IDA" : "DISPONÍVEIS"}
              </span>
              <h3 className="font-display text-base sm:text-lg font-bold text-[#09090B]">
                {tripType === "ROUND_TRIP"
                  ? !selectedOutboundOffer
                    ? `1º Passo: Escolha o voo de Ida (${originIata} → ${destinationIata} • ${departureDate})`
                    : !selectedReturnOffer
                    ? `2º Passo: Escolha o voo de Volta (${destinationIata} → ${originIata} • ${returnDate})`
                    : "Ida e Volta Selecionadas — Revise o Resumo e Avance para Passageiros"
                  : selectedOutboundOffer
                  ? "Voo Selecionado — Revise o Resumo e Avance para Passageiros"
                  : "Valor Sing Turismo vs. Preço Direto nas Companhias Aéreas"}
              </h3>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#BD9472]/15 text-[#172C3B] border border-[#BD9472]/40">
                Valores exibidos por trecho e por passageiro
              </span>
            </div>
            {selectedOutboundOffer && (
              <button
                type="button"
                onClick={() => {
                  setSelectedOutboundOffer(null);
                  setSelectedReturnOffer(null);
                  setShowOffersWhileClosedMobile(false);
                  setExtraCheckedBags(0);
                  setSpecialBags(0);
                }}
                className="text-xs font-bold text-[#172C3B] hover:text-[#BD9472] underline"
              >
                Alterar voo de Ida
              </button>
            )}
          </div>

          <div
            className={`grid grid-cols-1 gap-6 ${
              selectedOutboundOffer &&
              (!isAllLegsClosedTop || showOffersWhileClosedMobile)
                ? "lg:grid-cols-12 items-start"
                : ""
            }`}
          >
            {/* Quando Só Ida ou Ida+Volta já foram selecionados, recolhe a lista de voos em TODAS as telas (mobile e desktop) para focar no Resumo Final */}
            {isAllLegsClosedTop && !showOffersWhileClosedMobile && (
              <div className="order-2 max-w-2xl mx-auto w-full">
                <button
                  type="button"
                  onClick={() => setShowOffersWhileClosedMobile(true)}
                  className="w-full py-3 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-xs font-bold text-[#172C3B] flex items-center justify-center gap-2 shadow-2xs transition"
                >
                  <ChevronDown className="w-4 h-4" />
                  <span>
                    Ver / trocar outros{" "}
                    {tripType === "ROUND_TRIP" ? "voos de Volta" : "voos de Ida"} (
                    {displayedOffers.length} opções)
                  </span>
                </button>
              </div>
            )}

            {/* Coluna Principal de Cards de Voos */}
            <div
              className={`space-y-4 ${
                selectedOutboundOffer ? "lg:col-span-8" : "w-full"
              } ${
                isAllLegsClosedTop && !showOffersWhileClosedMobile
                  ? "hidden"
                  : "order-2 lg:order-1"
              }`}
            >
              {displayedOffers.map((offer) => {
                const isExpanded = expandedOfferId === offer.id;
                const isRecommended = offer.id === recommendedOfferId;
                const bagPolicy = resolveBaggagePolicy(offer);
                const isSelectingReturn = isSelectingReturnStep;
                const isDedicatedReturnOffer = offer.legDirection === "RETURN";
                const isSelectedOutbound =
                  !isSelectingReturn && selectedOutboundOffer?.id === offer.id;
                const isSelectedReturn =
                  isSelectingReturn && selectedReturnOffer?.id === offer.id;

                const displayedFromCity =
                  isDedicatedReturnOffer || !isSelectingReturn
                    ? offer.originAirport.city
                    : offer.destinationAirport.city;
                const displayedFromIata =
                  isDedicatedReturnOffer || !isSelectingReturn
                    ? offer.originAirport.iata
                    : offer.destinationAirport.iata;
                const displayedToCity =
                  isDedicatedReturnOffer || !isSelectingReturn
                    ? offer.destinationAirport.city
                    : offer.originAirport.city;
                const displayedToIata =
                  isDedicatedReturnOffer || !isSelectingReturn
                    ? offer.destinationAirport.iata
                    : offer.originAirport.iata;
                const displayedFlightNo = isDedicatedReturnOffer
                  ? offer.flightNumber
                  : isSelectingReturn
                  ? offer.returnFlightNumber || offer.flightNumber
                  : offer.flightNumber;
                const paidPaxCount = Math.max(
                  1,
                  adults + childrenAges.filter((age) => age >= 2).length
                );
                const totalPaxCount = Math.max(1, adults + childrenAges.length);
                const perPassengerLegPrice =
                  offer.pricingBreakdown.singPricePerPersonAvg ||
                  Math.round(
                    offer.pricingBreakdown.singFinalSalePriceTotal / paidPaxCount
                  );
                const legLabel = isSelectingReturn
                  ? "Trecho de Volta"
                  : tripType === "ROUND_TRIP"
                  ? "Trecho de Ida"
                  : "Trecho Único (Só Ida)";

                return (
                  <div
                    key={offer.id}
                    className={`rounded-2xl bg-white transition-all duration-300 overflow-hidden ${
                      isSelectedOutbound || isSelectedReturn
                        ? "border-2 border-emerald-500 shadow-lg"
                        : isRecommended
                        ? "border-2 border-[#BD9472] shadow-[0_12px_36px_rgba(189,148,114,0.16)]"
                        : "border border-zinc-200/80 shadow-sm hover:border-zinc-300 hover:shadow-md"
                    }`}
                  >
                    {isRecommended && (
                      <div className="bg-gradient-to-r from-[#09090B] via-[#172C3B] to-[#09090B] text-white px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 font-semibold">
                          <Sparkles className="w-3.5 h-3.5 text-[#BD9472]" />
                          <span>
                            VOO MAIS RECOMENDADO — Melhor economia para o seu destino
                          </span>
                        </div>
                        <span className="text-[11px] text-[#BD9472] font-medium">
                          {offer.eventRecommendationBadge || "Melhor Custo-Benefício"}
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 lg:grid-cols-12">
                      {/* Coluna Esquerda (7 cols): Voo + Ícones de Bagagem + Preço de Venda Sing */}
                      <div className="lg:col-span-7 p-6 flex flex-col justify-between gap-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-xs font-bold px-3 py-1 rounded-lg bg-zinc-100 text-[#09090B]">
                              {offer.operatingAirlineName}
                            </span>
                            <span className="font-mono text-xs text-zinc-500">
                              Voo {displayedFlightNo}
                            </span>
                            {isAdmin && offer.sourceGateway && (
                              <span
                                className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                  offer.sourceGateway === "ECONOMILHA"
                                    ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                    : "bg-zinc-100 text-zinc-600 border border-zinc-200"
                                }`}
                              >
                                {offer.sourceGateway === "ECONOMILHA"
                                  ? "EconoMilha"
                                  : "APIVIAGENS"}
                              </span>
                            )}
                            {offer.priceHistorySignal === "BELOW_AVERAGE" && (
                              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                                ↓ Abaixo da média
                              </span>
                            )}
                            {typeof offer.availableSeats === "number" &&
                              offer.availableSeats > 0 &&
                              offer.availableSeats <= 5 && (
                                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                                  Restam {offer.availableSeats}{" "}
                                  {offer.availableSeats === 1 ? "assento" : "assentos"} nesta tarifa
                                </span>
                              )}
                          </div>
                          {offer.bestSavingsVsOperatingAirline > 0 && (
                            <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                              Economize{" "}
                              {formatBRL(
                                totalPaxCount > 1
                                  ? Math.round(
                                      offer.bestSavingsVsOperatingAirline /
                                        paidPaxCount
                                    )
                                  : offer.bestSavingsVsOperatingAirline
                              )}
                              {totalPaxCount > 1 ? "/pax" : ""}
                            </span>
                          )}
                        </div>

                        {/* Horários e Visualização Rápida de Conexão */}
                        <div className="space-y-3 py-1">
                          <div className="flex items-center justify-between gap-4">
                            <div>
                              <div className="font-mono text-2xl sm:text-3xl font-bold text-[#09090B] tracking-tight">
                                {offer.departureTime}
                              </div>
                              <div className="text-xs font-semibold text-zinc-500 mt-0.5">
                                {displayedFromCity} ({displayedFromIata})
                              </div>
                            </div>

                            <div className="flex-1 max-w-[240px] flex flex-col items-center">
                              <span className="font-mono text-[11px] font-semibold text-zinc-500">
                                Duração total: {offer.duration}
                              </span>

                              {/* Linha do Voo com Indicador Visual de Parada */}
                              <div className="w-full h-[2px] bg-zinc-200 my-2.5 relative flex items-center justify-center">
                                {offer.stops === 0 ? (
                                  <Plane className="w-3.5 h-3.5 text-emerald-600 bg-white px-0.5" />
                                ) : (
                                  <div className="flex items-center gap-1.5 bg-white px-2">
                                    {offer.connections?.map((conn, cIdx) => (
                                      <span
                                        key={cIdx}
                                        title={`Conexão em ${conn.city} (${conn.airportCode}) — Tempo de espera: ${conn.layoverDuration}`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#172C3B] text-[#E8E2D9] font-mono text-[10px] font-bold shadow-xs"
                                      >
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#BD9472]" />
                                        {conn.airportCode}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {offer.stops === 0 ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[11px] font-semibold">
                                  Voo Direto • Sem paradas
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#BD9472]/15 text-[#172C3B] border border-[#BD9472]/40 text-[11px] font-bold">
                                  <Clock className="w-3 h-3 text-[#BD9472]" />
                                  {offer.stops === 1 && offer.connections?.[0]
                                    ? `Parada de ${offer.connections[0].layoverDuration} em ${offer.connections[0].city}`
                                    : `${offer.stops} Conexões`}
                                </span>
                              )}
                            </div>

                            <div className="text-right">
                              <div className="font-mono text-2xl sm:text-3xl font-bold text-[#09090B] tracking-tight">
                                {offer.arrivalTime}
                              </div>
                              <div className="text-xs font-semibold text-zinc-500 mt-0.5">
                                {displayedToCity} ({displayedToIata})
                              </div>
                            </div>
                          </div>

                          {/* Card de Destaque da Conexão (Visível Imediatamente quando há parada) */}
                          {offer.stops > 0 && offer.connections && offer.connections.length > 0 && (
                            <div className="rounded-xl bg-[#FAF8F5] border border-[#BD9472]/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                              {offer.connections.map((conn, cIdx) => (
                                <div
                                  key={cIdx}
                                  className="w-full flex flex-wrap items-center justify-between gap-2"
                                >
                                  <div className="flex items-center gap-2 text-[#172C3B]">
                                    <MapPin className="w-3.5 h-3.5 text-[#BD9472] shrink-0" />
                                    <span>
                                      Parada em{" "}
                                      <strong className="font-bold">
                                        {conn.city} ({conn.airportCode})
                                      </strong>{" "}
                                      <span className="text-zinc-500 hidden sm:inline">
                                        • Chega às {conn.arrivalAtConnection} e sai às{" "}
                                        {conn.departureFromConnection}
                                      </span>
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#172C3B] text-[#E8E2D9] font-mono text-[11px] font-bold">
                                      <Clock className="w-3 h-3 text-[#BD9472]" />
                                      Tempo de conexão: {conn.layoverDuration}
                                    </span>
                                    <span className="text-[11px] font-medium text-zinc-500">
                                      {conn.changeAircraft
                                        ? "Com troca de avião"
                                        : "Mesma aeronave"}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Ícones de Bagagem Inclusa / Não Inclusa na Tarifa */}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {/* 1. Bolsa / Item Pessoal */}
                            <div
                              title="1 Bolsa ou mochila pessoal inclusa (abaixo do assento)"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-[11px] font-semibold"
                            >
                              <Briefcase className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Bolsa Pessoal</span>
                            </div>

                            {/* 2. Mala Pequena de Mão 10kg */}
                            <div
                              title={
                                bagPolicy.carryOnIncluded
                                  ? "1 Mala pequena de mão (até 10kg) inclusa"
                                  : "Mala pequena de mão não inclusa"
                              }
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                                bagPolicy.carryOnIncluded
                                  ? "bg-emerald-50 border-emerald-200/80 text-emerald-800"
                                  : "bg-red-50 border-red-200 text-red-700"
                              }`}
                            >
                              <Luggage className="w-3.5 h-3.5" />
                              <span>Mala Pequena 10kg</span>
                              {!bagPolicy.carryOnIncluded && (
                                <XCircle className="w-3.5 h-3.5 text-red-600" />
                              )}
                            </div>

                            {/* 3. Mala Despachada 23kg (Inclusa ou Ícone com X Vermelho) */}
                            {bagPolicy.checkedBagsIncluded > 0 ? (
                              <div
                                title={`${bagPolicy.checkedBagsIncluded} mala(s) despachada(s) de 23kg inclusa(s)`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#172C3B] border border-[#BD9472] text-[#E8E2D9] text-[11px] font-bold"
                              >
                                <Package className="w-3.5 h-3.5 text-[#BD9472]" />
                                <span>
                                  {bagPolicy.checkedBagsIncluded}x Mala Despachada 23kg
                                </span>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                              </div>
                            ) : (
                              <div
                                title="Mala despachada (23kg) NÃO inclusa nesta tarifa"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold"
                              >
                                <span className="relative inline-flex items-center">
                                  <Package className="w-3.5 h-3.5 text-zinc-400" />
                                  <XCircle className="w-3 h-3 text-red-600 bg-white rounded-full -ml-1.5 -mt-1.5" />
                                </span>
                                <span>Sem Mala Despachada</span>
                              </div>
                            )}
                          </div>

                          {/* Seletor de Tarifa com/sem Mala Despachada (em R$) */}
                          {(() => {
                            const customerTiers = getCustomerFareTiers(
                              offer,
                              paidPaxCount
                            );
                            if (customerTiers.length <= 1) return null;
                            return (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                {customerTiers.map((tier) => {
                                  const isTierActive =
                                    offer.activeFareOptionId === tier.id ||
                                    (!offer.activeFareOptionId &&
                                      tier.singFinalSalePriceTotal ===
                                        offer.pricingBreakdown
                                          .singFinalSalePriceTotal &&
                                      tier.checkedBagsIncluded ===
                                        bagPolicy.checkedBagsIncluded);
                                  const displayBrl =
                                    totalPaxCount > 1
                                      ? tier.singPricePerPersonAvg
                                      : tier.singFinalSalePriceTotal;
                                  return (
                                    <button
                                      key={tier.id}
                                      type="button"
                                      onClick={() =>
                                        handleSelectCustomerFareTier(
                                          offer,
                                          tier
                                        )
                                      }
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-bold transition ${
                                        isTierActive
                                          ? "bg-[#172C3B] border-[#172C3B] text-white shadow-2xs"
                                          : tier.checkedBagsIncluded >= 1
                                          ? "bg-teal-50/80 hover:bg-teal-100 border-teal-300 text-teal-950"
                                          : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700"
                                      }`}
                                    >
                                      <span>
                                        {isTierActive ? "✓ " : ""}
                                        {tier.checkedBagsIncluded >= 1
                                          ? "🧳 "
                                          : ""}
                                        {tier.label}
                                      </span>
                                      <span className="font-mono font-extrabold">
                                        {formatBRL(displayBrl)}
                                        {totalPaxCount > 1 ? "/pax" : ""}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })()}
                        </div>

                        {/* Rodapé da Coluna Sing */}
                        <div className="pt-4 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-4">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-zinc-500">
                              <span className="font-bold text-[#172C3B]">
                                {legLabel}
                              </span>
                              <span>•</span>
                              <span>por passageiro (com taxas)</span>
                            </div>
                            <div className="flex items-baseline gap-3 mt-0.5">
                              <span className="font-mono text-2xl sm:text-3xl font-bold text-[#09090B]">
                                {formatBRL(perPassengerLegPrice)}
                              </span>
                              <span className="text-[11px] font-semibold text-zinc-500">
                                / passageiro
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedOfferId(isExpanded ? null : offer.id)
                                }
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#BD9472] hover:underline"
                              >
                                <span>Detalhes da tarifa</span>
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                            {totalPaxCount > 1 && (
                              <div className="text-[11px] text-zinc-500 mt-0.5">
                                Total deste trecho ({formatPassengersLabel(adults, childrenAges.length)}):{" "}
                                <strong className="font-mono text-[#09090B]">
                                  {formatBRL(offer.pricingBreakdown.singFinalSalePriceTotal)}
                                </strong>
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleSelectFlightLeg(offer)}
                            className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all ${
                              isSelectedOutbound || isSelectedReturn
                                ? "bg-emerald-600 text-white"
                                : isRecommended
                                ? "bg-[#BD9472] text-[#09090B] hover:bg-[#D4AF8E] shadow-sm"
                                : "bg-[#09090B] text-white hover:bg-[#172C3B]"
                            }`}
                          >
                            <span>
                              {tripType === "ONE_WAY"
                                ? isSelectedOutbound
                                  ? "Voo Selecionado ✓"
                                  : "Selecionar Voo"
                                : !selectedOutboundOffer
                                ? "Selecionar Ida"
                                : isSelectedReturn
                                ? "Volta Selecionada ✓"
                                : "Selecionar Volta"}
                            </span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Detalhes da Tarifa Simplificados para o Cliente */}
                        {isExpanded && (
                          <div className="rounded-xl bg-[#FAFAFA] p-4 border border-zinc-200/80 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs animate-fade-up">
                            <div>
                              <div className="text-zinc-400">Tarifa Aérea Sing</div>
                              <div className="font-mono font-bold text-[#09090B] mt-0.5">
                                {formatBRL(
                                  offer.pricingBreakdown.singFinalSalePriceTotal -
                                    offer.pricingBreakdown.boardingTaxesTotal
                                )}
                              </div>
                            </div>
                            <div>
                              <div className="text-zinc-400">Taxas de Embarque</div>
                              <div className="font-mono font-bold text-[#09090B] mt-0.5">
                                {formatBRL(offer.pricingBreakdown.boardingTaxesTotal)}
                              </div>
                            </div>
                            <div>
                              <div className="text-zinc-400">Sua Economia Direta</div>
                              <div className="font-mono font-bold text-emerald-700 mt-0.5">
                                {formatBRL(offer.bestSavingsVsOperatingAirline)}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Coluna Direita (5 cols): Comparativo Lado a Lado nas Principais Cias Aéreas */}
                      <div className="lg:col-span-5 bg-[#FAFAFA] border-t lg:border-t-0 lg:border-l border-zinc-200/70 p-6 flex flex-col justify-center">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-3 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <TrendingDown className="w-3.5 h-3.5 text-[#BD9472]" />
                            Preço nas Companhias Aéreas
                          </span>
                          <span>Este trecho</span>
                        </div>

                        <div className="space-y-2">
                          {offer.airlineDirectComparison.slice(0, 3).map((comp, idx) => {
                            const compFlight = comp.isSameOperatedFlight
                              ? displayedFlightNo
                              : comp.flightNumber && !comp.flightNumber.endsWith("—")
                              ? comp.flightNumber
                              : "";
                            const compDisplayPrice =
                              totalPaxCount > 1
                                ? Math.round(
                                    comp.directWebsitePriceTotal / paidPaxCount
                                  )
                                : comp.directWebsitePriceTotal;
                            return (
                              <div
                                key={idx}
                                className={`rounded-xl px-3.5 py-2.5 border flex items-center justify-between text-xs ${
                                  comp.isSameOperatedFlight
                                    ? "bg-white border-zinc-300 shadow-2xs"
                                    : "bg-white/60 border-zinc-200/60"
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-[#09090B]">
                                    {comp.airlineCode}
                                  </span>
                                  {compFlight && (
                                    <span className="font-mono text-[11px] text-zinc-400">
                                      {compFlight}
                                    </span>
                                  )}
                                  {comp.isSameOperatedFlight && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600 font-medium">
                                      Mesmo Voo
                                    </span>
                                  )}
                                </div>
                                <div className="text-right flex items-center gap-1.5">
                                  <span className="font-mono font-semibold text-zinc-400 line-through">
                                    {formatBRL(compDisplayPrice)}
                                  </span>
                                  {totalPaxCount > 1 && (
                                    <span className="text-[10px] text-zinc-400">/pax</span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* PAINEL LATERAL DIREITO: Resumo da Compra (Ida, Volta, Soma Real dos Trechos, Bagagens e Valor Final) */}
            {selectedOutboundOffer && (() => {
              const outBag = resolveBaggagePolicy(selectedOutboundOffer);
              const isAllLegsClosed =
                tripType === "ONE_WAY" || Boolean(selectedReturnOffer);
              // Bagagem avulsa não é somada no valor exibido (avaliada junto à Cia Aérea antes da emissão)
              const extraCheckedTotal = 0;
              const specialBagTotal = 0;

              const outboundLegTotal =
                selectedOutboundOffer.pricingBreakdown.singFinalSalePriceTotal;
              const isSplitPerLeg =
                selectedOutboundOffer.priceScope === "PER_LEG" ||
                selectedReturnOffer?.priceScope === "PER_LEG" ||
                selectedReturnOffer?.legDirection === "RETURN";
              const returnLegTotal =
                tripType === "ROUND_TRIP" && selectedReturnOffer
                  ? isSplitPerLeg
                    ? selectedReturnOffer.pricingBreakdown.singFinalSalePriceTotal
                    : 0
                  : 0;
              const baseTotal = outboundLegTotal + returnLegTotal;
              const hotelAddonTotal =
                searchScope === "FLIGHT_AND_HOTEL" &&
                selectedHotelInclusion?.included
                  ? Math.max(
                      0,
                      Number(selectedHotelInclusion.singHotelSaleBrl || 0)
                    )
                  : 0;
              const hotelMarketRefTotal =
                searchScope === "FLIGHT_AND_HOTEL" &&
                selectedHotelInclusion?.included
                  ? Math.max(
                      hotelAddonTotal,
                      Number(
                        selectedHotelInclusion.marketReferenceTotalBrl ||
                          hotelAddonTotal
                      )
                    )
                  : 0;
              const finalPurchaseTotal =
                baseTotal + hotelAddonTotal + extraCheckedTotal + specialBagTotal;

              const outboundAirlineRef =
                selectedOutboundOffer.airlineDirectComparison?.[0]
                  ?.directWebsitePriceTotal ||
                selectedOutboundOffer.pricingBreakdown.airlineDirectCashPriceTotal ||
                outboundLegTotal;
              const returnAirlineRef =
                tripType === "ROUND_TRIP" && selectedReturnOffer && isSplitPerLeg
                  ? selectedReturnOffer.airlineDirectComparison?.[0]
                      ?.directWebsitePriceTotal ||
                    selectedReturnOffer.pricingBreakdown.airlineDirectCashPriceTotal ||
                    returnLegTotal
                  : 0;
              const airlineDirectTotal =
                outboundAirlineRef +
                returnAirlineRef +
                hotelMarketRefTotal +
                extraCheckedTotal +
                specialBagTotal;
              const totalSavingsVsAirline = Math.max(
                0,
                airlineDirectTotal - finalPurchaseTotal
              );
              const savingsPercent =
                airlineDirectTotal > 0
                  ? Math.round((totalSavingsVsAirline / airlineDirectTotal) * 100)
                  : 0;

              const totalPaxSidebar = Math.max(1, adults + childrenAges.length);
              const paidPaxSidebar = Math.max(
                1,
                adults + childrenAges.filter((a) => a >= 2).length
              );

              const retOriginAirport = selectedReturnOffer
                ? selectedReturnOffer.legDirection === "RETURN"
                  ? selectedReturnOffer.originAirport
                  : selectedReturnOffer.destinationAirport
                : null;
              const retDestAirport = selectedReturnOffer
                ? selectedReturnOffer.legDirection === "RETURN"
                  ? selectedReturnOffer.destinationAirport
                  : selectedReturnOffer.originAirport
                : null;
              const retFlightNo = selectedReturnOffer
                ? selectedReturnOffer.legDirection === "RETURN"
                  ? selectedReturnOffer.flightNumber
                  : selectedReturnOffer.returnFlightNumber ||
                    selectedReturnOffer.flightNumber
                : "";

              return (
                <aside
                  ref={summaryPanelRef}
                  className={`${
                    isAllLegsClosed && !showOffersWhileClosedMobile
                      ? "order-1 max-w-2xl mx-auto w-full"
                      : isAllLegsClosed
                      ? "order-1 lg:order-2 lg:col-span-4 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto"
                      : "order-3 lg:order-2 lg:col-span-4 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto"
                  } scroll-mt-24 rounded-2xl bg-[#172C3B] text-[#E8E2D9] p-4 sm:p-6 border-2 border-[#BD9472]/60 shadow-2xl space-y-3.5 animate-fade-up`}
                >
                  <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
                    <div>
                      <span className="text-[10px] font-mono uppercase tracking-widest text-[#BD9472] font-bold">
                        Resumo dos Trechos Selecionados
                      </span>
                      <h4 className="text-sm font-extrabold text-white">
                        Sua Viagem Sing
                      </h4>
                    </div>
                    <Plane className="w-4 h-4 text-[#BD9472]" />
                  </div>

                  {/* Trecho 1: Ida */}
                  <div className="p-3 rounded-xl bg-white/10 border border-white/15 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-bold text-[#BD9472] uppercase whitespace-nowrap">
                        1. Voo de Ida • {departureDate}
                      </span>
                      <span className="font-mono font-bold text-emerald-300 whitespace-nowrap">
                        {formatBRL(outboundLegTotal)}
                      </span>
                    </div>
                    <div className="text-xs sm:text-sm font-extrabold text-white">
                      {selectedOutboundOffer.originAirport.city} (
                      {selectedOutboundOffer.originAirport.iata}) →{" "}
                      {selectedOutboundOffer.destinationAirport.city} (
                      {selectedOutboundOffer.destinationAirport.iata})
                    </div>
                    <div className="text-xs font-bold text-orange-400">
                      {selectedOutboundOffer.operatingAirlineName} • Voo{" "}
                      {selectedOutboundOffer.flightNumber} •{" "}
                      {selectedOutboundOffer.departureTime} -{" "}
                      {selectedOutboundOffer.arrivalTime}
                    </div>
                    <div className="text-[10px] text-[#E8E2D9]/70">
                      {selectedOutboundOffer.stops === 0
                        ? "Voo Direto"
                        : `${selectedOutboundOffer.stops} conexão(ões)`}{" "}
                      •{" "}
                      {outBag.checkedBagsIncluded > 0
                        ? `${outBag.checkedBagsIncluded}x Mala Despachada 23kg`
                        : "Mão 10kg + Bolsa (Sem mala despachada)"}
                    </div>
                  </div>

                  {/* Trecho 2: Volta (se Ida e Volta) */}
                  {tripType === "ROUND_TRIP" && (
                    <div
                      className={`p-3 rounded-xl border space-y-1 ${
                        selectedReturnOffer
                          ? "bg-white/10 border-white/15"
                          : "bg-[#BD9472]/15 border-dashed border-[#BD9472]"
                      }`}
                    >
                      {selectedReturnOffer && retOriginAirport && retDestAirport ? (
                        <>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono font-bold text-[#BD9472] uppercase flex items-center gap-1.5 whitespace-nowrap">
                              <span>2. Voo de Volta • {returnDate}</span>
                              {selectedOutboundOffer &&
                                selectedOutboundOffer.operatingAirlineCode !==
                                  selectedReturnOffer.operatingAirlineCode && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px]">
                                    Mix Cias
                                  </span>
                                )}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              {returnLegTotal > 0 && (
                                <span className="font-mono font-bold text-emerald-300 whitespace-nowrap">
                                  {formatBRL(returnLegTotal)}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedReturnOffer(null);
                                  setShowOffersWhileClosedMobile(false);
                                  setTimeout(() => {
                                    resultsTopRef.current?.scrollIntoView({
                                      behavior: "smooth",
                                      block: "start",
                                    });
                                  }, 60);
                                }}
                                className="text-[11px] text-white/75 hover:text-white underline"
                              >
                                Trocar
                              </button>
                            </div>
                          </div>
                          <div className="text-xs sm:text-sm font-extrabold text-white">
                            {retOriginAirport.city} ({retOriginAirport.iata}) →{" "}
                            {retDestAirport.city} ({retDestAirport.iata})
                          </div>
                          <div className="text-xs font-bold text-orange-400">
                            {selectedReturnOffer.operatingAirlineName} • Voo{" "}
                            {retFlightNo} • {selectedReturnOffer.departureTime} -{" "}
                            {selectedReturnOffer.arrivalTime}
                          </div>
                          <div className="text-[10px] text-[#E8E2D9]/70">
                            {selectedReturnOffer.stops === 0
                              ? "Voo Direto"
                              : `${selectedReturnOffer.stops} conexão(ões)`}
                          </div>
                        </>
                      ) : (
                        <div className="text-xs text-[#E8E2D9] space-y-1">
                          <div className="font-bold text-[#BD9472]">
                            2. Selecione agora o Voo de Volta
                          </div>
                          <p className="text-[11px] text-[#E8E2D9]/80">
                            Escolha um voo ao lado para somar Ida + Volta antes de informar os passageiros.
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Solicitação de Bagagens Avulsas (Opcional — Não inclusa no preço) */}
                  {isAllLegsClosed && (
                    <div className="p-3.5 rounded-xl bg-[#0E1B24]/80 border border-[#BD9472]/50 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[11px] font-extrabold text-[#BD9472] uppercase tracking-wider">
                          Solicitar Bagagem Avulsa (Opcional)
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-200 border border-amber-400/30">
                          Não inclusa no preço
                        </span>
                      </div>

                      {outBag.allowsExtraCheckedBaggage && (
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div>
                            <div className="font-bold text-white">
                              Mala Despachada (23kg)
                            </div>
                            <div className="text-[10px] text-[#E8E2D9]/75">
                              Sob consulta de disponibilidade na Cia Aérea
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExtraCheckedBags(Math.max(0, extraCheckedBags - 1))
                              }
                              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="font-mono font-bold w-4 text-center">
                              {extraCheckedBags}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setExtraCheckedBags(Math.min(6, extraCheckedBags + 1))
                              }
                              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}

                      {outBag.allowsSpecialBaggage && (
                        <div className="flex items-center justify-between gap-2 text-xs pt-2 border-t border-white/10">
                          <div>
                            <div className="font-bold text-white">
                              Bagagem Especial
                            </div>
                            <div className="text-[10px] text-[#E8E2D9]/75">
                              Instrumento / Esportiva • Sob consulta na Cia Aérea
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setSpecialBags(Math.max(0, specialBags - 1))
                              }
                              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="font-mono font-bold w-4 text-center">
                              {specialBags}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setSpecialBags(Math.min(4, specialBags + 1))
                              }
                              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Aviso em Destaque sobre Bagagem Avulsa */}
                      <div className="rounded-xl bg-amber-500/15 border border-amber-400/50 p-3 text-[11px] leading-relaxed text-amber-100 space-y-1">
                        <div className="font-extrabold text-amber-300 uppercase tracking-wide text-[10px]">
                          ⚠ Importante sobre Bagagem Avulsa
                        </div>
                        <p>
                          O valor e a aquisição de mala avulsa <strong>não estão inclusos</strong> no preço exibido. Caso selecione acima, avaliaremos a disponibilidade junto à companhia aérea para imputar no valor final — ressaltando que <strong>não será possível desistir ou cancelar a mala após a emissão</strong>.
                        </p>
                        <p className="text-amber-200/90">
                          Caso deseje, você também poderá adquirir a bagagem posteriormente direto com a companhia aérea, sem precisar solicitar pela Sing.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Hospedagem Inclusa ou Convite 1-Clique para Adicionar Hotel ao Voo */}
                  {isAllLegsClosed && (
                    <div className="p-3.5 rounded-xl bg-white/10 border border-[#BD9472]/50 space-y-2">
                      {searchScope === "FLIGHT_AND_HOTEL" &&
                      selectedHotelInclusion?.included ? (
                        <>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono font-bold text-[#BD9472] uppercase flex items-center gap-1.5">
                              <Building2 className="w-3.5 h-3.5" />
                              <span>Hospedagem Inclusa</span>
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  hotelSectionRef.current?.scrollIntoView({
                                    behavior: "smooth",
                                    block: "start",
                                  })
                                }
                                className="text-[11px] text-white/80 hover:text-white underline"
                              >
                                Trocar
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedHotelInclusion(null)}
                                className="text-[11px] text-rose-300 hover:text-rose-200 underline"
                              >
                                Remover
                              </button>
                            </div>
                          </div>
                          <div className="text-xs sm:text-sm font-extrabold text-white">
                            {selectedHotelInclusion.hotelName}
                            {selectedHotelInclusion.stars
                              ? ` (${selectedHotelInclusion.stars}★)`
                              : ""}
                          </div>
                          <div className="text-[11px] text-[#E8E2D9]/80">
                            Check-in {selectedHotelInclusion.checkInDate} → Check-out{" "}
                            {selectedHotelInclusion.checkOutDate} (
                            {selectedHotelInclusion.nightsCount} diária
                            {selectedHotelInclusion.nightsCount > 1 ? "s" : ""} •{" "}
                            {selectedHotelInclusion.roomsCount} quarto
                            {selectedHotelInclusion.roomsCount > 1 ? "s" : ""})
                          </div>
                          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/10">
                            <span className="text-emerald-300 font-semibold">
                              {selectedHotelInclusion.roomType}
                              {selectedHotelInclusion.breakfastIncluded
                                ? " • Café incluso"
                                : ""}
                            </span>
                            <span className="font-mono font-bold text-emerald-300">
                              {selectedHotelInclusion.singHotelSaleBrl > 0
                                ? formatBRL(selectedHotelInclusion.singHotelSaleBrl)
                                : "Sob consulta B2B"}
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="space-y-0.5">
                            <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                              <Building2 className="w-3.5 h-3.5 text-[#BD9472]" />
                              <span>Quer incluir Hotel nesta mesma cotação?</span>
                            </div>
                            <p className="text-[11px] text-[#E8E2D9]/75">
                              Pesquise hotéis em{" "}
                              {selectedDestinationAirport?.city || destinationIata}{" "}
                              e monte seu pacote Voo + Hotel.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSearchScope("FLIGHT_AND_HOTEL");
                              if (isLoggedIn) {
                                setHotelAutoSearchTrigger((n) => n + 1);
                              }
                              setTimeout(() => {
                                hotelSectionRef.current?.scrollIntoView({
                                  behavior: "smooth",
                                  block: "start",
                                });
                              }, 90);
                            }}
                            className="shrink-0 px-3 py-2 rounded-xl bg-[#BD9472]/20 hover:bg-[#BD9472] text-[#BD9472] hover:text-[#0E1B24] border border-[#BD9472]/50 text-[11px] font-extrabold transition"
                          >
                            + Pesquisar Hotéis
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Valor Final Consolidado da Compra (Soma Ida + Volta + Hotel + Bagagens) */}
                  <div className="pt-3 border-t border-white/15 space-y-1.5 text-xs">
                    <div className="flex justify-between text-[#E8E2D9]/80">
                      <span>
                        Voo de Ida ({formatPassengersLabel(adults, childrenAges.length)}):
                      </span>
                      <span className="font-mono font-bold">
                        {formatBRL(outboundLegTotal)}
                      </span>
                    </div>
                    {tripType === "ROUND_TRIP" && (
                      <div className="flex justify-between text-[#E8E2D9]/80">
                        <span>
                          Voo de Volta ({formatPassengersLabel(adults, childrenAges.length)}):
                        </span>
                        <span className="font-mono font-bold">
                          {selectedReturnOffer
                            ? formatBRL(returnLegTotal)
                            : "A selecionar"}
                        </span>
                      </div>
                    )}
                    {tripType === "ROUND_TRIP" && selectedReturnOffer && (
                      <div className="flex justify-between text-white font-semibold pt-1 border-t border-white/10">
                        <span>Soma das Passagens (Ida + Volta):</span>
                        <span className="font-mono font-bold">
                          {formatBRL(baseTotal)}
                        </span>
                      </div>
                    )}
                    {searchScope === "FLIGHT_AND_HOTEL" &&
                      selectedHotelInclusion?.included && (
                        <div className="flex justify-between text-emerald-300 font-semibold pt-1 border-t border-white/10">
                          <span>
                            Hospedagem ({selectedHotelInclusion.nightsCount} diária
                            {selectedHotelInclusion.nightsCount > 1 ? "s" : ""} •{" "}
                            {selectedHotelInclusion.roomsCount} quarto
                            {selectedHotelInclusion.roomsCount > 1 ? "s" : ""}):
                          </span>
                          <span className="font-mono font-bold">
                            {hotelAddonTotal > 0
                              ? formatBRL(hotelAddonTotal)
                              : "Sob consulta B2B"}
                          </span>
                        </div>
                      )}
                    {totalPaxSidebar > 1 && (
                      <div className="flex justify-between text-[11px] text-[#E8E2D9]/70">
                        <span>Média por passageiro ({paidPaxSidebar} pagante{paidPaxSidebar > 1 ? "s" : ""}):</span>
                        <span className="font-mono">
                          {formatBRL(Math.round(baseTotal / paidPaxSidebar))}/pax
                        </span>
                      </div>
                    )}
                    {(extraCheckedBags > 0 || specialBags > 0) && (
                      <div className="flex justify-between gap-2 text-amber-300">
                        <span>
                          Bagagem Avulsa Solicitada (
                          {[
                            extraCheckedBags > 0 ? `${extraCheckedBags}x 23kg` : "",
                            specialBags > 0 ? `${specialBags}x Especial` : "",
                          ]
                            .filter(Boolean)
                            .join(" + ")}
                          ):
                        </span>
                        <span className="font-mono font-bold whitespace-nowrap">
                          Sob consulta (não inclusa)
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between items-baseline text-base font-extrabold text-white pt-1.5 border-t border-white/15">
                      <span>
                        {isAllLegsClosed
                          ? "Valor Final da Compra:"
                          : "Subtotal (somente Ida):"}
                      </span>
                      <span className="font-mono text-2xl text-[#BD9472]">
                        {formatBRL(finalPurchaseTotal)}
                      </span>
                    </div>

                    {/* Comparativo com Cia Aérea + Destaque de Economia */}
                    {totalSavingsVsAirline > 0 && (
                      <div className="mt-2.5 p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/45 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-[#E8E2D9]/85">
                          <span>Preço direto na Cia Aérea:</span>
                          <span className="font-mono font-semibold line-through text-red-300">
                            {formatBRL(airlineDirectTotal)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-emerald-400/25">
                          <span className="text-xs font-extrabold text-emerald-300 uppercase tracking-wide">
                            Sua Economia na Sing:
                          </span>
                          <span className="font-mono text-base font-extrabold text-emerald-300 whitespace-nowrap">
                            {formatBRL(totalSavingsVsAirline)}
                            {savingsPercent > 0 && (
                              <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded bg-emerald-400/20 text-emerald-200">
                                -{savingsPercent}%
                              </span>
                            )}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {isAllLegsClosed ? (
                    <button
                      type="button"
                      onClick={handleProceedToCheckout}
                      className="w-full py-3.5 px-4 rounded-xl bg-[#BD9472] text-[#0E1B24] font-extrabold text-xs sm:text-sm hover:bg-[#D4AF8E] transition shadow-lg flex items-center justify-center gap-2"
                    >
                      <span>Ir para Dados dos Passageiros</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <div className="p-3 rounded-xl bg-white/5 text-center text-[11px] text-[#E8E2D9]/80">
                      Falta selecionar o voo de Volta para liberar os dados dos passageiros.
                    </div>
                  )}
                </aside>
              );
            })()}
          </div>

          {/* BARRA INFERIOR FIXA MOBILE: mostra a seleção sempre visível e botão Finalizar na ponta do dedo */}
          {selectedOutboundOffer && (
            <div className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-[#0B0F19]/95 backdrop-blur-lg border-t border-[#BD9472]/50 px-4 py-3 shadow-[0_-10px_30px_rgba(0,0,0,0.45)]">
              <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase font-bold text-[#BD9472] truncate">
                    {isAllLegsClosedTop
                      ? tripType === "ROUND_TRIP"
                        ? "Ida ✓ + Volta ✓ • Total"
                        : "Voo Selecionado ✓ • Total"
                      : "Ida ✓ • Falta escolher a Volta"}
                  </div>
                  <div className="font-mono text-lg font-black text-white leading-tight tabular-nums">
                    {formatBRL(finalPurchaseTotalTop)}
                  </div>
                </div>

                {isAllLegsClosedTop ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setShowOffersWhileClosedMobile(false);
                        summaryPanelRef.current?.scrollIntoView({
                          behavior: "smooth",
                          block: "start",
                        });
                      }}
                      className="px-3 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white text-[11px] font-bold"
                    >
                      Resumo
                    </button>
                    <button
                      type="button"
                      onClick={handleProceedToCheckout}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#BD9472] hover:bg-[#D4AF8E] text-[#0B0F19] text-xs font-extrabold shadow-md"
                    >
                      <span>Finalizar</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      resultsTopRef.current?.scrollIntoView({
                        behavior: "smooth",
                        block: "start",
                      })
                    }
                    className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#2563EB] text-white text-xs font-extrabold"
                  >
                    <span>Escolher Volta</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        );
      })()}

      {/* SELETOR DE HOSPEDAGEM INTEGRADO PARA PACOTE VOO + HOTEL */}
      {searchScope === "FLIGHT_AND_HOTEL" && (
        <div ref={hotelSectionRef} className="scroll-mt-24">
          <ClientHotelSelectorSection
            destinationIata={destinationIata}
            destinationCityLabel={
              destinationHotelTownHint
                ? destinationHotelTownHint
                : selectedDestinationAirport
                ? `${cleanAirportCityNameForHotel(
                    selectedDestinationAirport.city
                  )} (${selectedDestinationAirport.iata})`
                : destinationIata
            }
            initialLocationHint={destinationHotelTownHint}
            defaultCheckInDate={departureDate}
            defaultCheckOutDate={returnDate}
            adults={adults}
            childrenAges={childrenAges}
            onlyHotelMode={false}
            isLoggedIn={isLoggedIn}
            autoSearchTrigger={hotelAutoSearchTrigger}
            selectedHotel={selectedHotelInclusion}
            onSelectHotel={setSelectedHotelInclusion}
            onRequireAuth={() => setAuthRequiredPrompt(true)}
          />
        </div>
      )}
    </div>
  );
}
