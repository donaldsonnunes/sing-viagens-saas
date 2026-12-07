import { formatWhatsAppE164, normalizeDemandStatus } from "@/lib/travelDemandCrm";

export interface CheckinReminderCandidate {
  orderId: string;
  pnr: string;
  leg: "OUTBOUND" | "RETURN";
  legLabel: string;
  flightDate: string;
  departureTime: string;
  arrivalTime: string;
  hoursUntilFlight: number;
  urgency: "URGENT_24H" | "WINDOW_48H" | "UPCOMING_72H";
  origin: string;
  destination: string;
  originCity: string;
  destinationCity: string;
  airline: string;
  flightCode: string;
  baggageSummary: string;
  stopsLabel: string;
  customerName: string;
  customerPhone: string;
  trackingToken?: string;
  alreadySentAt: string | null;
  passengers: Array<{
    fullName: string;
    phone: string;
    typeLabel: string;
  }>;
}

export function getAirlineCheckinUrl(airline?: string): string {
  const up = String(airline || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  if (up.includes("LATAM")) return "https://www.latamairlines.com/br/pt/check-in";
  if (up.includes("GOL") || up.includes("SMILES"))
    return "https://b2c.voegol.com.br/check-in";
  if (up.includes("AZUL")) return "https://www.voeazul.com.br/br/pt/check-in";
  if (up.includes("TAP")) return "https://www.flytap.com/pt-br/check-in";
  if (up.includes("IBERIA")) return "https://www.iberia.com/br/check-in-online/";
  if (up.includes("AMERICAN")) return "https://www.aa.com/reservation/flightCheckInViewReservationsAccess.do";
  if (up.includes("AIR FRANCE")) return "https://wwws.airfrance.com.br/check-in";
  return "";
}

function parseFlightStartMs(isoDate?: string, timeStr?: string): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return null;
  const datePart = isoDate.slice(0, 10);
  const timeMatch = String(timeStr || "").match(/^(\d{1,2}):(\d{2})/);
  const hh = timeMatch ? timeMatch[1].padStart(2, "0") : "12";
  const mm = timeMatch ? timeMatch[2] : "00";
  // Considera fuso Brasília (-03:00) para evitar desvio de horário em UTC
  const parsed = new Date(`${datePart}T${hh}:${mm}:00-03:00`).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

function formatDateBr(iso?: string): string {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || "—");
}

/**
 * Identifica voos (Ida e/ou Volta) de pedidos pagos/finalizados com PNR oficial
 * que decolam nas próximas `maxHoursAhead` horas (padrão 72h; destaque em 48h e 24h).
 */
export function findUpcomingCheckinCandidates(
  orders: Array<{
    id: string;
    pnr: string;
    demandStatus?: string;
    status?: string;
    customerName: string;
    customerPhone: string;
    airline: string;
    flightCode: string;
    returnAirline?: string;
    returnFlightCode?: string;
    origin: string;
    destination: string;
    originCity?: string;
    destinationCity?: string;
    departureDate: string;
    returnDate?: string;
    outboundDepartureTime?: string;
    outboundArrivalTime?: string;
    returnDepartureTime?: string;
    returnArrivalTime?: string;
    baggageSummary?: string;
    outboundStopsLabel?: string;
    returnStopsLabel?: string;
    trackingToken?: string;
    checkinReminderSentAt?: string | null;
    returnCheckinReminderSentAt?: string | null;
    passengersDetails?: Array<{
      fullName?: string;
      firstName?: string;
      lastName?: string;
      phone?: string;
      typeLabel?: string;
    }>;
  }>,
  nowMs: number = Date.now(),
  maxHoursAhead: number = 72
): CheckinReminderCandidate[] {
  const results: CheckinReminderCandidate[] = [];

  for (const o of orders) {
    const st = normalizeDemandStatus(o.demandStatus, o.status);
    if (st !== "PAGAMENTO_REALIZADO" && st !== "PEDIDO_FINALIZADO") continue;
    if (!o.pnr || o.pnr === "AGUARDANDO") continue;

    const passengers = (o.passengersDetails || []).map((p, idx) => ({
      fullName:
        p.fullName || `${p.firstName || ""} ${p.lastName || ""}`.trim() || o.customerName,
      phone: p.phone || o.customerPhone || "",
      typeLabel: p.typeLabel || `Passageiro ${idx + 1}`,
    }));
    const finalPax =
      passengers.length > 0
        ? passengers
        : [
            {
              fullName: o.customerName,
              phone: o.customerPhone || "",
              typeLabel: "Titular",
            },
          ];

    const checkLeg = (
      leg: "OUTBOUND" | "RETURN",
      flightDate: string | undefined,
      depTime: string | undefined,
      arrTime: string | undefined,
      sentAt: string | null | undefined
    ) => {
      const startMs = parseFlightStartMs(flightDate, depTime);
      if (!startMs) return;
      const diffHours = (startMs - nowMs) / (1000 * 60 * 60);
      // Inclui de -2h (embarcando agora) até +maxHoursAhead
      if (diffHours < -2 || diffHours > maxHoursAhead) return;

      const urgency: CheckinReminderCandidate["urgency"] =
        diffHours <= 24
          ? "URGENT_24H"
          : diffHours <= 48
          ? "WINDOW_48H"
          : "UPCOMING_72H";

      const isOut = leg === "OUTBOUND";
      results.push({
        orderId: o.id,
        pnr: o.pnr,
        leg,
        legLabel: isOut ? "Voo de Ida" : "Voo de Volta",
        flightDate: flightDate || "",
        departureTime: depTime || "",
        arrivalTime: arrTime || "",
        hoursUntilFlight: Math.max(0, Math.round(diffHours)),
        urgency,
        origin: isOut ? o.origin : o.destination,
        destination: isOut ? o.destination : o.origin,
        originCity: isOut
          ? o.originCity || o.origin
          : o.destinationCity || o.destination,
        destinationCity: isOut
          ? o.destinationCity || o.destination
          : o.originCity || o.origin,
        airline: isOut ? o.airline : o.returnAirline || o.airline,
        flightCode: isOut ? o.flightCode : o.returnFlightCode || o.flightCode,
        baggageSummary: o.baggageSummary || "Mala de mão 10kg + item pessoal",
        stopsLabel: isOut
          ? o.outboundStopsLabel || ""
          : o.returnStopsLabel || "",
        customerName: o.customerName,
        customerPhone: o.customerPhone || "",
        trackingToken: o.trackingToken || undefined,
        alreadySentAt: sentAt || null,
        passengers: finalPax,
      });
    };

    checkLeg(
      "OUTBOUND",
      o.departureDate,
      o.outboundDepartureTime,
      o.outboundArrivalTime,
      o.checkinReminderSentAt
    );

    if (o.returnDate) {
      checkLeg(
        "RETURN",
        o.returnDate,
        o.returnDepartureTime,
        o.returnArrivalTime,
        o.returnCheckinReminderSentAt
      );
    }
  }

  return results.sort((a, b) => a.hoursUntilFlight - b.hoursUntilFlight);
}

