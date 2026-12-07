import { NextResponse } from "next/server";
import { fetchDatabaseFromSupabase } from "@/lib/db";
import { fetchRoutePriceHistoryFromEconomilha } from "@/lib/economilhaService";
import { getSessionFromRequest } from "@/lib/authSession";
import { isSameCityAirports } from "@/data/airports";

/**
 * GET /api/flights/history?origin=GRU&destination=LIS&cabinClass=ECONOMY&lookbackDays=30&month=2027-03
 * Consulta o histórico de preços da rota (preço de referência, datas mais baratas e ranking por Cia)
 * sem consumir créditos de busca em tempo real.
 */
export async function GET(request: Request) {
  try {
    const session = getSessionFromRequest(request);
    const isAdmin = session?.role === "ADMIN";

    const { searchParams } = new URL(request.url);
    const origin = (searchParams.get("origin") || "GRU").trim().toUpperCase();
    const destination = (searchParams.get("destination") || "LIS")
      .trim()
      .toUpperCase();
    if (isSameCityAirports(origin, destination)) {
      return NextResponse.json(
        {
          error:
            "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes.",
        },
        { status: 400 }
      );
    }
    const cabinClassParam = (searchParams.get("cabinClass") || "ECONOMY").toUpperCase();
    const cabinClass =
      cabinClassParam === "BUSINESS" || cabinClassParam === "PREMIUM_ECONOMY"
        ? cabinClassParam
        : "ECONOMY";
    const lookbackDays = Math.max(
      1,
      Math.min(30, Number(searchParams.get("lookbackDays") || 30))
    );
    const targetMonth = (searchParams.get("month") || "").trim();
    const allowLiveApi = searchParams.get("live") !== "false";
    const forceRefresh = searchParams.get("refresh") === "true";

    const db = await fetchDatabaseFromSupabase();
    const history = await fetchRoutePriceHistoryFromEconomilha({
      origin,
      destination,
      cabinClass,
      pricingConfig: db.pricingConfig,
      allowLiveApi,
      lookbackDays,
      targetMonth: /^\d{4}-\d{2}$/.test(targetMonth) ? targetMonth : undefined,
      forceRefresh,
    });

    // Para usuários comuns, não expõe nomes técnicos de fornecedor externo
    const publicHistory = isAdmin
      ? history
      : {
          ...history,
          source: history.source === "ECONOMILHA_LIVE" ? "LIVE" : "ESTIMATED",
          accessStatus: undefined,
        };

    return NextResponse.json({
      success: true,
      history: publicHistory,
      isLiveData: history.source === "ECONOMILHA_LIVE",
    });
  } catch (err: any) {
    console.error("Error in GET /api/flights/history:", err);
    return NextResponse.json(
      { error: err?.message || "Falha ao consultar histórico de preços." },
      { status: 500 }
    );
  }
}
