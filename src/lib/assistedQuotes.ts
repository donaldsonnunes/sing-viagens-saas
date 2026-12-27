export type AssistedQuoteStatus =
  | "RASCUNHO"
  | "COTADA"
  | "ENVIADA_CLIENTE"
  | "APROVADA"
  | "CONVERTIDA_DEMANDA"
  | "RECUSADA"
  | "EXPIRADA";

export const ALL_ASSISTED_QUOTE_STATUSES: AssistedQuoteStatus[] = [
  "RASCUNHO",
  "COTADA",
  "ENVIADA_CLIENTE",
  "APROVADA",
  "CONVERTIDA_DEMANDA",
  "RECUSADA",
  "EXPIRADA",
];

export const ASSISTED_QUOTE_STATUS_META: Record<
  AssistedQuoteStatus,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
  }
> = {
  RASCUNHO: {
    label: "Rascunho",
    shortLabel: "Rascunho",
    badgeClass: "bg-gray-100 text-gray-700 border-gray-300",
  },
  COTADA: {
    label: "Cotada (Pronta p/ Envio)",
    shortLabel: "Cotada",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
  },
  ENVIADA_CLIENTE: {
    label: "Enviada ao Cliente",
    shortLabel: "Enviada",
    badgeClass: "bg-amber-50 text-amber-900 border-amber-200",
  },
  APROVADA: {
    label: "Aprovada pelo Cliente",
    shortLabel: "Aprovada",
    badgeClass: "bg-purple-50 text-purple-800 border-purple-200",
  },
  CONVERTIDA_DEMANDA: {
    label: "Convertida em Demanda (CRM)",
    shortLabel: "No CRM",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  RECUSADA: {
    label: "Recusada / Não fechou",
    shortLabel: "Recusada",
    badgeClass: "bg-red-50 text-red-700 border-red-200",
  },
  EXPIRADA: {
    label: "Expirada",
    shortLabel: "Expirada",
    badgeClass: "bg-zinc-100 text-zinc-600 border-zinc-300",
  },
};

export const CONTACT_CHANNEL_OPTIONS = [
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "INSTAGRAM", label: "Instagram / Direct" },
  { value: "TELEFONE", label: "Telefone / Ligação" },
  { value: "PRESENCIAL", label: "Atendimento Presencial" },
  { value: "EMAIL", label: "E-mail" },
  { value: "INDICACAO", label: "Indicação / Parceiro" },
] as const;

export interface AssistedQuotePassenger {
  typeLabel?: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  cpf?: string;
  birthDate?: string;
  email?: string;
  phone?: string;
  passport?: string;
  passportExpiry?: string;
}

export interface AssistedQuoteHotelInclusion {
  included: boolean;
  /** Quando true, trata-se de cotação exclusiva de hospedagem (sem voo) */
  onlyHotel?: boolean;
  hotelName: string;
  stars?: number;
  rating?: number;
  locationLabel?: string;
  checkInDate: string;
  checkOutDate: string;
  nightsCount: number;
  roomsCount: number;
  roomType: string;
  breakfastIncluded: boolean;
  freeCancellation: boolean;
  /** Valor público de referência da hospedagem (Google Hotels / OTA) */
  marketReferenceTotalBrl: number;
  /** Custo Net B2B / Consolidadora / PassHub */
  netCostBrl: number;
  /** Valor proposto Sing para a hospedagem */
  singHotelSaleBrl: number;
  /** Parcela proposta Sing apenas do aéreo (evita dupla soma ao reeditar pacote Voo + Hotel) */
  flightSingPriceBrl?: number;
  /** Parcela referência Cia apenas do aéreo */
  flightReferencePriceBrl?: number;
  sourceProvider?: string;
  thumbnailUrl?: string;
  notes?: string;
}

export function normalizeAssistedQuoteHotelInclusion(
  raw: unknown
): AssistedQuoteHotelInclusion | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, any>;
  if (!obj.included) return null;
  const hotelName = String(obj.hotelName || "").trim();
  if (!hotelName) return null;
  const roundMoney = (v: unknown) =>
    Math.max(0, Math.round((Number(v) || 0) * 100) / 100);

  return {
    included: true,
    onlyHotel: Boolean(obj.onlyHotel),
    hotelName,
    stars: Math.min(5, Math.max(0, Math.round(Number(obj.stars || 0)))),
    rating: roundMoney(obj.rating),
    locationLabel: String(obj.locationLabel || "").trim(),
    checkInDate: String(obj.checkInDate || "").trim(),
    checkOutDate: String(obj.checkOutDate || "").trim(),
    nightsCount: Math.max(1, Math.round(Number(obj.nightsCount || 1))),
    roomsCount: Math.max(1, Math.round(Number(obj.roomsCount || 1))),
    roomType: String(obj.roomType || "Standard").trim() || "Standard",
    breakfastIncluded: Boolean(obj.breakfastIncluded),
    freeCancellation: Boolean(obj.freeCancellation),
    marketReferenceTotalBrl: roundMoney(obj.marketReferenceTotalBrl),
    netCostBrl: roundMoney(obj.netCostBrl),
    singHotelSaleBrl: roundMoney(obj.singHotelSaleBrl),
    flightSingPriceBrl:
      obj.flightSingPriceBrl !== undefined
        ? roundMoney(obj.flightSingPriceBrl)
        : undefined,
    flightReferencePriceBrl:
      obj.flightReferencePriceBrl !== undefined
        ? roundMoney(obj.flightReferencePriceBrl)
        : undefined,
    sourceProvider: String(obj.sourceProvider || "").trim(),
    thumbnailUrl: String(obj.thumbnailUrl || "").trim(),
    notes: String(obj.notes || "").trim(),
  };
}

