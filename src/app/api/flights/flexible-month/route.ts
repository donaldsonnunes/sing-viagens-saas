import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import {
  fetchPricingConfigFromSupabase,
  insertSearchHistoryToSupabase,
} from "@/lib/db";
import { isSameCityAirports } from "@/data/airports";
import { executeFlexibleMonthQuoteSearch } from "@/lib/flexibleMonthSearch";
import { normalizeSelectedMilesPrograms } from "@/lib/milesProgramsCatalog";

export async function POST(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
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

    const milesOnlyMode = Boolean(body.milesOnlyMode);
    const selectedMilesPrograms = normalizeSelectedMilesPrograms(
      body.selectedMilesPrograms
    );

    const pricingConfig = await fetchPricingConfigFromSupabase();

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
      allowLiveCreditSpend: body.allowLiveCreditSpend !== false,
      milesOnlyMode,
      selectedMilesPrograms,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || "Não foi possível avaliar as datas do mês." },
        { status: 400 }
      );
    }

    if (result.bestPair && Array.isArray(result.offers) && result.offers.length > 0) {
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
        externalSource: "ASSISTED_QUOTE",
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
      gatewaySummary: result.gatewaySummary,
      priceHistory: result.priceHistory,
      fixedAwardOpportunities: result.fixedAwardOpportunities || [],
    });
  } catch (err) {
    console.error("Error in /api/flights/flexible-month:", err);
    return NextResponse.json(
      { error: "Erro ao processar busca por data flexível no mês." },
      { status: 500 }
    );
  }
}
