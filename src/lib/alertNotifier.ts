/**
 * Despachante automático de notificações quando um alerta de tarifa detecta queda.
 *
 * Variáveis opcionais de ambiente (Vercel):
 * - RESEND_API_KEY + ALERT_FROM_EMAIL (default: contato@singviagens.com.br): envia e-mail via Resend.
 * - WHATSAPP_WEBHOOK_URL + WHATSAPP_WEBHOOK_TOKEN (opcional): envia payload JSON para Evolution API / Z-API / n8n / Make.
 */

export interface TriggeredAlertNotification {
  id: string;
  customerName: string;
  customerWhatsapp: string;
  customerEmail: string;
  originIata: string;
  destinationIata: string;
  previousLowestPrice: number | null;
  newLowestPrice: number;
}

export async function dispatchAlertNotifications(
  alerts: TriggeredAlertNotification[]
): Promise<{ emailed: number; whatsappSent: number }> {
  if (!alerts.length) return { emailed: 0, whatsappSent: 0 };

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.ALERT_FROM_EMAIL?.trim() || "Sing Viagens <contato@singviagens.com.br>";
  const whatsappWebhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  const whatsappToken = process.env.WHATSAPP_WEBHOOK_TOKEN?.trim();

  let emailed = 0;
  let whatsappSent = 0;

  for (const alert of alerts) {
    const formattedPrice = `R$ ${Number(alert.newLowestPrice).toLocaleString("pt-BR")}`;
    const prevText = alert.previousLowestPrice
      ? ` (antes R$ ${Number(alert.previousLowestPrice).toLocaleString("pt-BR")})`
      : "";
    const message = `Olá, ${alert.customerName}! Boa notícia da Sing Viagens: o trecho ${alert.originIata} → ${alert.destinationIata} baixou para ${formattedPrice}${prevText}. Acesse https://www.singviagens.com.br/pesquisa ou responda aqui para garantirmos a emissão.`;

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
            subject: `⚡ Tarifa Baixou: ${alert.originIata} → ${alert.destinationIata} por ${formattedPrice}`,
            text: message,
          }),
        });
        if (res.ok) emailed += 1;
      } catch (err) {
        console.warn("[AlertNotifier] Falha ao enviar e-mail:", err);
      }
    }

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
            originIata: alert.originIata,
            destinationIata: alert.destinationIata,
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

  return { emailed, whatsappSent };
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

  const plainMessage = `Olá, ${order.customerName}! Seu pedido Sing Viagens (${order.pnr}) foi registrado.\nTrecho: ${order.origin} → ${order.destination} (${order.departureDate}${order.returnDate ? ` a ${order.returnDate}` : ""})\nVoo: ${order.airline} ${order.flightCode}\nPassageiros: ${order.passengersSummary}\nTotal: ${formattedTotal} (Economia: ${formattedSavings})\nStatus: ${statusLabel}\nAcesse seu voucher completo em https://www.singviagens.com.br/conta`;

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
