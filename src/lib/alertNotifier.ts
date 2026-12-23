/**
 * Despachante automático de notificações quando um alerta de tarifa detecta queda.
 *
 * Prioridade de envio WhatsApp:
 * 1. WhatsApp Business Cloud API Oficial da Meta (WHATSAPP_CLOUD_ACCESS_TOKEN + WHATSAPP_CLOUD_PHONE_NUMBER_ID)
 * 2. Webhook genérico (WHATSAPP_WEBHOOK_URL + WHATSAPP_WEBHOOK_TOKEN — n8n / Make / Evolution / Z-API)
 *
 * E-mail opcional:
 * - RESEND_API_KEY + ALERT_FROM_EMAIL (default: contato@singviagens.com.br)
 */

import {
  isMetaWhatsAppCloudConfigured,
  sendMetaWhatsAppTemplate,
} from "@/lib/whatsappCloudApi";
import { formatStandardBaggageDisclosure } from "@/lib/flightEngine";

export interface TriggeredAlertNotification {
  id: string;
  customerName: string;
  customerWhatsapp: string;
  customerEmail: string;
  showOrEventName?: string;
  originIata: string;
  destinationIata: string;
  targetDepartureDate?: string;
  targetReturnDate?: string;
  targetMonthOrDate?: string;
  previousLowestPrice: number | null;
  newLowestPrice: number;
}

function formatAlertDateRangePt(alert: TriggeredAlertNotification): string {
  const fmt = (iso?: string) => {
    const clean = String(iso || "").trim();
    const parts = clean.split("-");
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : clean;
  };
  if (alert.targetDepartureDate && alert.targetReturnDate) {
    return `${fmt(alert.targetDepartureDate)} a ${fmt(alert.targetReturnDate)}`;
  }
  if (alert.targetDepartureDate) {
    return fmt(alert.targetDepartureDate);
  }
  return alert.targetMonthOrDate?.trim() || "Data flexível";
}

export async function dispatchAlertNotifications(
  alerts: TriggeredAlertNotification[]
): Promise<{
  emailed: number;
  whatsappSent: number;
  whatsappProvider: "META_CLOUD_API" | "WEBHOOK" | "NONE";
  whatsappErrors: string[];
}> {
  const metaConfigured = isMetaWhatsAppCloudConfigured();
  const whatsappWebhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  const whatsappProvider: "META_CLOUD_API" | "WEBHOOK" | "NONE" = metaConfigured
    ? "META_CLOUD_API"
    : whatsappWebhookUrl
    ? "WEBHOOK"
    : "NONE";

  if (!alerts.length) {
    return { emailed: 0, whatsappSent: 0, whatsappProvider, whatsappErrors: [] };
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.ALERT_FROM_EMAIL?.trim() || "Sing Viagens <contato@singviagens.com.br>";
  const whatsappToken = process.env.WHATSAPP_WEBHOOK_TOKEN?.trim();

  let emailed = 0;
  let whatsappSent = 0;
  const whatsappErrors: string[] = [];

  for (const alert of alerts) {
    const formattedPrice = `R$ ${Number(alert.newLowestPrice).toLocaleString("pt-BR")}`;
    const prevText = alert.previousLowestPrice
      ? ` (antes R$ ${Number(alert.previousLowestPrice).toLocaleString("pt-BR")})`
      : "";
    const routeLabel = `${alert.originIata} → ${alert.destinationIata}`;
    const datesLabel = formatAlertDateRangePt(alert);
    const eventLabel = alert.showOrEventName?.trim() || "seu evento";
    const customerFirst = (alert.customerName || "Viajante").trim().split(/\s+/)[0];

    const message = `Olá, ${customerFirst}! Boa notícia da Sing Turismo: a passagem ${routeLabel} (${datesLabel}) para ${eventLabel} baixou para ${formattedPrice}${prevText}. Acesse https://www.singviagens.com.br/pesquisa ou responda aqui para garantirmos a emissão.`;

    if (resendKey && alert.customerEmail) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [alert.customerEmail],
            subject: `⚡ Tarifa Baixou: ${routeLabel} por ${formattedPrice}`,
            text: message,
          }),
        });
        if (res.ok) emailed += 1;
      } catch (err) {
        console.warn("[AlertNotifier] Falha ao enviar e-mail:", err);
      }
    }

    // Prioridade 1: WhatsApp Business Cloud API Oficial (Meta)
    if (metaConfigured && alert.customerWhatsapp) {
      const metaRes = await sendMetaWhatsAppTemplate({
        toPhone: alert.customerWhatsapp,
        bodyParameters: [
          customerFirst,
          routeLabel,
          datesLabel,
          formattedPrice,
          eventLabel,
        ],
      });
      if (metaRes.ok) {
        whatsappSent += 1;
      } else {
        const msg = metaRes.error || "Erro desconhecido na Meta Cloud API";
        whatsappErrors.push(`${alert.id}: ${msg}`);
        console.warn("[AlertNotifier] Falha Meta WhatsApp Cloud API:", msg);
      }
      continue;
    }

    // Prioridade 2: Webhook genérico (n8n / Make / Evolution / Z-API)
    if (whatsappWebhookUrl && alert.customerWhatsapp) {
      try {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (whatsappToken) {
          headers.Authorization = `Bearer ${whatsappToken}`;
        }
        const res = await fetch(whatsappWebhookUrl, {
          method: "POST",
          headers,
          body: JSON.stringify({
            alertId: alert.id,
            phone: alert.customerWhatsapp.replace(/\D/g, ""),
            customerName: alert.customerName,
            showOrEventName: eventLabel,
            originIata: alert.originIata,
            destinationIata: alert.destinationIata,
            targetDepartureDate: alert.targetDepartureDate || "",
            targetReturnDate: alert.targetReturnDate || "",
            previousLowestPrice: alert.previousLowestPrice,
            newLowestPrice: alert.newLowestPrice,
            message,
          }),
        });
        if (res.ok) whatsappSent += 1;
      } catch (err) {
        console.warn("[AlertNotifier] Falha ao enviar WhatsApp webhook:", err);
      }
    }
  }

  return { emailed, whatsappSent, whatsappProvider, whatsappErrors };
}

