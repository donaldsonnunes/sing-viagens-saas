import {
  AIRPORTS,
  METRO_CITY_GROUPS,
  findAirportByIata,
  type Airport,
} from "@/data/airports";
import {
  type AirlineKey,
  type PricingRuleConfig,
  logExternalApiTestToSupabase,
} from "@/lib/db";
import type {
  FlightOfferResult,
  FlightSearchParams,
  FlightStopConnection,
} from "@/lib/flightEngine";

const SERPAPI_BASE_URL = "https://serpapi.com/search.json";
const SERP_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 horas para proteger a franquia mensal

interface SerpCacheEntry {
  offers: FlightOfferResult[];
  createdAtMs: number;
  expiresAtMs: number;
}

const globalForSerp = globalThis as unknown as {
  __singGoogleFlightsSerpCache?: Map<string, SerpCacheEntry>;
};

const serpCache =
  globalForSerp.__singGoogleFlightsSerpCache ||
  (globalForSerp.__singGoogleFlightsSerpCache = new Map());

export interface SerpCalendarPricePoint {
  outboundDate: string;
  returnDate?: string;
  priceBrl: number;
  isLowPrice: boolean;
}

export interface SerpBookingFareOption {
  bookWith: string;
  isAirlineDirect: boolean;
  optionTitle: string;
  priceTotalBrl: number;
  includesCheckedBag: boolean;
  checkedBagsEstimate: number;
  baggageNotes: string[];
  extensions: string[];
}

export interface SerpBaggageOptionsLookupResult {
  ok: boolean;
  cacheHit: boolean;
  basePriceTotalBrl: number;
  lowestCheckedBagOption: SerpBookingFareOption | null;
  extraPriceForCheckedBagBrl: number | null;
  baggagePriceNotes: string[];
  options: SerpBookingFareOption[];
}

interface SerpBookingCacheEntry {
  result: Omit<SerpBaggageOptionsLookupResult, "cacheHit">;
  createdAtMs: number;
  expiresAtMs: number;
}

interface SerpCalendarCacheEntry {
  points: SerpCalendarPricePoint[];
  createdAtMs: number;
  expiresAtMs: number;
}

const globalForSerpCalendar = globalThis as unknown as {
  __singGoogleFlightsSerpCalendarCache?: Map<string, SerpCalendarCacheEntry>;
  __singGoogleFlightsBookingOptionsCache?: Map<string, SerpBookingCacheEntry>;
};

const serpCalendarCache =
  globalForSerpCalendar.__singGoogleFlightsSerpCalendarCache ||
  (globalForSerpCalendar.__singGoogleFlightsSerpCalendarCache = new Map());

const serpBookingOptionsCache =
  globalForSerpCalendar.__singGoogleFlightsBookingOptionsCache ||
  (globalForSerpCalendar.__singGoogleFlightsBookingOptionsCache = new Map());

/**
 * Converte códigos metropolitanos agregados (ex.: `SAO` -> `GRU,CGH,VCP`; `RIO` -> `GIG,SDU`)
 * no formato multi-aeroporto aceito por `departure_id` e `arrival_id` da SerpApi.
 */
export function resolveSerpLocationId(iataOrMetro: string): string {
  const clean = String(iataOrMetro || "").trim().toUpperCase();
  const metro = METRO_CITY_GROUPS.find((m) => m.iata.toUpperCase() === clean);
  if (metro && Array.isArray(metro.memberIatas) && metro.memberIatas.length > 0) {
    return metro.memberIatas.map((c) => c.trim().toUpperCase()).join(",");
  }
  return clean;
}

export function getSerpApiCredentials(): {
  apiKey: string;
  isConfigured: boolean;
} {
  const apiKey = (
    process.env.SERPAPI_API_KEY ||
    process.env.SERP_API_KEY ||
    process.env.GOOGLE_FLIGHTS_API_KEY ||
    ""
  ).trim();
  return {
    apiKey,
    isConfigured: Boolean(apiKey),
  };
}

function formatDurationMinutes(minutes?: number): string {
  const total = Math.max(0, Math.round(Number(minutes || 0)));
  if (!total) return "02h 00m";
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
}

function parseSerpTimeAndDayDelta(
  timeStr?: string,
  baseDateIso?: string
): { hhmm: string; dayDelta: number } {
  if (!timeStr) return { hhmm: "08:00", dayDelta: 0 };
  // Formato SerpApi: "2027-01-26 16:06" ou "2027-01-27 10:00"
  const match = String(timeStr).match(/^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})/);
  if (!match) {
    const hm = String(timeStr).match(/(\d{1,2}:\d{2})/);
    return { hhmm: hm ? hm[1].padStart(5, "0") : "08:00", dayDelta: 0 };
  }
  const datePart = match[1];
  const hhmm = match[2].padStart(5, "0");
  if (!baseDateIso) return { hhmm, dayDelta: 0 };
  const baseMs = new Date(`${baseDateIso}T12:00:00`).getTime();
  const curMs = new Date(`${datePart}T12:00:00`).getTime();
  const dayDelta =
    !Number.isNaN(baseMs) && !Number.isNaN(curMs)
      ? Math.max(0, Math.round((curMs - baseMs) / 86400000))
      : 0;
  return { hhmm, dayDelta };
}

function canonicalizeCarrierName(rawName: string): string {
  const trimmed = String(rawName || "").trim();
  if (!trimmed) return "Cia Aérea";
  const lower = trimmed.toLowerCase();

  if (lower === "tap" || lower === "tap air portugal" || lower === "tap portugal") {
    return "TAP Air Portugal";
  }
  if (lower === "azul" || lower === "azul linhas aereas" || lower === "azul linhas aéreas") {
    return "Azul Linhas Aéreas";
  }
  if (lower === "gol" || lower === "gol linhas aereas" || lower === "gol linhas aéreas") {
    return "GOL Linhas Aéreas";
  }
  if (lower === "latam" || lower === "latam airlines" || lower === "latam airlines brasil") {
    return "LATAM Airlines";
  }
  if (lower === "american" || lower === "american airlines") {
    return "American Airlines";
  }
  if (lower === "united" || lower === "united airlines") {
    return "United Airlines";
  }
  if (lower === "delta" || lower === "delta air lines" || lower === "delta airlines") {
    return "Delta Air Lines";
  }
  if (lower === "copa" || lower === "copa airlines") {
    return "Copa Airlines";
  }
  if (lower === "iberia" || lower === "ibéria") {
    return "Iberia";
  }
  if (lower === "air france") {
    return "Air France";
  }
  if (lower === "klm" || lower === "klm royal dutch airlines") {
    return "KLM";
  }
  if (lower === "british airways") {
    return "British Airways";
  }
  if (lower === "air europa") {
    return "Air Europa";
  }
  if (lower === "qatar" || lower === "qatar airways") {
    return "Qatar Airways";
  }
  if (lower === "turkish" || lower === "turkish airlines") {
    return "Turkish Airlines";
  }
  return trimmed;
}

