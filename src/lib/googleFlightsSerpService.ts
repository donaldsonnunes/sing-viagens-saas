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

interface SerpCalendarCacheEntry {
  points: SerpCalendarPricePoint[];
  createdAtMs: number;
  expiresAtMs: number;
}

const globalForSerpCalendar = globalThis as unknown as {
  __singGoogleFlightsSerpCalendarCache?: Map<string, SerpCalendarCacheEntry>;
};

const serpCalendarCache =
  globalForSerpCalendar.__singGoogleFlightsSerpCalendarCache ||
  (globalForSerpCalendar.__singGoogleFlightsSerpCalendarCache = new Map());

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
}): FlightOfferResult[] {
  const { payload, searchParams, legDirection, pricingConfig } = params;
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
    const totalGroupPrice = Math.round(Number(it?.price || 0));
    if (!Number.isFinite(totalGroupPrice) || totalGroupPrice <= 0) continue;

    const segments: any[] = Array.isArray(it?.flights) ? it.flights : [];
    if (segments.length === 0) continue;

    const firstSeg = segments[0];
    const lastSeg = segments[segments.length - 1];

    const distinctCarriers: string[] = [];
    for (const seg of segments) {
      const airName = String(seg?.airline || "").trim();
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

    offers.push({
      id: `gf-${dirTag}-${(allFlightCodes[0] || "fl").toLowerCase()}-${departureTime.replace(/\D/g, "")}-${totalGroupPrice}-${idx + 1}`,
      offerId: String(it?.departure_token || it?.booking_token || `gf_${dirTag}_${idx + 1}`),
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
      baggageIncluded:
        "1 Item Pessoal + Bagagem conforme regra tarifária da Cia",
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
    Boolean(params.searchParams.returnDate);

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
