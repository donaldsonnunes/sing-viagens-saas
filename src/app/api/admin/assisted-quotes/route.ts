import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import { resolveEffectiveAdminAccess } from "@/lib/adminRbac";
import {
  fetchDatabaseFromSupabase,
  fetchFrequentPassengersFromSupabase,
  generateTrackingToken,
  insertOrderToSupabase,
  writeDb,
  type PassengerDetailItem,
  type PurchaseOrderItem,
} from "@/lib/db";
import {
  buildAssistedQuoteClientWhatsApp,
  buildDirectCheckoutUrl,
  buildPassengersSummaryFromCounts,
  buildUnifiedCustomerDirectory,
  computeAssistedQuotePayableAmount,
  computeAssistedQuoteStats,
  normalizeAssistedQuoteHotelInclusion,
  normalizeAssistedQuoteStatus,
  normalizeBaggageDisclosureText,
  type AssistedQuoteItem,
  type AssistedQuotePassenger,
} from "@/lib/assistedQuotes";
import {
  deleteAssistedQuoteFromSupabase,
  getAssistedQuoteById,
  insertAssistedQuoteToSupabase,
  listAssistedQuotes,
  updateAssistedQuoteInSupabase,
} from "@/lib/assistedQuotesDb";
import { notifyTeamNewTravelDemand } from "@/lib/alertNotifier";
import { sendCrmDemandCreatedEmail } from "@/lib/crmEmailNotifier";
import { sendClientRequestReceivedEmail } from "@/lib/clientEmailNotifier";
import { isSameCityAirports } from "@/data/airports";
import {
  isMetaWhatsAppCloudConfigured,
  sendMetaWhatsAppText,
} from "@/lib/whatsappCloudApi";
import { recordWhatsAppMessageInSupabase } from "@/lib/whatsappInboxDb";

async function dispatchWhatsAppWebhookIfConfigured(payload: {
  type: string;
  phone: string;
  customerName?: string;
  message: string;
  quoteId: string;
  sentByAdminEmail?: string;
}): Promise<boolean> {
  if (!payload.phone) return false;

  // 1) Prioridade: API Oficial Meta Cloud API (grava histórico na Caixa de Entrada Unificada)
  if (isMetaWhatsAppCloudConfigured()) {
    const metaRes = await sendMetaWhatsAppText({
      toPhone: payload.phone,
      body: payload.message,
    });
    await recordWhatsAppMessageInSupabase({
      metaMessageId: metaRes.messageId || null,
      phoneDigits: payload.phone,
      contactName: payload.customerName || "",
      direction: "OUTBOUND",
      sourceChannel: "ADMIN_PANEL",
      messageType: "TEXT",
      bodyText: payload.message,
      deliveryStatus: metaRes.ok ? "SENT" : "FAILED",
      errorDetail: metaRes.error || "",
      linkedQuoteId: payload.quoteId,
      sentByAdminEmail: payload.sentByAdminEmail || "",
      isReadByTeam: true,
    });
    if (metaRes.ok) {
      return true;
    }
  }

  // 2) Fallback: Webhook customizado externo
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
    console.warn("[AssistedQuotes WhatsApp Webhook] Falha ao enviar:", err);
    return false;
  }
}

export async function GET(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse || !session) return errorResponse!;

  const [quotes, db, allFrequentPassengers] = await Promise.all([
    listAssistedQuotes(),
    fetchDatabaseFromSupabase(),
    fetchFrequentPassengersFromSupabase(),
  ]);

  const adminUsers = db.users
    .filter((u) => resolveEffectiveAdminAccess(u).isAdminStaff)
    .map((u) => {
      const access = resolveEffectiveAdminAccess(u);
      return {
        id: u.id,
        email: u.email.toLowerCase(),
        name: u.name || u.email,
        adminProfile: access.adminProfile,
        adminModules: access.adminModules,
      };
    });

  // Garante que o admin logado sempre apareça na lista mesmo se não existir no banco
  if (!adminUsers.some((a) => a.email === session.email.toLowerCase())) {
    adminUsers.unshift({
      id: session.userId,
      email: session.email.toLowerCase(),
      name: session.name || session.email,
      adminProfile: session.adminProfile || "SUPER_ADMIN",
      adminModules: session.adminModules || ["crm", "gerenciamento", "operacao"],
    });
  }

  const customers = buildUnifiedCustomerDirectory({
    users: db.users,
    quotes,
    orders: db.orders,
    frequentPassengers: allFrequentPassengers,
    adminEmails: adminUsers.map((a) => a.email),
  });

  const stats = computeAssistedQuoteStats(quotes);

  return NextResponse.json({
    ok: true,
    quotes,
    stats,
    adminUsers,
    customers,
    currentAdmin: {
      email: session.email.toLowerCase(),
      name: session.name || session.email,
      adminProfile: session.adminProfile || "SUPER_ADMIN",
    },
    whatsappWebhookConfigured: Boolean(
      isMetaWhatsAppCloudConfigured() || process.env.WHATSAPP_WEBHOOK_URL?.trim()
    ),
    metaCloudConfigured: isMetaWhatsAppCloudConfigured(),
  });
}

