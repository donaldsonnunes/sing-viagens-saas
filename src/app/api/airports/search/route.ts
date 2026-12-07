import { NextResponse } from "next/server";
import {
  findGlobalAirportByIata,
  getGlobalAirportsStats,
  searchGlobalAirports,
} from "@/lib/worldAirportsSearch";

/**
 * GET /api/airports/search?q=gramado&excludeSameCityAs=GRU&limit=25&includeMetro=true
 * GET /api/airports/search?iata=JJD
 *
 * Autocomplete mundial de aeroportos comerciais (5.500+ aeroportos IATA + grupos "Todos os aeroportos"
 * + destinos turísticos) em memória, sem custo de API externa.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const exactIata = (searchParams.get("iata") || "").trim().toUpperCase();

    if (exactIata) {
      const airport = findGlobalAirportByIata(exactIata);
      return NextResponse.json({
        ok: true,
        airport,
        stats: getGlobalAirportsStats(),
      });
    }

    const q = searchParams.get("q") || "";
    const excludeSameCityAs = (searchParams.get("excludeSameCityAs") || "")
      .trim()
      .toUpperCase();
    const limit = Math.max(1, Math.min(50, Number(searchParams.get("limit") || 25)));
    const includeMetroGroups = searchParams.get("includeMetro") !== "false";

    const { results, blockedBySameCity, totalCatalogCount } = searchGlobalAirports(q, {
      excludeSameCityAsIata: excludeSameCityAs || undefined,
      limit,
      includeMetroGroups,
    });

    return NextResponse.json({
      ok: true,
      query: q,
      results,
      blockedBySameCity,
      totalCatalogCount,
    });
  } catch (err: any) {
    console.error("Error in GET /api/airports/search:", err);
    return NextResponse.json(
      { ok: false, error: err?.message || "Falha ao buscar aeroportos." },
      { status: 500 }
    );
  }
}