function mapAirlineNameOrFlightToKey(
  airlineName: string,
  flightNumber: string
): AirlineKey {
  const prefix = String(flightNumber || "")
    .replace(/\s+/g, "")
    .toUpperCase()
    .slice(0, 2);
  const lower = String(airlineName || "").toLowerCase();

  if (prefix === "LA" || prefix === "JJ" || lower.includes("latam")) return "LATAM";
  if (prefix === "G3" || lower.includes("gol")) return "GOL";
  if (prefix === "AD" || lower.includes("azul")) return "AZUL";
  if (prefix === "TP" || lower.includes("tap")) return "TAP";
  if (prefix === "IB" || prefix === "BA" || lower.includes("iberia") || lower.includes("british")) {
    return "IBERIA";
  }
  if (prefix === "AF" || prefix === "KL" || lower.includes("air france") || lower.includes("klm")) {
    return "AIRFRANCE";
  }
  return "AMERICAN";
}

function detectSeparateTickets(itinerary: any, segments: any[]): boolean {
  const extList: string[] = [
    ...(Array.isArray(itinerary?.extensions) ? itinerary.extensions : []),
    ...segments.flatMap((s: any) =>
      Array.isArray(s?.extensions) ? s.extensions : []
    ),
  ].map((x) => String(x || "").toLowerCase());

  if (
    extList.some(
      (txt) =>
        txt.includes("separate ticket") ||
        txt.includes("bilhetes separados") ||
        txt.includes("self-transfer") ||
        txt.includes("escala não vinculada") ||
        txt.includes("autotransfer")
    )
  ) {
    return true;
  }

  // Combinações típicas de Virtual Interlining entre ULCCs sem interline tradicional
  const ulccCarriers = ["breeze", "arajet", "spirit", "frontier", "allegiant", "avelo", "ryanair", "wizz", "easyjet"];
  const distinctAirlines = Array.from(
    new Set(
      segments
        .map((s: any) => String(s?.airline || "").trim().toLowerCase())
        .filter(Boolean)
    )
  );
  if (
    distinctAirlines.length >= 2 &&
    distinctAirlines.some((a) => ulccCarriers.some((u) => a.includes(u)))
  ) {
    return true;
  }

  return false;
}

function resolveAirportObj(iata: string, fallbackName?: string): Airport {
  const clean = String(iata || "").trim().toUpperCase();
  const found =
    findAirportByIata(clean) || AIRPORTS.find((a) => a.iata === clean);
  if (found) return found;
  return {
    iata: clean || "GRU",
    city: fallbackName || clean || "Aeroporto",
    name: fallbackName || `Aeroporto ${clean}`,
    stateOrCountry: "Internacional",
    country: "Outros",
    isInternational: true,
  };
}

/**
 * Normaliza o JSON oficial do SerpApi (`engine=google_flights`) em `FlightOfferResult[]`
 * (cobertura estilo Skyscanner / Google Flights: 300+ cias, low-costs e alerta de Escala não vinculada).
 */
