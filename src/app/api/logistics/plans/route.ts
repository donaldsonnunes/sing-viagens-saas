import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import {
  buildLogisticsProposalWhatsApp,
  ensureProposalTokenForPlan,
  getLogisticsPlanById,
  listCarRentalQuotes,
  listFeaturedShowVenues,
  listGroundQuotes,
  listGroundVehicleTypes,
  listHotelQuotes,
  listLogisticsPlans,
  listTravelConsolidators,
  listVenueLogisticsHistory,
  logLogisticsAudit,
  recordVenueLogisticsHistory,
  saveLogisticsScenarios,
  updateVenueHistoryOutcomeByPlan,
  upsertGroundQuote,
  upsertLogisticsPlan,
} from "@/lib/logistics/logisticsDb";
import {
  classifyAirOptionChannel,
  compareAirChannels,
  getPasshubAdapterStatus,
} from "@/lib/logistics/consolidatorAdapter";
import { optimizeLogisticsScenarios } from "@/lib/logistics/scenarioOptimizer";
import {
  buildEstimatedQuoteFromSuggestion,
  buildVenueHistoryFromScenario,
  buildVenueKey,
  predictVenueLogistics,
  type VenueLogisticsSuggestion,
} from "@/lib/logistics/venueIntelligence";
import { getAssistedQuoteById } from "@/lib/assistedQuotesDb";
import {
  fetchGroupQuotesFromSupabase,
  fetchPricingConfigFromSupabase,
  updateGroupQuoteInSupabase,
} from "@/lib/db";
import { searchFlightsUnifiedGateway } from "@/lib/flightGateway";
import type {
  AirFlightOptionSnapshot,
  LogisticsPlanItem,
} from "@/lib/logistics/types";

