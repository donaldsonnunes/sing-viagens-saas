import { NextResponse } from "next/server";
import { requireAdminModule } from "@/lib/authSession";
import {
  fetchDatabaseFromSupabase,
  updateOrderCrmInSupabase,
  writeDb,
} from "@/lib/db";
import {
  ALL_DEMAND_STATUSES,
  buildAdminPaymentWhatsAppMessage,
  buildPassengerTicketWhatsAppMessage,
  DEMAND_STATUS_META,
  normalizeDemandStatus,
  type DemandStatus,
} from "@/lib/travelDemandCrm";

async function dispatchWhatsAppWebhookIfConfigured(payload: {
  type: string;
  phone: string;
  message: string;
  orderId: string;
  pnr: string;
}): Promise<boolean> {
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  const webhookToken = process.env.WHATSAPP_WEBHOOK_TOKEN?.trim();
  if (!webhookUrl || !payload.phone) return false;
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
  const { session, errorResponse } = requireAdminModule(request, "crm");
  if (errorResponse || !session) return errorResponse!;

  const db = await fetchDatabaseFromSupabase();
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
  }));

  const countsByStatus: Record<string, number> = {};
  for (const st of ALL_DEMAND_STATUSES) {
    countsByStatus[st] = demands.filter((d) => d.demandStatus === st).length;
  }

  return NextResponse.json({
    ok: true,
    demands,
    countsByStatus,
    defaults: {
      pixKey: process.env.SING_PIX_KEY?.trim() || "",
      pixBeneficiary:
        process.env.SING_PIX_BENEFICIARY?.trim() || "Sing Viagens e Turismo Ltda",
      whatsappWebhookConfigured: Boolean(process.env.WHATSAPP_WEBHOOK_URL?.trim()),
    },
  });
}

export async function POST(request: Request) {
  const { session, errorResponse } = requireAdminModule(request, "crm");
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
    const action = String(body?.action || "UPDATE_DEMAND").toUpperCase();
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
    const totalMilesRequired =
      body?.totalMilesRequired !== undefined && body?.totalMilesRequired !== ""
        ? Math.max(0, Math.round(Number(body.totalMilesRequired) || 0))
        : Number(order.totalMilesRequired || 0);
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
    const pixCopyPaste =
      body?.pixCopyPaste !== undefined
        ? String(body.pixCopyPaste).trim()
        : order.pixCopyPaste || "";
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
      totalMilesRequired,
      milesSellerName,
      milesSellerEmail,
      milesSellerPixKey,
      milesPurchaseAmountBrl,
      milesCostTotal: milesPurchaseAmountBrl,
      singProfitAmount: recalculatedProfit,
      emissionDatetime,
      finalAmountBrl,
      singTotalPrice: finalAmountBrl,
      savingsAmount: recalculatedSavings,
      pixKey,
      pixBeneficiary,
      pixCopyPaste,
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
      totalMilesRequired,
      milesSellerName,
      milesSellerEmail,
      milesSellerPixKey,
      milesPurchaseAmountBrl,
      milesCostTotal: milesPurchaseAmountBrl,
      singProfitAmount: recalculatedProfit,
      emissionDatetime,
      finalAmountBrl,
      singTotalPrice: finalAmountBrl,
      savingsAmount: recalculatedSavings,
      pixKey,
      pixBeneficiary,
      pixCopyPaste,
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
        passengersSummary: updatedOrder.passengersSummary,
        passengersDetails: updatedOrder.passengersDetails,
        totalMilesRequired: updatedOrder.totalMilesRequired,
        finalAmountBrl: updatedOrder.finalAmountBrl,
        airlineDirectReferencePrice: updatedOrder.airlineDirectReferencePrice,
        pixKey: updatedOrder.pixKey,
        pixBeneficiary: updatedOrder.pixBeneficiary,
        pixCopyPaste: updatedOrder.pixCopyPaste,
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
