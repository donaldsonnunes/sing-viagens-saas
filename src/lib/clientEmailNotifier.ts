/**
 * E-mails transacionais automáticos para o CLIENTE (via Resend):
 * 1. Solicitação recebida (Checkout / Cotação Assistida)
 * 2. Pagamento confirmado (PIX / Cartão / CRM)
 * 3. Passagem emitida com Localizador (PNR) + Link VIP /acompanhar/[token]
 */

import { formatStandardBaggageDisclosure } from "@/lib/flightEngine";

export interface ClientOrderEmailInput {
  orderId: string;
  customerName?: string;
  customerEmail?: string;
  origin?: string;
  originCity?: string;
  destination?: string;
  destinationCity?: string;
  departureDate?: string;
  returnDate?: string;
  airline?: string;
  flightCode?: string;
  returnAirline?: string;
  returnFlightCode?: string;
  outboundDepartureTime?: string;
  outboundArrivalTime?: string;
  returnDepartureTime?: string;
  returnArrivalTime?: string;
  baggageSummary?: string;
  pnr?: string;
  amountBrl?: number | null;
  passengersSummary?: string;
  passengersDetails?: Array<Record<string, any>>;
  trackingToken?: string;
}

export interface BuiltClientEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

const WHATSAPP_DISPLAY = "(48) 99180-7905";
const WHATSAPP_URL = "https://wa.me/5548991807905";

