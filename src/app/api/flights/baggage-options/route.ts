import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import { fetchSerpGoogleFlightsBaggageOptions } from "@/lib/googleFlightsSerpService";

export async function POST(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
    const origin = String(body?.origin || "").trim().toUpperCase();
    const destination = String(body?.destination || "").trim().toUpperCase();
    const departureDate = String(body?.departureDate || "").trim();
    const returnDate = body?.returnDate ? String(body.returnDate).trim() : undefined;
    const tripType = body?.tripType === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP";
    const bookingToken = body?.bookingToken ? String(body.bookingToken).trim() : undefined;
    const departureToken = body?.departureToken
      ? String(body.departureToken).trim()
      : undefined;

    if (!origin || !destination || !departureDate) {
      return NextResponse.json(
        { error: "Informe origem, destino e data de ida para consultar bagagem." },
        { status: 400 }
      );
    }

    if (!bookingToken && !departureToken) {
      return NextResponse.json(
        {
          error:
            "Este voo não possui token de consulta detalhada no Google Flights. Para tarifas EconoMilha (ex.: LATAM Standard/Full), a opção com mala já aparece automaticamente no card quando disponível.",
        },
        { status: 400 }
      );
    }

    const result = await fetchSerpGoogleFlightsBaggageOptions({
      bookingToken,
      departureToken,
      origin,
      destination,
      departureDate,
      returnDate,
      tripType,
      returnFlightNumber: body?.returnFlightNumber
        ? String(body.returnFlightNumber)
        : undefined,
      adults: Math.max(1, Number(body?.adults) || 1),
      childrenAges: Array.isArray(body?.childrenAges) ? body.childrenAges : [],
      cabinClass:
        body?.cabinClass === "BUSINESS" || body?.cabinClass === "PREMIUM_ECONOMY"
          ? body.cabinClass
          : "ECONOMY",
    });

    return NextResponse.json({
      ...result,
    });
  } catch (err) {
    console.error("[API BaggageOptions] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao consultar opções de bagagem despachada na companhia aérea." },
      { status: 500 }
    );
  }
}
