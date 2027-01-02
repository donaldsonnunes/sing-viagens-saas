import { NextResponse } from "next/server";
import {
  fetchPricingConfigFromSupabase,
  insertSearchHistoryToSupabase,
  logExternalApiTestToSupabase,
} from "@/lib/db";
import { FlightSearchParams } from "@/lib/flightEngine";
import {
  SearchOptimizationStrategy,
  ApiViagensProvider,
} from "@/lib/apiViagensService";
import {
  FlightProviderMode,
  searchFlightsUnifiedGateway,
} from "@/lib/flightGateway";
import { getSessionFromRequest } from "@/lib/authSession";
import { isSameCityAirports } from "@/data/airports";
import { evaluateFixedAwardOpportunities } from "@/lib/fixedAwardTable";
import { normalizeSelectedMilesPrograms } from "@/lib/milesProgramsCatalog";
import { triggerBackgroundBalcaoSyncIfStale } from "@/lib/balcaoMilhasSync";

export async function POST(request: Request) {
  const startMs = Date.now();
  try {
    const body = await request.json();
    const session = getSessionFromRequest(request);
    const wantsPaidLiveSearch = Boolean(body.allowLiveCreditSpend);
    const wantsStream = Boolean(body.stream);

    // Regra de proteção de créditos: buscas em APIs/sites cobrados exigem usuário autenticado
    if (wantsPaidLiveSearch && !session) {
      return NextResponse.json(
        {
          requiresAuth: true,
          loginUrl: "/conta?redirect=/pesquisa",
          error:
            "Faça login ou crie sua conta gratuita para pesquisar passagens em tempo real.",
        },
        { status: 401 }
      );
    }

    const pricingConfig = await fetchPricingConfigFromSupabase();
    triggerBackgroundBalcaoSyncIfStale(pricingConfig);

    const searchParams: FlightSearchParams = {
      origin: String(body.origin || "GRU").trim().toUpperCase(),
      destination: String(body.destination || "GIG").trim().toUpperCase(),
      departureDate: body.departureDate || "2026-12-10",
      returnDate: body.returnDate || "2026-12-15",
      tripType: body.tripType === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP",
      adults: Math.max(1, Number(body.adults) || 1),
      childrenAges: Array.isArray(body.childrenAges)
        ? body.childrenAges.map((n: unknown) =>
            Math.max(0, Math.min(17, Number(n) || 0))
          )
        : [],
      cabinClass: body.cabinClass || "ECONOMY",
    };

    if (isSameCityAirports(searchParams.origin, searchParams.destination)) {
      return NextResponse.json(
        {
          error:
            "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes.",
        },
        { status: 400 }
      );
    }

    const strategy: SearchOptimizationStrategy =
      body.strategy === "CASH_FIRST" ||
      body.strategy === "ALL_ELIGIBLE" ||
      body.strategy === "CUSTOM"
        ? body.strategy
        : "SMART_ECONOMY";

    const customProviders: ApiViagensProvider[] | undefined = Array.isArray(
      body.customProviders
    )
      ? body.customProviders
      : undefined;

    const providerMode: FlightProviderMode =
      body.providerMode === "APIVIAGENS" || body.providerMode === "ECONOMILHA"
        ? body.providerMode
        : "HYBRID";

    const milesOnlyMode = Boolean(body.milesOnlyMode);
    const selectedMilesPrograms = normalizeSelectedMilesPrograms(
      body.selectedMilesPrograms
    );

    const isAssistedQuoteContext =
      String(body.searchContext || "").toUpperCase() === "ASSISTED_QUOTE";

    const persistHistoryAndLog = async (result: {
      offers: any[];
      returnOffers: any[];
      telemetry: any;
    }) => {
      if (
        result.offers.length === 0 ||
        body.saveToHistory === false ||
        !session ||
        (session.role === "ADMIN" && !isAssistedQuoteContext)
      ) {
        return;
      }
      const lowestOutboundSing = Math.min(
        ...result.offers.map((o) => o.pricingBreakdown.singFinalSalePriceTotal)
      );
      const lowestReturnSing =
        searchParams.tripType === "ROUND_TRIP" && result.returnOffers.length > 0
          ? Math.min(
              ...result.returnOffers.map(
                (o) => o.pricingBreakdown.singFinalSalePriceTotal
              )
            )
          : 0;
      const lowestSingPrice = lowestOutboundSing + lowestReturnSing;

      const lowestOutboundAirlineDirect = Math.min(
        ...result.offers.map(
          (o) =>
            o.airlineDirectComparison.find((c: any) => c.isSameOperatedFlight)
              ?.directWebsitePriceTotal ||
            o.pricingBreakdown.singFinalSalePriceTotal
        )
      );
      const lowestReturnAirlineDirect =
        searchParams.tripType === "ROUND_TRIP" && result.returnOffers.length > 0
          ? Math.min(
              ...result.returnOffers.map(
                (o) =>
                  o.airlineDirectComparison.find((c: any) => c.isSameOperatedFlight)
                    ?.directWebsitePriceTotal ||
                  o.pricingBreakdown.singFinalSalePriceTotal
              )
            )
          : 0;
      const lowestAirlineDirectPrice =
        lowestOutboundAirlineDirect + lowestReturnAirlineDirect;

      const newHistoryItem = {
        id: `sch-${Date.now()}`,
        userId: session.userId,
        userEmail: session.email,
        origin: searchParams.origin,
        destination: searchParams.destination,
        departureDate: searchParams.departureDate,
        returnDate: searchParams.returnDate,
        tripType: searchParams.tripType,
        adults: searchParams.adults,
        childrenAges: searchParams.childrenAges,
        cabinClass: searchParams.cabinClass,
        lowestSingPrice,
        lowestAirlineDirectPrice,
        externalSource: isAssistedQuoteContext ? "ASSISTED_QUOTE" : "",
        createdAt: new Date().toISOString(),
      };

      await Promise.all([
        insertSearchHistoryToSupabase(newHistoryItem),
        logExternalApiTestToSupabase({
          providerName: result.telemetry.cacheHit
            ? "APIVIAGENS_CACHE_HIT_0_CREDITS"
            : "APIVIAGENS_SMART_ROUTER",
          endpoint: "/api/flights/search",
          requestPayload: {
            ...searchParams,
            strategy: result.telemetry.strategyApplied,
            queriedProviders: result.telemetry.queriedProviders,
          },
          responsePayload: {
            offersCount: result.offers.length,
            lowestSingPrice,
            lowestAirlineDirectPrice,
            cacheHit: result.telemetry.cacheHit,
            creditsConsumed: result.telemetry.creditsConsumedThisCall,
            creditsSaved: result.telemetry.creditsSavedThisCall,
          },
          httpStatus: 200,
          latencyMs: Date.now() - startMs,
          notes: `Busca ${searchParams.origin}->${searchParams.destination} | Cache:${
            result.telemetry.cacheHit ? "HIT" : "MISS"
          } | Créd. usados:${result.telemetry.creditsConsumedThisCall} / Poupados:${
            result.telemetry.creditsSavedThisCall
          }`,
        }),
      ]).catch(() => {});
    };

    // MODO STREAMING PROGRESSIVO (NDJSON): envia os voos assim que cada fonte responde, sem esperar o calendário do mês!
    if (wantsStream) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          const pushEvent = (payload: Record<string, unknown>) => {
            try {
              controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
            } catch {
              // cliente desconectou
            }
          };

          try {
            const result = await searchFlightsUnifiedGateway({
              searchParams,
              pricingConfig,
              providerMode,
              strategy,
              customProviders,
              forceRefresh: Boolean(body.forceRefresh),
              allowLiveCreditSpend: Boolean(wantsPaidLiveSearch && session),
              expandAllPrograms: Boolean(body.expandAllPrograms),
              milesOnlyMode,
              selectedMilesPrograms,
              includeTaxesAndBaggage: isAssistedQuoteContext || milesOnlyMode,
              onProgress: (ev) => {
                pushEvent(ev as unknown as Record<string, unknown>);
              },
            });

            // Persiste histórico/log sem atrasar a exibição dos voos já entregues
            await persistHistoryAndLog(result);
            pushEvent({ type: "DONE", latencyMs: Date.now() - startMs });
          } catch (err) {
            console.error("Error in streaming /api/flights/search:", err);
            pushEvent({
              type: "ERROR",
              error: "Erro ao processar pesquisa de voos.",
            });
          } finally {
            try {
              controller.close();
            } catch {
              // already closed
            }
          }
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "X-Accel-Buffering": "no",
        },
      });
    }

    // MODO JSON CLÁSSICO (retrocompatibilidade total com Partner API e integrações)
    const result = await searchFlightsUnifiedGateway({
      searchParams,
      pricingConfig,
      providerMode,
      strategy,
      customProviders,
      forceRefresh: Boolean(body.forceRefresh),
      allowLiveCreditSpend: Boolean(wantsPaidLiveSearch && session),
      expandAllPrograms: Boolean(body.expandAllPrograms),
      milesOnlyMode,
      selectedMilesPrograms,
      includeTaxesAndBaggage: isAssistedQuoteContext || milesOnlyMode,
    });

    await persistHistoryAndLog(result);

    // Inteligência de Tabelas Fixas / Sweet Spots (visível apenas para ADMIN/Atendente)
    let fixedAwardOpportunities: ReturnType<typeof evaluateFixedAwardOpportunities> | undefined;
    if (session?.role === "ADMIN") {
      const paidSeats =
        Math.max(1, searchParams.adults) +
        (searchParams.childrenAges || []).filter((a) => a >= 2).length;
      const minOutCost =
        result.offers.length > 0
          ? Math.min(
              ...result.offers
                .map((o) => Number(o.pricingBreakdown?.totalMilesCostWithTaxes || 0))
                .filter((n) => n > 0)
            )
          : 0;
      const minRetCost =
        searchParams.tripType === "ROUND_TRIP" && result.returnOffers.length > 0
          ? Math.min(
              ...result.returnOffers
                .map((o) => Number(o.pricingBreakdown?.totalMilesCostWithTaxes || 0))
                .filter((n) => n > 0)
            )
          : 0;
      const bestDynamicCostBrl =
        (Number.isFinite(minOutCost) ? minOutCost : 0) +
        (Number.isFinite(minRetCost) ? minRetCost : 0);

      fixedAwardOpportunities = evaluateFixedAwardOpportunities({
        origin: searchParams.origin,
        destination: searchParams.destination,
        cabinClass: searchParams.cabinClass,
        tripType: searchParams.tripType,
        paidSeatsCount: paidSeats,
        bestDynamicCostBrl,
        pricingConfig,
      });
    }

    return NextResponse.json({
      offers: result.offers,
      returnOffers: result.returnOffers,
      priceScope: "PER_LEG",
      pricingConfig,
      searchParams,
      telemetry: result.telemetry,
      preSearchCalendar: result.preSearchCalendar,
      monthlyCalendarDays: result.monthlyCalendarDays,
      priceHistory: result.priceHistory,
      gatewaySummary: result.gatewaySummary,
      monthlyCalendarSummary: result.monthlyCalendarSummary,
      routeIntelligence: result.routeIntelligence,
      ...(fixedAwardOpportunities ? { fixedAwardOpportunities } : {}),
    });
  } catch (err) {
    console.error("Error in /api/flights/search:", err);
    return NextResponse.json(
      { error: "Erro ao processar pesquisa de voos." },
      { status: 500 }
    );
  }
}