/**
 * Monta mensagem VIP de Lembrete de Check-in (48h/24h antes do voo) para o passageiro no WhatsApp.
 */
export function buildCheckinReminderWhatsAppMessage(input: {
  passengerName: string;
  passengerPhone: string;
  pnr: string;
  legLabel: string;
  airline: string;
  flightCode: string;
  originCity: string;
  destinationCity: string;
  flightDate: string;
  departureTime?: string;
  arrivalTime?: string;
  baggageSummary?: string;
  stopsLabel?: string;
  hoursUntilFlight: number;
  trackingUrl?: string;
}): {
  targetPhone: string;
  formattedMessage: string;
  whatsappDeepLink: string;
  pnrOnlyDeepLink: string;
} {
  const targetPhone = formatWhatsAppE164(input.passengerPhone);
  const firstName =
    String(input.passengerName || "Viajante").trim().split(/\s+/)[0] ||
    "Viajante";
  const checkinUrl = getAirlineCheckinUrl(input.airline);
  const timeInfo =
    input.departureTime && input.arrivalTime
      ? ` • 🕒 *${input.departureTime} → ${input.arrivalTime}*`
      : input.departureTime
      ? ` • 🕒 *Saída ${input.departureTime}*`
      : "";

  const urgencyHeader =
    input.hoursUntilFlight <= 24
      ? `⏰ *SEU VOO É EM MENOS DE 24H — CHECK-IN LIBERADO!*`
      : `✈️ *LEMBRETE VIP DE CHECK-IN — SING VIAGENS*`;

  const lines: string[] = [
    urgencyHeader,
    `Olá, *${firstName}*! Tudo pronto para sua viagem? Confira os dados do seu *${input.legLabel}*:`,
    ``,
    `🔖 *Localizador Oficial (PNR):* *${input.pnr}*`,
    `🛫 *Trecho:* ${input.originCity} → ${input.destinationCity}`,
    `📅 *Data:* ${formatDateBr(input.flightDate)}${timeInfo}`,
    `🏢 *Cia / Voo:* ${input.airline} • ${input.flightCode}`,
    ...(input.stopsLabel ? [`📍 *Conexão:* ${input.stopsLabel}`] : []),
    ...(input.baggageSummary ? [`🧳 *Bagagem:* ${input.baggageSummary}`] : []),
    ``,
    ...(checkinUrl ? [`📲 *Fazer Check-in Online:* ${checkinUrl}`] : []),
    ...(input.trackingUrl ? [`🔗 *Seu Cartão de Embarque VIP:* ${input.trackingUrl}`] : []),
    ``,
    `💡 *Dica Sing:* Recomendamos fazer o check-in pelo app da companhia aérea agora para garantir seu assento e chegar com 2h de antecedência (3h para voos internacionais) levando documento oficial com foto.`,
    ``,
    `Excelente viagem! Conte sempre com a *Sing Viagens e Turismo* ✈️`,
  ];

  const formattedMessage = lines.join("\n");
  const whatsappDeepLink = targetPhone
    ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(formattedMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(formattedMessage)}`;
  const pnrClean = String(input.pnr || "").trim().toUpperCase();
  const pnrOnlyDeepLink =
    targetPhone && pnrClean
      ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(pnrClean)}`
      : "";

  return {
    targetPhone,
    formattedMessage,
    whatsappDeepLink,
    pnrOnlyDeepLink,
  };
}
