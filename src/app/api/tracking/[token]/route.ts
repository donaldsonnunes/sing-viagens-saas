import { NextResponse } from "next/server";
import { fetchOrderByTrackingTokenFromSupabase } from "@/lib/db";
import { DEMAND_STATUS_META, normalizeDemandStatus } from "@/lib/travelDemandCrm";

function maskCpfLgpd(raw?: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length !== 11) return "";
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const cleanToken = String(token || "").trim();

  if (!cleanToken || !cleanToken.startsWith("trk_") || cleanToken.length < 16) {
    return NextResponse.json(
      { error: "Link de acompanhamento inválido." },
      { status: 400 }
    );
  }

  const order = await fetchOrderByTrackingTokenFromSupabase(cleanToken);
  if (!order) {
    return NextResponse.json(
      { error: "Solicitação não encontrada ou link expirado." },
      { status: 404 }
    );
  }

  const demandStatus = normalizeDemandStatus(order.demandStatus, order.status);
  const statusMeta = DEMAND_STATUS_META[demandStatus];
  const hasOfficialPnr = Boolean(order.pnr && order.pnr !== "AGUARDANDO");
  const finalAmountBrl =
    order.finalAmountBrl !== undefined && order.finalAmountBrl !== null
      ? Number(order.finalAmountBrl)
      : Number(order.singTotalPrice || 0);

  // Nunca expõe dados internos (custo de milhas, vendedor, margem, notas internas ou auditoria)
  const publicPassengers = (order.passengersDetails || []).map((p, idx) => ({
    typeLabel: p.typeLabel || `Passageiro ${idx + 1}`,
    fullName: p.fullName || `${p.firstName || ""} ${p.lastName || ""}`.trim(),
    maskedCpf: maskCpfLgpd(p.cpf || p.documentCpfOrPassport),
  }));

  return NextResponse.json({
    ok: true,
    tracking: {
      id: order.id,
      trackingToken: order.trackingToken || cleanToken,
      demandStatus,
      statusLabel: statusMeta.label,
      statusDescription: statusMeta.description,
      customerFirstName:
        String(order.customerName || "Viajante").trim().split(/\s+/)[0] ||
        "Viajante",
      customerName: order.customerName,
      pnr: hasOfficialPnr ? order.pnr : null,
      airline: order.airline,
      flightCode: order.flightCode,
      returnAirline: order.returnAirline || "",
      returnFlightCode: order.returnFlightCode || "",
      origin: order.origin,
      destination: order.destination,
      originCity: order.originCity || order.origin,
      destinationCity: order.destinationCity || order.destination,
      departureDate: order.departureDate,
      returnDate: order.returnDate || null,
      outboundDepartureTime: order.outboundDepartureTime || "",
      outboundArrivalTime: order.outboundArrivalTime || "",
      returnDepartureTime: order.returnDepartureTime || "",
      returnArrivalTime: order.returnArrivalTime || "",
      baggageSummary: order.baggageSummary || "Mala de mão 10kg + item pessoal",
      outboundStopsLabel: order.outboundStopsLabel || "",
      returnStopsLabel: order.returnStopsLabel || "",
      passengersSummary: order.passengersSummary,
      passengersCount: order.passengersCount || publicPassengers.length || 1,
      passengers: publicPassengers,
      finalAmountBrl,
      airlineDirectReferencePrice: Number(order.airlineDirectReferencePrice || 0),
      savingsAmount: Number(order.savingsAmount || 0),
      emissionDatetime: order.emissionDatetime || null,
      pixPaidAt: order.pixPaidAt || null,
      cardPaidAt: order.cardPaidAt || null,
      cardInstallments: order.cardInstallments || 1,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt || order.createdAt,
      payment:
        demandStatus === "PENDENTE_PAGAMENTO"
          ? {
              pixKey: order.pixKey || "",
              pixBeneficiary:
                order.pixBeneficiary || "Sing Viagens e Turismo Ltda",
              pixCopyPaste: order.pixCopyPaste || "",
              pixQrCodeBase64: order.pixQrCodeBase64 || null,
              pixExpiresAt: order.pixExpiresAt || null,
              pixProvider: order.pixProvider || "MANUAL",
              cardCheckoutUrl: order.cardCheckoutUrl || "",
              cardInstallments: order.cardInstallments || 6,
              cardFeePercent: order.cardFeePercent || 0,
              cardTotalWithFeeBrl: order.cardTotalWithFeeBrl || null,
              cardProvider: order.cardProvider || "",
            }
          : null,
      supportWhatsapp: (
        process.env.SING_ADMIN_WHATSAPP?.trim() ||
        process.env.SING_TEAM_WHATSAPP?.trim() ||
        "5531988955409"
      ).replace(/\D/g, ""),
    },
  });
}