export interface AssistedQuoteItem {
  id: string;
  originatedByAdminEmail: string;
  originatedByAdminName: string;
  createdByAdminEmail: string;
  status: AssistedQuoteStatus;
  customerUserId?: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerCpf: string;
  contactChannel: string;
  clientRequestNotes: string;
  origin: string;
  destination: string;
  originCity: string;
  destinationCity: string;
  tripType: "ROUND_TRIP" | "ONE_WAY";
  departureDate: string;
  returnDate?: string | null;
  cabinClass: "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS";
  baggageSummary?: string;
  adults: number;
  childrenAges: number[];
  passengersSummary: string;
  passengersDetails: AssistedQuotePassenger[];
  airline: string;
  flightCode: string;
  outboundDepartureTime: string;
  outboundArrivalTime: string;
  returnAirline: string;
  returnFlightCode: string;
  returnDepartureTime: string;
  returnArrivalTime: string;
  totalMilesRequired: number;
  milesCostTotal: number;
  singTotalPrice: number;
  creditDeductionBrl?: number;
  creditDeductionReason?: string;
  airlineDirectReferencePrice: number;
  savingsAmount: number;
  hotelInclusion?: AssistedQuoteHotelInclusion | null;
  selectedOptionsSnapshot?: Record<string, any>;
  convertedOrderId?: string | null;
  convertedAt?: string | null;
  sentToClientAt?: string | null;
  internalNotes: string;
  createdAt: string;
  updatedAt: string;
}

export function resolveDefaultBaggageSummaryForCabin(
  cabinClass?: string | null
): string {
  if (cabinClass === "BUSINESS") {
    return "1 item pessoal + 1 mala de mão (10kg) + 2 malas despachadas (23kg) por passageiro";
  }
  if (cabinClass === "PREMIUM_ECONOMY") {
    return "1 item pessoal + 1 mala de mão (10kg) + 1 mala despachada (23kg) por passageiro";
  }
  return "1 item pessoal + 1 mala de mão (até 10kg) — sem mala despachada inclusa";
}

export function normalizeBaggageDisclosureText(
  rawSummary?: string | null,
  cabinClass?: string | null
): string {
  const clean = String(rawSummary || "").trim();
  if (!clean) return resolveDefaultBaggageSummaryForCabin(cabinClass);
  const lower = clean.toLowerCase();
  if (
    !lower.includes("despachad") &&
    (lower === "mala de mão 10kg + item pessoal" ||
      lower === "1 bagagem de mão 10kg + item pessoal")
  ) {
    return resolveDefaultBaggageSummaryForCabin(cabinClass);
  }
  return clean;
}

export function computeAssistedQuotePayableAmount(
  singTotalPrice: number,
  creditDeductionBrl?: number | null
): number {
  const base = Math.max(0, Number(singTotalPrice || 0));
  const deduction = Math.max(0, Number(creditDeductionBrl || 0));
  return Math.max(0, Math.round((base - deduction) * 100) / 100);
}

export function normalizeAssistedQuoteStatus(
  raw?: string | null
): AssistedQuoteStatus {
  const upper = String(raw || "").trim().toUpperCase();
  if (
    upper === "RASCUNHO" ||
    upper === "COTADA" ||
    upper === "ENVIADA_CLIENTE" ||
    upper === "APROVADA" ||
    upper === "CONVERTIDA_DEMANDA" ||
    upper === "RECUSADA" ||
    upper === "EXPIRADA"
  ) {
    return upper;
  }
  return "COTADA";
}

export function buildPassengersSummaryFromCounts(
  adults: number,
  childrenAges: number[] = []
): string {
  const safeAdults = Math.max(1, Number(adults) || 1);
  const children = (childrenAges || []).filter(
    (a) => Number(a) >= 2 && Number(a) <= 11
  ).length;
  const infants = (childrenAges || []).filter((a) => Number(a) < 2).length;
  const teens = (childrenAges || []).filter((a) => Number(a) >= 12).length;
  const totalAdults = safeAdults + teens;
  const parts = [`${totalAdults} Adulto${totalAdults > 1 ? "s" : ""}`];
  if (children > 0) {
    parts.push(`${children} Criança${children > 1 ? "s" : ""}`);
  }
  if (infants > 0) {
    parts.push(`${infants} Bebê${infants > 1 ? "s" : ""}`);
  }
  return parts.join(", ");
}

