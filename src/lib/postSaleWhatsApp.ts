import {
  isMetaWhatsAppCloudConfigured,
  normalizeBrazilianPhoneForMeta,
  sendMetaWhatsAppTemplate,
} from "@/lib/whatsappCloudApi";
import { formatStandardBaggageDisclosure } from "@/lib/flightEngine";

/**
 * Orquestrador de Pós-Venda Automático via Meta WhatsApp Business Cloud API Oficial (v4.9.0).
 *
 * Prioridade 1: Meta Cloud API Oficial (Utility templates aprovados).
 * Fallback: WHATSAPP_WEBHOOK_URL genérico (caso configurado).
 * Além disso, sempre devolve `formattedMessage` e `whatsappDeepLink` para envio 1-clique manual.
 *
 * Templates Utility sugeridos na Meta (idioma pt_BR):
 * 1) pagamento_confirmado_sing  (env: WHATSAPP_CLOUD_TPL_PAYMENT_OK)
 *    Params: {{1}} Nome, {{2}} Rota, {{3}} Valor, {{4}} Link Acompanhar
 * 2) bilhete_emitido_sing       (env: WHATSAPP_CLOUD_TPL_TICKET_ISSUED)
 *    Params: {{1}} Nome, {{2}} PNR, {{3}} Rota, {{4}} Data Ida, {{5}} Link Acompanhar
 * 3) lembrete_checkin_sing      (env: WHATSAPP_CLOUD_TPL_CHECKIN)
 *    Params: {{1}} Nome, {{2}} PNR, {{3}} Rota, {{4}} Data/Hora, {{5}} URL Check-in
 * 4) pos_viagem_nps_sing        (env: WHATSAPP_CLOUD_TPL_POST_TRIP)
 *    Params: {{1}} Nome, {{2}} Destino, {{3}} Cupom Indicação, {{4}} Link Avaliação
 */

export interface PostSaleWhatsAppResult {
  sent: boolean;
  provider: "META_CLOUD_API" | "WEBHOOK" | "MANUAL_ONLY";
  targetPhone: string;
  formattedMessage: string;
  whatsappDeepLink: string;
  error?: string;
}

function getSiteBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
  ).replace(/\/+$/, "");
}