export function normalizeSerpGoogleFlightsPayload(params: {
  payload: any;
  searchParams: FlightSearchParams;
  legDirection: "OUTBOUND" | "RETURN";
  pricingConfig: PricingRuleConfig;
  /**
   * Em buscas de IDA E VOLTA (`type=1` no Google Flights), `it.price` representa o total combinado Ida+Volta:
   * - `HALF_ROUND_TRIP`: divide a tarifa Ida+Volta da própria cia por 2 para precificar o trecho de Ida;
   * - `SUBTRACT_OUTBOUND_ANCHOR`: subtrai a metade já alocada na Ida âncora (`anchorOutboundLegBrl`) para precificar a Volta exata.
   */
  roundTripPriceTransform?:
    | { mode: "HALF_ROUND_TRIP" }
    | { mode: "SUBTRACT_OUTBOUND_ANCHOR"; anchorOutboundLegBrl: number };
}): FlightOfferResult[] {
  const {
    payload,
    searchParams,
    legDirection,
    pricingConfig,
    roundTripPriceTransform,
  } = params;
  const rawItineraries: any[] = [
    ...(Array.isArray(payload?.best_flights) ? payload.best_flights : []),
    ...(Array.isArray(payload?.other_flights) ? payload.other_flights : []),
  ];
  if (rawItineraries.length === 0) return [];

  const legDateIso =
    legDirection === "RETURN"
      ? searchParams.returnDate || searchParams.departureDate
      : searchParams.departureDate;

  const legOriginIata =
    legDirection === "RETURN"
      ? searchParams.destination.trim().toUpperCase()
      : searchParams.origin.trim().toUpperCase();
  const legDestIata =
    legDirection === "RETURN"
      ? searchParams.origin.trim().toUpperCase()
      : searchParams.destination.trim().toUpperCase();

  const adults = Math.max(1, Number(searchParams.adults) || 1);
  const childrenCount = Array.isArray(searchParams.childrenAges)
    ? searchParams.childrenAges.filter((a) => Number(a) >= 2).length
    : 0;
  const infantsCount = Array.isArray(searchParams.childrenAges)
    ? searchParams.childrenAges.filter((a) => Number(a) < 2).length
    : 0;
  const paidSeatsCount = Math.max(1, adults + childrenCount);
  const expiresAtIso = new Date(Date.now() + SERP_CACHE_TTL_MS).toISOString();

  const offers: FlightOfferResult[] = [];

  for (let idx = 0; idx < Math.min(rawItineraries.length, 35); idx++) {
    const it = rawItineraries[idx];
    const rawSerpPrice = Math.round(Number(it?.price || 0));
    if (!Number.isFinite(rawSerpPrice) || rawSerpPrice <= 0) continue;

    const totalGroupPrice =
      roundTripPriceTransform?.mode === "HALF_ROUND_TRIP"
        ? Math.max(1, Math.ceil(rawSerpPrice / 2))
        : roundTripPriceTransform?.mode === "SUBTRACT_OUTBOUND_ANCHOR"
        ? Math.max(
            1,
            rawSerpPrice -
              Math.max(0, Math.round(roundTripPriceTransform.anchorOutboundLegBrl))
          )
        : rawSerpPrice;

    const segments: any[] = Array.isArray(it?.flights) ? it.flights : [];
    if (segments.length === 0) continue;

    const firstSeg = segments[0];
    const lastSeg = segments[segments.length - 1];

    const distinctCarriers: string[] = [];
    for (const seg of segments) {
      const airName = canonicalizeCarrierName(String(seg?.airline || "").trim());
      if (airName && !distinctCarriers.includes(airName)) {
        distinctCarriers.push(airName);
      }
    }
    const displayCarrierName =
      distinctCarriers.length > 1
        ? distinctCarriers.join(" + ")
        : distinctCarriers[0] || "Cia Aérea";

    const rawFlightNo = String(firstSeg?.flight_number || "")
      .replace(/\s+/g, "")
      .toUpperCase();
    const allFlightCodes = segments
      .map((s) => String(s?.flight_number || "").replace(/\s+/g, "").toUpperCase())
      .filter(Boolean);
    const flightNumber =
      allFlightCodes.length > 1
        ? `${allFlightCodes[0]} / ${allFlightCodes[allFlightCodes.length - 1]}`
        : rawFlightNo || `GF${100 + idx}`;

    const airlineKey = mapAirlineNameOrFlightToKey(
      distinctCarriers[0] || "",
      allFlightCodes[0] || ""
    );

    const depParsed = parseSerpTimeAndDayDelta(
      firstSeg?.departure_airport?.time,
      legDateIso
    );
    const arrParsed = parseSerpTimeAndDayDelta(
      lastSeg?.arrival_airport?.time,
      legDateIso
    );
    const departureTime = depParsed.hhmm;
    const arrivalTime =
      arrParsed.dayDelta > 0
        ? `${arrParsed.hhmm} (+${arrParsed.dayDelta})`
        : arrParsed.hhmm;

    const layoversRaw: any[] = Array.isArray(it?.layovers) ? it.layovers : [];
    const connections: FlightStopConnection[] = [];
    for (let sIdx = 0; sIdx < segments.length - 1; sIdx++) {
      const segA = segments[sIdx];
      const segB = segments[sIdx + 1];
      const lay = layoversRaw[sIdx];
      const stopIata = String(
        lay?.id ||
          segA?.arrival_airport?.id ||
          segB?.departure_airport?.id ||
          ""
      )
        .trim()
        .toUpperCase();
      if (!stopIata) continue;
      const apInfo =
        findAirportByIata(stopIata) || AIRPORTS.find((a) => a.iata === stopIata);
      const layMins = Number(lay?.duration || 75);
      connections.push({
        airportCode: stopIata,
        city: apInfo?.city || String(lay?.name || stopIata),
        airportName: apInfo?.name || String(lay?.name || `Aeroporto ${stopIata}`),
        layoverDuration: formatDurationMinutes(layMins),
        arrivalAtConnection: parseSerpTimeAndDayDelta(
          segA?.arrival_airport?.time,
          legDateIso
        ).hhmm,
        departureFromConnection: parseSerpTimeAndDayDelta(
          segB?.departure_airport?.time,
          legDateIso
        ).hhmm,
        changeAircraft: true,
      });
    }

    const stopsCount = Math.max(0, segments.length - 1);
    const isSeparate = detectSeparateTickets(it, segments);
    const baseStopsDesc =
      stopsCount === 0
        ? "Voo Direto"
        : connections.length === 1
        ? `1 conexão em ${connections[0].city} (${connections[0].airportCode}) • ${connections[0].layoverDuration}`
        : connections.length > 1
        ? `${stopsCount} conexões (${connections.map((c) => c.airportCode).join(", ")}) • ${connections[0].layoverDuration}`
        : `${stopsCount} conexões`;
    const stopsDescription = isSeparate
      ? `${baseStopsDesc} • ⚠️ Escala não vinculada`
      : baseStopsDesc;

    const originAirport = resolveAirportObj(
      firstSeg?.departure_airport?.id || legOriginIata,
      firstSeg?.departure_airport?.name
    );
    const destinationAirport = resolveAirportObj(
      lastSeg?.arrival_airport?.id || legDestIata,
      lastSeg?.arrival_airport?.name
    );

    const dirTag = legDirection === "RETURN" ? "ret" : "out";
    const bookingToken = it?.booking_token ? String(it.booking_token) : undefined;
    const departureToken = it?.departure_token
      ? String(it.departure_token)
      : undefined;

    const topBagNotes: string[] = [
      ...(Array.isArray(payload?.baggage_prices?.together)
        ? payload.baggage_prices.together
        : []),
      ...(Array.isArray(payload?.baggage_prices?.departing) &&
      legDirection === "OUTBOUND"
        ? payload.baggage_prices.departing
        : []),
      ...(Array.isArray(payload?.baggage_prices?.returning) &&
      legDirection === "RETURN"
        ? payload.baggage_prices.returning
        : []),
    ]
      .map((x) => String(x || "").trim())
      .filter(Boolean);

    const itExtensions: string[] = [
      ...(Array.isArray(it?.extensions) ? it.extensions : []),
      ...segments.flatMap((s: any) =>
        Array.isArray(s?.extensions) ? s.extensions : []
      ),
    ]
      .map((x) => String(x || "").trim())
      .filter(Boolean);

    const combinedBagSignals = [...topBagNotes, ...itExtensions]
      .join(" | ")
      .toLowerCase();
    const carryOnPaidSeparately =
      combinedBagSignals.includes("carry-on bag for a fee") ||
      combinedBagSignals.includes("no carry-on") ||
      combinedBagSignals.includes("bagagem de mão por uma taxa") ||
      combinedBagSignals.includes("bagagem de mão paga");
    const explicitFreeCheckedBag =
      (combinedBagSignals.includes("free checked bag") ||
        combinedBagSignals.includes("bagagem despachada gratuita") ||
        combinedBagSignals.includes("1ª bagagem despachada gratuita")) &&
      !combinedBagSignals.includes("checked bag for a fee");
    const checkedBagsIncluded =
      searchParams.cabinClass === "BUSINESS"
        ? 2
        : explicitFreeCheckedBag
        ? 1
        : 0;
    const isInternationalLeg =
      originAirport.isInternational || destinationAirport.isInternational;

    const baggageIncluded =
      checkedBagsIncluded >= 2
        ? "2 Bagagens Despachadas 23kg + Mão 10kg + Item Pessoal"
        : checkedBagsIncluded === 1
        ? "1 Bagagem Despachada 23kg + Mão 10kg + Item Pessoal"
        : carryOnPaidSeparately
        ? "1 Item Pessoal incluso (Mala de mão 10kg e despachada 23kg à parte)"
        : "1 Bagagem de Mão 10kg + Item Pessoal (Sem mala despachada)";

    offers.push({
      id: `gf-${dirTag}-${(allFlightCodes[0] || "fl").toLowerCase()}-${departureTime.replace(/\D/g, "")}-${totalGroupPrice}-${idx + 1}`,
      offerId: String(
        bookingToken || departureToken || `gf_${dirTag}_${idx + 1}`
      ),
      ...(bookingToken ? { bookingToken } : {}),
      ...(departureToken ? { departureToken } : {}),
      ...(topBagNotes.length > 0 ? { baggageFeeNotes: topBagNotes } : {}),
      offerExpiresAt: expiresAtIso,
      sourceGateway: "GOOGLE_FLIGHTS",
      loyaltyProgram: "tarifado_global",
      isSeparateTickets: isSeparate,
      legDirection,
      priceScope: "PER_LEG",
      availableSeats: null,
      operatingAirlineCode: airlineKey,
      operatingAirlineName: displayCarrierName,
      flightNumber,
      originAirport,
      destinationAirport,
      departureTime,
      arrivalTime,
      duration: formatDurationMinutes(Number(it?.total_duration || 0)),
      stops: stopsCount,
      stopsDescription,
      connections,
      baggageIncluded,
      baggagePolicy: {
        personalItemIncluded: true,
        carryOnIncluded: !carryOnPaidSeparately,
        checkedBagsIncluded,
        allowsExtraCheckedBaggage: true,
        extraCheckedBagPricePerWay: isInternationalLeg ? 340 : 145,
        allowsSpecialBaggage: true,
        specialBaggagePricePerWay: isInternationalLeg ? 490 : 230,
      },
      eventRecommendationBadge: isSeparate
        ? "⚠️ Escala não vinculada (Bilhetes separados)"
        : "Tarifa Comercial Global",
      passengerBreakdown: {
        adultsCount: adults,
        childrenCount,
        infantsCount,
        equivalentAdultMultiplier: paidSeatsCount,
      },
      pricingBreakdown: {
        totalMilesRequired: 0,
        mileCostPerThousandApplied: 0,
        milesMonetaryCost: 0,
        boardingTaxesTotal: 0,
        totalMilesCostWithTaxes: totalGroupPrice,
        airlineDirectCashPriceTotal: totalGroupPrice,
        airlineCashPriceSource: "REAL_GOOGLE_FLIGHTS",
        grossSpreadDifference: 0,
        profitSharePercentApplied: pricingConfig.profitShareOnSavingsPercent,
        singProfitAmount: 0,
        singFinalSalePriceTotal: totalGroupPrice,
        singPricePerPersonAvg: Math.round(totalGroupPrice / paidSeatsCount),
      },
      airlineDirectComparison: [
        {
          airlineCode: airlineKey,
          airlineName: `${displayCarrierName} (Tarifa Comercial)`,
          flightNumber,
          directWebsitePriceTotal: totalGroupPrice,
          differenceVsSing: 0,
          isSameOperatedFlight: true,
          baggageNote: isSeparate
            ? "Bilhetes separados (escala não vinculada)"
            : "Tarifa comercial verificada",
        },
      ],
      bestSavingsVsOperatingAirline: 0,
    });
  }

  return offers;
}

