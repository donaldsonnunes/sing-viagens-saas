import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import { fetchPricingConfigFromSupabase } from "@/lib/db";
import type { FlightSearchParams } from "@/lib/flightEngine";
import { isSameCityAirports } from "@/data/airports";
import {
  DEFAULT_SELF_TRANSFER_MIN_LAYOVER_MINUTES,
  searchSmartSelfTransferConnections,
} from "@/lib/selfTransferEngine";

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
            "A cidade de destino não pode ser a mesma cidade de origem.",
        },
        { status: 400 }
      );
    }

    const pricingConfig = await fetchPricingConfigFromSupabase();

    const searchParams: FlightSearchParams = {
      origin,
      destination,
      departureDate: String(body.departureDate || "2026-12-10"),
      returnDate: body.returnDate ? String(body.returnDate) : undefined,
      tripType: body.tripType === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP",
      adults: Math.max(1, Number(body.adults) || 1),
      childrenAges: Array.isArray(body.childrenAges)
        ? body.childrenAges.map((n: unknown) =>
            Math.max(0, Math.min(17, Number(n) || 0))
          )
        : [],
      cabinClass:
        body.cabinClass === "BUSINESS" || body.cabinClass === "PREMIUM_ECONOMY"
          ? body.cabinClass
          : "ECONOMY",
    };

    const minLayoverMinutes = Math.max(
      DEFAULT_SELF_TRANSFER_MIN_LAYOVER_MINUTES,
      Number(body.minLayoverMinutes) || DEFAULT_SELF_TRANSFER_MIN_LAYOVER_MINUTES
    );

    const customHubIata = body.customHubIata
      ? String(body.customHubIata).trim().toUpperCase()
      : undefined;

    const result = await searchSmartSelfTransferConnections({
      searchParams,
      pricingConfig,
      minLayoverMinutes,
      customHubIata: customHubIata && customHubIata !== "AUTO" ? customHubIata : undefined,
      baselineOutboundSingBrl: Math.max(0, Number(body.baselineOutboundSingBrl) || 0),
      baselineReturnSingBrl: Math.max(0, Number(body.baselineReturnSingBrl) || 0),
      allowLiveCreditSpend: body.allowLiveCreditSpend !== false,
    });

    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    console.error("Error in /api/flights/self-transfer:", err);
    return NextResponse.json(
      { error: "Erro ao pesquisar conexões inteligentes por conta." },
      { status: 500 }
    );
  }
}