function fmtBrl(val: number): string {
  return Number(val || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function fmtDateBr(iso?: string | null): string {
  if (!iso) return "a confirmar";
  const parts = String(iso).slice(0, 10).split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : String(iso);
}

function firstNameOf(fullName?: string | null): string {
  return String(fullName || "Viajante").trim().split(/\s+/)[0] || "Viajante";
}

async function sendViaFallbackWebhook(payload: {
  type: string;
  phone: string;
  message: string;
  orderId: string;
  pnr?: string;
}): Promise<boolean> {
  const url = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  const token = process.env.WHATSAPP_WEBHOOK_TOKEN?.trim();
  if (!url || !payload.phone) return false;
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function dispatchPostSaleMessage(params: {
  type: string;
  orderId: string;
  pnr?: string;
  phone: string;
  templateName: string;
  bodyParameters: string[];
  formattedMessage: string;
}): Promise<PostSaleWhatsAppResult> {
  const targetPhone = normalizeBrazilianPhoneForMeta(params.phone);
  const whatsappDeepLink = targetPhone
    ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(params.formattedMessage)}`
    : "";

  if (!targetPhone || targetPhone.length < 10) {
    return {
      sent: false,
      provider: "MANUAL_ONLY",
      targetPhone,
      formattedMessage: params.formattedMessage,
      whatsappDeepLink,
      error: "Telefone do cliente ausente ou inválido.",
    };
  }

  // 1. Meta Cloud API Oficial
  if (isMetaWhatsAppCloudConfigured()) {
    const metaRes = await sendMetaWhatsAppTemplate({
      toPhone: targetPhone,
      templateName: params.templateName,
      bodyParameters: params.bodyParameters,
    });
    if (metaRes.ok) {
      return {
        sent: true,
        provider: "META_CLOUD_API",
        targetPhone,
        formattedMessage: params.formattedMessage,
        whatsappDeepLink,
      };
    }
    console.warn(`[PostSale Meta ${params.type}] Falha:`, metaRes.error);
  }

  // 2. Fallback Webhook Genérico
  const hookOk = await sendViaFallbackWebhook({
    type: params.type,
    phone: targetPhone,
    message: params.formattedMessage,
    orderId: params.orderId,
    pnr: params.pnr,
  });

  return {
    sent: hookOk,
    provider: hookOk ? "WEBHOOK" : "MANUAL_ONLY",
    targetPhone,
    formattedMessage: params.formattedMessage,
    whatsappDeepLink,
  };
}

/**
 * 1. Pós-Venda Automático: Confirmação de PIX / Cartão Recebido
 */
export async function sendPostSalePaymentConfirmedWhatsApp(input: {
  orderId: string;
  pnr?: string;
  customerName: string;
  customerPhone: string;
  origin: string;
  destination: string;
  originCity?: string;
  destinationCity?: string;
  baggageSummary?: string;
  amountBrl: number;
  trackingToken?: string;
}): Promise<PostSaleWhatsAppResult> {
  const name = firstNameOf(input.customerName);
  const route = `${input.originCity || input.origin} → ${
    input.destinationCity || input.destination
  }`;
  const amountLabel = fmtBrl(input.amountBrl);
  const trackingUrl = input.trackingToken
    ? `${getSiteBaseUrl()}/acompanhar/${input.trackingToken}`
    : `${getSiteBaseUrl()}/conta`;

  const formattedMessage = [
    `✅ *PAGAMENTO CONFIRMADO — SING TURISMO*`,
    `Olá, ${name}! Recebemos seu pagamento de *${amountLabel}* para a viagem *${route}*.`,
    `🧳 *Franquia de Bagagem:* ${formatStandardBaggageDisclosure(
      input.baggageSummary
    )}`,
    ``,
    `Nossa equipe já está finalizando os detalhes da sua emissão. Você pode acompanhar tudo em tempo real no link abaixo:`,
    `🔗 ${trackingUrl}`,
  ].join("\n");

  const templateName =
    process.env.WHATSAPP_CLOUD_TPL_PAYMENT_OK?.trim() ||
    "pagamento_confirmado_sing";

  return dispatchPostSaleMessage({
    type: "POST_SALE_PAYMENT_CONFIRMED",
    orderId: input.orderId,
    pnr: input.pnr,
    phone: input.customerPhone,
    templateName,
    bodyParameters: [name, route, amountLabel, trackingUrl],
    formattedMessage,
  });
}

/**
 * 2. Pós-Venda Automático: Bilhete Emitido / Localizador Oficial (PNR)
 */
export async function sendPostSaleTicketIssuedWhatsApp(input: {
  orderId: string;
  pnr: string;
  customerName: string;
  customerPhone: string;
  origin: string;
  destination: string;
  originCity?: string;
  destinationCity?: string;
  departureDate: string;
  airline?: string;
  flightCode?: string;
  baggageSummary?: string;
  trackingToken?: string;
}): Promise<PostSaleWhatsAppResult> {
  const name = firstNameOf(input.customerName);
  const pnr = String(input.pnr || "").trim().toUpperCase();
  const route = `${input.originCity || input.origin} → ${
    input.destinationCity || input.destination
  }`;
  const dateLabel = fmtDateBr(input.departureDate);
  const trackingUrl = input.trackingToken
    ? `${getSiteBaseUrl()}/acompanhar/${input.trackingToken}`
    : `${getSiteBaseUrl()}/conta`;

  const formattedMessage = [
    `✈️ *BILHETE EMITIDO — SING TURISMO*`,
    `Olá, ${name}! Sua passagem *${route}* (${dateLabel}) foi emitida com sucesso!`,
    ``,
    `🎫 *Localizador Oficial (PNR):* *${pnr}*`,
    ...(input.airline || input.flightCode
      ? [`🏢 *Voo:* ${input.airline || ""} ${input.flightCode || ""}`.trim()]
      : []),
    `🧳 *Franquia de Bagagem:* ${formatStandardBaggageDisclosure(
      input.baggageSummary
    )}`,
    ``,
    `Acesse seu cartão de viagem e link direto de check-in na companhia:`,
    `🔗 ${trackingUrl}`,
  ].join("\n");

  const templateName =
    process.env.WHATSAPP_CLOUD_TPL_TICKET_ISSUED?.trim() ||
    "bilhete_emitido_sing";

  return dispatchPostSaleMessage({
    type: "POST_SALE_TICKET_ISSUED",
    orderId: input.orderId,
    pnr,
    phone: input.customerPhone,
    templateName,
    bodyParameters: [name, pnr, route, dateLabel, trackingUrl],
    formattedMessage,
  });
}

/**
 * 3. Pós-Venda Automático: Lembrete de Check-in (48h / 24h)
 */
export async function sendPostSaleCheckinReminderWhatsApp(input: {
  orderId: string;
  pnr: string;
  passengerName: string;
  passengerPhone: string;
  route: string;
  dateTimeLabel: string;
  checkinUrl: string;
  formattedMessage: string;
}): Promise<PostSaleWhatsAppResult> {
  const name = firstNameOf(input.passengerName);
  const templateName =
    process.env.WHATSAPP_CLOUD_TPL_CHECKIN?.trim() || "lembrete_checkin_sing";

  return dispatchPostSaleMessage({
    type: "POST_SALE_CHECKIN_REMINDER",
    orderId: input.orderId,
    pnr: input.pnr,
    phone: input.passengerPhone,
    templateName,
    bodyParameters: [
      name,
      input.pnr,
      input.route,
      input.dateTimeLabel,
      input.checkinUrl,
    ],
    formattedMessage: input.formattedMessage,
  });
}

/**
 * 4. Pós-Venda Automático: Pós-Viagem (+2 dias) — NPS + Cupom de Indicação
 */
export async function sendPostSalePostTripNpsWhatsApp(input: {
  orderId: string;
  pnr?: string;
  customerName: string;
  customerPhone: string;
  destinationCity: string;
  referralCouponCode?: string;
}): Promise<PostSaleWhatsAppResult> {
  const name = firstNameOf(input.customerName);
  const dest = input.destinationCity || "sua viagem";
  const coupon = (
    input.referralCouponCode ||
    process.env.SING_REFERRAL_COUPON_CODE?.trim() ||
    "SINGAMIGO"
  ).toUpperCase();
  const feedbackUrl = `${getSiteBaseUrl()}/depoimentos`;

  const formattedMessage = [
    `🌟 *COMO FOI SUA VIAGEM PARA ${dest.toUpperCase()}? — SING TURISMO*`,
    `Olá, ${name}! Esperamos que sua experiência tenha sido incrível!`,
    ``,
    `De 0 a 10, que nota você dá para o nosso atendimento? Basta responder com sua nota aqui mesmo.`,
    ``,
    `🎁 *Presente para você ou amigos:* use o cupom *${coupon}* na próxima emissão de shows ou viagens em ${getSiteBaseUrl()}`,
    `💬 Quer deixar um depoimento? ${feedbackUrl}`,
  ].join("\n");

  const templateName =
    process.env.WHATSAPP_CLOUD_TPL_POST_TRIP?.trim() || "pos_viagem_nps_sing";

  return dispatchPostSaleMessage({
    type: "POST_SALE_POST_TRIP_NPS",
    orderId: input.orderId,
    pnr: input.pnr,
    phone: input.customerPhone,
    templateName,
    bodyParameters: [name, dest, coupon, feedbackUrl],
    formattedMessage,
  });
}