async function fetchSingleLegFromSerpGoogleFlights(params: {
  origin: string;
  destination: string;
  dateIso: string;
  legDirection: "OUTBOUND" | "RETURN";
  searchParams: FlightSearchParams;
  pricingConfig: PricingRuleConfig;
  apiKey: string;
  forceRefresh?: boolean;
}): Promise<FlightOfferResult[]> {
  const {
    origin,
    destination,
    dateIso,
    legDirection,
    searchParams,
    pricingConfig,
    apiKey,
    forceRefresh,
  } = params;

  const adults = Math.min(9, Math.max(1, Number(searchParams.adults) || 1));
  const children = Math.min(
    8,
    (searchParams.childrenAges || []).filter((a) => Number(a) >= 2).length
  );
  const infantsOnLap = Math.min(
    4,
    (searchParams.childrenAges || []).filter((a) => Number(a) < 2).length
  );
  const travelClass =
    searchParams.cabinClass === "BUSINESS"
      ? "3"
      : searchParams.cabinClass === "PREMIUM_ECONOMY"
      ? "2"
      : "1";

  const cacheKey = `gf|${origin}|${destination}|${dateIso}|${travelClass}|A${adults}C${children}I${infantsOnLap}`;
  if (!forceRefresh) {
    const hit = serpCache.get(cacheKey);
    if (hit && hit.expiresAtMs > Date.now()) {
      return hit.offers;
    }
  }

  const departureId = resolveSerpLocationId(origin);
  const arrivalId = resolveSerpLocationId(destination);

  const qs = new URLSearchParams({
    engine: "google_flights",
    departure_id: departureId,
    arrival_id: arrivalId,
    outbound_date: dateIso,
    type: "2", // One-way por trecho para preço exato PER_LEG
    travel_class: travelClass,
    adults: String(adults),
    currency: "BRL",
    hl: "pt-br",
    gl: "br",
    deep_search: "true",
    api_key: apiKey,
  });
  if (children > 0) qs.set("children", String(children));
  if (infantsOnLap > 0) qs.set("infants_on_lap", String(infantsOnLap));

  const startMs = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 35000);

  try {
    const res = await fetch(`${SERPAPI_BASE_URL}?${qs.toString()}`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      await logExternalApiTestToSupabase({
        providerName: "SERPAPI_GOOGLE_FLIGHTS_ERROR",
        endpoint: "serpapi.com/search.json?engine=google_flights",
        requestPayload: {
          origin,
          destination,
          dateIso,
          legDirection,
          adults,
          children,
          travelClass,
        },
        responsePayload: errBody,
        httpStatus: res.status,
        latencyMs: Date.now() - startMs,
        notes: `Falha SerpApi Google Flights HTTP ${res.status}`,
      });
      return [];
    }

    const json = await res.json();
    const offers = normalizeSerpGoogleFlightsPayload({
      payload: json,
      searchParams,
      legDirection,
      pricingConfig,
    });

    if (offers.length > 0) {
      serpCache.set(cacheKey, {
        offers,
        createdAtMs: Date.now(),
        expiresAtMs: Date.now() + SERP_CACHE_TTL_MS,
      });
    }

    await logExternalApiTestToSupabase({
      providerName: "SERPAPI_GOOGLE_FLIGHTS_LIVE",
      endpoint: "serpapi.com/search.json?engine=google_flights",
      requestPayload: {
        origin,
        destination,
        dateIso,
        legDirection,
        adults,
        children,
        travelClass,
      },
      responsePayload: {
        offersCount: offers.length,
        sampleOffers: offers.slice(0, 6).map((o) => ({
          carrier: o.operatingAirlineName,
          flightNumber: o.flightNumber,
          priceBrl: o.pricingBreakdown.singFinalSalePriceTotal,
          isSeparateTickets: o.isSeparateTickets,
        })),
      },
      httpStatus: res.status,
      latencyMs: Date.now() - startMs,
      notes: `Google Flights Live (${origin}->${destination} ${dateIso}) • ${offers.length} voos`,
    });

    return offers;
  } catch (err) {
    clearTimeout(timeoutId);
    console.warn("[GoogleFlightsSerp] Erro na consulta:", err);
    return [];
  }
}

