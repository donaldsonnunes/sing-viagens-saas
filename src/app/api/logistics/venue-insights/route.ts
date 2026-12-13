import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import {
  listFeaturedShowVenues,
  listVenueLogisticsHistory,
} from "@/lib/logistics/logisticsDb";
import {
  buildVenueKey,
  predictVenueLogistics,
} from "@/lib/logistics/venueIntelligence";

/**
 * GET /api/logistics/venue-insights
 * - Com ?eventCity=... (&eventAddress=...&eventName=...&passengersCount=...):
 *   retorna recomendações preditivas baseadas nas logísticas já usadas nessa casa de show / cidade.
 * - Sem parâmetros: retorna o catálogo de casas de show (vitrine + histórico aprendido).
 */
export async function GET(request: Request) {
  const { errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const eventCity = String(searchParams.get("eventCity") || "").trim();
  const eventAddress = String(searchParams.get("eventAddress") || "").trim();
  const eventName = String(searchParams.get("eventName") || "").trim();
  const passengersCount = Math.max(1, Number(searchParams.get("passengersCount") || 15));
  const eventLatRaw = searchParams.get("eventLat");
  const eventLonRaw = searchParams.get("eventLon");
  const eventLat = eventLatRaw ? Number(eventLatRaw) : null;
  const eventLon = eventLonRaw ? Number(eventLonRaw) : null;

  const [history, featuredVenues] = await Promise.all([
    listVenueLogisticsHistory(500),
    listFeaturedShowVenues(),
  ]);

  if (eventCity || eventAddress || eventName) {
    const venueKey = buildVenueKey({ eventAddress, eventName, eventCity });
    const venueLabel = eventAddress || eventName || eventCity;
    const insights = predictVenueLogistics({
      venueKey,
      venueLabel,
      eventCity,
      eventLat: Number.isFinite(eventLat) ? eventLat : null,
      eventLon: Number.isFinite(eventLon) ? eventLon : null,
      passengersCount,
      history,
    });
    return NextResponse.json({ ok: true, insights, featuredVenues });
  }

  return NextResponse.json({
    ok: true,
    totalRecords: history.length,
    history: history.slice(0, 60),
    featuredVenues,
  });
}