export interface OrderConfirmationNotificationInput {
  orderId: string;
  pnr: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string;
  airline: string;
  flightCode: string;
  baggageSummary?: string;
  passengersSummary: string;
  totalAmountBrl: number;
  savingsAmountBrl: number;
  status: "CONFIRMADO" | "EM_EMISSAO" | "CANCELADO";
}

/**
 * Envia confirmação transacional de pedido / Voucher HTML via Resend e/ou Webhook WhatsApp.
 */
export async function sendOrderConfirmationNotifications(
  order: OrderConfirmationNotificationInput
): Promise<{ emailed: boolean; whatsappSent: boolean }> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.ALERT_FROM_EMAIL?.trim() || "Sing Viagens <contato@singviagens.com.br>";
  const whatsappWebhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  const whatsappToken = process.env.WHATSAPP_WEBHOOK_TOKEN?.trim();

  const formattedTotal = `R$ ${Number(order.totalAmountBrl).toLocaleString("pt-BR")}`;
  const formattedSavings = `R$ ${Number(order.savingsAmountBrl).toLocaleString("pt-BR")}`;
  const statusLabel =
    order.status === "CONFIRMADO"
      ? "Confirmado"
      : order.status === "EM_EMISSAO"
      ? "Aguardando Pagamento / Em Emissão"
      : "Cancelado";

  const baggageDisclosure = formatStandardBaggageDisclosure(order.baggageSummary);
  const plainMessage = `Olá, ${order.customerName}! Seu pedido Sing Viagens (${order.pnr}) foi registrado.\nTrecho: ${order.origin} → ${order.destination} (${order.departureDate}${order.returnDate ? ` a ${order.returnDate}` : ""})\nVoo: ${order.airline} ${order.flightCode}\nPassageiros: ${order.passengersSummary}\nBagagem: ${baggageDisclosure}\nTotal: ${formattedTotal} (Economia: ${formattedSavings})\nStatus: ${statusLabel}\nAcesse seu voucher completo em https://www.singviagens.com.br/conta`;

  const htmlVoucher = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;">
      <div style="background:#09090B;color:#ffffff;padding:24px;">
        <div style="font-size:11px;letter-spacing:2px;color:#BD9472;text-transform:uppercase;font-weight:700;">Sing Viagens e Turismo</div>
        <h1 style="margin:8px 0 0;font-size:22px;">Reserva ${order.pnr} • ${statusLabel}</h1>
      </div>
      <div style="padding:24px;color:#18181b;line-height:1.5;">
        <p>Olá, <strong>${order.customerName}</strong>!</p>
        <p>Recebemos o seu pedido de passagem aérea com segurança. Confira o resumo do seu bilhete:</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;background:#fafafa;border-radius:8px;">
          <tr><td style="padding:8px 12px;color:#71717a;">Localizador (PNR)</td><td style="padding:8px 12px;font-weight:700;">${order.pnr}</td></tr>
          <tr><td style="padding:8px 12px;color:#71717a;">Trecho</td><td style="padding:8px 12px;font-weight:700;">${order.origin} → ${order.destination}</td></tr>
          <tr><td style="padding:8px 12px;color:#71717a;">Datas</td><td style="padding:8px 12px;">${order.departureDate}${order.returnDate ? ` até ${order.returnDate}` : " (Somente ida)"}</td></tr>
          <tr><td style="padding:8px 12px;color:#71717a;">Companhia / Voo</td><td style="padding:8px 12px;">${order.airline} • ${order.flightCode}</td></tr>
          <tr><td style="padding:8px 12px;color:#71717a;">Passageiros</td><td style="padding:8px 12px;">${order.passengersSummary}</td></tr>
          <tr><td style="padding:8px 12px;color:#71717a;">Franquia de Bagagem</td><td style="padding:8px 12px;font-weight:600;">${baggageDisclosure}</td></tr>
          <tr><td style="padding:8px 12px;color:#71717a;">Valor Total</td><td style="padding:8px 12px;font-weight:700;color:#1E7E5A;">${formattedTotal} (Economia de ${formattedSavings})</td></tr>
        </table>
        <p style="font-size:13px;color:#52525b;">Você pode acompanhar a linha do tempo de emissão e baixar seu Voucher PDF a qualquer momento em <a href="https://www.singviagens.com.br/conta" style="color:#BD9472;font-weight:700;">Minha Conta</a>.</p>
      </div>
    </div>
  `;

  let emailed = false;
  let whatsappSent = false;

  if (resendKey && order.customerEmail) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [order.customerEmail],
          subject: `✈️ Voucher Sing Viagens • ${order.origin} → ${order.destination} (PNR ${order.pnr})`,
          text: plainMessage,
          html: htmlVoucher,
        }),
      });
      emailed = res.ok;
    } catch (err) {
      console.warn("[OrderNotifier] Falha ao enviar e-mail:", err);
    }
  }

  if (whatsappWebhookUrl && order.customerPhone) {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (whatsappToken) {
        headers.Authorization = `Bearer ${whatsappToken}`;
      }
      const res = await fetch(whatsappWebhookUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          type: "ORDER_CONFIRMATION",
          orderId: order.orderId,
          pnr: order.pnr,
          phone: order.customerPhone.replace(/\D/g, ""),
          customerName: order.customerName,
          message: plainMessage,
        }),
      });
      whatsappSent = res.ok;
    } catch (err) {
      console.warn("[OrderNotifier] Falha ao enviar WhatsApp:", err);
    }
  }

  return { emailed, whatsappSent };
}

export interface ApiOnboardingEmailInput {
  adminName: string;
  adminEmail: string;
  adminPhone: string;
  membersCount: number;
  onboardingUrl: string;
  externalSource?: string;
}

/**
 * Envia e-mail (via Resend) e aviso opcional no WhatsApp para o usuário administrador
 * cadastrado via API externa, com link seguro para definir senha ou vincular Google / ID Apple.
 */
export async function sendApiOnboardingNotifications(
  input: ApiOnboardingEmailInput
): Promise<{
  emailed: boolean;
  whatsappSent: boolean;
  whatsappDeepLink: string;
}> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.ALERT_FROM_EMAIL?.trim() || "Sing Viagens <contato@singviagens.com.br>";
  const whatsappWebhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  const whatsappToken = process.env.WHATSAPP_WEBHOOK_TOKEN?.trim();

  const cleanDigits = input.adminPhone.replace(/\D/g, "");
  const e164Digits =
    cleanDigits.length === 10 || cleanDigits.length === 11
      ? `55${cleanDigits}`
      : cleanDigits;

  const plainMessage =
    `Olá, ${input.adminName}! Sua conta na Sing Viagens foi pré-cadastrada com ${input.membersCount} integrante(s) pronto(s) para emissão de passagens.\n\n` +
    `Para ativar seu acesso (definir sua senha ou vincular com Google / ID Apple), acesse o link seguro abaixo (válido por 72h):\n${input.onboardingUrl}\n\n` +
    `Qualquer dúvida, nossa equipe está à disposição pelo WhatsApp.`;

  const whatsappDeepLink = `https://wa.me/${e164Digits}?text=${encodeURIComponent(
    plainMessage
  )}`;

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;">
      <div style="background:#0E1B24;color:#ffffff;padding:24px;">
        <div style="font-size:11px;letter-spacing:2px;color:#BD9472;text-transform:uppercase;font-weight:700;">Sing Viagens e Turismo</div>
        <h1 style="margin:8px 0 0;font-size:22px;">Ative seu acesso e gerencie suas passagens</h1>
      </div>
      <div style="padding:24px;color:#18181b;line-height:1.6;">
        <p>Olá, <strong>${input.adminName}</strong>!</p>
        <p>Sua conta de administrador do grupo foi criada via integração com <strong>${input.membersCount} passageiro(s) frequente(s)</strong> já cadastrado(s) e pronto(s) para emissão.</p>
        <p>Clique no botão abaixo para <strong>definir sua senha</strong> ou <strong>vincular sua conta Google / ID Apple</strong> com 1 clique:</p>
        <div style="margin:24px 0;text-align:center;">
          <a href="${input.onboardingUrl}" style="display:inline-block;background:#BD9472;color:#0E1B24;text-decoration:none;font-weight:800;padding:14px 26px;border-radius:12px;font-size:14px;">
            Ativar Minha Conta Sing Viagens →
          </a>
        </div>
        <p style="font-size:12px;color:#71717a;">Link direto (válido por 72 horas): <a href="${input.onboardingUrl}" style="color:#172C3B;">${input.onboardingUrl}</a></p>
      </div>
    </div>
  `;

  let emailed = false;
  let whatsappSent = false;

  if (resendKey && input.adminEmail) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [input.adminEmail],
          subject: "✈️ Sing Viagens — Ative sua conta (defina senha ou vincule Google/Apple)",
          text: plainMessage,
          html: htmlBody,
        }),
      });
      emailed = res.ok;
    } catch (err) {
      console.warn("[ApiOnboardingNotifier] Falha ao enviar e-mail:", err);
    }
  }

  if (whatsappWebhookUrl && e164Digits) {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (whatsappToken) {
        headers.Authorization = `Bearer ${whatsappToken}`;
      }
      const res = await fetch(whatsappWebhookUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          type: "API_USER_ONBOARDING",
          phone: e164Digits,
          customerName: input.adminName,
          email: input.adminEmail,
          onboardingUrl: input.onboardingUrl,
          membersCount: input.membersCount,
          externalSource: input.externalSource || "partner_api",
          message: plainMessage,
        }),
      });
      whatsappSent = res.ok;
    } catch (err) {
      console.warn("[ApiOnboardingNotifier] Falha ao enviar WhatsApp:", err);
    }
  }

  return { emailed, whatsappSent, whatsappDeepLink };
}