export async function GET(request: Request) {
  const { errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const planId = searchParams.get("planId");

  if (planId) {
    const [plan, quotes, vehicles, venueHistory, hotelQuotes, carRentalQuotes] = await Promise.all([
      getLogisticsPlanById(planId),
      listGroundQuotes(planId),
      listGroundVehicleTypes(),
      listVenueLogisticsHistory(500),
      listHotelQuotes(planId),
      listCarRentalQuotes(planId),
    ]);
    if (!plan) {
      return NextResponse.json({ error: "Plano logístico não encontrado." }, { status: 404 });
    }
    const optimization = optimizeLogisticsScenarios({
      plan,
      airOptions: plan.airOptionsSnapshot,
      groundQuotes: quotes,
      vehicles,
    });
    const venueInsights = predictVenueLogistics({
      venueKey: buildVenueKey({
        eventAddress: plan.eventAddress,
        eventName: plan.eventName,
        eventCity: plan.eventCity,
      }),
      venueLabel: plan.eventAddress || plan.eventName || plan.eventCity,
      eventCity: plan.eventCity,
      eventLat: plan.eventLat ?? null,
      eventLon: plan.eventLon ?? null,
      passengersCount: plan.passengersCount,
      history: venueHistory.filter((h) => h.logisticsPlanId !== plan.id),
    });
    const airChannelComparison = compareAirChannels(plan.airOptionsSnapshot);
    return NextResponse.json({
      ok: true,
      plan,
      quotes,
      hotelQuotes,
      carRentalQuotes,
      vehicles,
      optimization,
      venueInsights,
      airChannelComparison,
    });
  }

  const [plans, groupQuotes, featuredVenues, consolidators] = await Promise.all([
    listLogisticsPlans(),
    fetchGroupQuotesFromSupabase(),
    listFeaturedShowVenues(),
    listTravelConsolidators(),
  ]);
  return NextResponse.json({
    ok: true,
    plans,
    groupQuotes,
    featuredVenues,
    consolidators,
    passhubStatus: getPasshubAdapterStatus(),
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
    const action = String(body?.action || "UPSERT_PLAN").toUpperCase();

    if (action === "GENERATE_PROPOSAL_LINK") {
      const planId = String(body?.planId || "").trim();
      if (!planId) {
        return NextResponse.json({ error: "planId é obrigatório." }, { status: 400 });
      }
      const tokenRes = await ensureProposalTokenForPlan(planId);
      if (!tokenRes.ok || !tokenRes.token) {
        return NextResponse.json(
          { error: tokenRes.error || "Não foi possível gerar link da proposta." },
          { status: 500 }
        );
      }
      const siteUrl = (
        process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
      ).replace(/\/+$/, "");
      const proposalUrl = `${siteUrl}/proposta-logistica/${encodeURIComponent(tokenRes.token)}`;

      await logLogisticsAudit({
        entityType: "logistics_plans",
        entityId: planId,
        actorEmail: session.email,
        actorName: session.name,
        action: "GENERATE_PROPOSAL_LINK",
        newValue: { proposalToken: tokenRes.token, proposalUrl },
      });

      return NextResponse.json({
        ok: true,
        proposalToken: tokenRes.token,
        proposalUrl,
      });
    }

    // 1. Criar / Atualizar Plano Logístico (reutilizando assisted_quote se informado)
    if (action === "UPSERT_PLAN") {
      const nowIso = new Date().toISOString();
      const id = String(body?.id || `log-${Date.now()}`);
      const existing = body?.id ? await getLogisticsPlanById(id) : null;

      let importedAir: AirFlightOptionSnapshot[] = Array.isArray(body?.airOptionsSnapshot)
        ? body.airOptionsSnapshot
        : existing?.airOptionsSnapshot || [];

      let importedCustomer = {
        name: String(body?.customerName || existing?.customerName || "").trim(),
        whatsapp: String(body?.customerWhatsapp || existing?.customerWhatsapp || "").trim(),
        email: String(body?.customerEmail || existing?.customerEmail || "").trim(),
      };

      // Reaproveita cotação assistida existente sem duplicar cadastro!
      if (body?.assistedQuoteId && importedAir.length === 0) {
        const aq = await getAssistedQuoteById(String(body.assistedQuoteId));
        if (aq) {
          if (!importedCustomer.name) importedCustomer.name = aq.customerName;
          if (!importedCustomer.whatsapp) importedCustomer.whatsapp = aq.customerPhone;
          if (!importedCustomer.email) importedCustomer.email = aq.customerEmail;
          if (aq.singTotalPrice > 0) {
            importedAir = [
              {
                id: `air-aq-${aq.id}`,
                airline: aq.airline || "Companhia Aérea",
                flightCode: aq.flightCode || "A DEFINIR",
                originIata: aq.origin,
                destinationIata: aq.destination,
                departureIso: `${aq.departureDate}T${aq.outboundDepartureTime || "09:00"}:00-03:00`,
                arrivalIso: `${aq.departureDate}T${aq.outboundArrivalTime || "11:30"}:00-03:00`,
                returnDepartureIso: aq.returnDate
                  ? `${aq.returnDate}T${aq.returnDepartureTime || "16:00"}:00-03:00`
                  : undefined,
                returnArrivalIso: aq.returnDate
                  ? `${aq.returnDate}T${aq.returnArrivalTime || "18:30"}:00-03:00`
                  : undefined,
                durationMinutes: 150,
                totalGroupPriceBrl: aq.singTotalPrice,
                priceStatus: "QUOTED",
                checkedBagsIncludedPerPax: 0,
                source: `Cotação Assistida ${aq.id}`,
              },
            ];
          }
        }
      }

      const originCity = String(body?.originCity || existing?.originCity || "").trim();
      const eventCity = String(body?.eventCity || existing?.eventCity || "").trim();
      if (!originCity || !eventCity) {
        return NextResponse.json(
          { error: "Cidade de origem e cidade do evento são obrigatórias." },
          { status: 400 }
        );
      }

      const plan: LogisticsPlanItem = {
        id,
        assistedQuoteId: body?.assistedQuoteId ?? existing?.assistedQuoteId ?? null,
        groupQuoteId: body?.groupQuoteId ?? existing?.groupQuoteId ?? null,
        orderId: body?.orderId ?? existing?.orderId ?? null,
        title:
          String(body?.title || "").trim() ||
          `${body?.eventName || eventCity} (${originCity} → ${eventCity})`,
        customerName: importedCustomer.name,
        customerWhatsapp: importedCustomer.whatsapp,
        customerEmail: importedCustomer.email,
        originCity,
        originAddress: String(body?.originAddress ?? existing?.originAddress ?? "").trim(),
        originLat: body?.originLat ?? existing?.originLat ?? null,
        originLon: body?.originLon ?? existing?.originLon ?? null,
        eventName: String(body?.eventName ?? existing?.eventName ?? "").trim(),
        eventCity,
        eventAddress: String(body?.eventAddress ?? existing?.eventAddress ?? "").trim(),
        eventLat: body?.eventLat ?? existing?.eventLat ?? null,
        eventLon: body?.eventLon ?? existing?.eventLon ?? null,
        tripType: body?.tripType === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP",
        departureDate: String(body?.departureDate ?? existing?.departureDate ?? "").trim(),
        returnDate: String(body?.returnDate ?? existing?.returnDate ?? "").trim(),
        eventArrivalDeadline:
          body?.eventArrivalDeadline !== undefined
            ? body.eventArrivalDeadline || null
            : existing?.eventArrivalDeadline || null,
        connectionBufferMinutes: Math.max(
          30,
          Number(body?.connectionBufferMinutes ?? existing?.connectionBufferMinutes ?? 90)
        ),
        airportSearchRadiusKm: Math.max(
          50,
          Math.min(500, Number(body?.airportSearchRadiusKm ?? existing?.airportSearchRadiusKm ?? 200))
        ),
        passengersCount: Math.max(
          1,
          Number(body?.passengersCount ?? existing?.passengersCount ?? 1)
        ),
        checkedBagsCount: Math.max(
          0,
          Number(body?.checkedBagsCount ?? existing?.checkedBagsCount ?? 0)
        ),
        specialBagsCount: Math.max(
          0,
          Number(body?.specialBagsCount ?? existing?.specialBagsCount ?? 0)
        ),
        instruments: Array.isArray(body?.instruments)
          ? body.instruments
          : existing?.instruments || [],
        flexibilityNotes: String(body?.flexibilityNotes ?? existing?.flexibilityNotes ?? "").trim(),
        groundMarginPercent: Math.max(
          0,
          Math.min(50, Number(body?.groundMarginPercent ?? existing?.groundMarginPercent ?? 12))
        ),
        airOptionsSnapshot: importedAir,
        selectedScenarioId: body?.selectedScenarioId ?? existing?.selectedScenarioId ?? null,
        status: (body?.status || existing?.status || "EM_COTACAO") as LogisticsPlanItem["status"],
        createdByEmail: existing?.createdByEmail || session.email,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const res = await upsertLogisticsPlan(plan);
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: 500 });

      await logLogisticsAudit({
        entityType: "logistics_plans",
        entityId: plan.id,
        actorEmail: session.email,
        actorName: session.name,
        action: existing ? "UPDATE_PLAN" : "CREATE_PLAN",
        previousValue: existing,
        newValue: plan,
      });

      const [quotes, vehicles] = await Promise.all([
        listGroundQuotes(plan.id),
        listGroundVehicleTypes(),
      ]);
      const optimization = optimizeLogisticsScenarios({
        plan,
        airOptions: plan.airOptionsSnapshot,
        groundQuotes: quotes,
        vehicles,
      });
      await saveLogisticsScenarios(plan.id, optimization.allScenarios);

      return NextResponse.json({ ok: true, plan, optimization });
    }

    // 2. Consumir opções aéreas do motor atual do portal (reuso integral de searchFlightsUnifiedGateway!)
    if (action === "FETCH_AIR_OPTIONS") {
      const planId = String(body?.planId || "").trim();
      const originIata = String(body?.originIata || "").trim().toUpperCase().slice(0, 3);
      const destinationIata = String(body?.destinationIata || "").trim().toUpperCase().slice(0, 3);
      const isAlternativeAirport = Boolean(body?.isAlternativeAirport);

      const plan = await getLogisticsPlanById(planId);
      if (!plan) return NextResponse.json({ error: "Plano não encontrado." }, { status: 404 });
      if (!originIata || !destinationIata || !plan.departureDate) {
        return NextResponse.json(
          { error: "Informe origem IATA, destino IATA e data de ida no plano." },
          { status: 400 }
        );
      }

      const pricingConfig = await fetchPricingConfigFromSupabase();
      const gatewayRes = await searchFlightsUnifiedGateway({
        searchParams: {
          origin: originIata,
          destination: destinationIata,
          departureDate: plan.departureDate,
          returnDate: plan.tripType === "ROUND_TRIP" ? plan.returnDate : undefined,
          tripType: plan.tripType,
          adults: Math.min(9, Math.max(1, plan.passengersCount)),
          childrenAges: [],
          cabinClass: "ECONOMY",
        },
        pricingConfig,
        allowLiveCreditSpend: Boolean(body?.allowLiveCreditSpend),
      });

      const scaleFactor =
        plan.passengersCount > 9 ? plan.passengersCount / 9 : 1;
      const cheapestReturnPrice =
        plan.tripType === "ROUND_TRIP" && gatewayRes.returnOffers.length > 0
          ? gatewayRes.returnOffers[0].pricingBreakdown.singFinalSalePriceTotal
          : 0;

      const importedOptions: AirFlightOptionSnapshot[] = gatewayRes.offers
        .slice(0, 4)
        .map((o, idx) => {
          const baseTotal =
            (o.pricingBreakdown.singFinalSalePriceTotal + cheapestReturnPrice) *
            scaleFactor;
          return {
            id: `air-${originIata}-${destinationIata}-${idx + 1}-${Date.now()}`,
            airline: o.operatingAirlineName,
            flightCode: o.flightNumber,
            originIata,
            destinationIata,
            departureIso: `${plan.departureDate}T${o.departureTime || "09:00"}:00-03:00`,
            arrivalIso: `${plan.departureDate}T${o.arrivalTime || "11:30"}:00-03:00`,
            durationMinutes: 150,
            totalGroupPriceBrl: Math.round(baseTotal * 100) / 100,
            priceStatus:
              gatewayRes.gatewaySummary.economilhaMode === "ECONOMILHA_LIVE" ||
              gatewayRes.telemetry.liveApiConnected
                ? "QUOTED"
                : "ESTIMATED",
            checkedBagsIncludedPerPax: o.baggagePolicy?.checkedBagsIncluded || 0,
            availableSeats: o.availableSeats ?? null,
            validUntil: o.offerExpiresAt || null,
            source: `Motor Aéreo Sing (${o.sourceGateway || "HYBRID"})`,
            isAlternativeAirport,
          };
        });

      const mergedAir = [...plan.airOptionsSnapshot, ...importedOptions].slice(-12);
      const updatedPlan: LogisticsPlanItem = {
        ...plan,
        airOptionsSnapshot: mergedAir,
        updatedAt: new Date().toISOString(),
      };
      await upsertLogisticsPlan(updatedPlan);

      const [quotes, vehicles] = await Promise.all([
        listGroundQuotes(plan.id),
        listGroundVehicleTypes(),
      ]);
      const optimization = optimizeLogisticsScenarios({
        plan: updatedPlan,
        airOptions: updatedPlan.airOptionsSnapshot,
        groundQuotes: quotes,
        vehicles,
      });
      await saveLogisticsScenarios(plan.id, optimization.allScenarios);

      return NextResponse.json({
        ok: true,
        plan: updatedPlan,
        importedCount: importedOptions.length,
        optimization,
      });
    }

    // 3. Selecionar cenário e gerar proposta WhatsApp pronta
    if (action === "SELECT_SCENARIO") {
      const planId = String(body?.planId || "").trim();
      const scenarioId = String(body?.scenarioId || "").trim();
      const plan = await getLogisticsPlanById(planId);
      if (!plan) return NextResponse.json({ error: "Plano não encontrado." }, { status: 404 });

      const [quotes, vehicles] = await Promise.all([
        listGroundQuotes(plan.id),
        listGroundVehicleTypes(),
      ]);
      const optimization = optimizeLogisticsScenarios({
        plan,
        airOptions: plan.airOptionsSnapshot,
        groundQuotes: quotes,
        vehicles,
      });
      const chosen = optimization.allScenarios.find((s) => s.id === scenarioId);
      if (!chosen) {
        return NextResponse.json({ error: "Cenário não encontrado." }, { status: 404 });
      }

      const updatedPlan: LogisticsPlanItem = {
        ...plan,
        selectedScenarioId: chosen.id,
        status: "PROPOSTA_PRONTA",
        updatedAt: new Date().toISOString(),
      };
      await upsertLogisticsPlan(updatedPlan);
      const planHotels = await listHotelQuotes(updatedPlan.id);
      const bestHotel =
        planHotels.find((h) => h.priceStatus === "CONFIRMED") ||
        planHotels.find((h) => h.priceStatus === "QUOTED") ||
        planHotels[0] ||
        null;
      const firstAir = updatedPlan.airOptionsSnapshot[0];
      const historyRec = buildVenueHistoryFromScenario({
        plan: updatedPlan,
        scenario: chosen,
        recordedByEmail: session.email,
        outcome: "PROPOSED",
      });
      if (bestHotel) {
        historyRec.hotelName = bestHotel.hotelName;
        historyRec.hotelConsolidatorName = bestHotel.consolidatorName;
        historyRec.hotelNightlyBrl = bestHotel.nightlyRateBrl;
      }
      if (firstAir) {
        historyRec.airSourceChannel = classifyAirOptionChannel(firstAir);
      }
      await recordVenueLogisticsHistory(historyRec);
      if (updatedPlan.groupQuoteId) {
        await updateGroupQuoteInSupabase(updatedPlan.groupQuoteId, {
          status: "ATENDIDO",
          logisticsPlanId: updatedPlan.id,
        });
      }
      await logLogisticsAudit({
        entityType: "logistics_plans",
        entityId: plan.id,
        actorEmail: session.email,
        actorName: session.name,
        action: "SELECT_SCENARIO",
        previousValue: { selectedScenarioId: plan.selectedScenarioId },
        newValue: { selectedScenarioId: chosen.id, totalCostBrl: chosen.totalCostBrl },
      });

      const proposal = buildLogisticsProposalWhatsApp(updatedPlan, chosen);
      return NextResponse.json({
        ok: true,
        plan: updatedPlan,
        selectedScenario: chosen,
        proposalWhatsApp: proposal.formattedMessage,
        whatsappDeepLink: proposal.whatsappDeepLink,
      });
    }

    // 4. Aprovar / Confirmar execução do plano (eleva peso preditivo para APPROVED = 1.5x)
    if (action === "APPROVE_PLAN") {
      const planId = String(body?.planId || "").trim();
      const plan = await getLogisticsPlanById(planId);
      if (!plan) return NextResponse.json({ error: "Plano não encontrado." }, { status: 404 });

      const updatedPlan: LogisticsPlanItem = {
        ...plan,
        status: "APROVADO",
        updatedAt: new Date().toISOString(),
      };
      await upsertLogisticsPlan(updatedPlan);
      await updateVenueHistoryOutcomeByPlan(plan.id, "APPROVED");
      if (updatedPlan.groupQuoteId) {
        await updateGroupQuoteInSupabase(updatedPlan.groupQuoteId, {
          status: "CONVERTIDO",
          logisticsPlanId: updatedPlan.id,
        });
      }
      await logLogisticsAudit({
        entityType: "logistics_plans",
        entityId: plan.id,
        actorEmail: session.email,
        actorName: session.name,
        action: "APPROVE_PLAN",
        previousValue: { status: plan.status },
        newValue: { status: "APROVADO" },
      });
      return NextResponse.json({ ok: true, plan: updatedPlan });
    }

    // 5. Aplicar sugestão preditiva da casa de show (gera cotação ESTIMATED para reconfirmação)
    if (action === "APPLY_VENUE_SUGGESTION") {
      const planId = String(body?.planId || "").trim();
      const suggestion = body?.suggestion as VenueLogisticsSuggestion | undefined;
      const plan = await getLogisticsPlanById(planId);
      if (!plan) return NextResponse.json({ error: "Plano não encontrado." }, { status: 404 });
      if (!suggestion) {
        return NextResponse.json({ error: "Sugestão preditiva inválida." }, { status: 400 });
      }

      const vehicles = await listGroundVehicleTypes();
      const draftQuote = buildEstimatedQuoteFromSuggestion({
        suggestion,
        plan,
        vehicles,
        recordedByEmail: session.email,
      });
      const savedQuote = await upsertGroundQuote(draftQuote);
      if (!savedQuote.ok) {
        return NextResponse.json({ error: savedQuote.error }, { status: 500 });
      }

      await logLogisticsAudit({
        entityType: "ground_quotes",
        entityId: draftQuote.id,
        actorEmail: session.email,
        actorName: session.name,
        action: "APPLY_VENUE_SUGGESTION",
        newValue: { patternKey: suggestion.patternKey, quoteId: draftQuote.id },
      });

      const quotes = await listGroundQuotes(plan.id);
      const optimization = optimizeLogisticsScenarios({
        plan,
        airOptions: plan.airOptionsSnapshot,
        groundQuotes: quotes,
        vehicles,
      });
      await saveLogisticsScenarios(plan.id, optimization.allScenarios);

      return NextResponse.json({
        ok: true,
        quote: draftQuote,
        quotes,
        optimization,
      });
    }

    return NextResponse.json({ error: "Ação desconhecida." }, { status: 400 });
  } catch (err) {
    console.error("[Logistics Plans] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao processar plano logístico." },
      { status: 500 }
    );
  }
}
