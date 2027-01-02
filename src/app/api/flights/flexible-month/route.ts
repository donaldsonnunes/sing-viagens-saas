import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/authSession";
import {
  fetchPricingConfigFromSupabase,
  insertSearchHistoryToSupabase,
} from "@/lib/db";
import { isSameCityAirports } from "@/data/airports";
import { executeFlexibleMonthQuoteSearch } from "@/lib/flexibleMonthSearch";
import { normalizeSelectedMilesPrograms } from "@/lib/milesProgramsCatalog";
import { triggerBackgroundBalcaoSyncIfStale } from "@/lib/balcaoMilhasSync";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const session = getSessionFromRequest(request);
    const wantsPaidLiveSearch = body.allowLiveCreditSpend !== false;

    if (wantsPaidLiveSearch && !session) {
      return NextResponse.json(
        {
          requiresAuth: true,
          loginUrl: "/conta?redirect=/pesquisa",
          error:
            "Faça login ou crie sua conta gratuita para pesquisar o mês mais barato em tempo real.",
        },
        { status: 401 }
      );
    }

    const isAdmin = session?.role === "ADMIN";
    const origin = String(body.origin || "").trim().toUpperCase();
    const destination = String(body.destination || "").trim().toUpperCase();

    if (!origin || !destination) {
      return NextResponse.json(
        { error: "Informe os códigos IATA de origem e destino." },
        { status: 400 }
      );
    }

    if (isSameCityAirports(origin, destination)) {
      return NextResponse.json(
        {
          error:
            "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes.",
        },
        { status: 400 }
      );
    }

    const outboundMonth = String(body.outboundMonth || "").trim();
    const tripType = body.tripType === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP";
    const returnMonth =
      tripType === "ROUND_TRIP"
        ? String(body.returnMonth || outboundMonth).trim()
        : undefined;
    const stayDays = Math.max(1, Math.min(180, Number(body.stayDays) || 7));
    const flexToleranceDays = Math.max(
      0,
      Math.min(3, Number(body.flexToleranceDays) || 0)
    );
    const adults = Math.max(1, Math.min(9, Number(body.adults) || 1));
    const childrenAges = Array.isArray(body.childrenAges)
      ? body.childrenAges.map((n: unknown) =>
          Math.max(0, Math.min(17, Number(n) || 0))
        )
      : [];
    const cabinClass =
      body.cabinClass === "BUSINESS" || body.cabinClass === "PREMIUM_ECONOMY"
        ? body.cabinClass
        : "ECONOMY";

    const milesOnlyMode = isAdmin ? Boolean(body.milesOnlyMode) : false;
    const selectedMilesPrograms = isAdmin
      ? normalizeSelectedMilesPrograms(body.selectedMilesPrograms)
      : [];
    const isAssistedQuoteContext =
      isAdmin &&
      String(body.searchContext || "ASSISTED_QUOTE").toUpperCase() ===
        "ASSISTED_QUOTE";

    const pricingConfig = await fetchPricingConfigFromSupabase();
    triggerBackgroundBalcaoSyncIfStale(pricingConfig);

    const result = await executeFlexibleMonthQuoteSearch({
      origin,
      destination,
      outboundMonth,
      returnMonth,
      tripType,
      stayDays,
      flexToleranceDays,
      adults,
      childrenAges,
      cabinClass,
      pricingConfig,
      allowLiveCreditSpend: Boolean(wantsPaidLiveSearch && session),
      milesOnlyMode,
      selectedMilesPrograms,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || "Não foi possível avaliar as datas do mês." },
        { status: 400 }
      );
    }

    if (
      session &&
      (!isAdmin || isAssistedQuoteContext) &&
      result.bestPair &&
      Array.isArray(result.offers) &&
      result.offers.length > 0
    ) {
      const lowestSingPrice = Math.min(
        ...result.offers.map(
          (o) =>
            Number(o.pricingBreakdown?.singFinalSalePriceTotal || 0) ||
            Number(result.bestPair?.cashReferencePriceBrl || 0)
        )
      );
      const lowestAirlineDirectPrice = Math.max(
        lowestSingPrice,
        Number(result.bestPair.cashReferencePriceBrl || lowestSingPrice)
      );
      insertSearchHistoryToSupabase({
        id: `sch-flex-${Date.now()}`,
        userId: session.userId,
        userEmail: session.email,
        origin,
        destination,
        departureDate: result.bestPair.outboundDate,
        returnDate: result.bestPair.returnDate || undefined,
        tripType,
        adults,
        childrenAges,
        cabinClass,
        lowestSingPrice,
        lowestAirlineDirectPrice,
        externalSource: isAssistedQuoteContext ? "ASSISTED_QUOTE" : "",
        createdAt: new Date().toISOString(),
      }).catch(() => {});
    }

    return NextResponse.json({
      ok: true,
      bestPair: result.bestPair,
      rankedPairs: result.rankedPairs || [],
      monthAverageBrl: result.monthAverageBrl || 0,
      monthHighestBrl: result.monthHighestBrl || 0,
      evaluatedDaysCount: result.evaluatedDaysCount || 0,
      offers: result.offers || [],
      returnOffers: result.returnOffers || [],
      gatewaySummary: isAdmin ? result.gatewaySummary : undefined,
      priceHistory: result.priceHistory,
      ...(isAdmin
        ? { fixedAwardOpportunities: result.fixedAwardOpportunities || [] }
        : {}),
    });
  } catch (err) {
    console.error("Error in /api/flights/flexible-month:", err);
    return NextResponse.json(
      { error: "Erro ao processar busca por data flexível no mês." },
      { status: 500 }
    );
  }
}