async function fetchRoundTripFromSerpGoogleFlights(params: {
  origin: string;
  destination: string;
  departureDate: string;
  returnDate: string;
  searchParams: FlightSearchParams;
  pricingConfig: PricingRuleConfig;
  apiKey: string;
  forceRefresh?: boolean;
}): Promise<{
  offers: FlightOfferResult[];
  returnOffers: FlightOfferResult[];
}> {
  const {
    origin,
    destination,
    departureDate,
    returnDate,
    searchParams,
    pricingConfig,
    apiKey,
    forceRefresh,
  } = params;

  const adults = Math.min(9, Math.max(1, Number(searchParams.adults) || 1));
  const children = Math.min(
    8,
    (searchParams.childrenAges || []).filter((a) => Number(a) >= 2).length
  );
  const infantsOnLap = Math.min(
    4,
    (searchParams.childrenAges || []).filter((a) => Number(a) < 2).length
  );
  const travelClass =
    searchParams.cabinClass === "BUSINESS"
      ? "3"
      : searchParams.cabinClass === "PREMIUM_ECONOMY"
      ? "2"
      : "1";

  const rtOutCacheKey = `gf_rt_out|${origin}|${destination}|${departureDate}|${returnDate}|${travelClass}|A${adults}C${children}I${infantsOnLap}`;
  const rtRetCacheKey = `gf_rt_ret|${origin}|${destination}|${departureDate}|${returnDate}|${travelClass}|A${adults}C${children}I${infantsOnLap}`;

  if (!forceRefresh) {
    const hitOut = serpCache.get(rtOutCacheKey);
    const hitRet = serpCache.get(rtRetCacheKey);
    if (
      hitOut &&
      hitRet &&
      hitOut.expiresAtMs > Date.now() &&
      hitRet.expiresAtMs > Date.now()
    ) {
      return { offers: hitOut.offers, returnOffers: hitRet.offers };
    }
  }

  const departureId = resolveSerpLocationId(origin);
  const arrivalId = resolveSerpLocationId(destination);

  const buildRtParams = (departureToken?: string) => {
    const qs = new URLSearchParams({
      engine: "google_flights",
      departure_id: departureId,
      arrival_id: arrivalId,
      outbound_date: departureDate,
      return_date: returnDate,
      type: "1", // Round-trip REAL (captura tarifa promocional Ida e Volta das cias como TAP/Iberia!)
      travel_class: travelClass,
      adults: String(adults),
      currency: "BRL",
      hl: "pt-br",
      gl: "br",
      deep_search: "true",
      api_key: apiKey,
    });
    if (children > 0) qs.set("children", String(children));
    if (infantsOnLap > 0) qs.set("infants_on_lap", String(infantsOnLap));
    if (departureToken) qs.set("departure_token", departureToken);
    return qs;
  };

  const startMs = Date.now();
  const controllerOut = new AbortController();
  const timeoutOut = setTimeout(() => controllerOut.abort(), 35000);

  let outJson: any = null;
  try {
    const resOut = await fetch(
      `${SERPAPI_BASE_URL}?${buildRtParams().toString()}`,
      {
        method: "GET",
        cache: "no-store",
        signal: controllerOut.signal,
      }
    );
    clearTimeout(timeoutOut);

    if (!resOut.ok) {
      const errBody = await resOut.json().catch(() => ({}));
      await logExternalApiTestToSupabase({
        providerName: "SERPAPI_GOOGLE_FLIGHTS_ERROR",
        endpoint: "serpapi.com/search.json?engine=google_flights&type=1",
        requestPayload: {
          origin,
          destination,
          departureDate,
          returnDate,
          adults,
          children,
          travelClass,
        },
        responsePayload: errBody,
        httpStatus: resOut.status,
        latencyMs: Date.now() - startMs,
        notes: `Falha SerpApi Google Flights RT Outbound HTTP ${resOut.status}`,
      });
      return { offers: [], returnOffers: [] };
    }
    outJson = await resOut.json();
  } catch (err) {
    clearTimeout(timeoutOut);
    console.warn("[GoogleFlightsSerp] Erro na consulta RT Outbound:", err);
    return { offers: [], returnOffers: [] };
  }

  const rawOutItineraries: any[] = [
    ...(Array.isArray(outJson?.best_flights) ? outJson.best_flights : []),
    ...(Array.isArray(outJson?.other_flights) ? outJson.other_flights : []),
  ].filter(
    (it) =>
      Number(it?.price || 0) > 0 &&
      Array.isArray(it?.flights) &&
      it.flights.length > 0
  );

  if (rawOutItineraries.length === 0) {
    return { offers: [], returnOffers: [] };
  }

  const outboundOffers = normalizeSerpGoogleFlightsPayload({
    payload: outJson,
    searchParams,
    legDirection: "OUTBOUND",
    pricingConfig,
    roundTripPriceTransform: { mode: "HALF_ROUND_TRIP" },
  });

  // Escolhe o voo de ida âncora mais barato (preferindo bilhete único) que possua `departure_token`
  const sortedForAnchor = [...rawOutItineraries].sort((a, b) => {
    const sepA = detectSeparateTickets(a, a.flights || []) ? 1 : 0;
    const sepB = detectSeparateTickets(b, b.flights || []) ? 1 : 0;
    if (sepA !== sepB) return sepA - sepB;
    return Number(a.price || 0) - Number(b.price || 0);
  });
  const anchorOutIt =
    sortedForAnchor.find((it) => Boolean(it?.departure_token)) ||
    rawOutItineraries.find((it) => Boolean(it?.departure_token)) ||
    null;

  const anchorRtTotalBrl = anchorOutIt
    ? Math.round(Number(anchorOutIt.price || 0))
    : Math.round(Number(rawOutItineraries[0]?.price || 0));
  const anchorOutboundLegBrl = Math.max(1, Math.ceil(anchorRtTotalBrl / 2));

  await logExternalApiTestToSupabase({
    providerName: "SERPAPI_GOOGLE_FLIGHTS_LIVE",
    endpoint: "serpapi.com/search.json?engine=google_flights&type=1",
    requestPayload: {
      origin,
      destination,
      departureDate,
      returnDate,
      type: "1_ROUND_TRIP",
      adults,
      children,
      travelClass,
    },
    responsePayload: {
      offersCount: outboundOffers.length,
      lowestRoundTripTotalBrl: anchorRtTotalBrl,
      sampleOffers: outboundOffers.slice(0, 6).map((o) => ({
        carrier: o.operatingAirlineName,
        flightNumber: o.flightNumber,
        perLegPriceBrl: o.pricingBreakdown.singFinalSalePriceTotal,
        isSeparateTickets: o.isSeparateTickets,
      })),
    },
    httpStatus: 200,
    latencyMs: Date.now() - startMs,
    notes: `Google Flights RT Live (${origin}<->${destination} ${departureDate}..${returnDate}) • ${outboundOffers.length} idas • Menor RT R$ ${anchorRtTotalBrl}`,
  });

  let returnOffers: FlightOfferResult[] = [];
  if (anchorOutIt?.departure_token) {
    const startRetMs = Date.now();
    const controllerRet = new AbortController();
    const timeoutRet = setTimeout(() => controllerRet.abort(), 35000);
    try {
      const resRet = await fetch(
        `${SERPAPI_BASE_URL}?${buildRtParams(
          String(anchorOutIt.departure_token)
        ).toString()}`,
        {
          method: "GET",
          cache: "no-store",
          signal: controllerRet.signal,
        }
      );
      clearTimeout(timeoutRet);
      if (resRet.ok) {
        const retJson = await resRet.json();
        returnOffers = normalizeSerpGoogleFlightsPayload({
          payload: retJson,
          searchParams,
          legDirection: "RETURN",
          pricingConfig,
          roundTripPriceTransform: {
            mode: "SUBTRACT_OUTBOUND_ANCHOR",
            anchorOutboundLegBrl,
          },
        });

        await logExternalApiTestToSupabase({
          providerName: "SERPAPI_GOOGLE_FLIGHTS_LIVE",
          endpoint:
            "serpapi.com/search.json?engine=google_flights&type=1&departure_token",
          requestPayload: {
            origin: destination,
            destination: origin,
            returnDate,
            type: "1_ROUND_TRIP_RETURN",
            anchorOutboundLegBrl,
          },
          responsePayload: {
            offersCount: returnOffers.length,
            sampleOffers: returnOffers.slice(0, 6).map((o) => ({
              carrier: o.operatingAirlineName,
              flightNumber: o.flightNumber,
              perLegPriceBrl: o.pricingBreakdown.singFinalSalePriceTotal,
            })),
          },
          httpStatus: resRet.status,
          latencyMs: Date.now() - startRetMs,
          notes: `Google Flights RT Return (${destination}->${origin} ${returnDate}) • ${returnOffers.length} voltas`,
        });
      }
    } catch (err) {
      clearTimeout(timeoutRet);
      console.warn("[GoogleFlightsSerp] Erro na consulta RT Return:", err);
    }
  }

  // Fallback seguro apenas caso `departure_token` não retorne voos de volta
  if (returnOffers.length === 0) {
    returnOffers = await fetchSingleLegFromSerpGoogleFlights({
      origin: destination,
      destination: origin,
      dateIso: returnDate,
      legDirection: "RETURN",
      searchParams,
      pricingConfig,
      apiKey,
      forceRefresh,
    });
  }

  if (outboundOffers.length > 0) {
    serpCache.set(rtOutCacheKey, {
      offers: outboundOffers,
      createdAtMs: Date.now(),
      expiresAtMs: Date.now() + SERP_CACHE_TTL_MS,
    });
  }
  if (returnOffers.length > 0) {
    serpCache.set(rtRetCacheKey, {
      offers: returnOffers,
      createdAtMs: Date.now(),
      expiresAtMs: Date.now() + SERP_CACHE_TTL_MS,
    });
  }

  return { offers: outboundOffers, returnOffers };
}