function fmtBRL(value?: number | null): string {
  return Number(value || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function fmtDatePt(iso?: string | null): string {
  const clean = String(iso || "").trim().slice(0, 10);
  const parts = clean.split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : clean || "—";
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getSiteUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
  ).replace(/\/+$/, "");
}

function isValidRecipientEmail(email?: string): boolean {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return false;
  if (clean.endsWith("@singviagens.local") || clean.endsWith("@example.com")) return false;
  return true;
}

function buildTrackingUrl(trackingToken?: string): string {
  const siteUrl = getSiteUrl();
  return trackingToken
    ? `${siteUrl}/acompanhar/${encodeURIComponent(trackingToken)}`
    : `${siteUrl}/conta`;
}

function buildFirstName(fullName?: string): string {
  return String(fullName || "Viajante").trim().split(/\s+/)[0] || "Viajante";
}

function wrapEmailShell(params: {
  badge: string;
  badgeColor: string;
  title: string;
  subtitle: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaUrl: string;
}): string {
  return `
  <div style="font-family:Inter,Arial,sans-serif;max-width:640px;margin:0 auto;background:#f8fafc;padding:24px;color:#0f172a;">
    <div style="background:#0b0f19;color:#ffffff;padding:22px 24px;border-radius:16px 16px 0 0;">
      <div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:${params.badgeColor};font-weight:700;">
        Sing Viagens & Turismo • ${escapeHtml(params.badge)}
      </div>
      <h1 style="margin:8px 0 0;font-size:20px;line-height:1.3;">
        ${escapeHtml(params.title)}
      </h1>
      <div style="margin-top:6px;font-size:13px;color:#cbd5e1;">
        ${escapeHtml(params.subtitle)}
      </div>
    </div>

    <div style="background:#ffffff;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 16px 16px;padding:22px 24px;">
      ${params.bodyHtml}

      <div style="margin-top:22px;text-align:center;">
        <a href="${params.ctaUrl}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:12px 24px;border-radius:10px;">
          ${escapeHtml(params.ctaLabel)}
        </a>
      </div>

      <div style="margin-top:20px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;text-align:center;line-height:1.6;">
        Precisa de ajuda? Fale conosco pelo WhatsApp
        <a href="${WHATSAPP_URL}" style="color:#059669;font-weight:700;text-decoration:none;">${WHATSAPP_DISPLAY}</a>
        ou responda para <a href="mailto:contato@singviagens.com.br" style="color:#2563eb;text-decoration:none;">contato@singviagens.com.br</a>.
      </div>
    </div>
  </div>`;
}

export function buildClientRequestReceivedEmail(
  input: ClientOrderEmailInput
): BuiltClientEmail {
  const firstName = buildFirstName(input.customerName);
  const route = `${input.origin || input.originCity || "—"} → ${input.destination || input.destinationCity || "—"}`;
  const trackingUrl = buildTrackingUrl(input.trackingToken);
  const subject = `[Sing Viagens] Recebemos sua solicitação de passagem — ${route}`;

  const baggageDisclosure = formatStandardBaggageDisclosure(input.baggageSummary);

  const text = [
    `Olá, ${firstName}!`,
    ``,
    `Recebemos a sua solicitação de passagem na Sing Viagens e Turismo.`,
    `Pedido: ${input.orderId}`,
    `Rota: ${input.originCity || input.origin || "—"} → ${input.destinationCity || input.destination || "—"}`,
    `Ida: ${fmtDatePt(input.departureDate)} (${input.airline || "Cia aérea"} ${input.flightCode || ""})`,
    ...(input.returnDate
      ? [`Volta: ${fmtDatePt(input.returnDate)} (${input.returnAirline || input.airline || ""} ${input.returnFlightCode || ""})`]
      : []),
    `Franquia de bagagem: ${baggageDisclosure}`,
    ...(Number(input.amountBrl || 0) > 0 ? [`Valor estimado: ${fmtBRL(input.amountBrl)}`] : []),
    ``,
    `Nossa equipe já está validando a disponibilidade e em breve enviaremos os dados de pagamento e emissão.`,
    `Acompanhe sua viagem: ${trackingUrl}`,
    `WhatsApp Sing: ${WHATSAPP_DISPLAY}`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;">
      Olá, <strong>${escapeHtml(firstName)}</strong>! Recebemos sua solicitação e nossa equipe já está validando a tarifa selecionada para garantir a emissão com segurança.
    </p>
    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;font-size:13px;line-height:1.7;">
      <strong>Código do pedido:</strong> <span style="font-family:monospace;">${escapeHtml(input.orderId)}</span><br/>
      <strong>Trecho:</strong> ${escapeHtml(input.originCity || input.origin || "—")} → ${escapeHtml(input.destinationCity || input.destination || "—")}<br/>
      <strong>Ida:</strong> ${escapeHtml(fmtDatePt(input.departureDate))} — ${escapeHtml(input.airline || "—")} ${escapeHtml(input.flightCode || "")}<br/>
      ${
        input.returnDate
          ? `<strong>Volta:</strong> ${escapeHtml(fmtDatePt(input.returnDate))} — ${escapeHtml(input.returnAirline || input.airline || "—")} ${escapeHtml(input.returnFlightCode || "")}<br/>`
          : ""
      }
      ${input.passengersSummary ? `<strong>Passageiros:</strong> ${escapeHtml(input.passengersSummary)}<br/>` : ""}
      <strong>Franquia de bagagem:</strong> ${escapeHtml(baggageDisclosure)}<br/>
      ${Number(input.amountBrl || 0) > 0 ? `<strong>Valor total:</strong> <span style="color:#059669;font-weight:700;">${fmtBRL(input.amountBrl)}</span>` : ""}
    </div>
  `;

  const html = wrapEmailShell({
    badge: "Solicitação Recebida",
    badgeColor: "#38bdf8",
    title: `Recebemos seu pedido para ${route}`,
    subtitle: `Pedido ${input.orderId} • Em validação pela equipe Sing`,
    bodyHtml,
    ctaLabel: "Acompanhar minha viagem →",
    ctaUrl: trackingUrl,
  });

  return {
    to: String(input.customerEmail || "").trim().toLowerCase(),
    subject,
    text,
    html,
  };
}

export function buildClientPaymentConfirmedEmail(
  input: ClientOrderEmailInput
): BuiltClientEmail {
  const firstName = buildFirstName(input.customerName);
  const route = `${input.origin || input.originCity || "—"} → ${input.destination || input.destinationCity || "—"}`;
  const trackingUrl = buildTrackingUrl(input.trackingToken);
  const subject = `[Sing Viagens] Pagamento confirmado — Emissão em andamento (${route})`;

  const baggageDisclosure = formatStandardBaggageDisclosure(input.baggageSummary);

  const text = [
    `Olá, ${firstName}!`,
    ``,
    `Seu pagamento foi confirmado com sucesso!`,
    `Pedido: ${input.orderId}`,
    `Rota: ${input.originCity || input.origin || "—"} → ${input.destinationCity || input.destination || "—"}`,
    `Franquia de bagagem: ${baggageDisclosure}`,
    ...(Number(input.amountBrl || 0) > 0 ? [`Valor confirmado: ${fmtBRL(input.amountBrl)}`] : []),
    ``,
    `Agora estamos finalizando a emissão do seu bilhete junto à companhia aérea. Assim que sair o código localizador oficial (PNR), você receberá um novo e-mail automaticamente.`,
    `Acompanhe em tempo real: ${trackingUrl}`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;">
      Olá, <strong>${escapeHtml(firstName)}</strong>! Confirmamos o recebimento do seu pagamento e sua passagem já entrou na fila prioritária de emissão.
    </p>
    <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:14px 16px;font-size:13px;line-height:1.7;color:#065f46;">
      <strong>Status:</strong> Pagamento Confirmado ✓<br/>
      <strong>Pedido:</strong> <span style="font-family:monospace;">${escapeHtml(input.orderId)}</span><br/>
      <strong>Trecho:</strong> ${escapeHtml(input.originCity || input.origin || "—")} → ${escapeHtml(input.destinationCity || input.destination || "—")}<br/>
      <strong>Franquia de bagagem:</strong> ${escapeHtml(baggageDisclosure)}<br/>
      ${Number(input.amountBrl || 0) > 0 ? `<strong>Valor pago:</strong> ${fmtBRL(input.amountBrl)}` : ""}
    </div>
    <p style="margin:14px 0 0;font-size:13px;color:#475569;line-height:1.6;">
      Assim que o bilhete for emitido na companhia aérea, enviaremos o <strong>Código Localizador Oficial (PNR)</strong> diretamente para este e-mail.
    </p>
  `;

  const html = wrapEmailShell({
    badge: "Pagamento Confirmado",
    badgeColor: "#10b981",
    title: `Pagamento aprovado para ${route}`,
    subtitle: `Pedido ${input.orderId} • Emissão oficial em andamento`,
    bodyHtml,
    ctaLabel: "Acompanhar status da emissão →",
    ctaUrl: trackingUrl,
  });

  return {
    to: String(input.customerEmail || "").trim().toLowerCase(),
    subject,
    text,
    html,
  };
}

export function buildClientTicketIssuedEmail(
  input: ClientOrderEmailInput
): BuiltClientEmail {
  const firstName = buildFirstName(input.customerName);
  const route = `${input.origin || input.originCity || "—"} → ${input.destination || input.destinationCity || "—"}`;
  const pnr = String(input.pnr || "").trim().toUpperCase() || "DISPONÍVEL NO LINK";
  const trackingUrl = buildTrackingUrl(input.trackingToken);
  const subject = `[Sing Viagens] Passagem emitida! Localizador ${pnr} — ${route}`;

  const paxNames = Array.isArray(input.passengersDetails)
    ? input.passengersDetails
        .map((p: any) => p.fullName || `${p.firstName || ""} ${p.lastName || ""}`.trim())
        .filter(Boolean)
    : [];

  const baggageDisclosure = formatStandardBaggageDisclosure(input.baggageSummary);

  const text = [
    `Olá, ${firstName}! Boa viagem!`,
    ``,
    `Sua passagem aérea foi emitida com sucesso!`,
    `LOCALIZADOR OFICIAL (PNR): ${pnr}`,
    `Pedido: ${input.orderId}`,
    `Rota: ${input.originCity || input.origin || "—"} → ${input.destinationCity || input.destination || "—"}`,
    `Ida: ${fmtDatePt(input.departureDate)} — ${input.airline || "—"} ${input.flightCode || ""}`,
    ...(input.returnDate
      ? [`Volta: ${fmtDatePt(input.returnDate)} — ${input.returnAirline || input.airline || "—"} ${input.returnFlightCode || ""}`]
      : []),
    `Franquia de bagagem: ${baggageDisclosure}`,
    ...(paxNames.length > 0 ? [`Passageiros: ${paxNames.join(", ")}`] : []),
    ``,
    `Com este código localizador você já pode consultar sua reserva e fazer o check-in diretamente no app ou site da companhia aérea.`,
    `Acesse seu cartão VIP de embarque: ${trackingUrl}`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;">
      Olá, <strong>${escapeHtml(firstName)}</strong>! Tudo pronto para embarcar — sua passagem foi emitida oficialmente na companhia aérea.
    </p>
    <div style="background:#0f172a;color:#ffffff;border-radius:14px;padding:18px;text-align:center;margin-bottom:16px;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.2px;color:#94a3b8;font-weight:700;">
        Código Localizador Oficial (PNR)
      </div>
      <div style="font-size:28px;font-weight:900;letter-spacing:3px;font-family:monospace;color:#10b981;margin-top:4px;">
        ${escapeHtml(pnr)}
      </div>
      <div style="font-size:11px;color:#cbd5e1;margin-top:4px;">
        Use este código para check-in direto no site ou app da companhia aérea
      </div>
    </div>
    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;font-size:13px;line-height:1.7;">
      <strong>Trecho:</strong> ${escapeHtml(input.originCity || input.origin || "—")} → ${escapeHtml(input.destinationCity || input.destination || "—")}<br/>
      <strong>Ida:</strong> ${escapeHtml(fmtDatePt(input.departureDate))} — ${escapeHtml(input.airline || "—")} ${escapeHtml(input.flightCode || "")}<br/>
      ${
        input.returnDate
          ? `<strong>Volta:</strong> ${escapeHtml(fmtDatePt(input.returnDate))} — ${escapeHtml(input.returnAirline || input.airline || "—")} ${escapeHtml(input.returnFlightCode || "")}<br/>`
          : ""
      }
      <strong>Franquia de bagagem:</strong> ${escapeHtml(baggageDisclosure)}<br/>
      ${paxNames.length > 0 ? `<strong>Passageiros:</strong> ${escapeHtml(paxNames.join(", "))}` : ""}
    </div>
  `;

  const html = wrapEmailShell({
    badge: "Bilhete Emitido",
    badgeColor: "#10b981",
    title: `Sua passagem está emitida! (${route})`,
    subtitle: `Localizador ${pnr} • Pedido ${input.orderId}`,
    bodyHtml,
    ctaLabel: "Abrir meu painel VIP da viagem →",
    ctaUrl: trackingUrl,
  });

  return {
    to: String(input.customerEmail || "").trim().toLowerCase(),
    subject,
    text,
    html,
  };
}

async function dispatchViaResend(
  mail: BuiltClientEmail,
  label: string
): Promise<{ sent: boolean; reason?: string }> {
  if (!isValidRecipientEmail(mail.to)) {
    return { sent: false, reason: "INVALID_RECIPIENT_EMAIL" };
  }
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (!resendKey) {
    return { sent: false, reason: "RESEND_API_KEY_MISSING" };
  }
  const fromEmail =
    process.env.ALERT_FROM_EMAIL?.trim() || "Sing Viagens <contato@singviagens.com.br>";

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [mail.to],
        reply_to: "contato@singviagens.com.br",
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(`[Client Email:${label}] Resend HTTP ${res.status}: ${errText.slice(0, 220)}`);
      return { sent: false, reason: `HTTP_${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    console.warn(`[Client Email:${label}] Erro de rede:`, err);
    return { sent: false, reason: "NETWORK_ERROR" };
  }
}

export async function sendClientRequestReceivedEmail(
  input: ClientOrderEmailInput
): Promise<{ sent: boolean; reason?: string }> {
  return dispatchViaResend(buildClientRequestReceivedEmail(input), "REQUEST_RECEIVED");
}

export async function sendClientPaymentConfirmedEmail(
  input: ClientOrderEmailInput
): Promise<{ sent: boolean; reason?: string }> {
  return dispatchViaResend(buildClientPaymentConfirmedEmail(input), "PAYMENT_CONFIRMED");
}

export async function sendClientTicketIssuedEmail(
  input: ClientOrderEmailInput
): Promise<{ sent: boolean; reason?: string }> {
  return dispatchViaResend(buildClientTicketIssuedEmail(input), "TICKET_ISSUED");
}
