import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import {
  calculateRoadRoute,
  findNearbyAlternativeAirports,
  geocodeLocation,
} from "@/lib/logistics/geoService";

/**
 * POST /api/logistics/geo
 * Geocodifica origem e endereço/cidade do evento, identifica aeroportos alternativos
 * dentro do raio configurável e calcula rotas rodoviárias (OSRM c/ fallback resiliente).
 */
export async function POST(request: Request) {
  const { errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const originQuery = String(body?.originQuery || body?.originCity || "").trim();
    const eventQuery = String(body?.eventQuery || body?.eventAddress || body?.eventCity || "").trim();
    const radiusKm = Math.max(50, Math.min(500, Number(body?.radiusKm) || 200));

    if (!eventQuery) {
      return NextResponse.json(
        { error: "Informe a cidade ou endereço do evento para análise geográfica." },
        { status: 400 }
      );
    }

    const [originPoint, eventPoint] = await Promise.all([
      originQuery ? geocodeLocation(originQuery) : Promise.resolve(null),
      geocodeLocation(eventQuery),
    ]);

    if (!eventPoint) {
      return NextResponse.json(
        { error: "Não foi possível localizar as coordenadas do destino/evento informado." },
        { status: 404 }
      );
    }

    const destinationAirports = findNearbyAlternativeAirports(
      eventPoint.lat,
      eventPoint.lon,
      radiusKm,
      5
    );
    const originAirports = originPoint
      ? findNearbyAlternativeAirports(originPoint.lat, originPoint.lon, radiusKm, 4)
      : [];

    // Calcula rotas rodoviárias dos 3 aeroportos mais próximos até o evento + rota direta origem->evento
    const airportRoutes = await Promise.all(
      destinationAirports.slice(0, 3).map(async (ap) => {
        const route = await calculateRoadRoute(
          ap.lat,
          ap.lon,
          eventPoint.lat,
          eventPoint.lon
        );
        return {
          iata: ap.iata,
          airportName: ap.name,
          airportCity: ap.city,
          airportState: ap.state,
          airportLat: ap.lat,
          airportLon: ap.lon,
          isPrimaryHub: ap.isPrimaryHub,
          distanceKm: route.distanceKm,
          durationMinutes: route.durationMinutes,
          source: route.source,
          polyline: route.polyline,
        };
      })
    );

    const directRoadRoute = originPoint
      ? await calculateRoadRoute(
          originPoint.lat,
          originPoint.lon,
          eventPoint.lat,
          eventPoint.lon
        )
      : null;

    return NextResponse.json({
      ok: true,
      originPoint,
      eventPoint,
      radiusKm,
      originAirports,
      destinationAirports,
      airportRoutes,
      directRoadRoute,
    });
  } catch (err) {
    console.error("[Logistics Geo] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao consultar geografia logística." },
      { status: 500 }
    );
  }
}
