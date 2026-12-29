import { findGlobalAirportByIata } from "@/lib/worldAirportsSearch";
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
 * Cidades-base reais de hospedagem quando o rótulo do aeroporto contém parênteses
 * turísticos/regionais ou quando o aeroporto fica em cidade vizinha ao polo hoteleiro.
 * Ex.: quem voa para CUZ (Cusco / Machu Picchu) hospeda-se na cidade de Cusco (e não
 * 7 noites dentro do santuário de Machu Picchu); quem voa para CJC (Calama) hospeda-se
 * em San Pedro de Atacama; quem voa para EWR/LGA hospeda-se em Nova York.
 */
const IATA_HOTEL_DESTINATION_OVERRIDES: Record<string, string> = {
  CUZ: "Cusco, Peru",
  EWR: "Nova York, Estados Unidos",
  LGA: "Nova York, Estados Unidos",
  JFK: "Nova York, Estados Unidos",
  NYC: "Nova York, Estados Unidos",
  CJC: "San Pedro de Atacama, Chile",
  FAO: "Algarve, Portugal",
  FNC: "Funchal, Ilha da Madeira, Portugal",
  PDL: "Ponta Delgada, Açores, Portugal",
  HNL: "Honolulu, Havaí, Estados Unidos",
  DPS: "Bali, Indonésia",
  MLE: "Maldivas",
};

/**
 * Cidades/vilas turísticas independentes (distantes da capital do aeroporto) que, quando
 * informadas como locationHint (ex.: cliente buscou "Gramado" -> aeroporto POA), devem
 * substituir o nome da capital na busca do Google Hotels ("Hotéis em Gramado, RS" em vez
 * de "Hotéis Gramado, Porto Alegre, RS").
 */
const STANDALONE_TOURIST_TOWN_SET = new Set([
  "gramado",
  "canela",
  "serra gaucha",
  "bento goncalves",
  "vale dos vinhedos",
  "buzios",
  "armacao dos buzios",
  "arraial do cabo",
  "cabo frio",
  "regiao dos lagos",
  "paraty",
  "angra dos reis",
  "campos do jordao",
  "aparecida",
  "barretos",
  "festa do peao de barretos",
  "franca",
  "olimpia",
  "thermas dos laranjais",
  "ubatuba",
  "ilhabela",
  "sao sebastiao",
  "maresias",
  "guaruja",
  "santos",
  "monte verde",
  "capitolio",
  "brotas",
  "holambra",
  "aguas de lindoia",
  "serra negra",
  "porto de galinhas",
  "maragogi",
  "sao miguel dos milagres",
  "japaratinga",
  "praia do frances",
  "praia dos carneiros",
  "olinda",
  "trancoso",
  "arraial d'ajuda",
  "arraial dajuda",
  "caraiva",
  "morro de sao paulo",
  "costa do sauipe",
  "imbassai",
  "praia do forte",
  "itacare",
  "peninsula de marau",
  "barra grande",
  "comandatuba",
  "chapada diamantina",
  "lencois",
  "vale do capao",
  "cumbuco",
  "aquiraz",
  "canoa quebrada",
  "jericoacoara",
  "jeri",
  "prea",
  "pipa",
  "praia da pipa",
  "sao miguel do gostoso",
  "genipabu",
  "tambaba",
  "conde",
  "barreirinhas",
  "atins",
  "lencois maranhenses",
  "delta do parnaiba",
  "barra grande pi",
  "jalapao",
  "chapada dos veadeiros",
  "alto paraiso",
  "pirenopolis",
  "caldas novas",
  "rio quente",
  "hot park",
  "bonito",
  "pantanal",
  "chapada dos guimaraes",
  "nobres",
  "alter do chao",
  "balneario camboriu",
  "beto carrero",
  "bombinhas",
  "itapema",
  "itajai",
  "penha",
  "blumenau",
  "oktoberfest",
  "pomerode",
  "praia do rosa",
  "guarda do embau",
  "ouro preto",
  "tiradentes",
  "inhotim",
  "kissimmee",
  "fort lauderdale",
  "key west",
  "sintra",
  "cascais",
  "fatima",
  "obidos",
  "nazare",
  "douro",
  "algarve",
  "toscana",
  "pisa",
  "siena",
  "costa amalfitana",
  "positano",
  "sorrento",
  "capri",
  "pompeia",
  "santorini",
  "mykonos",
  "riviera maya",
  "playa del carmen",
  "tulum",
  "valle nevado",
  "punta del este",
  "colonia del sacramento",
  "san pedro de atacama",
  "deserto do atacama",
  "machu picchu",
  "aguas calientes",
  "vale sagrado",
]);

