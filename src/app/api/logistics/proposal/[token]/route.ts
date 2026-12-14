import { NextResponse } from "next/server";
import {
  approveLogisticsPlanByProposalToken,
  getLogisticsPlanByProposalToken,
  listCarRentalQuotes,
  listGroundQuotes,
  listGroundVehicleTypes,
  listHotelQuotes,
  logLogisticsAudit,
  recordVenueLogisticsHistory,
} from "@/lib/logistics/logisticsDb";
import { optimizeLogisticsScenarios } from "@/lib/logistics/scenarioOptimizer";
import { buildVenueHistoryFromScenario } from "@/lib/logistics/venueIntelligence";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const plan = await getLogisticsPlanByProposalToken(token);
  if (!plan) {
    return NextResponse.json(
      { error: "Proposta logística não encontrada ou link inválido." },
      { status: 404 }
    );
  }

  const [quotes, vehicles, hotelQuotes, carRentalQuotes] = await Promise.all([
    listGroundQuotes(plan.id),
    listGroundVehicleTypes(),
    listHotelQuotes(plan.id),
    listCarRentalQuotes(plan.id),
  ]);

  const optimization = optimizeLogisticsScenarios({
    plan,
    airOptions: plan.airOptionsSnapshot,
    groundQuotes: quotes,
    vehicles,
  });

  // Visão pública sanitizada (sem expor margens internas ou e-mails operacionais)
  const publicScenarios = optimization.allScenarios.map((sc) => ({
    id: sc.id,
    scenarioCode: sc.scenarioCode,
    title: sc.title,
    summary: sc.compositionSummary,
    isRecommended: sc.isRecommended,
    feasible: sc.isFeasible,
    priceClassification: sc.classification,
    totalCostBrl: sc.totalCostBrl,
    costPerPassengerBrl: sc.costPerPassengerBrl,
    totalDurationMinutes: sc.totalDurationMinutes,
    airCostBrl: sc.airCostBrl,
    groundCostBrl: sc.groundCostBrl,
    legs: sc.legs,
    alerts: sc.warnings,
  }));

  const publicHotels = hotelQuotes.map((h) => ({
    id: h.id,
    hotelName: h.hotelName,
    roomType: h.roomType,
    roomsCount: h.roomsCount,
    nightsCount: h.nightsCount,
    distanceToVenueKm: h.distanceToVenueKm,
    breakfastIncluded: h.breakfastIncluded,
    freeCancellation: h.freeCancellation,
    totalCalculatedBrl: h.totalCalculatedBrl,
    priceStatus: h.priceStatus,
  }));

  const publicCars = carRentalQuotes.map((c) => ({
    id: c.id,
    rentalAgency: c.rentalAgency,
    vehicleCategory: c.vehicleCategory,
    pickupLocation: c.pickupLocation,
    vehiclesCount: c.vehiclesCount,
    daysCount: c.daysCount,
    unlimitedKm: c.unlimitedKm,
    freeCancellation: c.freeCancellation,
    totalCalculatedBrl: c.totalCalculatedBrl,
    priceStatus: c.priceStatus,
  }));

  return NextResponse.json({
    ok: true,
    proposal: {
      id: plan.id,
      title: plan.title,
      customerName: plan.customerName,
      eventName: plan.eventName,
      eventCity: plan.eventCity,
      eventAddress: plan.eventAddress,
      originCity: plan.originCity,
      tripType: plan.tripType,
      departureDate: plan.departureDate,
      returnDate: plan.returnDate,
      passengersCount: plan.passengersCount,
      checkedBagsCount: plan.checkedBagsCount,
      specialBagsCount: plan.specialBagsCount,
      status: plan.status,
      approvedScenarioCode: plan.proposalApprovedScenarioCode || null,
      approvedByName: plan.proposalApprovedByName || null,
      approvedAt: plan.proposalApprovedAt || null,
      clientNotes: plan.proposalClientNotes || "",
      recommendedCode: optimization.recommendedConfirmed?.scenarioCode || null,
      scenarios: publicScenarios,
      hotels: publicHotels,
      carRentals: publicCars,
    },
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const plan = await getLogisticsPlanByProposalToken(token);
  if (!plan) {
    return NextResponse.json(
      { error: "Proposta logística não encontrada." },
      { status: 404 }
    );
  }

  try {
    const body = await request.json();
    const scenarioCode = String(body?.scenarioCode || "").trim().toUpperCase();
    const approverName = String(body?.approverName || "").trim().slice(0, 120);
    const approverEmail = String(body?.approverEmail || "").trim().toLowerCase().slice(0, 160);
    const clientNotes = String(body?.clientNotes || "").trim().slice(0, 800);

    if (!scenarioCode || !approverName || !approverEmail.includes("@")) {
      return NextResponse.json(
        { error: "Selecione um cenário e informe seu nome e e-mail para aprovar a proposta." },
        { status: 400 }
      );
    }

    const [quotes, vehicles, hotelQuotes] = await Promise.all([
      listGroundQuotes(plan.id),
      listGroundVehicleTypes(),
      listHotelQuotes(plan.id),
    ]);

    const optimization = optimizeLogisticsScenarios({
      plan,
      airOptions: plan.airOptionsSnapshot,
      groundQuotes: quotes,
      vehicles,
    });

    const chosen = optimization.allScenarios.find((s) => s.scenarioCode === scenarioCode);
    if (!chosen) {
      return NextResponse.json(
        { error: "Cenário selecionado não encontrado nesta proposta." },
        { status: 400 }
      );
    }

    const saved = await approveLogisticsPlanByProposalToken({
      planId: plan.id,
      scenarioCode: chosen.scenarioCode,
      scenarioId: chosen.id,
      approverName,
      approverEmail,
      clientNotes,
    });

    if (!saved.ok) {
      return NextResponse.json(
        { error: saved.error || "Falha ao registrar aprovação." },
        { status: 500 }
      );
    }

    // Alimenta a inteligência preditiva da casa de show/evento
    try {
      const historyRecord = buildVenueHistoryFromScenario({
        plan,
        scenario: chosen,
        outcome: "APPROVED",
        recordedByEmail: approverEmail,
      });
      await recordVenueLogisticsHistory(historyRecord);
    } catch {
      // não bloqueia aprovação do cliente
    }

    await logLogisticsAudit({
      entityType: "logistics_plans",
      entityId: plan.id,
      actorEmail: approverEmail,
      actorName: approverName,
      action: "CLIENT_APPROVED_PROPOSAL_ONLINE",
      newValue: {
        scenarioCode: chosen.scenarioCode,
        totalCostBrl: chosen.totalCostBrl,
        clientNotes,
      },
    });

    // Notifica a equipe Sing Viagens por e-mail (Resend)
    const resendKey = process.env.RESEND_API_KEY?.trim();
    if (resendKey) {
      const fromEmail =
        process.env.ALERT_FROM_EMAIL?.trim() || "Sing Viagens <contato@singviagens.com.br>";
      const toEmail =
        process.env.SING_CRM_NOTIFY_EMAIL?.trim() || "contato@singviagens.com.br";
      const firstName = approverName.split(/\s+/)[0] || "Cliente";
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          subject: `[Sing] Proposta Logística APROVADA - ${firstName} (Cenário ${chosen.scenarioCode})`,
          text: [
            `PROPOSTA LOGÍSTICA APROVADA ONLINE!`,
            `Plano: ${plan.title} (${plan.id})`,
            `Evento: ${plan.eventName} (${plan.eventCity})`,
            `Cenário Aprovado: ${chosen.scenarioCode} — ${chosen.title}`,
            `Valor Total: R$ ${chosen.totalCostBrl.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
            `Aprovado por: ${approverName} (${approverEmail})`,
            ...(clientNotes ? [`Observações do cliente: ${clientNotes}`] : []),
          ].join("\n"),
        }),
      }).catch(() => {});
    }

    return NextResponse.json({
      ok: true,
      approvedScenarioCode: chosen.scenarioCode,
      approvedAt: saved.approvedAt,
      approvedByName: approverName,
    });
  } catch (err) {
    console.error("[Public Logistics Proposal] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao processar aprovação da proposta." },
      { status: 500 }
    );
  }
}