function formatDateBr(isoDate?: string | null): string {
  if (!isoDate) return "—";
  const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(isoDate);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatBrl(val: number): string {
  return Number(val || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function normalizePhoneBr(raw?: string | null): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("55") && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

/**
 * Monta mensagem profissional de proposta de cotação para enviar ao cliente no WhatsApp.
 * Nunca expõe milheiro, custo interno de milhas ou margem da Sing Viagens.
 */
export function buildAssistedQuoteClientWhatsApp(quote: {
  id: string;
  customerName: string;
  customerPhone?: string;
  originatedByAdminName?: string;
  originatedByAdminEmail?: string;
  origin: string;
  destination: string;
  originCity?: string;
  destinationCity?: string;
  tripType: "ROUND_TRIP" | "ONE_WAY";
  departureDate: string;
  returnDate?: string | null;
  airline?: string;
  flightCode?: string;
  outboundDepartureTime?: string;
  outboundArrivalTime?: string;
  returnAirline?: string;
  returnFlightCode?: string;
  returnDepartureTime?: string;
  returnArrivalTime?: string;
  passengersSummary: string;
  singTotalPrice: number;
  creditDeductionBrl?: number;
  creditDeductionReason?: string;
  airlineDirectReferencePrice?: number;
  savingsAmount?: number;
  cabinClass?: string;
  baggageSummary?: string;
  hotelInclusion?: AssistedQuoteHotelInclusion | null;
  checkoutDirectUrl?: string;
}): {
  targetPhone: string;
  formattedMessage: string;
  whatsappDeepLink: string;
} {
  const targetPhone = normalizePhoneBr(quote.customerPhone);
  const firstName =
    String(quote.customerName || "Cliente").trim().split(/\s+/)[0] || "Cliente";
  const routeFrom = quote.originCity || quote.origin;
  const routeTo = quote.destinationCity || quote.destination;
  const cabinLabel =
    quote.cabinClass === "BUSINESS"
      ? "Executiva (Business)"
      : quote.cabinClass === "PREMIUM_ECONOMY"
      ? "Premium Economy"
      : "Econômica";

  const hotel = normalizeAssistedQuoteHotelInclusion(quote.hotelInclusion);
  const hasHotel = Boolean(hotel && hotel.included && hotel.hotelName);
  const isOnlyHotel = Boolean(hasHotel && hotel?.onlyHotel);

  const outTime =
    quote.outboundDepartureTime && quote.outboundArrivalTime
      ? ` • ${quote.outboundDepartureTime} → ${quote.outboundArrivalTime}`
      : quote.outboundDepartureTime
      ? ` • Saída ${quote.outboundDepartureTime}`
      : "";
  const retTime =
    quote.returnDepartureTime && quote.returnArrivalTime
      ? ` • ${quote.returnDepartureTime} → ${quote.returnArrivalTime}`
      : quote.returnDepartureTime
      ? ` • Saída ${quote.returnDepartureTime}`
      : "";

  const directRef = Number(quote.airlineDirectReferencePrice || 0);
  const singPrice = Number(quote.singTotalPrice || 0);
  const creditDeduction = Math.max(0, Number(quote.creditDeductionBrl || 0));
  const netPayable = computeAssistedQuotePayableAmount(singPrice, creditDeduction);
  const creditReason = String(quote.creditDeductionReason || "").trim();
  const savings =
    quote.savingsAmount && quote.savingsAmount > 0
      ? Number(quote.savingsAmount)
      : directRef > singPrice
      ? Math.round((directRef - singPrice) * 100) / 100
      : 0;

  const isSelfTransferQuote = [
    quote.airline,
    quote.flightCode,
    quote.returnAirline,
    quote.returnFlightCode,
  ]
    .filter(Boolean)
    .some((txt) => String(txt).toLowerCase().includes("conexão por conta"));

  const hotelStarsText =
    hotel?.stars && hotel.stars > 0 ? ` (${"★".repeat(hotel.stars)})` : "";
  const hotelRatingText =
    hotel?.rating && hotel.rating > 0 ? ` • Nota ${hotel.rating.toFixed(1)}/5` : "";

  const hotelLines: string[] =
    hasHotel && hotel
      ? [
          ``,
          `🏨 *HOSPEDAGEM ${isOnlyHotel ? "SELECIONADA" : "INCLUSA NO PACOTE"}*`,
          `• *Hotel:* ${hotel.hotelName}${hotelStarsText}${hotelRatingText}`,
          ...(hotel.locationLabel ? [`• *Localização:* ${hotel.locationLabel}`] : []),
          `• *Check-in:* ${formatDateBr(hotel.checkInDate || quote.departureDate)} → *Check-out:* ${formatDateBr(
            hotel.checkOutDate || quote.returnDate
          )}`,
          `• *Acomodação:* ${hotel.roomsCount} quarto${
            hotel.roomsCount > 1 ? "s" : ""
          } (${hotel.roomType}) • ${hotel.nightsCount} diária${
            hotel.nightsCount > 1 ? "s" : ""
          }`,
          `• *Regime & Políticas:* ${
            hotel.breakfastIncluded
              ? "☕ Café da manhã incluso"
              : "Sem café da manhã incluso"
          }${hotel.freeCancellation ? " • ✓ Cancelamento grátis" : ""}`,
          ...(hotel.notes ? [`• *Detalhes:* ${hotel.notes}`] : []),
        ]
      : [];

  const headerTitle = isOnlyHotel
    ? `🏨 *COTAÇÃO DE HOSPEDAGEM — SING VIAGENS*`
    : hasHotel
    ? `✈️🏨 *COTAÇÃO PACOTE VOO + HOSPEDAGEM — SING VIAGENS*`
    : `✈️ *COTAÇÃO PERSONALIZADA — SING VIAGENS*`;

  const totalLabel = isOnlyHotel
    ? "Valor Total da Hospedagem (c/ taxas)"
    : hasHotel
    ? "Valor Total do Pacote Voo + Hotel (c/ taxas)"
    : "Valor Total (com taxas inclusas)";

  const refLabel = isOnlyHotel
    ? "Tarifa pública de referência no Hotel"
    : hasHotel
    ? "Valor médio nos canais diretos (Cia + Hotel)"
    : "Valor médio na Cia Aérea";

  const lines: string[] = [
    headerTitle,
    `Olá, ${firstName}! Segue a cotação preparada para sua viagem:`,
    ``,
    ...(isOnlyHotel
      ? [
          `📌 *DADOS DA ESTADIA*`,
          `• *Protocolo:* ${quote.id}`,
          `• *Destino:* ${routeTo}`,
          `• *Hóspedes:* ${quote.passengersSummary}`,
        ]
      : [
          `📌 *RESUMO DO ITINERÁRIO AÉREO*`,
          `• *Protocolo:* ${quote.id}`,
          `• *Trecho:* ${routeFrom} → ${routeTo}`,
          `• *Ida:* ${formatDateBr(quote.departureDate)}${outTime}`,
          ...(quote.airline || quote.flightCode
            ? [
                `  └ ${quote.airline || "Cia Aérea"}${
                  quote.flightCode ? ` • Voo ${quote.flightCode}` : ""
                }`,
              ]
            : []),
          ...(quote.tripType === "ROUND_TRIP" && quote.returnDate
            ? [
                `• *Volta:* ${formatDateBr(quote.returnDate)}${retTime}`,
                ...(quote.returnAirline || quote.returnFlightCode
                  ? [
                      `  └ ${quote.returnAirline || quote.airline || "Cia Aérea"}${
                        quote.returnFlightCode ? ` • Voo ${quote.returnFlightCode}` : ""
                      }`,
                    ]
                  : []),
              ]
            : [`• *Modalidade:* Somente Ida`]),
          `• *Passageiros:* ${quote.passengersSummary}`,
          `• *Classe:* ${cabinLabel}`,
          `• *Franquia de Bagagem:* ${normalizeBaggageDisclosureText(
            quote.baggageSummary,
            quote.cabinClass
          )}`,
          ...(isSelfTransferQuote
            ? [
                `• *Conexão Inteligente por Conta:* Bilhetes independentes planejados com margem segura (mín. 3h na conexão; necessário retirar e redespachar bagagem despachada, se houver).`,
              ]
            : []),
        ]),
    ...hotelLines,
    ``,
    `💰 *CONDIÇÃO EXCLUSIVA SING VIAGENS*`,
    ...(creditDeduction > 0
      ? [
          `• *${totalLabel}:* ${formatBrl(singPrice)}`,
          `• *Crédito / Reembolso abatido:* -${formatBrl(creditDeduction)}${
            creditReason ? ` (${creditReason})` : ""
          }`,
          `• *Diferença a Pagar:* *${formatBrl(netPayable)}*`,
        ]
      : [`• *${totalLabel}:* *${formatBrl(singPrice)}*`]),
    ...(directRef > singPrice
      ? [
          `• *${refLabel}:* ~${formatBrl(directRef)}`,
          `• *Sua economia estimada:* *${formatBrl(savings)}* 🎉`,
        ]
      : []),
    ``,
    isOnlyHotel
      ? `⏳ _Tarifas de hospedagem sujeitas à disponibilidade de quartos no momento da confirmação da reserva._`
      : hasHotel
      ? `⏳ _Tarifas aéreas e de hospedagem são dinâmicas e sujeitas à disponibilidade no momento da emissão/reserva._`
      : `⏳ _Tarifas aéreas em milhas são dinâmicas e sujeitas à disponibilidade de assentos no momento da emissão._`,
    ``,
    ...(quote.checkoutDirectUrl
      ? [
          `🔗 *Link Direto para Fechar & Pagar Online:*`,
          quote.checkoutDirectUrl,
          ``,
        ]
      : []),
    isOnlyHotel
      ? `Se preferir aprovar por aqui, basta responder *"QUERO RESERVAR"* com os dados dos hóspedes (Nome completo e CPF) que já garantimos sua reserva!`
      : `Se preferir aprovar por aqui, basta responder *"QUERO EMITIR"* com os dados dos passageiros (Nome completo, CPF e Data de nascimento) que já iniciamos a emissão imediata!`,
    ``,
    `Atendimento: *${
      quote.originatedByAdminName ||
      quote.originatedByAdminEmail ||
      "Equipe Sing Viagens"
    }* — Sing Viagens e Turismo`,
  ];

  const formattedMessage = lines.join("\n");
  const whatsappDeepLink = targetPhone
    ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(formattedMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(formattedMessage)}`;

  return { targetPhone, formattedMessage, whatsappDeepLink };
}

export interface AssistedQuoteStatsSummary {
  totalQuotes: number;
  openQuotes: number;
  sentQuotes: number;
  convertedQuotes: number;
  conversionRatePercent: number;
  totalQuotedVolumeBrl: number;
  convertedVolumeBrl: number;
  byOriginAdmin: Array<{
    adminEmail: string;
    adminName: string;
    total: number;
    converted: number;
    volumeBrl: number;
  }>;
}

export function computeAssistedQuoteStats(
  quotes: Array<{
    status: AssistedQuoteStatus;
    originatedByAdminEmail: string;
    originatedByAdminName?: string;
    singTotalPrice: number;
  }>
): AssistedQuoteStatsSummary {
  let openQuotes = 0;
  let sentQuotes = 0;
  let convertedQuotes = 0;
  let totalQuotedVolumeBrl = 0;
  let convertedVolumeBrl = 0;

  const adminMap = new Map<
    string,
    {
      adminEmail: string;
      adminName: string;
      total: number;
      converted: number;
      volumeBrl: number;
    }
  >();

  for (const q of quotes) {
    const val = Number(q.singTotalPrice || 0);
    totalQuotedVolumeBrl += val;
    if (
      q.status === "RASCUNHO" ||
      q.status === "COTADA" ||
      q.status === "ENVIADA_CLIENTE" ||
      q.status === "APROVADA"
    ) {
      openQuotes += 1;
    }
    if (q.status === "ENVIADA_CLIENTE") {
      sentQuotes += 1;
    }
    if (q.status === "CONVERTIDA_DEMANDA") {
      convertedQuotes += 1;
      convertedVolumeBrl += val;
    }

    const key = String(q.originatedByAdminEmail || "desconhecido").toLowerCase();
    const cur = adminMap.get(key) || {
      adminEmail: key,
      adminName: q.originatedByAdminName || key,
      total: 0,
      converted: 0,
      volumeBrl: 0,
    };
    cur.total += 1;
    if (q.status === "CONVERTIDA_DEMANDA") {
      cur.converted += 1;
      cur.volumeBrl += val;
    }
    if (!cur.adminName && q.originatedByAdminName) {
      cur.adminName = q.originatedByAdminName;
    }
    adminMap.set(key, cur);
  }

  const totalQuotes = quotes.length;
  const conversionRatePercent =
    totalQuotes > 0
      ? Math.round((convertedQuotes / totalQuotes) * 1000) / 10
      : 0;

  return {
    totalQuotes,
    openQuotes,
    sentQuotes,
    convertedQuotes,
    conversionRatePercent,
    totalQuotedVolumeBrl: Math.round(totalQuotedVolumeBrl * 100) / 100,
    convertedVolumeBrl: Math.round(convertedVolumeBrl * 100) / 100,
    byOriginAdmin: Array.from(adminMap.values()).sort(
      (a, b) => b.converted - a.converted || b.total - a.total
    ),
  };
}

/**
 * Monta a URL de pré-preenchimento 1-clique para abrir o Balcão de Cotações
 * (/admin/cotacoes) diretamente a partir de um Lead ou Alerta de Tarifa.
 */
export function buildAssistedQuotePrefillUrl(input: {
  origin?: string;
  destination?: string;
  departureDate?: string;
  returnDate?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  adults?: number;
  cabinClass?: "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS";
  notes?: string;
  sourceLabel?: string;
}): string {
  const qs = new URLSearchParams();
  if (input.origin) qs.set("origin", input.origin.trim().toUpperCase().slice(0, 3));
  if (input.destination) qs.set("destination", input.destination.trim().toUpperCase().slice(0, 3));
  if (input.departureDate) qs.set("departureDate", input.departureDate.trim());
  if (input.returnDate) qs.set("returnDate", input.returnDate.trim());
  if (input.customerName) qs.set("customerName", input.customerName.trim());
  if (input.customerPhone) qs.set("customerPhone", input.customerPhone.trim());
  if (input.customerEmail) qs.set("customerEmail", input.customerEmail.trim());
  if (input.adults && input.adults > 1) qs.set("adults", String(Math.min(9, input.adults)));
  if (input.cabinClass) qs.set("cabinClass", input.cabinClass);
  if (input.notes) qs.set("notes", input.notes.trim().slice(0, 220));
  if (input.sourceLabel) qs.set("source", input.sourceLabel.trim().slice(0, 80));
  const query = qs.toString();
  return `/admin/cotacoes${query ? `?${query}` : ""}`;
}

export function buildDirectCheckoutUrl(
  quoteId: string,
  baseUrl = "https://www.singviagens.com.br"
): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return `${cleanBase}/checkout?quote=${encodeURIComponent(quoteId)}`;
}

export interface UnifiedCustomerFrequentPassenger {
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
}

export interface UnifiedCustomerDirectoryEntry {
  id: string;
  userId: string | null;
  name: string;
  email: string;
  phone: string;
  cpf: string;
  sourceType: "PENDING_QUOTE" | "PAST_QUOTE" | "CRM_ORDER" | "SITE_ACCOUNT";
  sourceLabel: string;
  quotesCount: number;
  openQuotesCount: number;
  ordersCount: number;
  lastQuoteId?: string;
  lastRoute?: string;
  lastActivityAt: string;
  frequentPassengers: UnifiedCustomerFrequentPassenger[];
}

function normalizeCpfKey(raw?: string | null): string {
  const digits = String(raw || "").replace(/\D/g, "");
  return digits.length === 11 ? digits : "";
}

function normalizePhoneMatchKey(raw?: string | null): string {
  let digits = String(raw || "").replace(/\D/g, "");
  if (!digits || digits.endsWith("999990000")) return "";
  if (digits.startsWith("55") && digits.length >= 12) {
    digits = digits.slice(2);
  }
  return digits.length >= 10 ? digits : "";
}

function normalizeEmailMatchKey(
  raw?: string | null,
  adminEmailsSet?: Set<string>
): string {
  const clean = String(raw || "").trim().toLowerCase();
  if (!clean || !clean.includes("@")) return "";
  if (clean.endsWith("@singviagens.local") || clean.endsWith("@example.com")) {
    return "";
  }
  if (adminEmailsSet && adminEmailsSet.has(clean)) {
    return "";
  }
  return clean;
}

function normalizeNameMatchKey(raw?: string | null): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

/**
 * Constrói o diretório unificado de clientes já cadastrados ou atendidos pela Sing Viagens,
 * mesclando:
 * 1) Cotações Assistidas (`quotes` — incluindo cotações PENDENTES / em negociação recém-criadas!),
 * 2) Demandas / Pedidos do CRM (`orders`),
 * 3) Contas do Portal (`users`) + carteira de passageiros frequentes.
 *
 * Deduplica automaticamente por CPF, E-mail, WhatsApp ou Nome e ordena priorizando
 * clientes com cotações pendentes/recentes no topo.
 */
export function buildUnifiedCustomerDirectory(params: {
  users: Array<{
    id: string;
    name?: string;
    email?: string;
    phone?: string;
    cpf?: string;
    role?: string;
    createdAt?: string;
  }>;
  quotes: AssistedQuoteItem[];
  orders?: Array<{
    id: string;
    userId?: string;
    userEmail?: string;
    customerName?: string;
    customerPhone?: string;
    payerCpf?: string;
    origin?: string;
    destination?: string;
    passengersDetails?: Array<Record<string, any>>;
    createdAt?: string;
    updatedAt?: string;
  }>;
  frequentPassengers?: Array<{
    id: string;
    userEmail?: string;
    firstName?: string;
    lastName?: string;
    birthDate?: string;
    cpf?: string;
    email?: string;
    phone?: string;
    passport?: string;
    passportExpiry?: string;
  }>;
  adminEmails?: string[];
}): UnifiedCustomerDirectoryEntry[] {
  const adminEmailsSet = new Set(
    (params.adminEmails || []).map((e) => String(e || "").trim().toLowerCase()).filter(Boolean)
  );
  const allFps = Array.isArray(params.frequentPassengers)
    ? params.frequentPassengers
    : [];

  const entries: UnifiedCustomerDirectoryEntry[] = [];
  const byUserId = new Map<string, UnifiedCustomerDirectoryEntry>();
  const byCpf = new Map<string, UnifiedCustomerDirectoryEntry>();
  const byEmail = new Map<string, UnifiedCustomerDirectoryEntry>();
  const byPhone = new Map<string, UnifiedCustomerDirectoryEntry>();
  const byNameOnly = new Map<string, UnifiedCustomerDirectoryEntry>();

  const indexEntry = (
    entry: UnifiedCustomerDirectoryEntry,
    allowAdminEmail = false
  ) => {
    if (entry.userId) byUserId.set(entry.userId, entry);
    const cpfK = normalizeCpfKey(entry.cpf);
    if (cpfK && !byCpf.has(cpfK)) byCpf.set(cpfK, entry);
    const emailK = normalizeEmailMatchKey(
      entry.email,
      allowAdminEmail ? undefined : adminEmailsSet
    );
    if (emailK && !byEmail.has(emailK)) byEmail.set(emailK, entry);
    const phoneK = normalizePhoneMatchKey(entry.phone);
    if (phoneK && !byPhone.has(phoneK)) byPhone.set(phoneK, entry);
    const nameK = normalizeNameMatchKey(entry.name);
    if (nameK && !byNameOnly.has(nameK)) byNameOnly.set(nameK, entry);
  };

  const mergePassengersIntoEntry = (
    entry: UnifiedCustomerDirectoryEntry,
    paxList?: Array<Record<string, any>>
  ) => {
    if (!Array.isArray(paxList) || paxList.length === 0) return;
    for (const p of paxList) {
      if (!p) continue;
      const fullName = String(
        p.fullName || `${p.firstName || ""} ${p.lastName || ""}`.trim()
      ).trim();
      if (!fullName) continue;
      const nameParts = fullName.split(/\s+/);
      const firstName = String(p.firstName || nameParts[0] || fullName).trim();
      const lastName = String(
        p.lastName || nameParts.slice(1).join(" ") || ""
      ).trim();
      const cpfClean = String(p.cpf || p.documentCpfOrPassport || "").trim();
      const cpfDigits = normalizeCpfKey(cpfClean);
      const normName = normalizeNameMatchKey(fullName);

      const alreadyExists = entry.frequentPassengers.some((existing) => {
        const exCpf = normalizeCpfKey(existing.cpf);
        if (cpfDigits && exCpf) return cpfDigits === exCpf;
        return normalizeNameMatchKey(existing.fullName) === normName;
      });
      if (alreadyExists) continue;

      entry.frequentPassengers.push({
        id: String(
          p.id ||
            p.frequentPassengerId ||
            `pax-${entry.frequentPassengers.length + 1}-${normName.slice(0, 12)}`
        ),
        firstName,
        lastName,
        fullName,
        birthDate: String(p.birthDate || "").trim(),
        cpf: cpfClean,
        email: String(p.email || "").trim(),
        phone: String(p.phone || "").trim(),
        passport: String(p.passport || "").trim(),
        passportExpiry: String(p.passportExpiry || "").trim(),
      });
    }
  };

  const findMatchingEntry = (candidate: {
    userId?: string | null;
    cpf?: string;
    email?: string;
    phone?: string;
    name?: string;
  }): UnifiedCustomerDirectoryEntry | null => {
    if (candidate.userId && byUserId.has(candidate.userId)) {
      return byUserId.get(candidate.userId)!;
    }
    const cpfK = normalizeCpfKey(candidate.cpf);
    if (cpfK && byCpf.has(cpfK)) return byCpf.get(cpfK)!;

    const emailK = normalizeEmailMatchKey(candidate.email, adminEmailsSet);
    if (emailK && byEmail.has(emailK)) return byEmail.get(emailK)!;

    const phoneK = normalizePhoneMatchKey(candidate.phone);
    if (phoneK && byPhone.has(phoneK)) return byPhone.get(phoneK)!;

    // Se o registro ainda não tinha CPF/E-mail/Telefone (ou o anterior só tinha nome), casa por nome completo exato desde que não haja conflito de CPF/Telefone
    const nameK = normalizeNameMatchKey(candidate.name);
    if (nameK && byNameOnly.has(nameK)) {
      const nameMatch = byNameOnly.get(nameK)!;
      const existingCpf = normalizeCpfKey(nameMatch.cpf);
      const existingPhone = normalizePhoneMatchKey(nameMatch.phone);
      const cpfConflict = Boolean(cpfK && existingCpf && cpfK !== existingCpf);
      const phoneConflict = Boolean(
        phoneK && existingPhone && phoneK !== existingPhone
      );
      if (!cpfConflict && !phoneConflict) {
        return nameMatch;
      }
    }

    return null;
  };

  // 1) Contas cadastradas no site (`db.users`)
  for (const u of params.users || []) {
    const cleanName = String(u.name || "").trim();
    const cleanEmail = String(u.email || "").trim().toLowerCase();
    if (!cleanName && !cleanEmail) continue;

    const userFps = cleanEmail
      ? allFps.filter((fp) => String(fp.userEmail || "").toLowerCase() === cleanEmail)
      : [];
    const cleanPhone = String(u.phone || "").trim();
    const safePhone = cleanPhone.replace(/\D/g, "").endsWith("999990000")
      ? ""
      : cleanPhone;

    const entry: UnifiedCustomerDirectoryEntry = {
      id: u.id,
      userId: u.id,
      name: cleanName || cleanEmail,
      email: cleanEmail.endsWith("@singviagens.local") ? "" : cleanEmail,
      phone: safePhone,
      cpf: String(u.cpf || "").trim(),
      sourceType: "SITE_ACCOUNT",
      sourceLabel: "Conta Site",
      quotesCount: 0,
      openQuotesCount: 0,
      ordersCount: 0,
      lastActivityAt: u.createdAt || "1970-01-01T00:00:00.000Z",
      frequentPassengers: [],
    };
    mergePassengersIntoEntry(entry, userFps);
    entries.push(entry);
    indexEntry(entry, u.role === "ADMIN");
  }

  // 2) Cotações Assistidas (`quotes` — ordenadas da mais recente para a mais antiga, incluindo PENDENTES!)
  const sortedQuotes = [...(params.quotes || [])].sort((a, b) =>
    String(b.updatedAt || b.createdAt || "").localeCompare(
      String(a.updatedAt || a.createdAt || "")
    )
  );

  for (const q of sortedQuotes) {
    const cleanName = String(q.customerName || "").trim();
    const cleanPhone = String(q.customerPhone || "").trim();
    const safePhone = cleanPhone.replace(/\D/g, "").endsWith("999990000")
      ? ""
      : cleanPhone;
    const cleanEmail = normalizeEmailMatchKey(q.customerEmail, adminEmailsSet);
    const cleanCpf = String(q.customerCpf || "").trim();

    if (!cleanName && !safePhone && !cleanEmail && !cleanCpf) continue;

    const isOpenQuote =
      q.status === "RASCUNHO" ||
      q.status === "COTADA" ||
      q.status === "ENVIADA_CLIENTE" ||
      q.status === "APROVADA";
    const quoteTs = q.updatedAt || q.createdAt || new Date().toISOString();
    const routeLabel =
      q.origin && q.destination ? `${q.origin}→${q.destination}` : "";

    let entry = findMatchingEntry({
      userId: q.customerUserId,
      cpf: cleanCpf,
      email: cleanEmail,
      phone: safePhone,
      name: cleanName,
    });

    if (!entry) {
      const stableKey =
        normalizeCpfKey(cleanCpf) ||
        normalizePhoneMatchKey(safePhone) ||
        cleanEmail ||
        normalizeNameMatchKey(cleanName) ||
        q.id;
      entry = {
        id: `quote-cust:${stableKey}`,
        userId: q.customerUserId || null,
        name: cleanName || cleanEmail || safePhone || "Cliente Cotação",
        email: cleanEmail,
        phone: safePhone,
        cpf: cleanCpf,
        sourceType: isOpenQuote ? "PENDING_QUOTE" : "PAST_QUOTE",
        sourceLabel: isOpenQuote ? "Cotação Pendente" : "Cotação Anterior",
        quotesCount: 0,
        openQuotesCount: 0,
        ordersCount: 0,
        lastActivityAt: quoteTs,
        frequentPassengers: [],
      };
      entries.push(entry);
    } else {
      if (!entry.name && cleanName) entry.name = cleanName;
      if (!entry.phone && safePhone) entry.phone = safePhone;
      if (!entry.email && cleanEmail) entry.email = cleanEmail;
      if (!entry.cpf && cleanCpf) entry.cpf = cleanCpf;
      if (quoteTs > entry.lastActivityAt) {
        entry.lastActivityAt = quoteTs;
      }
    }

    entry.quotesCount += 1;
    if (isOpenQuote) {
      entry.openQuotesCount += 1;
      entry.sourceType = "PENDING_QUOTE";
      entry.sourceLabel =
        entry.openQuotesCount > 1
          ? `${entry.openQuotesCount} Cotações Pendentes`
          : "Cotação Pendente";
    } else if (entry.sourceType === "SITE_ACCOUNT" && entry.openQuotesCount === 0) {
      entry.sourceLabel = "Conta Site • Já Cotou";
    }

    if (!entry.lastQuoteId) {
      entry.lastQuoteId = q.id;
      entry.lastRoute = routeLabel;
    }

    mergePassengersIntoEntry(entry, q.passengersDetails);
    indexEntry(entry);
  }

  // 3) Demandas / Pedidos do CRM (`orders`)
  const sortedOrders = [...(params.orders || [])].sort((a, b) =>
    String(b.updatedAt || b.createdAt || "").localeCompare(
      String(a.updatedAt || a.createdAt || "")
    )
  );

  for (const o of sortedOrders) {
    const cleanName = String(o.customerName || "").trim();
    const cleanPhone = String(o.customerPhone || "").trim();
    const safePhone = cleanPhone.replace(/\D/g, "").endsWith("999990000")
      ? ""
      : cleanPhone;
    const cleanEmail = normalizeEmailMatchKey(o.userEmail, adminEmailsSet);
    const cleanCpf = String(o.payerCpf || "").trim();

    if (!cleanName && !safePhone && !cleanEmail && !cleanCpf) continue;

    const realUserId =
      o.userId && !String(o.userId).startsWith("assisted-") && byUserId.has(o.userId)
        ? o.userId
        : null;
    const orderTs = o.updatedAt || o.createdAt || "1970-01-01T00:00:00.000Z";

    let entry = findMatchingEntry({
      userId: realUserId,
      cpf: cleanCpf,
      email: cleanEmail,
      phone: safePhone,
      name: cleanName,
    });

    if (!entry) {
      const stableKey =
        normalizeCpfKey(cleanCpf) ||
        normalizePhoneMatchKey(safePhone) ||
        cleanEmail ||
        normalizeNameMatchKey(cleanName) ||
        o.id;
      entry = {
        id: `crm-cust:${stableKey}`,
        userId: realUserId,
        name: cleanName || cleanEmail || safePhone || "Cliente CRM",
        email: cleanEmail,
        phone: safePhone,
        cpf: cleanCpf,
        sourceType: "CRM_ORDER",
        sourceLabel: "Cliente CRM",
        quotesCount: 0,
        openQuotesCount: 0,
        ordersCount: 0,
        lastActivityAt: orderTs,
        frequentPassengers: [],
      };
      entries.push(entry);
    } else {
      if (!entry.name && cleanName) entry.name = cleanName;
      if (!entry.phone && safePhone) entry.phone = safePhone;
      if (!entry.email && cleanEmail) entry.email = cleanEmail;
      if (!entry.cpf && cleanCpf) entry.cpf = cleanCpf;
      if (orderTs > entry.lastActivityAt) {
        entry.lastActivityAt = orderTs;
      }
    }

    entry.ordersCount += 1;
    if (!entry.lastRoute && o.origin && o.destination) {
      entry.lastRoute = `${o.origin}→${o.destination}`;
    }
    mergePassengersIntoEntry(entry, o.passengersDetails);
    indexEntry(entry);
  }

  // Ordena: 1º Clientes com cotação pendente, 2º Clientes com cotações/pedidos recentes, 3º Alfabético
  return entries
    .sort((a, b) => {
      const aOpen = a.openQuotesCount > 0 ? 1 : 0;
      const bOpen = b.openQuotesCount > 0 ? 1 : 0;
      if (aOpen !== bOpen) return bOpen - aOpen;

      const aActive = a.quotesCount + a.ordersCount > 0 ? 1 : 0;
      const bActive = b.quotesCount + b.ordersCount > 0 ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;

      if (aActive && bActive && a.lastActivityAt !== b.lastActivityAt) {
        return b.lastActivityAt.localeCompare(a.lastActivityAt);
      }

      return a.name.localeCompare(b.name, "pt-BR");
    })
    .slice(0, 400);
}

export interface CustomerOrderHotelSummaryInput {
  hotelInclusion: AssistedQuoteHotelInclusion | null;
  fromLinkedAssistedQuote: boolean;
  flightSingPrice: number;
  flightReferencePrice: number;
  flightSavings: number;
  flightProfit: number;
  baseAirlineLabel: string;
  baseFlightCode: string;
  fallbackCheckInDate?: string;
  fallbackCheckOutDate?: string;
}

export interface CustomerOrderHotelSummaryResult {
  isOnlyHotel: boolean;
  hasHotel: boolean;
  singTotalPrice: number;
  referenceTotalPrice: number;
  savingsAmount: number;
  singProfitAmount: number;
  airlineLabel: string;
  flightCodeLabel: string;
  hotelCrmNote: string;
}

/**
 * Consolida com segurança os valores de Aéreo + Hotel (ou Só Hotel) no checkout do cliente,
 * evitando dupla soma quando o checkout parte de uma Cotação Assistida já precificada.
 */
export function buildCustomerOrderHotelSummary(
  input: CustomerOrderHotelSummaryInput
): CustomerOrderHotelSummaryResult {
  const round2 = (v: number) => Math.max(0, Math.round((Number(v) || 0) * 100) / 100);
  const hotel = input.hotelInclusion?.included ? input.hotelInclusion : null;

  if (!hotel) {
    return {
      isOnlyHotel: false,
      hasHotel: false,
      singTotalPrice: round2(input.flightSingPrice),
      referenceTotalPrice: round2(input.flightReferencePrice),
      savingsAmount: round2(input.flightSavings),
      singProfitAmount: round2(input.flightProfit),
      airlineLabel: input.baseAirlineLabel,
      flightCodeLabel: input.baseFlightCode,
      hotelCrmNote: "",
    };
  }

  const isOnlyHotel = Boolean(hotel.onlyHotel);
  const hotelSaleBrl = round2(hotel.singHotelSaleBrl);
  const hotelRefBrl = Math.max(
    hotelSaleBrl,
    round2(hotel.marketReferenceTotalBrl || hotelSaleBrl)
  );
  const hotelNetBrl = round2(hotel.netCostBrl || hotelSaleBrl);
  const hotelSavings = Math.max(0, round2(hotelRefBrl - hotelSaleBrl));
  const hotelProfit = Math.max(0, round2(hotelSaleBrl - hotelNetBrl));

  const checkIn = hotel.checkInDate || input.fallbackCheckInDate || "";
  const checkOut = hotel.checkOutDate || input.fallbackCheckOutDate || "";
  const priceTag =
    hotelSaleBrl > 0
      ? `Tarifa Estimada Hotel: R$ ${hotelSaleBrl.toFixed(2)}`
      : "Tarifa Hotel: Sob cotação B2B Sing";
  const hotelCrmNote = `🏨 Hospedagem ${
    isOnlyHotel ? "Exclusiva" : "Inclusa no Pacote"
  } (Solicitada pelo Cliente): ${hotel.hotelName}${
    hotel.stars ? ` (${hotel.stars}★)` : ""
  }${hotel.locationLabel ? ` • ${hotel.locationLabel}` : ""} • Check-in ${checkIn}${
    checkOut ? ` → Check-out ${checkOut}` : ""
  } (${hotel.nightsCount} diária(s), ${hotel.roomsCount} quarto(s) ${
    hotel.roomType
  }, ${hotel.breakfastIncluded ? "c/ café" : "s/ café"}${
    hotel.freeCancellation ? ", cancelamento grátis" : ""
  }) • ${priceTag}${
    hotel.sourceProvider ? ` • Fonte: ${hotel.sourceProvider}` : ""
  }${hotel.notes ? ` • Obs. Hóspede: ${hotel.notes}` : ""}`;

  const cleanBaseAirline = String(input.baseAirlineLabel || "").trim();
  const airlineLabel = isOnlyHotel
    ? `Hotel: ${hotel.hotelName}`
    : cleanBaseAirline.includes(hotel.hotelName)
    ? cleanBaseAirline
    : `${cleanBaseAirline || "Aéreo"} + 🏨 ${hotel.hotelName}`;
  const flightCodeLabel = isOnlyHotel ? "HOSPEDAGEM" : input.baseFlightCode;

  // Quando vem de link direto de Cotação Assistida (?quote=COT-...), o total já contempla aéreo + hotel
  if (input.fromLinkedAssistedQuote) {
    return {
      isOnlyHotel,
      hasHotel: true,
      singTotalPrice: round2(input.flightSingPrice),
      referenceTotalPrice: round2(input.flightReferencePrice),
      savingsAmount: round2(input.flightSavings),
      singProfitAmount: round2(input.flightProfit),
      airlineLabel,
      flightCodeLabel,
      hotelCrmNote,
    };
  }

  if (isOnlyHotel) {
    return {
      isOnlyHotel: true,
      hasHotel: true,
      singTotalPrice: hotelSaleBrl,
      referenceTotalPrice: hotelRefBrl,
      savingsAmount: hotelSavings,
      singProfitAmount: hotelProfit,
      airlineLabel,
      flightCodeLabel,
      hotelCrmNote,
    };
  }

  return {
    isOnlyHotel: false,
    hasHotel: true,
    singTotalPrice: round2(input.flightSingPrice + hotelSaleBrl),
    referenceTotalPrice: round2(input.flightReferencePrice + hotelRefBrl),
    savingsAmount: round2(input.flightSavings + hotelSavings),
    singProfitAmount: round2(input.flightProfit + hotelProfit),
    airlineLabel,
    flightCodeLabel,
    hotelCrmNote,
  };
}