export interface ApiSearchWhatsAppInput {
  adminName?: string;
  targetWhatsappPhone: string;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string;
  tripType: "ROUND_TRIP" | "ONE_WAY";
  passengersSummary: string;
  cabinClass: string;
  outboundTop: Array<{
    airline: string;
    flightNumber: string;
    departureTime: string;
    arrivalTime: string;
    stops: number;
    singPerPax: number;
    singTotal: number;
    airlineDirectTotal: number;
    savingsTotal: number;
  }>;
  returnTop: Array<{
    airline: string;
    flightNumber: string;
    departureTime: string;
    arrivalTime: string;
    stops: number;
    singPerPax: number;
    singTotal: number;
    airlineDirectTotal: number;
    savingsTotal: number;
  }>;
  searchUrl: string;
}

/**
 * Monta o resumo estruturado da pesquisa automática via API e envia no WhatsApp
 * do administrador (via WHATSAPP_WEBHOOK_URL) retornando também o texto e deep-link wa.me.
 */
export async function sendApiSearchResultsToAdminWhatsApp(
  input: ApiSearchWhatsAppInput
): Promise<{
  whatsappSent: boolean;
  targetPhone: string;
  formattedMessage: string;
  whatsappDeepLink: string;
}> {
  const cleanDigits = String(input.targetWhatsappPhone || "").replace(/\D/g, "");
  const e164Digits =
    cleanDigits.length === 10 || cleanDigits.length === 11
      ? `55${cleanDigits}`
      : cleanDigits;

  const fmt = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;

  const lines: string[] = [
    `✈️ *Cotação Sing Viagens — ${input.origin} → ${input.destination}*`,
    `📅 Ida: *${input.departureDate}*${
      input.tripType === "ROUND_TRIP" && input.returnDate
        ? ` | Volta: *${input.returnDate}*`
        : " (Somente Ida)"
    }`,
    `👥 ${input.passengersSummary} • Cabine: ${input.cabinClass}`,
    "",
  ];

  if (input.outboundTop.length > 0) {
    lines.push(`🛫 *Melhores opções de IDA (${input.origin} → ${input.destination}):*`);
    input.outboundTop.slice(0, 3).forEach((o, i) => {
      const stopTxt = o.stops === 0 ? "Direto" : `${o.stops} parada(s)`;
      lines.push(
        `${i + 1}. ${o.airline} (${o.flightNumber}) • ${o.departureTime}-${o.arrivalTime} (${stopTxt}) → *${fmt(o.singPerPax)}/pax* (Total: ${fmt(o.singTotal)} | Cia: ${fmt(o.airlineDirectTotal)})`
      );
    });
    lines.push("");
  }

  if (input.tripType === "ROUND_TRIP" && input.returnTop.length > 0) {
    lines.push(`🛬 *Melhores opções de VOLTA (${input.destination} → ${input.origin}):*`);
    input.returnTop.slice(0, 3).forEach((o, i) => {
      const stopTxt = o.stops === 0 ? "Direto" : `${o.stops} parada(s)`;
      lines.push(
        `${i + 1}. ${o.airline} (${o.flightNumber}) • ${o.departureTime}-${o.arrivalTime} (${stopTxt}) → *${fmt(o.singPerPax)}/pax* (Total: ${fmt(o.singTotal)} | Cia: ${fmt(o.airlineDirectTotal)})`
      );
    });
    lines.push("");
  }

  if (input.outboundTop.length > 0) {
    const bestOut = input.outboundTop[0];
    const bestRet = input.tripType === "ROUND_TRIP" ? input.returnTop[0] : undefined;
    const combinedSing = bestOut.singTotal + (bestRet?.singTotal || 0);
    const combinedCia = bestOut.airlineDirectTotal + (bestRet?.airlineDirectTotal || 0);
    const combinedSavings = Math.max(0, combinedCia - combinedSing);
    lines.push(
      `💰 *Melhor combinação:* *${fmt(combinedSing)}* (Cia: ${fmt(combinedCia)} • *Economia de ${fmt(combinedSavings)}*)`
    );
  }

  lines.push(`🔗 Ver e emitir online: ${input.searchUrl}`);

  const formattedMessage = lines.join("\n");
  const whatsappDeepLink = e164Digits
    ? `https://wa.me/${e164Digits}?text=${encodeURIComponent(formattedMessage)}`
    : "";

  const whatsappWebhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  const whatsappToken = process.env.WHATSAPP_WEBHOOK_TOKEN?.trim();
  let whatsappSent = false;

  if (whatsappWebhookUrl && e164Digits) {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (whatsappToken) {
        headers.Authorization = `Bearer ${whatsappToken}`;
      }
      const res = await fetch(whatsappWebhookUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          type: "API_FLIGHT_SEARCH_QUOTE",
          phone: e164Digits,
          adminName: input.adminName || "Administrador",
          origin: input.origin,
          destination: input.destination,
          departureDate: input.departureDate,
          returnDate: input.returnDate || null,
          tripType: input.tripType,
          message: formattedMessage,
          searchUrl: input.searchUrl,
        }),
      });
      whatsappSent = res.ok;
    } catch (err) {
      console.warn("[ApiSearchWhatsApp] Falha ao enviar WhatsApp webhook:", err);
    }
  }

  return {
    whatsappSent,
    targetPhone: e164Digits,
    formattedMessage,
    whatsappDeepLink,
  };
}