export async function POST(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
    const action = String(body?.action || "CREATE_QUOTE").toUpperCase();

    if (action === "CREATE_QUOTE") {
      const originatedByAdminEmail = String(
        body?.originatedByAdminEmail || session.email
      )
        .trim()
        .toLowerCase();
      const originatedByAdminName = String(
        body?.originatedByAdminName || session.name || originatedByAdminEmail
      ).trim();

      const customerName = String(body?.customerName || "").trim();
      const hotelInclusion = normalizeAssistedQuoteHotelInclusion(
        body?.hotelInclusion ?? body?.selectedOptionsSnapshot?.hotelInclusion
      );
      const isOnlyHotel = Boolean(hotelInclusion?.included && hotelInclusion.onlyHotel);
      const destination = String(body?.destination || "")
        .trim()
        .toUpperCase()
        .slice(0, 3);
      const rawOrigin = String(body?.origin || "").trim().toUpperCase().slice(0, 3);
      const origin = isOnlyHotel && !rawOrigin ? destination : rawOrigin;
      const departureDate = String(
        body?.departureDate || hotelInclusion?.checkInDate || ""
      ).trim();

      if (!originatedByAdminEmail) {
        return NextResponse.json(
          { error: "Selecione o usuário administrador que originou a cotação." },
          { status: 400 }
        );
      }
      if (!customerName) {
        return NextResponse.json(
          { error: "Informe o nome do cliente para registrar a cotação." },
          { status: 400 }
        );
      }
      if (!origin || !destination || origin.length !== 3 || destination.length !== 3) {
        return NextResponse.json(
          { error: "Informe códigos IATA válidos (3 letras) para Origem e Destino." },
          { status: 400 }
        );
      }
      if (!isOnlyHotel && isSameCityAirports(origin, destination)) {
        return NextResponse.json(
          {
            error:
              "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes.",
          },
          { status: 400 }
        );
      }
      if (!departureDate) {
        return NextResponse.json(
          { error: "Informe a data de ida da viagem." },
          { status: 400 }
        );
      }

      const adults = Math.max(1, Number(body?.adults) || 1);
      const childrenAges: number[] = Array.isArray(body?.childrenAges)
        ? body.childrenAges
            .map((v: unknown) => Number(v))
            .filter((n: number) => Number.isFinite(n) && n >= 0 && n <= 17)
        : [];
      const tripType = body?.tripType === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP";
      const singTotalPrice = Math.max(0, Number(body?.singTotalPrice || 0));
      const creditDeductionBrl = Math.max(0, Number(body?.creditDeductionBrl || 0));
      const creditDeductionReason = String(body?.creditDeductionReason || "").trim().slice(0, 220);
      const airlineDirectReferencePrice = Math.max(
        0,
        Number(body?.airlineDirectReferencePrice || 0)
      );
      const savingsAmount =
        body?.savingsAmount !== undefined && body?.savingsAmount !== ""
          ? Math.max(0, Number(body.savingsAmount))
          : airlineDirectReferencePrice > singTotalPrice
          ? Math.round((airlineDirectReferencePrice - singTotalPrice) * 100) / 100
          : 0;

      const nowIso = new Date().toISOString();
      const quoteId = `COT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

      const passengersDetails: AssistedQuotePassenger[] = Array.isArray(
        body?.passengersDetails
      )
        ? body.passengersDetails
            .filter((p: any) => p && (p.fullName || p.firstName))
            .map((p: any, idx: number) => ({
              typeLabel: p.typeLabel || `Passageiro ${idx + 1}`,
              firstName: String(p.firstName || "").trim(),
              lastName: String(p.lastName || "").trim(),
              fullName: String(
                p.fullName || `${p.firstName || ""} ${p.lastName || ""}`.trim()
              ).trim(),
              cpf: String(p.cpf || "").trim(),
              birthDate: String(p.birthDate || "").trim(),
              email: String(p.email || "").trim(),
              phone: String(p.phone || "").trim(),
              passport: String(p.passport || "").trim(),
              passportExpiry: String(p.passportExpiry || "").trim(),
            }))
        : [];

      const newItem: AssistedQuoteItem = {
        id: quoteId,
        originatedByAdminEmail,
        originatedByAdminName,
        createdByAdminEmail: session.email.toLowerCase(),
        status: normalizeAssistedQuoteStatus(body?.status || "COTADA"),
        customerUserId: body?.customerUserId ? String(body.customerUserId) : null,
        customerName,
        customerEmail: String(body?.customerEmail || "").trim().toLowerCase(),
        customerPhone: String(body?.customerPhone || "").trim(),
        customerCpf: String(body?.customerCpf || "").trim(),
        contactChannel: String(body?.contactChannel || "WHATSAPP").toUpperCase(),
        clientRequestNotes: String(body?.clientRequestNotes || "").trim(),
        origin,
        destination,
        originCity: String(body?.originCity || "").trim(),
        destinationCity: String(body?.destinationCity || "").trim(),
        tripType,
        departureDate,
        returnDate: tripType === "ROUND_TRIP" ? String(body?.returnDate || "").trim() || null : null,
        cabinClass:
          body?.cabinClass === "BUSINESS" || body?.cabinClass === "PREMIUM_ECONOMY"
            ? body.cabinClass
            : "ECONOMY",
        baggageSummary: normalizeBaggageDisclosureText(
          body?.baggageSummary || body?.selectedOptionsSnapshot?.baggageSummary,
          body?.cabinClass
        ),
        adults,
        childrenAges,
        passengersSummary:
          String(body?.passengersSummary || "").trim() ||
          buildPassengersSummaryFromCounts(adults, childrenAges),
        passengersDetails,
        airline: String(body?.airline || "").trim(),
        flightCode: String(body?.flightCode || "").trim(),
        outboundDepartureTime: String(body?.outboundDepartureTime || "").trim(),
        outboundArrivalTime: String(body?.outboundArrivalTime || "").trim(),
        returnAirline: String(body?.returnAirline || "").trim(),
        returnFlightCode: String(body?.returnFlightCode || "").trim(),
        returnDepartureTime: String(body?.returnDepartureTime || "").trim(),
        returnArrivalTime: String(body?.returnArrivalTime || "").trim(),
        totalMilesRequired: Math.max(0, Math.round(Number(body?.totalMilesRequired || 0))),
        milesCostTotal: Math.max(0, Number(body?.milesCostTotal || 0)),
        singTotalPrice,
        creditDeductionBrl,
        creditDeductionReason,
        airlineDirectReferencePrice,
        savingsAmount,
        hotelInclusion,
        selectedOptionsSnapshot: {
          ...(body?.selectedOptionsSnapshot &&
          typeof body.selectedOptionsSnapshot === "object"
            ? body.selectedOptionsSnapshot
            : {}),
          baggageSummary: normalizeBaggageDisclosureText(
            body?.baggageSummary || body?.selectedOptionsSnapshot?.baggageSummary,
            body?.cabinClass
          ),
          hotelInclusion,
        },
        convertedOrderId: null,
        convertedAt: null,
        sentToClientAt: null,
        internalNotes: String(body?.internalNotes || "").trim(),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const saved = await insertAssistedQuoteToSupabase(newItem);
      if (!saved.ok) {
        return NextResponse.json(
          { error: saved.error || "Falha ao salvar cotação." },
          { status: 500 }
        );
      }

      const whatsappProposal = buildAssistedQuoteClientWhatsApp(saved.quote || newItem);

      return NextResponse.json({
        ok: true,
        quote: saved.quote || newItem,
        whatsappProposal,
      });
    }

    if (action === "UPDATE_QUOTE") {
      const quoteId = String(body?.quoteId || "").trim();
      if (!quoteId) {
        return NextResponse.json({ error: "quoteId obrigatório." }, { status: 400 });
      }
      const existing = await getAssistedQuoteById(quoteId);
      if (!existing) {
        return NextResponse.json({ error: "Cotação não encontrada." }, { status: 404 });
      }

      const patch: Partial<AssistedQuoteItem> = {};
      if (body.originatedByAdminEmail !== undefined)
        patch.originatedByAdminEmail = String(body.originatedByAdminEmail).trim().toLowerCase();
      if (body.originatedByAdminName !== undefined)
        patch.originatedByAdminName = String(body.originatedByAdminName).trim();
      if (body.status !== undefined)
        patch.status = normalizeAssistedQuoteStatus(body.status);
      if (body.customerUserId !== undefined)
        patch.customerUserId = body.customerUserId ? String(body.customerUserId) : null;
      if (body.customerName !== undefined)
        patch.customerName = String(body.customerName).trim();
      if (body.customerEmail !== undefined)
        patch.customerEmail = String(body.customerEmail).trim().toLowerCase();
      if (body.customerPhone !== undefined)
        patch.customerPhone = String(body.customerPhone).trim();
      if (body.customerCpf !== undefined)
        patch.customerCpf = String(body.customerCpf).trim();
      if (body.contactChannel !== undefined)
        patch.contactChannel = String(body.contactChannel).toUpperCase();
      if (body.clientRequestNotes !== undefined)
        patch.clientRequestNotes = String(body.clientRequestNotes).trim();
      const effectiveHotel =
        body.hotelInclusion !== undefined
          ? normalizeAssistedQuoteHotelInclusion(body.hotelInclusion)
          : body.selectedOptionsSnapshot?.hotelInclusion !== undefined
          ? normalizeAssistedQuoteHotelInclusion(
              body.selectedOptionsSnapshot.hotelInclusion
            )
          : existing.hotelInclusion ?? null;
      const effectiveOnlyHotel = Boolean(
        effectiveHotel?.included && effectiveHotel.onlyHotel
      );
      if (body.origin !== undefined)
        patch.origin = String(body.origin).trim().toUpperCase().slice(0, 3);
      if (body.destination !== undefined)
        patch.destination = String(body.destination).trim().toUpperCase().slice(0, 3);
      const effectiveDestination = patch.destination ?? existing.destination;
      const effectiveOrigin =
        effectiveOnlyHotel && !(patch.origin ?? existing.origin)
          ? effectiveDestination
          : patch.origin ?? existing.origin;
      if (effectiveOnlyHotel && patch.origin === "") {
        patch.origin = effectiveDestination;
      }
      if (!effectiveOnlyHotel && isSameCityAirports(effectiveOrigin, effectiveDestination)) {
        return NextResponse.json(
          {
            error:
              "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes.",
          },
          { status: 400 }
        );
      }
      if (body.originCity !== undefined) patch.originCity = String(body.originCity).trim();
      if (body.destinationCity !== undefined)
        patch.destinationCity = String(body.destinationCity).trim();
      if (body.tripType !== undefined)
        patch.tripType = body.tripType === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP";
      if (body.departureDate !== undefined)
        patch.departureDate = String(body.departureDate).trim();
      if (body.returnDate !== undefined)
        patch.returnDate = body.returnDate ? String(body.returnDate).trim() : null;
      if (body.cabinClass !== undefined)
        patch.cabinClass =
          body.cabinClass === "BUSINESS" || body.cabinClass === "PREMIUM_ECONOMY"
            ? body.cabinClass
            : "ECONOMY";
      if (body.adults !== undefined) patch.adults = Math.max(1, Number(body.adults) || 1);
      if (Array.isArray(body.childrenAges)) patch.childrenAges = body.childrenAges;
      if (body.passengersSummary !== undefined)
        patch.passengersSummary = String(body.passengersSummary).trim();
      if (Array.isArray(body.passengersDetails))
        patch.passengersDetails = body.passengersDetails;
      if (body.airline !== undefined) patch.airline = String(body.airline).trim();
      if (body.flightCode !== undefined) patch.flightCode = String(body.flightCode).trim();
      if (body.outboundDepartureTime !== undefined)
        patch.outboundDepartureTime = String(body.outboundDepartureTime).trim();
      if (body.outboundArrivalTime !== undefined)
        patch.outboundArrivalTime = String(body.outboundArrivalTime).trim();
      if (body.returnAirline !== undefined)
        patch.returnAirline = String(body.returnAirline).trim();
      if (body.returnFlightCode !== undefined)
        patch.returnFlightCode = String(body.returnFlightCode).trim();
      if (body.returnDepartureTime !== undefined)
        patch.returnDepartureTime = String(body.returnDepartureTime).trim();
      if (body.returnArrivalTime !== undefined)
        patch.returnArrivalTime = String(body.returnArrivalTime).trim();
      if (body.totalMilesRequired !== undefined)
        patch.totalMilesRequired = Math.max(0, Math.round(Number(body.totalMilesRequired || 0)));
      if (body.milesCostTotal !== undefined)
        patch.milesCostTotal = Math.max(0, Number(body.milesCostTotal || 0));
      if (body.singTotalPrice !== undefined)
        patch.singTotalPrice = Math.max(0, Number(body.singTotalPrice || 0));
      if (body.creditDeductionBrl !== undefined)
        patch.creditDeductionBrl = Math.max(0, Number(body.creditDeductionBrl || 0));
      if (body.creditDeductionReason !== undefined)
        patch.creditDeductionReason = String(body.creditDeductionReason || "").trim().slice(0, 220);
      if (body.airlineDirectReferencePrice !== undefined)
        patch.airlineDirectReferencePrice = Math.max(
          0,
          Number(body.airlineDirectReferencePrice || 0)
        );
      if (body.savingsAmount !== undefined)
        patch.savingsAmount = Math.max(0, Number(body.savingsAmount || 0));
      if (
        body.selectedOptionsSnapshot &&
        typeof body.selectedOptionsSnapshot === "object"
      ) {
        patch.selectedOptionsSnapshot = {
          ...body.selectedOptionsSnapshot,
          baggageSummary: normalizeBaggageDisclosureText(
            body.baggageSummary ??
              body.selectedOptionsSnapshot.baggageSummary ??
              existing.baggageSummary,
            patch.cabinClass ?? existing.cabinClass
          ),
          hotelInclusion: effectiveHotel,
        };
      } else if (
        body.baggageSummary !== undefined ||
        body.hotelInclusion !== undefined
      ) {
        patch.selectedOptionsSnapshot = {
          ...(existing.selectedOptionsSnapshot || {}),
          baggageSummary: normalizeBaggageDisclosureText(
            body.baggageSummary ?? existing.baggageSummary,
            patch.cabinClass ?? existing.cabinClass
          ),
          hotelInclusion: effectiveHotel,
        };
      }
      if (body.hotelInclusion !== undefined) {
        patch.hotelInclusion = effectiveHotel;
      }
      if (body.baggageSummary !== undefined) {
        patch.baggageSummary = normalizeBaggageDisclosureText(
          body.baggageSummary,
          patch.cabinClass ?? existing.cabinClass
        );
      }
      if (body.internalNotes !== undefined)
        patch.internalNotes = String(body.internalNotes).trim();

      const updated = await updateAssistedQuoteInSupabase(quoteId, patch);
      if (!updated.ok) {
        return NextResponse.json(
          { error: updated.error || "Falha ao atualizar cotação." },
          { status: 500 }
        );
      }

      const finalQuote = updated.quote || { ...existing, ...patch };
      const siteUrl =
        process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br";
      return NextResponse.json({
        ok: true,
        quote: finalQuote,
        whatsappProposal: buildAssistedQuoteClientWhatsApp({
          ...finalQuote,
          checkoutDirectUrl: buildDirectCheckoutUrl(finalQuote.id, siteUrl),
        }),
      });
    }

    if (action === "MARK_SENT_WHATSAPP") {
      const quoteId = String(body?.quoteId || "").trim();
      if (!quoteId) {
        return NextResponse.json({ error: "quoteId obrigatório." }, { status: 400 });
      }
      const existing = await getAssistedQuoteById(quoteId);
      if (!existing) {
        return NextResponse.json({ error: "Cotação não encontrada." }, { status: 404 });
      }

      const siteUrl =
        process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br";
      const proposal = buildAssistedQuoteClientWhatsApp({
        ...existing,
        checkoutDirectUrl: buildDirectCheckoutUrl(existing.id, siteUrl),
      });
      const webhookSent = await dispatchWhatsAppWebhookIfConfigured({
        type: "ASSISTED_QUOTE_PROPOSAL",
        phone: proposal.targetPhone,
        customerName: existing.customerName,
        message: proposal.formattedMessage,
        quoteId: existing.id,
        sentByAdminEmail: session.email,
      });

      const nextStatus =
        existing.status === "CONVERTIDA_DEMANDA"
          ? "CONVERTIDA_DEMANDA"
          : "ENVIADA_CLIENTE";
      const updated = await updateAssistedQuoteInSupabase(quoteId, {
        status: nextStatus,
        sentToClientAt: new Date().toISOString(),
      });

      return NextResponse.json({
        ok: true,
        quote: updated.quote || existing,
        whatsappDispatch: {
          whatsappSent: webhookSent,
          ...proposal,
        },
      });
    }

    if (action === "CONVERT_TO_DEMAND") {
      const quoteId = String(body?.quoteId || "").trim();
      if (!quoteId) {
        return NextResponse.json({ error: "quoteId obrigatório." }, { status: 400 });
      }
      const quote = await getAssistedQuoteById(quoteId);
      if (!quote) {
        return NextResponse.json({ error: "Cotação não encontrada." }, { status: 404 });
      }
      if (quote.convertedOrderId) {
        return NextResponse.json({
          ok: true,
          alreadyConverted: true,
          quote,
          orderId: quote.convertedOrderId,
          crmUrl: `/admin/crm?demandId=${encodeURIComponent(quote.convertedOrderId)}`,
        });
      }

      const initialDemandStatus =
        body?.initialDemandStatus === "SOLICITACAO_EM_ANDAMENTO"
          ? "SOLICITACAO_EM_ANDAMENTO"
          : "SOLICITACAO_PENDENTE";

      const rawPassengers: AssistedQuotePassenger[] =
        Array.isArray(body?.passengersDetails) && body.passengersDetails.length > 0
          ? body.passengersDetails
          : quote.passengersDetails && quote.passengersDetails.length > 0
          ? quote.passengersDetails
          : [
              {
                typeLabel: "Adulto 1",
                fullName: quote.customerName,
                cpf: quote.customerCpf || "",
                phone: quote.customerPhone || "",
                email: quote.customerEmail || "",
              },
            ];

      const normalizedPassengers: PassengerDetailItem[] = rawPassengers.map(
        (p, idx) => {
          const fullName = String(
            p.fullName || `${p.firstName || ""} ${p.lastName || ""}`.trim()
          ).trim();
          const nameParts = fullName.split(/\s+/);
          const firstName = p.firstName || nameParts[0] || fullName;
          const lastName = p.lastName || nameParts.slice(1).join(" ") || "";
          return {
            typeLabel: p.typeLabel || `Passageiro ${idx + 1}`,
            firstName,
            lastName,
            fullName: fullName || quote.customerName,
            documentCpfOrPassport: p.cpf || p.passport || quote.customerCpf || "",
            cpf: p.cpf || quote.customerCpf || "",
            birthDate: p.birthDate || "",
            email: p.email || quote.customerEmail || "",
            phone: p.phone || quote.customerPhone || "",
            passport: p.passport || "",
            passportExpiry: p.passportExpiry || "",
          };
        }
      );

      const nowIso = new Date().toISOString();
      const orderId = `DEM-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const hotel = quote.hotelInclusion?.included ? quote.hotelInclusion : null;
      const isOnlyHotel = Boolean(hotel?.onlyHotel);
      const combinedFlightCode = isOnlyHotel
        ? "HOSPEDAGEM"
        : quote.tripType === "ROUND_TRIP" && quote.returnFlightCode
        ? `${quote.flightCode || "VOO IDA"} / ${quote.returnFlightCode}`
        : quote.flightCode || "A DEFINIR";
      const singPrice = Math.max(0, Number(quote.singTotalPrice || 0));
      const creditDeduction = Math.max(0, Number(quote.creditDeductionBrl || 0));
      const payableAmount = computeAssistedQuotePayableAmount(singPrice, creditDeduction);
      const milesCost = Math.max(0, Number(quote.milesCostTotal || 0));
      const hotelNetCost = hotel ? Math.max(0, Number(hotel.netCostBrl || 0)) : 0;
      const totalOperationalCost = Math.round((milesCost + hotelNetCost) * 100) / 100;
      const refPrice = Math.max(
        singPrice,
        Number(quote.airlineDirectReferencePrice || singPrice)
      );
      const savings =
        quote.savingsAmount > 0
          ? quote.savingsAmount
          : Math.max(0, Math.round((refPrice - singPrice) * 100) / 100);
      const profit = Math.max(
        0,
        Math.round((singPrice - totalOperationalCost) * 100) / 100
      );

      const originTag = `Cotação Assistida ${quote.id} via ${quote.contactChannel} • Originada por ${
        quote.originatedByAdminName || quote.originatedByAdminEmail
      } (${quote.originatedByAdminEmail})`;
      const hotelNote = hotel
        ? `🏨 Hospedagem ${isOnlyHotel ? "Exclusiva" : "Inclusa no Pacote"}: ${
            hotel.hotelName
          }${hotel.stars ? ` (${hotel.stars}★)` : ""}${
            hotel.locationLabel ? ` • ${hotel.locationLabel}` : ""
          } • Check-in ${hotel.checkInDate || quote.departureDate} → Check-out ${
            hotel.checkOutDate || quote.returnDate || ""
          } (${hotel.nightsCount} diária(s), ${hotel.roomsCount} quarto(s) ${
            hotel.roomType
          }, ${
            hotel.breakfastIncluded ? "c/ café" : "s/ café"
          }${
            hotel.freeCancellation ? ", cancelamento grátis" : ""
          }) • Custo Net Hotel: R$ ${hotelNetCost.toFixed(
            2
          )} • Venda Hotel Sing: R$ ${Number(hotel.singHotelSaleBrl || 0).toFixed(2)}${
            hotel.notes ? ` • Obs. Hotel: ${hotel.notes}` : ""
          }`
        : "";
      const creditNote =
        creditDeduction > 0
          ? `Abatimento de Crédito/Reembolso: Nova proposta R$ ${singPrice.toFixed(
              2
            )} - Crédito R$ ${creditDeduction.toFixed(2)}${
              quote.creditDeductionReason ? ` (${quote.creditDeductionReason})` : ""
            } = Diferença a cobrar: R$ ${payableAmount.toFixed(2)}`
          : "";
      const crmNotes = [
        originTag,
        hotelNote,
        creditNote,
        quote.clientRequestNotes ? `Pedido do cliente: ${quote.clientRequestNotes}` : "",
        quote.internalNotes ? `Obs.: ${quote.internalNotes}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const combinedAirlineLabel =
        quote.tripType === "ROUND_TRIP" &&
        quote.returnAirline &&
        quote.returnAirline.trim().toLowerCase() !==
          String(quote.airline || "").trim().toLowerCase()
          ? `${quote.airline || "Cia Ida"} (Ida) + ${quote.returnAirline} (Volta)`
          : quote.airline || "A Definir";

      const newOrder: PurchaseOrderItem = {
        id: orderId,
        pnr: "AGUARDANDO",
        userId: quote.customerUserId || `assisted-${quote.id.toLowerCase()}`,
        userEmail: quote.customerEmail || quote.originatedByAdminEmail,
        customerName: quote.customerName,
        customerPhone: quote.customerPhone || "",
        payerCpf: quote.customerCpf || normalizedPassengers[0]?.cpf || "",
        flightCode: combinedFlightCode,
        airline: isOnlyHotel
          ? `Hotel: ${hotel!.hotelName}`
          : hotel
          ? `${combinedAirlineLabel} + 🏨 ${hotel.hotelName}`
          : combinedAirlineLabel,
        origin: quote.origin,
        destination: quote.destination,
        originCity: quote.originCity || quote.origin,
        destinationCity: quote.destinationCity || quote.destination,
        departureDate: quote.departureDate,
        returnDate: quote.returnDate || undefined,
        outboundDepartureTime: quote.outboundDepartureTime || "",
        outboundArrivalTime: quote.outboundArrivalTime || "",
        returnDepartureTime: quote.returnDepartureTime || "",
        returnArrivalTime: quote.returnArrivalTime || "",
        returnAirline: quote.returnAirline || "",
        returnFlightCode: quote.returnFlightCode || "",
        baggageSummary: normalizeBaggageDisclosureText(
          quote.baggageSummary,
          quote.cabinClass
        ),
        passengersSummary: quote.passengersSummary,
        passengersCount: Math.max(
          normalizedPassengers.length,
          quote.adults + (quote.childrenAges?.length || 0)
        ),
        passengersDetails: normalizedPassengers,
        totalMilesRequired: quote.totalMilesRequired,
        milesCostTotal: milesCost,
        milesPurchaseAmountBrl: milesCost > 0 ? milesCost : null,
        singProfitAmount: profit,
        singTotalPrice: payableAmount,
        finalAmountBrl: payableAmount,
        airlineDirectReferencePrice: refPrice,
        savingsAmount: savings,
        paymentMethod: "PIX",
        status: "EM_EMISSAO",
        demandStatus: initialDemandStatus,
        assignedOperatorEmail: quote.originatedByAdminEmail || session.email.toLowerCase(),
        lastUpdatedByEmail: session.email.toLowerCase(),
        trackingToken: generateTrackingToken(),
        crmAuditLog: [
          {
            at: nowIso,
            actorEmail: session.email.toLowerCase(),
            actorName: session.name || session.email,
            action: "COTACAO_ASSISTIDA_CONVERTIDA",
            summary: `Demanda criada a partir da cotação via atendente ${quote.id} (originada por ${
              quote.originatedByAdminName || quote.originatedByAdminEmail
            }) — ${quote.origin} → ${quote.destination}`,
          },
        ],
        crmNotes,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await insertOrderToSupabase(newOrder);

      // Atualiza fallback local também
      try {
        const db = await fetchDatabaseFromSupabase();
        db.orders.unshift(newOrder);
        writeDb(db);
      } catch {
        // Silencioso em serverless
      }

      // Dispara alerta instantâneo da equipe (Telegram / WhatsApp / E-mail contato@singviagens.com.br) sem bloquear resposta
      notifyTeamNewTravelDemand({
        id: newOrder.id,
        customerName: newOrder.customerName,
        customerPhone: newOrder.customerPhone,
        airline: newOrder.airline,
        flightCode: newOrder.flightCode,
        originCity: newOrder.originCity || newOrder.origin,
        destinationCity: newOrder.destinationCity || newOrder.destination,
        departureDate: newOrder.departureDate,
        returnDate: newOrder.returnDate,
        outboundDepartureTime: newOrder.outboundDepartureTime,
        outboundArrivalTime: newOrder.outboundArrivalTime,
        baggageSummary: newOrder.baggageSummary,
        passengersCount: newOrder.passengersCount || 1,
        totalMilesRequired: newOrder.totalMilesRequired || 0,
        singTotalPrice: newOrder.singTotalPrice,
      }).catch(() => {});
      sendCrmDemandCreatedEmail(
        newOrder,
        `Cotação Assistida ${quote.id} (${quote.originatedByAdminName || quote.originatedByAdminEmail})`
      ).catch(() => {});
      sendClientRequestReceivedEmail({
        orderId: newOrder.id,
        customerName: newOrder.customerName,
        customerEmail: newOrder.userEmail,
        origin: newOrder.origin,
        originCity: newOrder.originCity,
        destination: newOrder.destination,
        destinationCity: newOrder.destinationCity,
        departureDate: newOrder.departureDate,
        returnDate: newOrder.returnDate,
        airline: newOrder.airline,
        flightCode: newOrder.flightCode,
        returnAirline: newOrder.returnAirline,
        returnFlightCode: newOrder.returnFlightCode,
        baggageSummary: newOrder.baggageSummary,
        amountBrl: newOrder.singTotalPrice,
        passengersSummary: newOrder.passengersSummary,
        trackingToken: newOrder.trackingToken,
      }).catch(() => {});

      const updatedQuote = await updateAssistedQuoteInSupabase(quote.id, {
        status: "CONVERTIDA_DEMANDA",
        convertedOrderId: orderId,
        convertedAt: nowIso,
        passengersDetails: rawPassengers,
      });

      return NextResponse.json({
        ok: true,
        quote: updatedQuote.quote || {
          ...quote,
          status: "CONVERTIDA_DEMANDA",
          convertedOrderId: orderId,
          convertedAt: nowIso,
        },
        order: newOrder,
        orderId,
        crmUrl: `/admin/crm?demandId=${encodeURIComponent(orderId)}`,
      });
    }

    if (action === "DELETE_QUOTE") {
      const quoteId = String(body?.quoteId || "").trim();
      if (!quoteId) {
        return NextResponse.json({ error: "quoteId obrigatório." }, { status: 400 });
      }
      const existing = await getAssistedQuoteById(quoteId);
      if (existing?.convertedOrderId) {
        return NextResponse.json(
          {
            error:
              "Esta cotação já foi convertida em demanda no CRM e não pode ser excluída.",
          },
          { status: 400 }
        );
      }
      const ok = await deleteAssistedQuoteFromSupabase(quoteId);
      return NextResponse.json({ ok });
    }

    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err) {
    console.error("[AssistedQuotes API] Erro:", err);
    return NextResponse.json(
      { error: "Erro interno ao processar cotação assistida." },
      { status: 500 }
    );
  }
}