export async function searchFlightsOnGoogleFlightsSerp(params: {
  searchParams: FlightSearchParams;
  pricingConfig: PricingRuleConfig;
  allowLiveApi?: boolean;
  forceRefresh?: boolean;
}): Promise<{
  offers: FlightOfferResult[];
  returnOffers: FlightOfferResult[];
  active: boolean;
}> {
  const creds = getSerpApiCredentials();
  if (!creds.isConfigured || !params.allowLiveApi) {
    return { offers: [], returnOffers: [], active: false };
  }

  const origin = params.searchParams.origin.trim().toUpperCase();
  const destination = params.searchParams.destination.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(destination)) {
    return { offers: [], returnOffers: [], active: false };
  }

  const isRoundTrip =
    params.searchParams.tripType === "ROUND_TRIP" &&
    Boolean(
      params.searchParams.returnDate &&
        params.searchParams.returnDate >= params.searchParams.departureDate
    );

  if (isRoundTrip && params.searchParams.returnDate) {
    const rt = await fetchRoundTripFromSerpGoogleFlights({
      origin,
      destination,
      departureDate: params.searchParams.departureDate,
      returnDate: params.searchParams.returnDate,
      searchParams: params.searchParams,
      pricingConfig: params.pricingConfig,
      apiKey: creds.apiKey,
      forceRefresh: params.forceRefresh,
    });
    if (rt.offers.length > 0) {
      return {
        offers: rt.offers,
        returnOffers: rt.returnOffers,
        active: true,
      };
    }
  }

  const [offers, returnOffers] = await Promise.all([
    fetchSingleLegFromSerpGoogleFlights({
      origin,
      destination,
      dateIso: params.searchParams.departureDate,
      legDirection: "OUTBOUND",
      searchParams: params.searchParams,
      pricingConfig: params.pricingConfig,
      apiKey: creds.apiKey,
      forceRefresh: params.forceRefresh,
    }),
    isRoundTrip && params.searchParams.returnDate
      ? fetchSingleLegFromSerpGoogleFlights({
          origin: destination,
          destination: origin,
          dateIso: params.searchParams.returnDate,
          legDirection: "RETURN",
          searchParams: params.searchParams,
          pricingConfig: params.pricingConfig,
          apiKey: creds.apiKey,
          forceRefresh: params.forceRefresh,
        })
      : Promise.resolve([]),
  ]);

  return {
    offers,
    returnOffers,
    active: offers.length > 0 || returnOffers.length > 0,
  };
}

export function normalizeSerpCalendarPricesPayload(
  payload: any
): SerpCalendarPricePoint[] {
  const rawList: any[] = Array.isArray(payload?.prices)
    ? payload.prices
    : Array.isArray(payload?.calendar)
    ? payload.calendar
    : [];
  if (rawList.length === 0) return [];

  const points: SerpCalendarPricePoint[] = [];
  for (const row of rawList) {
    const outboundDate = String(
      row?.outbound_date || row?.departure_date || row?.date || ""
    ).trim();
    const returnDateRaw = String(row?.return_date || "").trim();
    const priceBrl = Math.round(Number(row?.price || 0));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(outboundDate)) continue;
    if (!Number.isFinite(priceBrl) || priceBrl <= 0) continue;

    points.push({
      outboundDate,
      ...(returnDateRaw && /^\d{4}-\d{2}-\d{2}$/.test(returnDateRaw)
        ? { returnDate: returnDateRaw }
        : {}),
      priceBrl,
      isLowPrice: Boolean(row?.low_price || row?.is_lowest),
    });
  }

  return points;
}

/**
 * Consulta a grade mensal de preços reais em dinheiro (`engine=google_flights_calendar`)
 * em UMA única requisição rápida (~1,5s, 0 créditos EconoMilha), retornando os preços dia a dia
 * do intervalo solicitado já pareados com `roundTripDays` dias de permanência no destino.
 */
export async function fetchSerpGoogleFlightsCalendarPrices(params: {
  origin: string;
  destination: string;
  dateRangeStart: string;
  dateRangeEnd: string;
  tripType: "ROUND_TRIP" | "ONE_WAY";
  roundTripDays?: number;
  adults?: number;
  childrenAges?: number[];
  cabinClass?: "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS";
  allowLiveApi?: boolean;
  forceRefresh?: boolean;
}): Promise<SerpCalendarPricePoint[]> {
  const creds = getSerpApiCredentials();
  if (!creds.isConfigured || !params.allowLiveApi) {
    return [];
  }

  const origin = params.origin.trim().toUpperCase();
  const destination = params.destination.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(destination)) {
    return [];
  }

  const adults = Math.min(9, Math.max(1, Number(params.adults) || 1));
  const children = Math.min(
    8,
    (params.childrenAges || []).filter((a) => Number(a) >= 2).length
  );
  const infantsOnLap = Math.min(
    4,
    (params.childrenAges || []).filter((a) => Number(a) < 2).length
  );
  const travelClass =
    params.cabinClass === "BUSINESS"
      ? "3"
      : params.cabinClass === "PREMIUM_ECONOMY"
      ? "2"
      : "1";
  const stayDays = Math.max(1, Math.round(Number(params.roundTripDays) || 7));

  const cacheKey = [
    "gf_cal",
    origin,
    destination,
    params.dateRangeStart,
    params.dateRangeEnd,
    params.tripType,
    params.tripType === "ROUND_TRIP" ? `D${stayDays}` : "OW",
    travelClass,
    `A${adults}C${children}I${infantsOnLap}`,
  ].join("|");

  if (!params.forceRefresh) {
    const hit = serpCalendarCache.get(cacheKey);
    if (hit && hit.expiresAtMs > Date.now()) {
      return hit.points;
    }
  }

  const departureId = resolveSerpLocationId(origin);
  const arrivalId = resolveSerpLocationId(destination);

  const qs = new URLSearchParams({
    engine: "google_flights_calendar",
    departure_id: departureId,
    arrival_id: arrivalId,
    type: params.tripType === "ROUND_TRIP" ? "1" : "2",
    date_range_start: params.dateRangeStart,
    date_range_end: params.dateRangeEnd,
    currency: "BRL",
    hl: "pt-br",
    gl: "br",
    travel_class: travelClass,
    adults: String(adults),
    api_key: creds.apiKey,
  });

  if (params.tripType === "ROUND_TRIP") {
    qs.set("round_trip_days", String(stayDays));
  }
  if (children > 0) qs.set("children", String(children));
  if (infantsOnLap > 0) qs.set("infants_on_lap", String(infantsOnLap));

  const startMs = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 35000);

  try {
    const res = await fetch(`${SERPAPI_BASE_URL}?${qs.toString()}`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      await logExternalApiTestToSupabase({
        providerName: "SERPAPI_GOOGLE_FLIGHTS_CALENDAR_ERROR",
        endpoint: "serpapi.com/search.json?engine=google_flights_calendar",
        requestPayload: {
          origin,
          destination,
          dateRangeStart: params.dateRangeStart,
          dateRangeEnd: params.dateRangeEnd,
          tripType: params.tripType,
          roundTripDays: stayDays,
          adults,
          children,
          travelClass,
        },
        responsePayload: errBody,
        httpStatus: res.status,
        latencyMs: Date.now() - startMs,
        notes: `Falha SerpApi Calendar HTTP ${res.status}`,
      });
      return [];
    }

    const json = await res.json();
    const points = normalizeSerpCalendarPricesPayload(json);

    if (points.length > 0) {
      serpCalendarCache.set(cacheKey, {
        points,
        createdAtMs: Date.now(),
        expiresAtMs: Date.now() + SERP_CACHE_TTL_MS,
      });
    }

    await logExternalApiTestToSupabase({
      providerName: "SERPAPI_GOOGLE_FLIGHTS_CALENDAR_LIVE",
      endpoint: "serpapi.com/search.json?engine=google_flights_calendar",
      requestPayload: {
        origin,
        destination,
        dateRangeStart: params.dateRangeStart,
        dateRangeEnd: params.dateRangeEnd,
        tripType: params.tripType,
        roundTripDays: stayDays,
        adults,
        children,
        travelClass,
      },
      responsePayload: {
        daysCount: points.length,
        samplePrices: points.slice(0, 6),
      },
      httpStatus: res.status,
      latencyMs: Date.now() - startMs,
      notes: `Google Flights Calendar (${origin}->${destination} ${params.dateRangeStart}..${params.dateRangeEnd}) • ${points.length} dias`,
    });

    return points;
  } catch (err) {
    clearTimeout(timeoutId);
    console.warn("[GoogleFlightsSerpCalendar] Erro na consulta:", err);
    return [];
  }
}

