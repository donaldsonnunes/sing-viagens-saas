import { NextResponse } from "next/server";
import { requireAdminModule, requireAnyAdminModule } from "@/lib/authSession";
import {
  fetchDatabaseFromSupabase,
  generateTrackingToken,
  updateOrderCrmInSupabase,
  writeDb,
  type CrmAuditLogEntry,
} from "@/lib/db";
import { createPaymentIntent } from "@/lib/paymentGateway";
import { createAsaasPixCharge, isAsaasConfigured } from "@/lib/asaasGateway";
import {
  createRecebeAquiCheckout,
  isRecebeAquiConfigured,
} from "@/lib/recebeAquiGateway";
import { generateBacenPixPayload } from "@/lib/pixEmv";
import {
  buildCardPaymentWhatsAppMessage,
  calculateCardInstallmentOption,
} from "@/lib/cardInstallments";
import { listMilesSuppliers } from "@/lib/milesSuppliers";
import {
  ALL_DEMAND_STATUSES,
  buildAdminPaymentWhatsAppMessage,
  buildPassengerTicketWhatsAppMessage,
  DEMAND_STATUS_META,
  normalizeDemandStatus,
  type DemandStatus,
} from "@/lib/travelDemandCrm";
import {
  ALL_POST_SALE_EVENT_TYPES,
  computeAdjustedOrderFinancials,
  POST_SALE_EVENT_META,
  recalculateOrderPostSaleTotals,
  type PostSaleEventItem,
  type PostSaleEventType,
} from "@/lib/postSaleAdjustments";
import {
  sendPostSalePaymentConfirmedWhatsApp,
  sendPostSalePostTripNpsWhatsApp,
  sendPostSaleTicketIssuedWhatsApp,
} from "@/lib/postSaleWhatsApp";
import {
  buildCrmDemandNotificationEmail,
  sendCrmDemandCreatedEmail,
} from "@/lib/crmEmailNotifier";
import {
  sendClientPaymentConfirmedEmail,
  sendClientTicketIssuedEmail,
} from "@/lib/clientEmailNotifier";
import {
  isMetaWhatsAppCloudConfigured,
  sendMetaWhatsAppText,
} from "@/lib/whatsappCloudApi";
import { recordWhatsAppMessageInSupabase } from "@/lib/whatsappInboxDb";

async function dispatchWhatsAppWebhookIfConfigured(payload: {
  type: string;
  phone: string;
  message: string;
  orderId: string;
  pnr: string;
}): Promise<boolean> {
  if (!payload.phone) return false;

  // 1) Prioridade: API Oficial Meta Cloud API + gravação na Caixa de Entrada Unificada
  if (isMetaWhatsAppCloudConfigured()) {
    const metaRes = await sendMetaWhatsAppText({
      toPhone: payload.phone,
      body: payload.message,
    });
    await recordWhatsAppMessageInSupabase({
      metaMessageId: metaRes.messageId || null,
      phoneDigits: payload.phone,
      direction: "OUTBOUND",
      sourceChannel: "ADMIN_PANEL",
      messageType: "TEXT",
      bodyText: payload.message,
      deliveryStatus: metaRes.ok ? "SENT" : "FAILED",
      errorDetail: metaRes.error || "",
      linkedOrderId: payload.orderId,
      isReadByTeam: true,
    });
    if (metaRes.ok) {
      return true;
    }
  }

  // 2) Fallback: Webhook externo
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  const webhookToken = process.env.WHATSAPP_WEBHOOK_TOKEN?.trim();
  if (!webhookUrl) return false;
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (webhookToken) {
      headers.Authorization = `Bearer ${webhookToken}`;
    }
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch (err) {
    console.warn("[CRM WhatsApp Webhook] Falha ao enviar:", err);
    return false;
  }
}

export async function GET(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
  ]);
  if (errorResponse || !session) return errorResponse!;

  const [db, suppliers] = await Promise.all([
    fetchDatabaseFromSupabase(),
    listMilesSuppliers(false),
  ]);
  const demands = db.orders.map((o) => ({
    ...o,
    demandStatus: normalizeDemandStatus(o.demandStatus, o.status),
    finalAmountBrl:
      o.finalAmountBrl !== undefined && o.finalAmountBrl !== null
        ? Number(o.finalAmountBrl)
        : Number(o.singTotalPrice || 0),
    passengersCount:
      o.passengersCount ||
      (Array.isArray(o.passengersDetails) && o.passengersDetails.length > 0
        ? o.passengersDetails.length
        : 1),
    crmAuditLog: Array.isArray(o.crmAuditLog) ? o.crmAuditLog : [],
  }));

  const countsByStatus: Record<string, number> = {};
  for (const st of ALL_DEMAND_STATUSES) {
    countsByStatus[st] = demands.filter((d) => d.demandStatus === st).length;
  }

  return NextResponse.json({
    ok: true,
    demands,
    suppliers,
    countsByStatus,
    defaults: {
      pixKey: process.env.SING_PIX_KEY?.trim() || "",
      pixBeneficiary:
        process.env.SING_PIX_BENEFICIARY?.trim() || "Sing Viagens e Turismo Ltda",
      whatsappWebhookConfigured: Boolean(
        isMetaWhatsAppCloudConfigured() || process.env.WHATSAPP_WEBHOOK_URL?.trim()
      ),
      metaCloudConfigured: isMetaWhatsAppCloudConfigured(),
      recebeAquiConfigured: isRecebeAquiConfigured(),
      asaasConfigured: isAsaasConfigured(),
      mercadoPagoConfigured: Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN?.trim()),
      activePixGateway: isRecebeAquiConfigured()
        ? "RECEBEAQUI"
        : isAsaasConfigured()
        ? "ASAAS"
        : process.env.MERCADOPAGO_ACCESS_TOKEN?.trim()
        ? "MERCADOPAGO"
        : "EMV_BACEN",
      siteUrl: (
        process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
      ).replace(/\/+$/, ""),
      telegramAlertsConfigured: Boolean(
        process.env.TELEGRAM_BOT_TOKEN?.trim() &&
          (process.env.TELEGRAM_ALERTS_CHAT_ID?.trim() ||
            process.env.TELEGRAM_ALLOWED_USER_IDS?.trim())
      ),
    },
  });
}

