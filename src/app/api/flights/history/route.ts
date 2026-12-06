import { NextResponse } from "next/server";
import { fetchDatabaseFromSupabase } from "@/lib/db";
import { fetchRoutePriceHistoryFromEconomilha } from "@/lib/economilhaService";

/**
 * GET /api/flights/history?origin=GRU&destination=LIS&cabinClass=ECONOMY
 * Consulta o histórico de preços da rota via EconoMilha API (menor preço, média e tendência).
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const origin = (searchParams.get("origin") || "GRU").trim().toUpperCase();
    const destination = (searchParams.get("destination") || "GIG")
      .trim()
      .toUpperCase();
    const cabinClassParam = (searchParams.get("cabinClass") || "ECONOMY").toUpperCase();
    const cabinClass =
      cabinClassParam === "BUSINESS" || cabinClassParam === "PREMIUM_ECONOMY"
        ? cabinClassParam
        : "ECONOMY";
    const allowLiveApi = searchParams.get("live") !== "false";

    const db = await fetchDatabaseFromSupabase();
    const history = await fetchRoutePriceHistoryFromEconomilha({
      origin,
      destination,
      cabinClass,
      pricingConfig: db.pricingConfig,
      allowLiveApi,
    });

    return NextResponse.json({
      success: true,
      history,
    });
  } catch (err: any) {
    console.error("Error in GET /api/flights/history:", err);
    return NextResponse.json(
      { error: err?.message || "Falha ao consultar histórico de preços." },
      { status: 500 }
    );
  }
}