/**
 * Classifica se uma opção de compra (`booking_options[]` do Google Flights) inclui
 * pelo menos 1 mala despachada gratuita (ex.: TAP Classic/Plus, LATAM Standard/Plus/Full,
 * Iberia Optimal/Comfort, Azul Mais Azul, GOL Plus/Max, American Main Cabin/Plus, etc.).
 */
export function parseSerpBookingOptionsPayload(
  payload: any
): Omit<SerpBaggageOptionsLookupResult, "cacheHit"> {
  const topNotes: string[] = [
    ...(Array.isArray(payload?.baggage_prices?.together)
      ? payload.baggage_prices.together
      : []),
    ...(Array.isArray(payload?.baggage_prices?.departing)
      ? payload.baggage_prices.departing
      : []),
    ...(Array.isArray(payload?.baggage_prices?.returning)
      ? payload.baggage_prices.returning
      : []),
  ]
    .map((x) => String(x || "").trim())
    .filter(Boolean);

  const rawOptions: any[] = Array.isArray(payload?.booking_options)
    ? payload.booking_options
    : [];

  const preliminary: Array<{
    bookWith: string;
    isAirlineDirect: boolean;
    optionTitle: string;
    priceTotalBrl: number;
    baggageNotes: string[];
    extensions: string[];
  }> = [];

  for (const entry of rawOptions) {
    const node = entry?.together || entry?.departing || entry;
    const price = Math.round(Number(node?.price || 0));
    if (!Number.isFinite(price) || price <= 0) continue;

    const bookWith = canonicalizeCarrierName(
      String(node?.book_with || "Companhia Aérea").trim()
    );
    const optionTitle = String(
      node?.option_title || (node?.airline ? "Tarifa Padrão Cia" : "Tarifa Agente")
    ).trim();
    const baggageNotes: string[] = Array.isArray(node?.baggage_prices)
      ? node.baggage_prices.map((s: unknown) => String(s || "").trim()).filter(Boolean)
      : [];
    const extensions: string[] = Array.isArray(node?.extensions)
      ? node.extensions.map((s: unknown) => String(s || "").trim()).filter(Boolean)
      : [];

    preliminary.push({
      bookWith,
      isAirlineDirect: Boolean(node?.airline),
      optionTitle,
      priceTotalBrl: price,
      baggageNotes,
      extensions,
    });
  }

  preliminary.sort((a, b) => a.priceTotalBrl - b.priceTotalBrl);
  const basePriceTotalBrl = preliminary[0]?.priceTotalBrl || 0;

  const options: SerpBookingFareOption[] = preliminary.map((opt) => {
    const textJoined = [
      opt.optionTitle,
      ...opt.baggageNotes,
      ...opt.extensions,
    ]
      .join(" | ")
      .toLowerCase();
    const bagJoined = opt.baggageNotes.join(" | ").toLowerCase();
    const titleLower = opt.optionTitle.toLowerCase();

    // Verifica se o campo baggage_prices cobra explicitamente a 1ª mala despachada (ex: "1st checked bag: R$ 350")
    const chargesForFirstCheckedBag =
      /(1st checked bag|first checked bag|1ª bagagem despachada|primeira bagagem despachada|bagagem despachada)\s*:\s*(r\$|brl|us\$|eur|\d)/i.test(
        bagJoined
      ) ||
      textJoined.includes("no free checked bag") ||
      textJoined.includes("checked bag for a fee") ||
      textJoined.includes("sem bagagem despachada");

    const explicitTwoBags =
      /2\s*(free\s*)?(checked bags|bagagens despachadas|malas despachadas)/i.test(
        textJoined
      ) && !chargesForFirstCheckedBag;

    const explicitOneBag =
      !chargesForFirstCheckedBag &&
      (/(1|first|1st|uma|1ª)\s*(free\s*)?(checked bag|bagagem despachada|mala despachada)/i.test(
        textJoined
      ) ||
        textJoined.includes("checked bag included") ||
        textJoined.includes("bagagem despachada inclu") ||
        textJoined.includes("bagagem despachada grátis") ||
        textJoined.includes("bagagem despachada gratuita"));

    const isLightOrBasicTitle =
      /\b(light|basic|discount|promo|saver|hand baggage|só mão|sem bagagem)\b/i.test(
        titleLower
      );

    const isCheckedFareFamilyTitle =
      !isLightOrBasicTitle &&
      !chargesForFirstCheckedBag &&
      /\b(classic|plus|standard|full|top|max|comfort|optimal|flex|flexible|mais azul|executiva|business)\b/i.test(
        titleLower
      );

    const includesCheckedBag =
      explicitTwoBags || explicitOneBag || isCheckedFareFamilyTitle;
    const checkedBagsEstimate = explicitTwoBags
      ? 2
      : includesCheckedBag
      ? 1
      : 0;

    return {
      ...opt,
      includesCheckedBag,
      checkedBagsEstimate,
    };
  });

  // Prioriza tarifa oficial da própria companhia aérea (`isAirlineDirect`) com mala inclusa; senão a menor geral com mala
  const checkedAirlineDirect = options.filter(
    (o) => o.includesCheckedBag && o.isAirlineDirect
  );
  const checkedAny = options.filter((o) => o.includesCheckedBag);
  const lowestCheckedBagOption =
    checkedAirlineDirect[0] || checkedAny[0] || null;

  const extraPriceForCheckedBagBrl =
    lowestCheckedBagOption && basePriceTotalBrl > 0
      ? Math.max(0, lowestCheckedBagOption.priceTotalBrl - basePriceTotalBrl)
      : null;

  const mergedNotes = Array.from(
    new Set([
      ...topNotes,
      ...options.flatMap((o) => o.baggageNotes),
    ])
  ).slice(0, 8);

  return {
    ok: options.length > 0 || mergedNotes.length > 0,
    basePriceTotalBrl,
    lowestCheckedBagOption,
    extraPriceForCheckedBagBrl,
    baggagePriceNotes: mergedNotes,
    options,
  };
}

