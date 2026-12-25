import { findAirportByIata } from "@/data/airports";
import { logExternalApiTestToSupabase } from "@/lib/db";
import { getSerpApiCredentials } from "@/lib/googleFlightsSerpService";

const SERPAPI_BASE_URL = "https://serpapi.com/search.json";
const GOOGLE_HOTELS_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 horas para proteger a franquia mensal SerpApi

export type GoogleHotelsSortBy =
  | "RELEVANCE"
  | "LOWEST_PRICE"
  | "HIGHEST_RATING"
  | "MOST_REVIEWED";

export interface GoogleHotelsSearchParams {
  /** Código IATA (ex.: MAD, LIS, MCO, GRU) ou nome da cidade/destino (ex.: "Madri, Espanha", "Barretos, SP") */
  destination: string;
  /** Filtro opcional de região, bairro, arena/estádio ou nome de hotel (ex.: "Perto do Allianz Parque", "Ibis") */
  locationHint?: string;
  /** Data de check-in YYYY-MM-DD */
  checkInDate: string;
  /** Data de check-out YYYY-MM-DD */
  checkOutDate: string;
  /** Total de adultos (padrão 2 ou conforme cotação) */
  adults: number;
  /** Idades das crianças (0-17) */
  childrenAges?: number[];
  /** Quantidade de quartos solicitados (padrão 1). O Google Hotels cota tarifa base por quarto para a ocupação informada; calculamos o total multi-quarto de forma transparente. */
  roomsCount?: number;
  /** Ordenação: RELEVANCE (padrão), LOWEST_PRICE (3), HIGHEST_RATING (8), MOST_REVIEWED (13) */
  sortBy?: GoogleHotelsSortBy;
  /** Estrelas mínimas opcionais (ex.: 3, 4, 5) */
  minStars?: number;
  /** Filtrar apenas cancelamento gratuito */
  onlyFreeCancellation?: boolean;
  /** Ignorar cache em memória */
  bypassCache?: boolean;
}

export interface LiveHotelOffer {
  id: string;
  propertyToken: string;
  name: string;
  propertyType: string;
  stars: number;
  overallRating: number;
  reviewsCount: number;
  locationRating: number;
  description: string;
  neighborhood: string;
  checkInTime: string;
  checkOutTime: string;
  gpsCoordinates: {
    latitude: number;
    longitude: number;
  } | null;
  thumbnailUrl: string;
  images: string[];
  /** Menor diária encontrada por quarto (R$, já com impostos quando disponível) */
  nightlyRatePerRoomBrl: number;
  /** Menor diária antes de taxas/impostos por quarto (R$) */
  nightlyBeforeTaxesPerRoomBrl: number;
  /** Total da estadia para 1 quarto (R$) */
  totalStaySingleRoomBrl: number;
  /** Total estimado para todos os quartos solicitados (`roomsCount * totalStaySingleRoomBrl`) */
  totalStayAllRoomsBrl: number;
  /** Impostos e taxas estimados no período para todos os quartos */
  estimatedTaxesAllRoomsBrl: number;
  nightsCount: number;
  roomsCount: number;
  breakfastIncluded: boolean;
  freeCancellation: boolean;
  amenities: string[];
  dealLabel: string;
  sourceProvider: string;
  externalLink: string;
}

export interface GoogleHotelsSearchResult {
  ok: boolean;
  isConfigured: boolean;
  cacheHit: boolean;
  queryUsed: string;
  resolvedCityLabel: string;
  checkInDate: string;
  checkOutDate: string;
  nightsCount: number;
  roomsCount: number;
  adultsPerRoom: number;
  totalGuests: number;
  hotels: LiveHotelOffer[];
  errorMessage?: string;
}

interface GoogleHotelsCacheEntry {
  result: Omit<GoogleHotelsSearchResult, "cacheHit">;
  createdAtMs: number;
  expiresAtMs: number;
}