export async function POST(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
    const action = String(body?.action || "UPDATE_DEMAND").toUpperCase();

    if (action === "SEND_TEST_EMAIL") {
      const simulatedOrder = {
        id: "ORD-TESTE-SIMULADO",
        customerName: session.name || "Donaldson Nunes",
        customerPhone: "(48) 99180-7905",
        userEmail: session.email || "contato@singviagens.com.br",
        customerCpf: "000.000.000-00",
        origin: "CNF",
        originCity: "Belo Horizonte (CNF)",
        destination: "MIA",
        destinationCity: "Miami (MIA)",
        tripType: "ROUND_TRIP",
        departureDate: "2027-03-25",
        returnDate: "2027-03-29",
        airline: "LATAM",
        flightCode: "LA8194",
        returnAirline: "LATAM",
        returnFlightCode: "LA8195",
        outboundDepartureTime: "22:15",
        outboundArrivalTime: "06:30",
        returnDepartureTime: "21:00",
        returnArrivalTime: "07:15",
        passengersCount: 2,
        passengersSummary: "2 Adultos",
        passengersDetails: [
          {
            fullName: session.name || "Donaldson Nunes",
            cpf: "000.000.000-00",
            birthDate: "1990-05-15",
            phone: "(48) 99180-7905",
          },
          {
            fullName: "Acompanhante Teste Sing",
            cpf: "111.111.111-11",
            birthDate: "1992-08-20",
            phone: "(48) 99180-7905",
          },
        ],
        totalMilesRequired: 148000,
        milesCostTotal: 3626,
        airlineDirectReferencePrice: 6890,
        singTotalPrice: 5490,
        singProfit: 1864,
        paymentMethod: "PIX",
        crmNotes:
          "E-mail de teste simulado disparado pelo painel /admin/crm (nenhum registro foi gravado no banco de dados).",
      };
      const preview = buildCrmDemandNotificationEmail(
        simulatedOrder,
        "Teste Simulado — Painel CRM"
      );
      const sendRes = await sendCrmDemandCreatedEmail(
        simulatedOrder,
        "Teste Simulado — Painel CRM"
      );
      return NextResponse.json({
        ok: sendRes.sent,
        sent: sendRes.sent,
        reason: sendRes.reason || null,
        to: preview.to,
        subject: preview.subject,
      });
    }

    if (action === "TEST_RECEBEAQUI_CHECKOUT") {
      const result = await createRecebeAquiCheckout({
        orderId: `TEST-RAQ-${Date.now()}`,
        amountBrl: 10.0,
        description: "Teste de Integração Sing Viagens — Cartão RecebeAqui",
        billingType: "CREDIT_CARD",
        installments: 3,
        customerName: session.name || "Teste Sing Viagens",
        customerEmail: session.email || "contato@singviagens.com.br",
      });
      return NextResponse.json({
        ok: result.ok,
        provider: result.provider,
        paymentId: result.paymentId,
        checkoutUrl: result.checkoutUrl,
        pixQrCode: result.pixQrCode,
        status: result.status,
        error: result.error || null,
        raw: result.raw || null,
      });
    }

    if (action === "TEST_PIX_EMV") {
      const pixKey = process.env.SING_PIX_KEY?.trim() || "";
      const beneficiary =
        process.env.SING_PIX_BENEFICIARY?.trim() || "Sing Viagens e Turismo Ltda";
      if (!pixKey) {
        return NextResponse.json({
          ok: false,
          error:
            "SING_PIX_KEY não está configurada nas variáveis de ambiente da Vercel.",
        });
      }
      const pixCopyPaste = generateBacenPixPayload({
        pixKey,
        merchantName: beneficiary,
        merchantCity: "SAO PAULO",
        amount: 1.0,
        txid: `TESTE${Date.now().toString().slice(-6)}`,
        description: "Teste PIX Sing Viagens",
      });
      return NextResponse.json({
        ok: true,
        provider: "EMV_BACEN",
        beneficiary,
        amountBrl: 1.0,
        pixCopyPaste,
      });
    }

    const orderId = String(body?.orderId || "").trim();

    if (!orderId) {
      return NextResponse.json(
        { error: "Informe o ID da demanda (orderId)." },
        { status: 400 }
      );
    }

    const db = await fetchDatabaseFromSupabase();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) {
      return NextResponse.json(
        { error: "Demanda de viagem não encontrada." },
        { status: 404 }
      );
    }

    if (action === "RECORD_POST_SALE_EVENT") {
      const rawType = String(body?.eventType || "REMARCACAO").trim().toUpperCase() as PostSaleEventType;
      const eventType: PostSaleEventType = ALL_POST_SALE_EVENT_TYPES.includes(rawType)
        ? rawType
        : "REMARCACAO";
      const description = String(body?.description || "").trim().slice(0, 500);
      const clientExtraFeeBrl = Math.max(0, Number(body?.clientExtraFeeBrl || 0));
      const clientRefundBrl = Math.max(0, Number(body?.clientRefundBrl || 0));
      const supplierAdjustmentBrl = Number(body?.supplierAdjustmentBrl || 0);
      const newPnr = String(body?.newPnr || "").trim().toUpperCase().slice(0, 12);
      const newDepartureDate = String(body?.newDepartureDate || "").trim();
      const newReturnDate = String(body?.newReturnDate || "").trim();
      const newFlightCode = String(body?.newFlightCode || "").trim().toUpperCase().slice(0, 20);

      if (
        !description &&
        clientExtraFeeBrl === 0 &&
        clientRefundBrl === 0 &&
        supplierAdjustmentBrl === 0 &&
        !newPnr &&
        !newDepartureDate
      ) {
        return NextResponse.json(
          { error: "Informe uma descrição ou algum valor/alteração para registrar a ocorrência." },
          { status: 400 }
        );
      }

      const nowIso = new Date().toISOString();
      const existingEvents: PostSaleEventItem[] = Array.isArray(order.postSaleEvents)
        ? [...order.postSaleEvents]
        : [];
      const newEvent: PostSaleEventItem = {
        id: `pse-${Date.now()}`,
        type: eventType,
        at: nowIso,
        actorEmail: session.email,
        actorName: session.name || session.email,
        description: description || POST_SALE_EVENT_META[eventType].label,
        clientExtraFeeBrl: Math.round(clientExtraFeeBrl * 100) / 100,
        clientRefundBrl: Math.round(clientRefundBrl * 100) / 100,
        supplierAdjustmentBrl: Number.isFinite(supplierAdjustmentBrl)
          ? Math.round(supplierAdjustmentBrl * 100) / 100
          : 0,
        ...(newPnr ? { newPnr } : {}),
        ...(newDepartureDate ? { newDepartureDate } : {}),
        ...(newReturnDate ? { newReturnDate } : {}),
        ...(newFlightCode ? { newFlightCode } : {}),
      };

      const nextEvents = [newEvent, ...existingEvents].slice(0, 30);
      const totals = recalculateOrderPostSaleTotals(nextEvents);
      const adjusted = computeAdjustedOrderFinancials({
        ...order,
        postSaleEvents: nextEvents,
        ...totals,
      });

      const existingLog: CrmAuditLogEntry[] = Array.isArray(order.crmAuditLog)
        ? [...order.crmAuditLog]
        : [];
      const impactParts: string[] = [];
      if (newEvent.clientExtraFeeBrl > 0)
        impactParts.push(`+R$ ${newEvent.clientExtraFeeBrl.toFixed(2)} taxa cliente`);
      if (newEvent.clientRefundBrl > 0)
        impactParts.push(`-R$ ${newEvent.clientRefundBrl.toFixed(2)} estorno cliente`);
      if (newEvent.supplierAdjustmentBrl !== 0)
        impactParts.push(
          `${newEvent.supplierAdjustmentBrl > 0 ? "+" : ""}R$ ${newEvent.supplierAdjustmentBrl.toFixed(2)} ajuste fornecedor`
        );
      if (newPnr) impactParts.push(`Novo PNR: ${newPnr}`);

      existingLog.unshift({
        at: nowIso,
        actorEmail: session.email,
        actorName: session.name,
        action: `POS_EMISSAO_${eventType}`,
        summary: `${POST_SALE_EVENT_META[eventType].label}: ${newEvent.description}${
          impactParts.length > 0 ? ` (${impactParts.join(" • ")})` : ""
        }. Lucro líquido ajustado: R$ ${adjusted.netProfitBrl.toFixed(2)}.`,
      });

      const patchRes = await updateOrderCrmInSupabase(order.id, {
        postSaleEvents: nextEvents,
        clientExtraFeeBrl: totals.clientExtraFeeBrl,
        clientRefundBrl: totals.clientRefundBrl,
        supplierAdjustmentBrl: totals.supplierAdjustmentBrl,
        singProfitAmount: adjusted.netProfitBrl,
        ...(newPnr ? { pnr: newPnr } : {}),
        ...(newDepartureDate ? { departureDate: newDepartureDate } : {}),
        ...(newReturnDate ? { returnDate: newReturnDate } : {}),
        ...(newFlightCode ? { flightCode: newFlightCode } : {}),
        lastUpdatedByEmail: session.email,
        crmAuditLog: existingLog.slice(0, 40),
      });

      if (!patchRes.ok) {
        return NextResponse.json(
          { error: patchRes.error || "Falha ao registrar ocorrência de pós-emissão." },
          { status: 500 }
        );
      }

      const updatedDemand = {
        ...order,
        postSaleEvents: nextEvents,
        clientExtraFeeBrl: totals.clientExtraFeeBrl,
        clientRefundBrl: totals.clientRefundBrl,
        supplierAdjustmentBrl: totals.supplierAdjustmentBrl,
        singProfitAmount: adjusted.netProfitBrl,
        ...(newPnr ? { pnr: newPnr } : {}),
        ...(newDepartureDate ? { departureDate: newDepartureDate } : {}),
        ...(newReturnDate ? { returnDate: newReturnDate } : {}),
        ...(newFlightCode ? { flightCode: newFlightCode } : {}),
        lastUpdatedByEmail: session.email,
        crmAuditLog: existingLog.slice(0, 40),
        updatedAt: nowIso,
      };

      return NextResponse.json({
        ok: true,
        demand: updatedDemand,
        adjustedFinancials: adjusted,
      });
    }

    if (action === "SEND_POST_SALE_WHATSAPP") {
      const stage = String(body?.stage || "").trim().toUpperCase();
      const nowIso = new Date().toISOString();
      let waResult;

      if (stage === "PAYMENT_CONFIRMED") {
        waResult = await sendPostSalePaymentConfirmedWhatsApp({
          orderId: order.id,
          pnr: order.pnr,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          origin: order.origin,
          destination: order.destination,
          originCity: order.originCity,
          destinationCity: order.destinationCity,
          amountBrl: Number(order.finalAmountBrl ?? order.singTotalPrice ?? 0),
          trackingToken: order.trackingToken,
        });
      } else if (stage === "TICKET_ISSUED") {
        if (!order.pnr || order.pnr === "AGUARDANDO") {
          return NextResponse.json(
            { error: "Preencha o Localizador Oficial (PNR) antes de enviar a confirmação do bilhete." },
            { status: 400 }
          );
        }
        waResult = await sendPostSaleTicketIssuedWhatsApp({
          orderId: order.id,
          pnr: order.pnr,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          origin: order.origin,
          destination: order.destination,
          originCity: order.originCity,
          destinationCity: order.destinationCity,
          departureDate: order.departureDate,
          airline: order.airline,
          flightCode: order.flightCode,
          trackingToken: order.trackingToken,
        });
      } else if (stage === "POST_TRIP_NPS") {
        waResult = await sendPostSalePostTripNpsWhatsApp({
          orderId: order.id,
          pnr: order.pnr,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          destinationCity: order.destinationCity || order.destination,
        });
      } else {
        return NextResponse.json({ error: "Etapa de pós-venda inválida." }, { status: 400 });
      }

      const patchFields: Record<string, any> = {};
      if (waResult.sent || body?.markSent) {
        if (stage === "PAYMENT_CONFIRMED") patchFields.paymentConfirmedWaSentAt = nowIso;
        if (stage === "TICKET_ISSUED") patchFields.ticketIssuedWaSentAt = nowIso;
        if (stage === "POST_TRIP_NPS") patchFields.postTripNpsSentAt = nowIso;
      }

      const existingLog: CrmAuditLogEntry[] = Array.isArray(order.crmAuditLog)
        ? [...order.crmAuditLog]
        : [];
      existingLog.unshift({
        at: nowIso,
        actorEmail: session.email,
        actorName: session.name,
        action: `POST_SALE_WA_${stage}`,
        summary: waResult.sent
          ? `Pós-venda (${stage}) disparado automaticamente via ${waResult.provider}.`
          : `Mensagem de pós-venda (${stage}) gerada para envio 1-clique no WhatsApp.`,
      });

      await updateOrderCrmInSupabase(order.id, {
        ...patchFields,
        crmAuditLog: existingLog.slice(0, 40),
      });

      return NextResponse.json({
        ok: true,
        demand: {
          ...order,
          ...patchFields,
          crmAuditLog: existingLog.slice(0, 40),
        },
        postSaleWhatsApp: waResult,
      });
    }

    if (action === "MARK_SELLER_PAID") {
      const nextPaid = body?.paid !== false;
      const nowIso = new Date().toISOString();
      const existingLog: CrmAuditLogEntry[] = Array.isArray(order.crmAuditLog)
        ? [...order.crmAuditLog]
        : [];
      existingLog.unshift({
        at: nowIso,
        actorEmail: session.email,
        actorName: session.name,
        action: nextPaid ? "VENDEDOR_PAGO" : "VENDEDOR_PAGAMENTO_REABERTO",
        summary: nextPaid
          ? `Pagamento ao vendedor (${order.milesSellerName || "Milhas"}) marcado como efetuado.`
          : `Pagamento ao vendedor reaberto para A Pagar.`,
      });
      const patchRes = await updateOrderCrmInSupabase(order.id, {
        milesSellerPaid: nextPaid,
        milesSellerPaidAt: nextPaid ? nowIso : null,
        lastUpdatedByEmail: session.email,
        crmAuditLog: existingLog.slice(0, 40),
      });
      if (!patchRes.ok) {
        return NextResponse.json(
          { error: patchRes.error || "Falha ao atualizar pagamento ao vendedor." },
          { status: 500 }
        );
      }
      return NextResponse.json({
        ok: true,
        demand: {
          ...order,
          milesSellerPaid: nextPaid,
          milesSellerPaidAt: nextPaid ? nowIso : null,
          lastUpdatedByEmail: session.email,
          crmAuditLog: existingLog.slice(0, 40),
        },
      });
    }

    if (action === "SEND_PASSENGER_TICKET_WHATSAPP") {
      const passengerIndex = Number(body?.passengerIndex ?? -1);
      const paxList = Array.isArray(order.passengersDetails)
        ? order.passengersDetails
        : [];
      const pax = paxList[passengerIndex];
      if (!pax) {
        return NextResponse.json(
          { error: "Passageiro não encontrado nesta demanda." },
          { status: 404 }
        );
      }
      if (!order.pnr || order.pnr === "AGUARDANDO") {
        return NextResponse.json(
          {
            error:
              "Preencha o Localizador Oficial (PNR) antes de enviar a passagem ao passageiro.",
          },
          { status: 400 }
        );
      }
      const msg = buildPassengerTicketWhatsAppMessage(order, pax);
      const webhookSent = await dispatchWhatsAppWebhookIfConfigured({
        type: "CRM_PASSENGER_TICKET",
        phone: msg.targetPhone,
        message: msg.formattedMessage,
        orderId: order.id,
        pnr: order.pnr,
      });
      return NextResponse.json({
        ok: true,
        whatsappDispatch: {
          whatsappSent: webhookSent,
          ...msg,
        },
      });
    }

    // Ação dedicada: Gerar PIX Dinâmico (Mercado Pago com baixa automática ou BACEN EMV Copia e Cola válido)
    if (action === "GENERATE_DYNAMIC_PIX") {
      const amountBrl = Number(
        body?.finalAmountBrl || order.finalAmountBrl || order.singTotalPrice || 0
      );
      const targetPnr =
        String(body?.pnr || order.pnr || "AGUARDANDO").trim().toUpperCase() ||
        "AGUARDANDO";
      const targetPixKey = String(
        body?.pixKey || order.pixKey || process.env.SING_PIX_KEY?.trim() || ""
      ).trim();
      const targetBeneficiary = String(
        body?.pixBeneficiary ||
          order.pixBeneficiary ||
          process.env.SING_PIX_BENEFICIARY?.trim() ||
          "Sing Viagens e Turismo Ltda"
      ).trim();

      if (!Number.isFinite(amountBrl) || amountBrl <= 0) {
        return NextResponse.json(
          { error: "Informe um Valor Final válido (maior que zero) para gerar o PIX." },
          { status: 400 }
        );
      }

      const trackingToken = order.trackingToken || generateTrackingToken();
      const siteBase = (
        process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
      ).replace(/\/+$/, "");
      const trackingUrl = `${siteBase}/acompanhar/${trackingToken}`;

      let pixCopyPaste = "";
      let pixQrCodeBase64: string | null = null;
      let pixPaymentId = order.id;
      let pixProvider = "EMV_BACEN";
      let pixExpiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

      // PIX: prioridade absoluta para Chave PIX Direta da Sing (EMV BACEN — TAXA ZERO).
      // Só recorre a gateway externo no PIX se nenhuma chave PIX direta estiver cadastrada.
      if (targetPixKey) {
        pixCopyPaste = generateBacenPixPayload({
          pixKey: targetPixKey,
          merchantName: targetBeneficiary,
          merchantCity: "SAO PAULO",
          amount: amountBrl,
          txid: targetPnr && targetPnr !== "AGUARDANDO" ? targetPnr : order.id,
          description: `Sing Viagens ${order.origin}-${order.destination}`,
        });
        pixProvider = "EMV_BACEN";
      } else if (isRecebeAquiConfigured()) {
        const raq = await createRecebeAquiCheckout({
          orderId: order.id,
          amountBrl,
          description: `Sing Viagens • ${order.origin}→${order.destination} (${order.id})`,
          billingType: "PIX",
          customerName: order.customerName || "Cliente Sing",
          customerEmail: order.userEmail || "",
          customerCpf: order.payerCpf || order.passengersDetails?.[0]?.cpf || "",
          customerPhone: order.customerPhone || "",
          callbackUrl: trackingUrl,
        });
        if (!raq.ok) {
          return NextResponse.json(
            { error: `RecebeAqui: ${raq.error || raq.status}` },
            { status: 502 }
          );
        }
        pixCopyPaste = raq.pixQrCode || raq.checkoutUrl || "";
        pixQrCodeBase64 = raq.pixQrCodeBase64 || null;
        pixPaymentId = raq.paymentId;
        pixProvider = "RECEBEAQUI";
      } else if (isAsaasConfigured()) {
        const asaasPix = await createAsaasPixCharge({
          orderId: order.id,
          amountBrl,
          description: `Sing Viagens • ${order.origin}→${order.destination} (${order.id})`,
          customerName: order.customerName || "Cliente Sing",
          customerEmail: order.userEmail || "",
          customerCpf: order.payerCpf || order.passengersDetails?.[0]?.cpf || "",
          customerPhone: order.customerPhone || "",
        });
        pixCopyPaste = asaasPix.pixCopyPaste;
        pixQrCodeBase64 = asaasPix.pixQrCodeBase64;
        pixPaymentId = asaasPix.paymentId;
        pixExpiresAt = asaasPix.expiresAt;
        pixProvider = "ASAAS";
      } else if (process.env.MERCADOPAGO_ACCESS_TOKEN?.trim()) {
        const intent = await createPaymentIntent({
          orderId: order.id,
          pnr: targetPnr,
          amount: amountBrl,
          description: `Sing Viagens • ${order.origin}→${order.destination} (${order.id})`,
          payerEmail: order.userEmail || "contato@singviagens.com.br",
          payerName: order.customerName || "Cliente Sing",
          payerCpf: order.payerCpf || "",
          paymentMethod: "PIX",
        });
        pixCopyPaste = intent.pixQrCode || "";
        pixQrCodeBase64 = intent.pixQrCodeBase64 || null;
        pixPaymentId = intent.paymentId;
        pixProvider = "MERCADOPAGO";
      } else {
        if (!targetPixKey) {
          return NextResponse.json(
            {
              error:
                "Informe a Chave PIX da Sing Viagens (ou configure ASAAS_API_KEY) para gerar o PIX Copia e Cola.",
            },
            { status: 400 }
          );
        }
        pixCopyPaste = generateBacenPixPayload({
          pixKey: targetPixKey,
          merchantName: targetBeneficiary,
          merchantCity: "SAO PAULO",
          amount: amountBrl,
          txid: order.id,
          description: `Sing ${order.origin}${order.destination}`,
        });
      }

      const nowIso = new Date().toISOString();
      const existingAudit: CrmAuditLogEntry[] = Array.isArray(order.crmAuditLog)
        ? [...order.crmAuditLog]
        : [];
      existingAudit.unshift({
        at: nowIso,
        actorEmail: session.email,
        actorName: session.name,
        action: "GENERATE_DYNAMIC_PIX",
        summary:
          pixProvider === "ASAAS"
            ? `PIX Dinâmico Asaas (#${pixPaymentId}) gerado no valor de R$ ${amountBrl.toFixed(2)}`
            : pixProvider === "MERCADOPAGO"
            ? `PIX Dinâmico Mercado Pago (#${pixPaymentId}) gerado no valor de R$ ${amountBrl.toFixed(2)}`
            : `PIX Copia e Cola BACEN (EMV) gerado no valor de R$ ${amountBrl.toFixed(2)}`,
      });

      const patchRes = await updateOrderCrmInSupabase(order.id, {
        trackingToken,
        finalAmountBrl: amountBrl,
        singTotalPrice: amountBrl,
        pixKey: targetPixKey,
        pixBeneficiary: targetBeneficiary,
        pixCopyPaste,
        pixPaymentId,
        pixQrCodeBase64,
        pixExpiresAt,
        pixProvider,
        lastUpdatedByEmail: session.email,
        crmAuditLog: existingAudit.slice(0, 40),
      });

      if (!patchRes.ok) {
        return NextResponse.json(
          { error: patchRes.error || "Falha ao salvar PIX gerado no banco." },
          { status: 500 }
        );
      }

      const updatedDemand = {
        ...order,
        trackingToken,
        finalAmountBrl: amountBrl,
        singTotalPrice: amountBrl,
        pixKey: targetPixKey,
        pixBeneficiary: targetBeneficiary,
        pixCopyPaste,
        pixPaymentId,
        pixQrCodeBase64,
        pixExpiresAt,
        pixProvider,
        lastUpdatedByEmail: session.email,
        crmAuditLog: existingAudit.slice(0, 40),
        updatedAt: nowIso,
      };

      return NextResponse.json({
        ok: true,
        demand: updatedDemand,
        pix: {
          provider: pixProvider,
          paymentId: pixPaymentId,
          pixCopyPaste,
          pixQrCodeBase64,
          expiresAt: pixExpiresAt,
          trackingToken,
          trackingUrl,
        },
      });
    }

    // Ação dedicada: Gerar Link de Pagamento no Cartão (1x-12x com Repasse Automático de Taxa / Gross-up)
    if (action === "GENERATE_CARD_LINK") {
      const netAmountBrl = Number(
        body?.finalAmountBrl || order.finalAmountBrl || order.singTotalPrice || 0
      );
      const installments = Math.max(
        1,
        Math.min(21, Math.round(Number(body?.installments) || 12))
      );
      const customFeePercent =
        body?.feePercent !== undefined && body?.feePercent !== ""
          ? Number(body.feePercent)
          : 0;
      const manualCardUrl = String(body?.manualCardUrl || "").trim();

      if (!Number.isFinite(netAmountBrl) || netAmountBrl <= 0) {
        return NextResponse.json(
          {
            error:
              "Informe um Valor Final válido (maior que zero) antes de gerar o link do cartão.",
          },
          { status: 400 }
        );
      }

      const calc = calculateCardInstallmentOption(
        netAmountBrl,
        Math.min(12, installments),
        customFeePercent
      );
      const trackingToken = order.trackingToken || generateTrackingToken();
      const siteBase = (
        process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
      ).replace(/\/+$/, "");
      const trackingUrl = `${siteBase}/acompanhar/${trackingToken}`;

      let cardCheckoutUrl = manualCardUrl;
      let cardPaymentId = order.cardPaymentId || order.id;
      let cardProvider = manualCardUrl ? "MANUAL" : "SIMULADO";

      if (!manualCardUrl && isRecebeAquiConfigured()) {
        // Na RecebeAqui, enviamos o valor líquido Sing e a própria operadora/RecebeAqui
        // exibe e calcula os juros de parcelamento conforme o cliente escolher (1x a 21x).
        const raqCard = await createRecebeAquiCheckout({
          orderId: order.id,
          amountBrl: netAmountBrl,
          description: `Sing Viagens ${order.origin}-${order.destination} (${order.id})`,
          billingType: "CREDIT_CARD",
          installments,
          customerName: order.customerName || "Cliente Sing",
          customerEmail: order.userEmail || "contato@singviagens.com.br",
          customerCpf: order.payerCpf || order.passengersDetails?.[0]?.cpf || "",
          customerPhone: order.customerPhone || "",
          callbackUrl: trackingUrl,
        });
        if (!raqCard.ok || !raqCard.checkoutUrl) {
          return NextResponse.json(
            {
              error: `RecebeAqui Cartão: ${
                raqCard.error || raqCard.status || "link de checkout não retornado"
              }`,
            },
            { status: 502 }
          );
        }
        cardCheckoutUrl = raqCard.checkoutUrl;
        cardPaymentId = raqCard.paymentId;
        cardProvider = "RECEBEAQUI";
      } else if (!manualCardUrl && process.env.MERCADOPAGO_ACCESS_TOKEN?.trim()) {
        const intent = await createPaymentIntent({
          orderId: order.id,
          pnr: String(body?.pnr || order.pnr || "AGUARDANDO").trim().toUpperCase(),
          amount: calc.grossTotalWithFeeBrl,
          description: `Sing Viagens • ${order.origin}→${order.destination} (${installments}x c/ taxas • ${order.id})`,
          payerEmail: order.userEmail || "contato@singviagens.com.br",
          payerName: order.customerName || "Cliente Sing",
          payerCpf: order.payerCpf || "",
          paymentMethod: "CREDIT_CARD",
          maxInstallments: installments,
          backUrl: trackingUrl,
        });
        cardCheckoutUrl = intent.checkoutUrl || "";
        cardPaymentId = intent.paymentId;
        cardProvider = "MERCADOPAGO";
      }

      const nowIso = new Date().toISOString();
      const existingAudit: CrmAuditLogEntry[] = Array.isArray(order.crmAuditLog)
        ? [...order.crmAuditLog]
        : [];
      existingAudit.unshift({
        at: nowIso,
        actorEmail: session.email,
        actorName: session.name,
        action: "GENERATE_CARD_LINK",
        summary: `Link Cartão (${cardProvider}) configurado em até ${calc.installments}x de R$ ${calc.installmentValueBrl.toFixed(
          2
        )} (Total R$ ${calc.grossTotalWithFeeBrl.toFixed(
          2
        )} • Taxa repassada ${calc.feePercent}% • Líquido Sing R$ ${calc.netAmountToSingBrl.toFixed(
          2
        )})`,
      });

      const patchRes = await updateOrderCrmInSupabase(order.id, {
        trackingToken,
        finalAmountBrl: netAmountBrl,
        singTotalPrice: netAmountBrl,
        cardCheckoutUrl,
        cardPaymentId,
        cardInstallments: calc.installments,
        cardFeePercent: calc.feePercent,
        cardTotalWithFeeBrl: calc.grossTotalWithFeeBrl,
        cardProvider,
        lastUpdatedByEmail: session.email,
        crmAuditLog: existingAudit.slice(0, 40),
      });

      if (!patchRes.ok) {
        return NextResponse.json(
          { error: patchRes.error || "Falha ao salvar dados do cartão." },
          { status: 500 }
        );
      }

      const updatedDemand = {
        ...order,
        trackingToken,
        finalAmountBrl: netAmountBrl,
        singTotalPrice: netAmountBrl,
        cardCheckoutUrl,
        cardPaymentId,
        cardInstallments: calc.installments,
        cardFeePercent: calc.feePercent,
        cardTotalWithFeeBrl: calc.grossTotalWithFeeBrl,
        cardProvider,
        lastUpdatedByEmail: session.email,
        crmAuditLog: existingAudit.slice(0, 40),
        updatedAt: nowIso,
      };

      const whatsappProposal = buildCardPaymentWhatsAppMessage({
        id: order.id,
        pnr: String(body?.pnr || order.pnr || ""),
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        originCity: order.originCity || order.origin,
        destinationCity: order.destinationCity || order.destination,
        baggageSummary: order.baggageSummary,
        netPixAmountBrl: calc.netAmountToSingBrl,
        installments: calc.installments,
        grossTotalWithFeeBrl: calc.grossTotalWithFeeBrl,
        installmentValueBrl: calc.installmentValueBrl,
        cardCheckoutUrl,
        trackingUrl,
      });

      return NextResponse.json({
        ok: true,
        demand: updatedDemand,
        card: {
          provider: cardProvider,
          paymentId: cardPaymentId,
          checkoutUrl: cardCheckoutUrl,
          ...calc,
          trackingUrl,
        },
        whatsappProposal,
      });
    }

    const currentStatus = normalizeDemandStatus(order.demandStatus, order.status);
    const requestedStatusRaw =
      action === "MOVE_TO_PENDING_PAYMENT"
        ? "PENDENTE_PAGAMENTO"
        : String(body?.demandStatus || currentStatus).toUpperCase();

    if (!(ALL_DEMAND_STATUSES as string[]).includes(requestedStatusRaw)) {
      return NextResponse.json(
        { error: `Status de demanda inválido: ${requestedStatusRaw}` },
        { status: 400 }
      );
    }
    const nextDemandStatus = requestedStatusRaw as DemandStatus;

    const pnr =
      body?.pnr !== undefined
        ? String(body.pnr).trim().toUpperCase() || "AGUARDANDO"
        : order.pnr;
    const outboundDepartureTime =
      body?.outboundDepartureTime !== undefined
        ? String(body.outboundDepartureTime).trim()
        : order.outboundDepartureTime || "";
    const outboundArrivalTime =
      body?.outboundArrivalTime !== undefined
        ? String(body.outboundArrivalTime).trim()
        : order.outboundArrivalTime || "";
    const returnDepartureTime =
      body?.returnDepartureTime !== undefined
        ? String(body.returnDepartureTime).trim()
        : order.returnDepartureTime || "";
    const returnArrivalTime =
      body?.returnArrivalTime !== undefined
        ? String(body.returnArrivalTime).trim()
        : order.returnArrivalTime || "";
    const returnAirline =
      body?.returnAirline !== undefined
        ? String(body.returnAirline).trim()
        : order.returnAirline || "";
    const returnFlightCode =
      body?.returnFlightCode !== undefined
        ? String(body.returnFlightCode).trim()
        : order.returnFlightCode || "";
    const baggageSummary =
      body?.baggageSummary !== undefined
        ? String(body.baggageSummary).trim()
        : order.baggageSummary || "Mala de mão 10kg + item pessoal";
    const outboundStopsLabel =
      body?.outboundStopsLabel !== undefined
        ? String(body.outboundStopsLabel).trim()
        : order.outboundStopsLabel || "";
    const returnStopsLabel =
      body?.returnStopsLabel !== undefined
        ? String(body.returnStopsLabel).trim()
        : order.returnStopsLabel || "";
    const totalMilesRequired =
      body?.totalMilesRequired !== undefined && body?.totalMilesRequired !== ""
        ? Math.max(0, Math.round(Number(body.totalMilesRequired) || 0))
        : Number(order.totalMilesRequired || 0);
    const milesSellerId =
      body?.milesSellerId !== undefined
        ? String(body.milesSellerId || "").trim() || null
        : order.milesSellerId || null;
    const milesSellerName =
      body?.milesSellerName !== undefined
        ? String(body.milesSellerName).trim()
        : order.milesSellerName || "";
    const milesSellerEmail =
      body?.milesSellerEmail !== undefined
        ? String(body.milesSellerEmail).trim().toLowerCase()
        : order.milesSellerEmail || "";
    const milesSellerPixKey =
      body?.milesSellerPixKey !== undefined
        ? String(body.milesSellerPixKey).trim()
        : order.milesSellerPixKey || "";
    const milesPurchaseAmountBrl =
      body?.milesPurchaseAmountBrl !== undefined &&
      body?.milesPurchaseAmountBrl !== ""
        ? Math.max(0, Number(body.milesPurchaseAmountBrl) || 0)
        : Number(order.milesPurchaseAmountBrl ?? order.milesCostTotal ?? 0);
    const milesSellerPaid =
      body?.milesSellerPaid !== undefined
        ? Boolean(body.milesSellerPaid)
        : Boolean(order.milesSellerPaid);
    const milesSellerPaidAt =
      milesSellerPaid && !order.milesSellerPaid
        ? new Date().toISOString()
        : milesSellerPaid
        ? order.milesSellerPaidAt || new Date().toISOString()
        : null;
    const emissionDatetimeRaw =
      body?.emissionDatetime !== undefined
        ? String(body.emissionDatetime || "").trim()
        : order.emissionDatetime || "";
    const emissionDatetime = emissionDatetimeRaw
      ? new Date(emissionDatetimeRaw).toISOString()
      : null;

    const finalAmountBrl =
      body?.finalAmountBrl !== undefined && body?.finalAmountBrl !== ""
        ? Number(body.finalAmountBrl)
        : Number(order.finalAmountBrl ?? order.singTotalPrice);

    const pixKey =
      body?.pixKey !== undefined
        ? String(body.pixKey).trim()
        : order.pixKey || process.env.SING_PIX_KEY?.trim() || "";
    const pixBeneficiary =
      body?.pixBeneficiary !== undefined
        ? String(body.pixBeneficiary).trim()
        : order.pixBeneficiary ||
          process.env.SING_PIX_BENEFICIARY?.trim() ||
          "Sing Viagens e Turismo Ltda";
    const trackingToken = order.trackingToken || generateTrackingToken();
    let pixCopyPaste =
      body?.pixCopyPaste !== undefined
        ? String(body.pixCopyPaste).trim()
        : order.pixCopyPaste || "";
    let pixProvider = order.pixProvider || "";

    // Se mudou para Pendente Pagamento sem Copia e Cola preenchido, gera EMV BACEN válido automaticamente
    if (action === "MOVE_TO_PENDING_PAYMENT" && !pixCopyPaste && pixKey && finalAmountBrl > 0) {
      try {
        pixCopyPaste = generateBacenPixPayload({
          pixKey,
          merchantName: pixBeneficiary,
          merchantCity: "SAO PAULO",
          amount: finalAmountBrl,
          txid: order.id,
          description: `Sing ${order.origin}${order.destination}`,
        });
        pixProvider = pixProvider || "EMV_BACEN";
      } catch {
        // Mantém chave manual se chave inválida
      }
    }
    const crmNotes =
      body?.crmNotes !== undefined
        ? String(body.crmNotes).trim()
        : order.crmNotes || "";

    if (action === "MOVE_TO_PENDING_PAYMENT") {
      if (!pnr || pnr === "AGUARDANDO") {
        return NextResponse.json(
          {
            error:
              "Informe o Localizador Oficial (PNR) antes de enviar cobrança e mudar para Pendente Pagamento.",
          },
          { status: 400 }
        );
      }
      if (!Number.isFinite(finalAmountBrl) || finalAmountBrl <= 0) {
        return NextResponse.json(
          {
            error:
              "Informe um Valor Final válido (maior que zero) antes de enviar a cobrança.",
          },
          { status: 400 }
        );
      }
      if (!pixKey) {
        return NextResponse.json(
          {
            error:
              "Informe a Chave PIX (ou código PIX Copia e Cola) para o cliente efetuar o pagamento.",
          },
          { status: 400 }
        );
      }
    }

    const legacyStatus = DEMAND_STATUS_META[nextDemandStatus].legacyOrderStatus;
    const recalculatedSavings =
      order.airlineDirectReferencePrice > finalAmountBrl
        ? Math.max(0, order.airlineDirectReferencePrice - finalAmountBrl)
        : order.savingsAmount;
    const recalculatedProfit = Math.max(0, finalAmountBrl - milesPurchaseAmountBrl);
    const whatsappPaymentSentAt =
      action === "MOVE_TO_PENDING_PAYMENT"
        ? new Date().toISOString()
        : order.whatsappPaymentSentAt || null;

    const assignedOperatorEmail =
      !order.assignedOperatorEmail &&
      nextDemandStatus !== "SOLICITACAO_PENDENTE"
        ? session.email
        : order.assignedOperatorEmail || "";

    const changeNotes: string[] = [];
    if (nextDemandStatus !== currentStatus) {
      changeNotes.push(
        `Status: ${DEMAND_STATUS_META[currentStatus].shortLabel} → ${DEMAND_STATUS_META[nextDemandStatus].shortLabel}`
      );
    }
    if (pnr !== order.pnr && pnr !== "AGUARDANDO") {
      changeNotes.push(`PNR: ${pnr}`);
    }
    if (milesSellerName && milesSellerName !== order.milesSellerName) {
      changeNotes.push(`Vendedor: ${milesSellerName}`);
    }
    if (milesSellerPaid !== Boolean(order.milesSellerPaid)) {
      changeNotes.push(
        milesSellerPaid ? "Vendedor marcado como PAGO" : "Pagamento vendedor reaberto"
      );
    }
    if (action === "MOVE_TO_PENDING_PAYMENT") {
      changeNotes.push("Cobrança PIX + Localizador gerada p/ WhatsApp");
    }

    const existingAuditLog: CrmAuditLogEntry[] = Array.isArray(order.crmAuditLog)
      ? [...order.crmAuditLog]
      : [];
    existingAuditLog.unshift({
      at: new Date().toISOString(),
      actorEmail: session.email,
      actorName: session.name,
      action,
      summary:
        changeNotes.length > 0
          ? changeNotes.join(" • ")
          : "Dados operacionais da demanda atualizados",
    });
    const nextAuditLog = existingAuditLog.slice(0, 40);

    const patchRes = await updateOrderCrmInSupabase(order.id, {
      demandStatus: nextDemandStatus,
      status: legacyStatus,
      pnr,
      outboundDepartureTime,
      outboundArrivalTime,
      returnDepartureTime,
      returnArrivalTime,
      returnAirline,
      returnFlightCode,
      baggageSummary,
      outboundStopsLabel,
      returnStopsLabel,
      totalMilesRequired,
      milesSellerId,
      milesSellerName,
      milesSellerEmail,
      milesSellerPixKey,
      milesPurchaseAmountBrl,
      milesSellerPaid,
      milesSellerPaidAt,
      assignedOperatorEmail,
      lastUpdatedByEmail: session.email,
      crmAuditLog: nextAuditLog,
      milesCostTotal: milesPurchaseAmountBrl,
      singProfitAmount: recalculatedProfit,
      emissionDatetime,
      finalAmountBrl,
      singTotalPrice: finalAmountBrl,
      savingsAmount: recalculatedSavings,
      pixKey,
      pixBeneficiary,
      pixCopyPaste,
      trackingToken,
      ...(pixProvider ? { pixProvider } : {}),
      crmNotes,
      whatsappPaymentSentAt,
    });

    if (!patchRes.ok) {
      return NextResponse.json(
        { error: patchRes.error || "Falha ao atualizar demanda no Supabase." },
        { status: 500 }
      );
    }

    const updatedOrder = {
      ...order,
      demandStatus: nextDemandStatus,
      status: legacyStatus,
      pnr,
      outboundDepartureTime,
      outboundArrivalTime,
      returnDepartureTime,
      returnArrivalTime,
      returnAirline,
      returnFlightCode,
      baggageSummary,
      outboundStopsLabel,
      returnStopsLabel,
      totalMilesRequired,
      milesSellerId,
      milesSellerName,
      milesSellerEmail,
      milesSellerPixKey,
      milesPurchaseAmountBrl,
      milesSellerPaid,
      milesSellerPaidAt,
      assignedOperatorEmail,
      lastUpdatedByEmail: session.email,
      crmAuditLog: nextAuditLog,
      milesCostTotal: milesPurchaseAmountBrl,
      singProfitAmount: recalculatedProfit,
      emissionDatetime,
      finalAmountBrl,
      singTotalPrice: finalAmountBrl,
      savingsAmount: recalculatedSavings,
      pixKey,
      pixBeneficiary,
      pixCopyPaste,
      trackingToken,
      ...(pixProvider ? { pixProvider } : {}),
      crmNotes,
      whatsappPaymentSentAt,
      updatedAt: new Date().toISOString(),
    };

    const idx = db.orders.findIndex((o) => o.id === order.id);
    if (idx >= 0) db.orders[idx] = updatedOrder;
    writeDb(db);

    let whatsappDispatch: {
      whatsappSent: boolean;
      targetPhone: string;
      formattedMessage: string;
      whatsappDeepLink: string;
    } | null = null;

    if (action === "MOVE_TO_PENDING_PAYMENT") {
      const siteBase = (
        process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
      ).replace(/\/+$/, "");
      const trackingUrl = `${siteBase}/acompanhar/${trackingToken}`;

      const msg = buildAdminPaymentWhatsAppMessage({
        id: updatedOrder.id,
        pnr: updatedOrder.pnr,
        customerName: updatedOrder.customerName,
        customerPhone: updatedOrder.customerPhone,
        airline: updatedOrder.airline,
        flightCode: updatedOrder.flightCode,
        origin: updatedOrder.origin,
        destination: updatedOrder.destination,
        originCity: updatedOrder.originCity,
        destinationCity: updatedOrder.destinationCity,
        departureDate: updatedOrder.departureDate,
        returnDate: updatedOrder.returnDate,
        outboundDepartureTime: updatedOrder.outboundDepartureTime,
        outboundArrivalTime: updatedOrder.outboundArrivalTime,
        returnDepartureTime: updatedOrder.returnDepartureTime,
        returnArrivalTime: updatedOrder.returnArrivalTime,
        returnAirline: updatedOrder.returnAirline,
        returnFlightCode: updatedOrder.returnFlightCode,
        baggageSummary: updatedOrder.baggageSummary,
        passengersSummary: updatedOrder.passengersSummary,
        passengersDetails: updatedOrder.passengersDetails,
        totalMilesRequired: updatedOrder.totalMilesRequired,
        finalAmountBrl: updatedOrder.finalAmountBrl,
        airlineDirectReferencePrice: updatedOrder.airlineDirectReferencePrice,
        pixKey: updatedOrder.pixKey,
        pixBeneficiary: updatedOrder.pixBeneficiary,
        pixCopyPaste: updatedOrder.pixCopyPaste,
        cardCheckoutUrl: updatedOrder.cardCheckoutUrl,
        cardInstallments: updatedOrder.cardInstallments,
        cardTotalWithFeeBrl: updatedOrder.cardTotalWithFeeBrl,
        trackingUrl,
        emissionDatetime: updatedOrder.emissionDatetime,
      });

      const webhookSent = await dispatchWhatsAppWebhookIfConfigured({
        type: "CRM_PENDING_PAYMENT_CHARGE",
        phone: msg.targetPhone,
        message: msg.formattedMessage,
        orderId: updatedOrder.id,
        pnr: updatedOrder.pnr,
      });

      whatsappDispatch = {
        whatsappSent: webhookSent,
        ...msg,
      };
    }

    // E-mail automático para o CLIENTE na transição para Pagamento Realizado
    if (
      nextDemandStatus === "PAGAMENTO_REALIZADO" &&
      currentStatus !== "PAGAMENTO_REALIZADO" &&
      updatedOrder.userEmail
    ) {
      sendClientPaymentConfirmedEmail({
        orderId: updatedOrder.id,
        customerName: updatedOrder.customerName,
        customerEmail: updatedOrder.userEmail,
        origin: updatedOrder.origin,
        originCity: updatedOrder.originCity,
        destination: updatedOrder.destination,
        destinationCity: updatedOrder.destinationCity,
        departureDate: updatedOrder.departureDate,
        returnDate: updatedOrder.returnDate,
        airline: updatedOrder.airline,
        flightCode: updatedOrder.flightCode,
        baggageSummary: updatedOrder.baggageSummary,
        amountBrl: Number(updatedOrder.finalAmountBrl ?? updatedOrder.singTotalPrice ?? 0),
        trackingToken: updatedOrder.trackingToken,
      }).catch(() => {});
    }

    // E-mail automático para o CLIENTE na transição para Pedido Finalizado (Bilhete Emitido + PNR)
    if (
      nextDemandStatus === "PEDIDO_FINALIZADO" &&
      updatedOrder.pnr &&
      updatedOrder.pnr !== "AGUARDANDO" &&
      (currentStatus !== "PEDIDO_FINALIZADO" || order.pnr !== updatedOrder.pnr) &&
      updatedOrder.userEmail
    ) {
      sendClientTicketIssuedEmail({
        orderId: updatedOrder.id,
        customerName: updatedOrder.customerName,
        customerEmail: updatedOrder.userEmail,
        origin: updatedOrder.origin,
        originCity: updatedOrder.originCity,
        destination: updatedOrder.destination,
        destinationCity: updatedOrder.destinationCity,
        departureDate: updatedOrder.departureDate,
        returnDate: updatedOrder.returnDate,
        airline: updatedOrder.airline,
        flightCode: updatedOrder.flightCode,
        returnAirline: updatedOrder.returnAirline,
        returnFlightCode: updatedOrder.returnFlightCode,
        baggageSummary: updatedOrder.baggageSummary,
        pnr: updatedOrder.pnr,
        passengersDetails: updatedOrder.passengersDetails,
        trackingToken: updatedOrder.trackingToken,
      }).catch(() => {});
    }

    // Disparos automáticos de Pós-Venda na transição de etapa (Meta Cloud API Oficial)
    if (
      nextDemandStatus === "PAGAMENTO_REALIZADO" &&
      !order.paymentConfirmedWaSentAt &&
      updatedOrder.customerPhone
    ) {
      const waPay = await sendPostSalePaymentConfirmedWhatsApp({
        orderId: updatedOrder.id,
        pnr: updatedOrder.pnr,
        customerName: updatedOrder.customerName,
        customerPhone: updatedOrder.customerPhone,
        origin: updatedOrder.origin,
        destination: updatedOrder.destination,
        originCity: updatedOrder.originCity,
        destinationCity: updatedOrder.destinationCity,
        baggageSummary: updatedOrder.baggageSummary,
        amountBrl: Number(updatedOrder.finalAmountBrl ?? updatedOrder.singTotalPrice ?? 0),
        trackingToken: updatedOrder.trackingToken,
      }).catch(() => null);
      if (waPay?.sent) {
        const sentAt = new Date().toISOString();
        updatedOrder.paymentConfirmedWaSentAt = sentAt;
        await updateOrderCrmInSupabase(updatedOrder.id, {
          paymentConfirmedWaSentAt: sentAt,
        });
      }
    }

    if (
      nextDemandStatus === "PEDIDO_FINALIZADO" &&
      updatedOrder.pnr &&
      updatedOrder.pnr !== "AGUARDANDO" &&
      !order.ticketIssuedWaSentAt &&
      updatedOrder.customerPhone
    ) {
      const waTicket = await sendPostSaleTicketIssuedWhatsApp({
        orderId: updatedOrder.id,
        pnr: updatedOrder.pnr,
        customerName: updatedOrder.customerName,
        customerPhone: updatedOrder.customerPhone,
        origin: updatedOrder.origin,
        destination: updatedOrder.destination,
        originCity: updatedOrder.originCity,
        destinationCity: updatedOrder.destinationCity,
        departureDate: updatedOrder.departureDate,
        airline: updatedOrder.airline,
        flightCode: updatedOrder.flightCode,
        baggageSummary: updatedOrder.baggageSummary,
        trackingToken: updatedOrder.trackingToken,
      }).catch(() => null);
      if (waTicket?.sent) {
        const sentAt = new Date().toISOString();
        updatedOrder.ticketIssuedWaSentAt = sentAt;
        await updateOrderCrmInSupabase(updatedOrder.id, {
          ticketIssuedWaSentAt: sentAt,
        });
      }
    }

    return NextResponse.json({
      ok: true,
      demand: updatedOrder,
      whatsappDispatch,
    });
  } catch (err) {
    console.error("[Admin CRM Demands] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar demanda de viagem." },
      { status: 500 }
    );
  }
}