/**
 * Consulta sob demanda as famílias tarifárias e custos reais de mala despachada (`booking_options` + `baggage_prices`)
 * do MESMO voo selecionado no Google Flights via `booking_token` (ou resolvendo `departure_token` em Ida e Volta).
 */
export async function fetchSerpGoogleFlightsBaggageOptions(params: {
  bookingToken?: string;
  departureToken?: string;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string;
  tripType: "ROUND_TRIP" | "ONE_WAY";
  returnFlightNumber?: string;
  adults?: number;
  childrenAges?: number[];
  cabinClass?: "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS";
}): Promise<SerpBaggageOptionsLookupResult> {
  const creds = getSerpApiCredentials();
  if (!creds.isConfigured) {
    return {
      ok: false,
      cacheHit: false,
      basePriceTotalBrl: 0,
      lowestCheckedBagOption: null,
      extraPriceForCheckedBagBrl: null,
      baggagePriceNotes: [],
      options: [],
    };
  }

  const origin = params.origin.trim().toUpperCase();
  const destination = params.destination.trim().toUpperCase();
  const adults = Math.min(9, Math.max(1, Number(params.adults) || 1));
  const children = Math.min(
    8,
    (params.childrenAges || []).filter((a) => Number(a) >= 2).length
  );
  const infantsOnLap = Math.min(
    4,
    (params.childrenAges || []).filter((a) => Number(a) < 2).length
  );
  const travelClass =
    params.cabinClass === "BUSINESS"
      ? "3"
      : params.cabinClass === "PREMIUM_ECONOMY"
      ? "2"
      : "1";

  let resolvedBookingToken = String(params.bookingToken || "").trim();

  // Em ROUND_TRIP, se o atendente trocou o voo de Ida (temos `departureToken` da Ida, mas ainda não o `bookingToken` par Ida+Volta), resolve-o:
  if (
    !resolvedBookingToken &&
    params.departureToken &&
    params.tripType === "ROUND_TRIP" &&
    params.returnDate
  ) {
    const qsRet = new URLSearchParams({
      engine: "google_flights",
      departure_id: resolveSerpLocationId(origin),
      arrival_id: resolveSerpLocationId(destination),
      outbound_date: params.departureDate,
      return_date: params.returnDate,
      type: "1",
      departure_token: params.departureToken.trim(),
      travel_class: travelClass,
      adults: String(adults),
      currency: "BRL",
      hl: "pt-br",
      gl: "br",
      api_key: creds.apiKey,
    });
    if (children > 0) qsRet.set("children", String(children));
    if (infantsOnLap > 0) qsRet.set("infants_on_lap", String(infantsOnLap));

    try {
      const resRet = await fetch(`${SERPAPI_BASE_URL}?${qsRet.toString()}`, {
        method: "GET",
        cache: "no-store",
      });
      if (resRet.ok) {
        const retJson = await resRet.json();
        const retList: any[] = [
          ...(Array.isArray(retJson?.best_flights) ? retJson.best_flights : []),
          ...(Array.isArray(retJson?.other_flights) ? retJson.other_flights : []),
        ];
        const cleanWantedRetCode = String(params.returnFlightNumber || "")
          .split("/")[0]
          .replace(/\s+/g, "")
          .toUpperCase();
        const matchedRet =
          (cleanWantedRetCode
            ? retList.find((it) =>
                Array.isArray(it?.flights) &&
                it.flights.some(
                  (s: any) =>
                    String(s?.flight_number || "")
                      .replace(/\s+/g, "")
                      .toUpperCase() === cleanWantedRetCode
                )
              )
            : null) || retList[0];
        if (matchedRet?.booking_token) {
          resolvedBookingToken = String(matchedRet.booking_token);
        }
      }
    } catch (err) {
      console.warn("[GoogleFlightsBaggage] Falha ao resolver departure_token:", err);
    }
  }

  if (!resolvedBookingToken) {
    return {
      ok: false,
      cacheHit: false,
      basePriceTotalBrl: 0,
      lowestCheckedBagOption: null,
      extraPriceForCheckedBagBrl: null,
      baggagePriceNotes: [],
      options: [],
    };
  }

  const cacheKey = `gf_book|${resolvedBookingToken.slice(0, 120)}|A${adults}C${children}I${infantsOnLap}`;
  const cached = serpBookingOptionsCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now()) {
    return {
      ...cached.result,
      cacheHit: true,
    };
  }

  const qsBook = new URLSearchParams({
    engine: "google_flights",
    departure_id: resolveSerpLocationId(origin),
    arrival_id: resolveSerpLocationId(destination),
    outbound_date: params.departureDate,
    type: params.tripType === "ROUND_TRIP" && params.returnDate ? "1" : "2",
    booking_token: resolvedBookingToken,
    travel_class: travelClass,
    adults: String(adults),
    currency: "BRL",
    hl: "pt-br",
    gl: "br",
    api_key: creds.apiKey,
  });
  if (params.tripType === "ROUND_TRIP" && params.returnDate) {
    qsBook.set("return_date", params.returnDate);
  }
  if (children > 0) qsBook.set("children", String(children));
  if (infantsOnLap > 0) qsBook.set("infants_on_lap", String(infantsOnLap));

  const startMs = Date.now();
  try {
    const res = await fetch(`${SERPAPI_BASE_URL}?${qsBook.toString()}`, {
      method: "GET",
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        ok: false,
        cacheHit: false,
        basePriceTotalBrl: 0,
        lowestCheckedBagOption: null,
        extraPriceForCheckedBagBrl: null,
        baggagePriceNotes: [],
        options: [],
      };
    }

    const json = await res.json();
    const parsed = parseSerpBookingOptionsPayload(json);

    if (parsed.ok) {
      serpBookingOptionsCache.set(cacheKey, {
        result: parsed,
        createdAtMs: Date.now(),
        expiresAtMs: Date.now() + SERP_CACHE_TTL_MS,
      });
    }

    await logExternalApiTestToSupabase({
      providerName: "SERPAPI_GOOGLE_FLIGHTS_BAGGAGE_OPTIONS",
      endpoint: "serpapi.com/search.json?engine=google_flights&booking_token",
      requestPayload: {
        origin,
        destination,
        departureDate: params.departureDate,
        returnDate: params.returnDate,
        tripType: params.tripType,
        adults,
        children,
      },
      responsePayload: {
        basePriceTotalBrl: parsed.basePriceTotalBrl,
        lowestCheckedBagOption: parsed.lowestCheckedBagOption,
        optionsCount: parsed.options.length,
        baggagePriceNotes: parsed.baggagePriceNotes,
      },
      httpStatus: res.status,
      latencyMs: Date.now() - startMs,
      notes: `Google Flights Baggage Options (${origin}->${destination}) • ${parsed.options.length} famílias tarifárias`,
    });

    return {
      ...parsed,
      cacheHit: false,
    };
  } catch (err) {
    console.warn("[GoogleFlightsBaggage] Erro ao consultar booking_options:", err);
    return {
      ok: false,
      cacheHit: false,
      basePriceTotalBrl: 0,
      lowestCheckedBagOption: null,
      extraPriceForCheckedBagBrl: null,
      baggagePriceNotes: [],
      options: [],
    };
  }
}