export interface NewDemandTeamAlertInput {
  id: string;
  customerName: string;
  customerPhone: string;
  originCity: string;
  destinationCity: string;
  airline: string;
  flightCode: string;
  departureDate: string;
  returnDate?: string;
  outboundDepartureTime?: string;
  outboundArrivalTime?: string;
  baggageSummary?: string;
  passengersCount: number;
  totalMilesRequired: number;
  singTotalPrice: number;
}

/**
 * Envia alerta instantâneo para a equipe (Telegram Bot e/ou WhatsApp Webhook)
 * assim que uma nova solicitação de viagem entra em SOLICITACAO_PENDENTE.
 */
export async function notifyTeamNewTravelDemand(
  demand: NewDemandTeamAlertInput
): Promise<{ telegramSent: boolean; whatsappSent: boolean }> {
  const siteBase = (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
  ).replace(/\/+$/, "");
  const crmUrl = `${siteBase}/admin/crm`;
  const fmtBrl = (v: number) =>
    Number(v || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });

  const timeInfo =
    demand.outboundDepartureTime && demand.outboundArrivalTime
      ? ` (${demand.outboundDepartureTime}→${demand.outboundArrivalTime})`
      : "";

  const text = [
    `🚨 *NOVA DEMANDA DE VIAGEM — SING VIAGENS*`,
    `Protocolo: \`${demand.id}\` • Status: *Solicitação Pendente*`,
    ``,
    `🛫 *Trecho:* ${demand.originCity} → ${demand.destinationCity}`,
    `🏢 *Cia / Voo:* ${demand.airline} • ${demand.flightCode}`,
    `📅 *Ida:* ${demand.departureDate}${timeInfo}${
      demand.returnDate ? ` | *Volta:* ${demand.returnDate}` : " (Somente Ida)"
    }`,
    `👥 *Passageiros:* ${demand.passengersCount} | 🪙 *Milhas:* ${Number(
      demand.totalMilesRequired || 0
    ).toLocaleString("pt-BR")}`,
    `🧳 *Bagagem:* ${formatStandardBaggageDisclosure(demand.baggageSummary)}`,
    `👤 *Cliente:* ${demand.customerName} (${demand.customerPhone})`,
    `💰 *Valor Estimado:* ${fmtBrl(demand.singTotalPrice)}`,
    ``,
    `👉 Atender agora no CRM: ${crmUrl}`,
  ].join("\n");

  let telegramSent = false;
  let whatsappSent = false;

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const rawChatIds =
    process.env.TELEGRAM_ALERTS_CHAT_ID?.trim() ||
    process.env.TELEGRAM_ALLOWED_USER_IDS?.trim() ||
    "";
  const chatIds = rawChatIds
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);

  if (botToken && chatIds.length > 0) {
    for (const chatId of chatIds) {
      try {
        const res = await fetch(
          `https://api.telegram.org/bot${botToken}/sendMessage`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              text,
              parse_mode: "Markdown",
            }),
          }
        );
        if (res.ok) telegramSent = true;
      } catch (err) {
        console.warn("[NewDemandAlert] Falha ao enviar Telegram:", err);
      }
    }
  }

  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  const webhookToken = process.env.WHATSAPP_WEBHOOK_TOKEN?.trim();
  const teamPhone = (
    process.env.SING_TEAM_WHATSAPP?.trim() ||
    process.env.SING_ADMIN_WHATSAPP?.trim() ||
    ""
  ).replace(/\D/g, "");

  if (webhookUrl && teamPhone) {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (webhookToken) headers.Authorization = `Bearer ${webhookToken}`;
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          type: "NEW_TRAVEL_DEMAND_ALERT",
          phone: teamPhone.length <= 11 ? `55${teamPhone}` : teamPhone,
          orderId: demand.id,
          crmUrl,
          message: text,
        }),
      });
      whatsappSent = res.ok;
    } catch (err) {
      console.warn("[NewDemandAlert] Falha ao enviar WhatsApp:", err);
    }
  }

  return { telegramSent, whatsappSent };
}