const globalForHotelsCache = globalThis as unknown as {
  __singGoogleHotelsSerpCache?: Map<string, GoogleHotelsCacheEntry>;
};

const hotelsCache =
  globalForHotelsCache.__singGoogleHotelsSerpCache ||
  (globalForHotelsCache.__singGoogleHotelsSerpCache = new Map());

function round2(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function computeHotelNightsCount(
  checkInDate: string,
  checkOutDate: string
): number {
  const inMs = new Date(`${checkInDate}T12:00:00Z`).getTime();
  const outMs = new Date(`${checkOutDate}T12:00:00Z`).getTime();
  if (Number.isNaN(inMs) || Number.isNaN(outMs) || outMs <= inMs) {
    return 1;
  }
  return Math.max(1, Math.round((outMs - inMs) / 86400000));
}

export function computeDefaultCheckOutDate(
  checkInDate: string,
  fallbackNights = 3
): string {
  const inMs = new Date(`${checkInDate}T12:00:00Z`).getTime();
  if (Number.isNaN(inMs)) {
    return new Date(Date.now() + 33 * 86400000).toISOString().slice(0, 10);
  }
  return new Date(inMs + Math.max(1, fallbackNights) * 86400000)
    .toISOString()
    .slice(0, 10);
}

/**
 * Converte código IATA (ex.: MAD, LIS, GRU, MCO) ou texto de cidade/evento
 * em uma consulta precisa para o Google Hotels em português.
 */
export function buildHotelSearchQueryForDestination(
  destinationIataOrCity: string,
  locationHint?: string
): { queryUsed: string; resolvedCityLabel: string } {
  const rawDest = String(destinationIataOrCity || "").trim();
  const rawHint = String(locationHint || "").trim();

  let cityLabel = rawDest;
  if (/^[A-Za-z]{3}$/.test(rawDest)) {
    const ap = findAirportByIata(rawDest.toUpperCase());
    if (ap) {
      const cleanCity = ap.city.split("/")[0].trim();
      const countryOrState = ap.stateOrCountry || ap.country || "";
      cityLabel = countryOrState ? `${cleanCity}, ${countryOrState}` : cleanCity;
    } else {
      cityLabel = rawDest.toUpperCase();
    }
  }

  if (rawHint) {
    const hintHasHotelWord = /\b(hotel|hotéis|hoteis|resort|pousada|hostel)\b/i.test(
      rawHint
    );
    const queryUsed = cityLabel
      ? hintHasHotelWord
        ? `${rawHint} em ${cityLabel}`
        : `Hotéis ${rawHint}, ${cityLabel}`
      : hintHasHotelWord
      ? rawHint
      : `Hotéis ${rawHint}`;
    return {
      queryUsed,
      resolvedCityLabel: cityLabel || rawHint,
    };
  }

  const alreadyHasHotelWord = /\b(hotel|hotéis|hoteis|resort|pousada)\b/i.test(
    cityLabel
  );
  return {
    queryUsed: alreadyHasHotelWord ? cityLabel : `Hotéis em ${cityLabel}`,
    resolvedCityLabel: cityLabel,
  };
}

function parseNumericMoney(val: unknown): number {
  if (typeof val === "number" && Number.isFinite(val)) {
    return Math.max(0, val);
  }
  if (typeof val === "string" && val.trim()) {
    // Ex.: "R$ 1.245" ou "$187" ou "1.245,50"
    const cleaned = val.replace(/[^\d.,]/g, "").trim();
    if (!cleaned) return 0;
    if (cleaned.includes(",") && cleaned.includes(".")) {
      // Formato pt-BR 1.234,56 vs en-US 1,234.56
      const lastComma = cleaned.lastIndexOf(",");
      const lastDot = cleaned.lastIndexOf(".");
      const normalized =
        lastComma > lastDot
          ? cleaned.replace(/\./g, "").replace(",", ".")
          : cleaned.replace(/,/g, "");
      const num = Number(normalized);
      return Number.isFinite(num) ? Math.max(0, num) : 0;
    }
    if (cleaned.includes(",")) {
      // Se terminar com ,XX é centavo; se terminar com ,XXX pode ser milhar
      const parts = cleaned.split(",");
      const normalized =
        parts[parts.length - 1].length === 3
          ? cleaned.replace(/,/g, "")
          : cleaned.replace(",", ".");
      const num = Number(normalized);
      return Number.isFinite(num) ? Math.max(0, num) : 0;
    }
    // Se tiver ponto com 3 casas no final em pt-BR (ex. "R$ 1.450")
    if (val.includes("R$") && /^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      const num = Number(cleaned.replace(/\./g, ""));
      return Number.isFinite(num) ? Math.max(0, num) : 0;
    }
    const num = Number(cleaned);
    return Number.isFinite(num) ? Math.max(0, num) : 0;
  }
  return 0;
}

function parseStarsCount(prop: any): number {
  if (
    typeof prop?.extracted_hotel_class === "number" &&
    Number.isFinite(prop.extracted_hotel_class)
  ) {
    return Math.min(5, Math.max(0, Math.round(prop.extracted_hotel_class)));
  }
  const rawClass = String(prop?.hotel_class || "");
  const m = rawClass.match(/([1-5])/);
  return m ? Number(m[1]) : 0;
}

function detectBreakfastIncluded(prop: any, amenities: string[]): boolean {
  const joined = [
    ...amenities,
    ...(Array.isArray(prop?.extensions) ? prop.extensions : []),
    String(prop?.deal || ""),
    String(prop?.deal_description || ""),
  ]
    .join(" | ")
    .toLowerCase();

  if (
    joined.includes("sem café") ||
    joined.includes("no breakfast") ||
    joined.includes("café da manhã pago") ||
    joined.includes("paid breakfast")
  ) {
    return false;
  }

  return (
    joined.includes("café da manhã") ||
    joined.includes("cafe da manha") ||
    joined.includes("free breakfast") ||
    joined.includes("breakfast included") ||
    joined.includes("all-inclusive") ||
    joined.includes("all inclusive")
  );
}

function detectFreeCancellation(prop: any, amenities: string[]): boolean {
  if (prop?.free_cancellation === true) return true;
  if (
    Array.isArray(prop?.prices) &&
    prop.prices.some((p: any) => p?.free_cancellation === true)
  ) {
    return true;
  }
  const joined = [
    ...amenities,
    ...(Array.isArray(prop?.extensions) ? prop.extensions : []),
    String(prop?.deal_description || ""),
  ]
    .join(" | ")
    .toLowerCase();

  return (
    joined.includes("cancelamento gratuito") ||
    joined.includes("cancelamento grátis") ||
    joined.includes("free cancellation")
  );
}

export function normalizeSerpGoogleHotelsPayload(
  payload: any,
  context: {
    nightsCount: number;
    roomsCount: number;
  }
): LiveHotelOffer[] {
  const rawProperties: any[] = Array.isArray(payload?.properties)
    ? payload.properties
    : [];
  const nightsCount = Math.max(1, context.nightsCount);
  const roomsCount = Math.max(1, context.roomsCount);

  const offers: LiveHotelOffer[] = [];

  for (let idx = 0; idx < rawProperties.length; idx++) {
    const prop = rawProperties[idx];
    if (!prop || typeof prop !== "object") continue;

    const name = String(prop.name || "").trim();
    if (!name) continue;

    const nightlyLowest =
      parseNumericMoney(prop.rate_per_night?.extracted_lowest) ||
      parseNumericMoney(prop.rate_per_night?.lowest) ||
      parseNumericMoney(prop.prices?.[0]?.rate_per_night?.extracted_lowest) ||
      parseNumericMoney(prop.prices?.[0]?.rate_per_night?.lowest);

    const nightlyBeforeTaxes =
      parseNumericMoney(prop.rate_per_night?.extracted_before_taxes_fees) ||
      parseNumericMoney(prop.rate_per_night?.before_taxes_fees) ||
      nightlyLowest;

    const totalSingleRoomRaw =
      parseNumericMoney(prop.total_rate?.extracted_lowest) ||
      parseNumericMoney(prop.total_rate?.lowest);

    // Nunca inventa tarifa: descarta propriedades sem preço retornado pelo Google Hotels
    if (nightlyLowest <= 0 && totalSingleRoomRaw <= 0) {
      continue;
    }

    const nightlyRatePerRoomBrl =
      nightlyLowest > 0
        ? round2(nightlyLowest)
        : round2(totalSingleRoomRaw / nightsCount);

    const totalStaySingleRoomBrl =
      totalSingleRoomRaw > 0
        ? round2(totalSingleRoomRaw)
        : round2(nightlyRatePerRoomBrl * nightsCount);

    const totalBeforeTaxesSingleRoom =
      parseNumericMoney(prop.total_rate?.extracted_before_taxes_fees) ||
      round2(
        (nightlyBeforeTaxes > 0 ? nightlyBeforeTaxes : nightlyRatePerRoomBrl) *
          nightsCount
      );

    const taxesSingleRoom = Math.max(
      0,
      round2(totalStaySingleRoomBrl - totalBeforeTaxesSingleRoom)
    );

    const amenities: string[] = Array.isArray(prop.amenities)
      ? prop.amenities
          .map((a: unknown) => String(a || "").trim())
          .filter(Boolean)
      : [];

    const images: string[] = Array.isArray(prop.images)
      ? prop.images
          .map((im: any) =>
            String(im?.original_image || im?.thumbnail || "").trim()
          )
          .filter(Boolean)
          .slice(0, 6)
      : [];

    const thumbnailUrl =
      String(prop.images?.[0]?.thumbnail || images[0] || "").trim();

    const firstSource =
      String(
        prop.prices?.[0]?.source ||
          prop.featured_prices?.[0]?.source ||
          "Google Hotels"
      ).trim() || "Google Hotels";

    const dealParts = [
      String(prop.deal || "").trim(),
      String(prop.deal_description || "").trim(),
    ].filter(Boolean);

    const neighborhood =
      String(
        prop.neighborhood ||
          (Array.isArray(prop.nearby_places) && prop.nearby_places[0]?.name
            ? `Próximo a ${prop.nearby_places[0].name}`
            : "")
      ).trim();

    const gps =
      prop.gps_coordinates &&
      typeof prop.gps_coordinates.latitude === "number" &&
      typeof prop.gps_coordinates.longitude === "number"
        ? {
            latitude: prop.gps_coordinates.latitude,
            longitude: prop.gps_coordinates.longitude,
          }
        : null;

    const token = String(prop.property_token || `gh-${idx + 1}`);

    offers.push({
      id: `ghotel-${idx + 1}-${token.slice(0, 14)}`,
      propertyToken: token,
      name,
      propertyType: String(prop.type || "hotel"),
      stars: parseStarsCount(prop),
      overallRating: round2(Number(prop.overall_rating || 0)),
      reviewsCount: Math.max(0, Math.round(Number(prop.reviews || 0))),
      locationRating: round2(Number(prop.location_rating || 0)),
      description: String(prop.description || "").trim(),
      neighborhood,
      checkInTime: String(prop.check_in_time || "").trim(),
      checkOutTime: String(prop.check_out_time || "").trim(),
      gpsCoordinates: gps,
      thumbnailUrl,
      images,
      nightlyRatePerRoomBrl,
      nightlyBeforeTaxesPerRoomBrl: round2(
        nightlyBeforeTaxes > 0 ? nightlyBeforeTaxes : nightlyRatePerRoomBrl
      ),
      totalStaySingleRoomBrl,
      totalStayAllRoomsBrl: round2(totalStaySingleRoomBrl * roomsCount),
      estimatedTaxesAllRoomsBrl: round2(taxesSingleRoom * roomsCount),
      nightsCount,
      roomsCount,
      breakfastIncluded: detectBreakfastIncluded(prop, amenities),
      freeCancellation: detectFreeCancellation(prop, amenities),
      amenities: amenities.slice(0, 12),
      dealLabel: dealParts.join(" — "),
      sourceProvider: firstSource,
      externalLink: String(prop.link || "").trim(),
    });
  }

  return offers;
}

function resolveSerpSortParam(sortBy?: GoogleHotelsSortBy): string | null {
  if (sortBy === "LOWEST_PRICE") return "3";
  if (sortBy === "HIGHEST_RATING") return "8";
  if (sortBy === "MOST_REVIEWED") return "13";
  return null;
}

export async function searchHotelsOnGoogleHotelsSerp(
  params: GoogleHotelsSearchParams
): Promise<GoogleHotelsSearchResult> {
  const { apiKey, isConfigured } = getSerpApiCredentials();
  const roomsCount = Math.max(1, Math.min(20, Math.round(Number(params.roomsCount || 1))));
  const totalAdults = Math.max(1, Math.round(Number(params.adults || 1)));
  const rawChildren = Array.isArray(params.childrenAges)
    ? params.childrenAges
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 0 && n <= 17)
    : [];

  // Quando há múltiplos quartos (ex.: grupo/banda de 15 pessoas em 8 quartos),
  // calcula a ocupação média por quarto (1 a 4 adultos) para cotar a diária real de cada quarto no Google Hotels.
  const adultsPerRoom = Math.max(
    1,
    Math.min(4, Math.ceil(totalAdults / roomsCount))
  );
  const childrenForSingleRoomQuery =
    roomsCount === 1 ? rawChildren.slice(0, 4) : [];

  const checkInDate = String(params.checkInDate || "").trim();
  const rawCheckOut = String(params.checkOutDate || "").trim();
  const checkOutDate =
    rawCheckOut && rawCheckOut > checkInDate
      ? rawCheckOut
      : computeDefaultCheckOutDate(checkInDate, 3);
  const nightsCount = computeHotelNightsCount(checkInDate, checkOutDate);

  const { queryUsed, resolvedCityLabel } = buildHotelSearchQueryForDestination(
    params.destination,
    params.locationHint
  );

  if (!isConfigured) {
    return {
      ok: false,
      isConfigured: false,
      cacheHit: false,
      queryUsed,
      resolvedCityLabel,
      checkInDate,
      checkOutDate,
      nightsCount,
      roomsCount,
      adultsPerRoom,
      totalGuests: totalAdults + rawChildren.length,
      hotels: [],
      errorMessage:
        "Chave SERPAPI_API_KEY não configurada neste ambiente. Configure a chave para consultar hotéis reais ao vivo ou preencha a tarifa B2B manualmente.",
    };
  }

  const cacheKey = JSON.stringify({
    q: queryUsed.toLowerCase(),
    in: checkInDate,
    out: checkOutDate,
    ad: adultsPerRoom,
    ch: childrenForSingleRoomQuery.join(","),
    rooms: roomsCount,
    sort: params.sortBy || "RELEVANCE",
    stars: params.minStars || 0,
    fc: Boolean(params.onlyFreeCancellation),
  });

  if (!params.bypassCache) {
    const hit = hotelsCache.get(cacheKey);
    if (hit && hit.expiresAtMs > Date.now()) {
      return {
        ...hit.result,
        cacheHit: true,
      };
    }
  }

  const qs = new URLSearchParams({
    engine: "google_hotels",
    q: queryUsed,
    check_in_date: checkInDate,
    check_out_date: checkOutDate,
    adults: String(adultsPerRoom),
    currency: "BRL",
    gl: "br",
    hl: "pt-br",
    api_key: apiKey,
  });

  if (childrenForSingleRoomQuery.length > 0) {
    qs.set("children", String(childrenForSingleRoomQuery.length));
    qs.set(
      "children_ages",
      childrenForSingleRoomQuery.map((age) => Math.max(1, age)).join(",")
    );
  }

  const sortCode = resolveSerpSortParam(params.sortBy);
  if (sortCode) {
    qs.set("sort_by", sortCode);
  }

  if (params.minStars && params.minStars >= 2 && params.minStars <= 5) {
    const classes: number[] = [];
    for (let s = Math.round(params.minStars); s <= 5; s++) {
      classes.push(s);
    }
    qs.set("hotel_class", classes.join(","));
  }

  if (params.onlyFreeCancellation) {
    qs.set("free_cancellation", "true");
  }

  const startedAt = Date.now();
  try {
    const response = await fetch(`${SERPAPI_BASE_URL}?${qs.toString()}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    const elapsedMs = Date.now() - startedAt;
    const payload = await response.json().catch(() => ({}));

    if (!response.ok || payload?.error) {
      const errMsg =
        String(payload?.error || `HTTP ${response.status} na consulta Google Hotels`);
      logExternalApiTestToSupabase({
        providerName: "SERPAPI_GOOGLE_HOTELS_LIVE",
        endpoint: `${SERPAPI_BASE_URL}?engine=google_hotels`,
        requestPayload: {
          queryUsed,
          checkInDate,
          checkOutDate,
          adultsPerRoom,
          roomsCount,
        },
        responsePayload: {
          error: errMsg,
        },
        httpStatus: response.status || 500,
        latencyMs: elapsedMs,
        notes: `Falha Google Hotels: ${errMsg}`,
      }).catch(() => {});

      return {
        ok: false,
        isConfigured: true,
        cacheHit: false,
        queryUsed,
        resolvedCityLabel,
        checkInDate,
        checkOutDate,
        nightsCount,
        roomsCount,
        adultsPerRoom,
        totalGuests: totalAdults + rawChildren.length,
        hotels: [],
        errorMessage: `Google Hotels retornou erro: ${errMsg}`,
      };
    }

    const normalized = normalizeSerpGoogleHotelsPayload(payload, {
      nightsCount,
      roomsCount,
    });

    logExternalApiTestToSupabase({
      providerName: "SERPAPI_GOOGLE_HOTELS_LIVE",
      endpoint: `${SERPAPI_BASE_URL}?engine=google_hotels`,
      requestPayload: {
        queryUsed,
        checkInDate,
        checkOutDate,
        adultsPerRoom,
        roomsCount,
      },
      responsePayload: {
        nightsCount,
        roomsCount,
        hotelsReturned: normalized.length,
        lowestTotalAllRoomsBrl:
          normalized.length > 0
            ? Math.min(...normalized.map((h) => h.totalStayAllRoomsBrl))
            : null,
      },
      httpStatus: response.status,
      latencyMs: elapsedMs,
      notes: `Google Hotels OK (${normalized.length} hotéis)`,
    }).catch(() => {});

    const baseResult: Omit<GoogleHotelsSearchResult, "cacheHit"> = {
      ok: true,
      isConfigured: true,
      queryUsed,
      resolvedCityLabel,
      checkInDate,
      checkOutDate,
      nightsCount,
      roomsCount,
      adultsPerRoom,
      totalGuests: totalAdults + rawChildren.length,
      hotels: normalized,
    };

    if (normalized.length > 0) {
      hotelsCache.set(cacheKey, {
        result: baseResult,
        createdAtMs: Date.now(),
        expiresAtMs: Date.now() + GOOGLE_HOTELS_CACHE_TTL_MS,
      });
    }

    return {
      ...baseResult,
      cacheHit: false,
    };
  } catch (err: any) {
    return {
      ok: false,
      isConfigured: true,
      cacheHit: false,
      queryUsed,
      resolvedCityLabel,
      checkInDate,
      checkOutDate,
      nightsCount,
      roomsCount,
      adultsPerRoom,
      totalGuests: totalAdults + rawChildren.length,
      hotels: [],
      errorMessage:
        err?.message ||
        "Falha de conexão ao consultar o motor Google Hotels ao vivo.",
    };
  }
}