function normalizeTownKey(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Converte código IATA (ex.: MAD, LIS, GRU, MCO, CUZ) ou texto de cidade/evento
 * em uma consulta precisa para o Google Hotels em português, sem poluir a busca
 * com apelidos entre parênteses como "(Machu Picchu)" ou "(Newark)".
 */
export function buildHotelSearchQueryForDestination(
  destinationIataOrCity: string,
  locationHint?: string
): { queryUsed: string; resolvedCityLabel: string } {
  const rawDest = String(destinationIataOrCity || "").trim();
  const rawHint = String(locationHint || "").trim();

  let cityLabel = rawDest;
  let countryOrStateSuffix = "";
  if (/^[A-Za-z]{3}$/.test(rawDest)) {
    const upperIata = rawDest.toUpperCase();
    // Consulta na base mundial completa (5.500+ aeroportos IATA comerciais do mundo)
    const ap = findGlobalAirportByIata(upperIata);
    countryOrStateSuffix = ap?.stateOrCountry || ap?.country || "";

    if (IATA_HOTEL_DESTINATION_OVERRIDES[upperIata]) {
      cityLabel = IATA_HOTEL_DESTINATION_OVERRIDES[upperIata];
    } else if (ap) {
      const cleanCity = ap.city
        .replace(/\s*\([^)]*\)/g, "")
        .split("/")[0]
        .trim();
      cityLabel = countryOrStateSuffix
        ? `${cleanCity}, ${countryOrStateSuffix}`
        : cleanCity;
    } else {
      cityLabel = upperIata;
    }
  } else if (cityLabel) {
    cityLabel = cityLabel.replace(/\s*\([^)]*\)/g, "").trim();
  }

  if (rawHint) {
    const normHint = normalizeTownKey(rawHint);
    if (STANDALONE_TOURIST_TOWN_SET.has(normHint)) {
      const standaloneLabel = countryOrStateSuffix
        ? `${rawHint}, ${countryOrStateSuffix}`
        : rawHint;
      return {
        queryUsed: `Hotéis em ${standaloneLabel}`,
        resolvedCityLabel: standaloneLabel,
      };
    }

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

/**
 * Ordenação inteligente "Custo-Benefício Sing" para o modo padrão (RELEVANCE):
 * Evita que resorts/palácios de ultra-luxo (ex.: R$ 7.000 a R$ 14.000/diária, R$ 50k-100k na semana)
 * apareçam logo nos primeiros cards ao lado de hotéis normais, rebaixando outliers extremos para o fim
 * da lista e priorizando hotéis bem avaliados com diárias realistas.
 */
export function rankHotelsBySmartValue(
  offers: LiveHotelOffer[]
): LiveHotelOffer[] {
  if (offers.length <= 2) return offers;

  const sortedNightly = offers
    .map((o) => o.nightlyRatePerRoomBrl)
    .filter((v) => v > 0)
    .sort((a, b) => a - b);

  if (sortedNightly.length === 0) return offers;

  // Referência robusta (percentil 40 das diárias retornadas)
  const p40Idx = Math.min(
    sortedNightly.length - 1,
    Math.floor(sortedNightly.length * 0.4)
  );
  const referenceNightly = Math.max(180, sortedNightly[p40Idx]);
  const outlierNightlyThreshold = Math.max(2200, referenceNightly * 3.2);

  const regularTier: Array<{ offer: LiveHotelOffer; score: number }> = [];
  const luxuryOutliers: LiveHotelOffer[] = [];

  offers.forEach((offer, originalIdx) => {
    const isVacationRental = /vacation|rental|aluguel|temporada|villa/i.test(
      offer.propertyType
    );
    if (
      offer.nightlyRatePerRoomBrl > outlierNightlyThreshold ||
      (isVacationRental && offer.nightlyRatePerRoomBrl > referenceNightly * 2.2)
    ) {
      luxuryOutliers.push(offer);
      return;
    }

    // Score equilibrado: nota alta + proximidade da diária realista + bônus café/cancelamento
    const ratingVal = offer.overallRating > 0 ? offer.overallRating : 3.9;
    const priceRatio = offer.nightlyRatePerRoomBrl / referenceNightly;
    const ratingBonus = ratingVal * 22; // até 110 pts
    const reviewsConfidence =
      offer.reviewsCount >= 200 ? 8 : offer.reviewsCount >= 40 ? 4 : 0;
    const perksBonus =
      (offer.breakfastIncluded ? 5 : 0) + (offer.freeCancellation ? 4 : 0);
    const pricePenalty = priceRatio * 26;
    const googleRelevanceBonus = Math.max(0, 12 - originalIdx * 0.6);

    regularTier.push({
      offer,
      score:
        ratingBonus +
        reviewsConfidence +
        perksBonus +
        googleRelevanceBonus -
        pricePenalty,
    });
  });

  // Caso todos os hotéis do destino sejam acima do corte (ex.: filtro exclusivo Maldivas 5★), mantém todos
  if (regularTier.length === 0) {
    return [...offers].sort(
      (a, b) => a.totalStayAllRoomsBrl - b.totalStayAllRoomsBrl
    );
  }

  regularTier.sort((a, b) => b.score - a.score);
  luxuryOutliers.sort(
    (a, b) => a.totalStayAllRoomsBrl - b.totalStayAllRoomsBrl
  );

  return [
    ...regularTier.map((entry) => entry.offer),
    ...luxuryOutliers,
  ];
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
    v: 2,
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

    const rawNormalized = normalizeSerpGoogleHotelsPayload(payload, {
      nightsCount,
      roomsCount,
    });
    const effectiveSort = params.sortBy || "RELEVANCE";
    const normalized =
      effectiveSort === "RELEVANCE" && (params.minStars || 0) < 5
        ? rankHotelsBySmartValue(rawNormalized)
        : rawNormalized;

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