/**
 * Notifica instantaneamente a equipe (Telegram e/ou WhatsApp) quando um pagamento PIX
 * é confirmado automaticamente pelo Webhook do gateway, movendo a demanda para PAGAMENTO_REALIZADO.
 */
export async function notifyTeamPaymentConfirmed(input: {
  id: string;
  pnr?: string;
  customerName: string;
  originCity?: string;
  destinationCity?: string;
  amountBrl: number;
  provider?: string;
}): Promise<{ telegramSent: boolean; whatsappSent: boolean }> {
  const siteBase = (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
  ).replace(/\/+$/, "");
  const crmUrl = `${siteBase}/admin/crm?demandId=${encodeURIComponent(input.id)}`;
  const fmtBrl = (v: number) =>
    Number(v || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });

  const text = [
    `💸 *PIX CONFIRMADO AUTOMATICAMENTE — SING VIAGENS*`,
    `Protocolo: \`${input.id}\`${input.pnr && input.pnr !== "AGUARDANDO" ? ` • PNR: *${input.pnr}*` : ""}`,
    `Status atualizado automaticamente para: *Pagamento Realizado* ✅`,
    ``,
    `👤 *Cliente:* ${input.customerName}`,
    ...(input.originCity && input.destinationCity
      ? [`🛫 *Trecho:* ${input.originCity} → ${input.destinationCity}`]
      : []),
    `💰 *Valor Recebido:* *${fmtBrl(input.amountBrl)}* (${input.provider || "Mercado Pago"})`,
    ``,
    `👉 Liberar/enviar bilhetes agora: ${crmUrl}`,
  ].join("\n");

  let telegramSent = false;
  let whatsappSent = false;

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const rawChatIds =
    process.env.TELEGRAM_ALERTS_CHAT_ID?.trim() ||
    process.env.TELEGRAM_ALLOWED_USER_IDS?.trim() ||
    "";
  const chatIds = rawChatIds
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);

  if (botToken && chatIds.length > 0) {
    for (const chatId of chatIds) {
      try {
        const res = await fetch(
          `https://api.telegram.org/bot${botToken}/sendMessage`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              text,
              parse_mode: "Markdown",
            }),
          }
        );
        if (res.ok) telegramSent = true;
      } catch (err) {
        console.warn("[PaymentConfirmedAlert] Falha ao enviar Telegram:", err);
      }
    }
  }

  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  const webhookToken = process.env.WHATSAPP_WEBHOOK_TOKEN?.trim();
  const teamPhone = (
    process.env.SING_TEAM_WHATSAPP?.trim() ||
    process.env.SING_ADMIN_WHATSAPP?.trim() ||
    ""
  ).replace(/\D/g, "");

  if (webhookUrl && teamPhone) {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (webhookToken) headers.Authorization = `Bearer ${webhookToken}`;
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          type: "PIX_PAYMENT_CONFIRMED_ALERT",
          phone: teamPhone.length <= 11 ? `55${teamPhone}` : teamPhone,
          orderId: input.id,
          crmUrl,
          message: text,
        }),
      });
      whatsappSent = res.ok;
    } catch (err) {
      console.warn("[PaymentConfirmedAlert] Falha ao enviar WhatsApp:", err);
    }
  }

  return { telegramSent, whatsappSent };
}
