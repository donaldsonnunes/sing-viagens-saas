import { NextResponse } from "next/server";
import { getAssistedQuoteById } from "@/lib/assistedQuotesDb";
import { computeAssistedQuotePayableAmount } from "@/lib/assistedQuotes";
import { findAirportByIata } from "@/data/airports";

/**
 * GET /api/checkout-quote/[id]
 * Endpoint público seguro para Link de Checkout Direto (/checkout?quote=COT-...).
 * Retorna APENAS os dados voltados ao cliente (voo, datas, tarifa Sing, comparativo Cia e passageiros),
 * NUNCA expondo custo de milhas, margem ou notas internas da equipe.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const cleanId = String(id || "").trim();
    if (!cleanId) {
      return NextResponse.json(
        { ok: false, error: "Código da cotação inválido." },
        { status: 400 }
      );
    }

    const quote = await getAssistedQuoteById(cleanId);
    if (!quote) {
      return NextResponse.json(
        { ok: false, error: "Cotação não encontrada ou expirada." },
        { status: 404 }
      );
    }

    if (quote.status === "RECUSADA" || quote.status === "EXPIRADA") {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Esta proposta expirou ou foi encerrada. Solicite uma nova cotação pelo WhatsApp Sing Turismo.",
        },
        { status: 410 }
      );
    }

    const originAirport = findAirportByIata(quote.origin) || {
      iata: quote.origin,
      city: quote.originCity || quote.origin,
      name: quote.originCity || quote.origin,
      country: "Brasil",
      isInternational: false,
    };
    const destinationAirport = findAirportByIata(quote.destination) || {
      iata: quote.destination,
      city: quote.destinationCity || quote.destination,
      name: quote.destinationCity || quote.destination,
      country: "Brasil",
      isInternational: false,
    };

    const rawSingPrice = Number(quote.singTotalPrice || 0);
    const creditDeduction = Math.max(0, Number(quote.creditDeductionBrl || 0));
    const singPrice = computeAssistedQuotePayableAmount(rawSingPrice, creditDeduction);
    const airlineRef = Math.max(
      singPrice,
      Number(quote.airlineDirectReferencePrice || rawSingPrice)
    );
    const savings = Math.max(0, airlineRef - rawSingPrice);

    const hotel = quote.hotelInclusion?.included ? quote.hotelInclusion : null;
    const isOnlyHotel = Boolean(hotel?.onlyHotel);
    const hotelPriceBrl = hotel ? Math.max(0, Number(hotel.singHotelSaleBrl || 0)) : 0;

    const airlineCode = isOnlyHotel
      ? "HT"
      : (quote.flightCode || "LA").slice(0, 2).toUpperCase();
    const offerExpiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const outboundOffer = {
      id: `quote-${quote.id}-out`,
      sourceGateway: "SING_HYBRID",
      operatingAirlineCode: airlineCode,
      operatingAirlineName: isOnlyHotel
        ? `Hotel: ${hotel!.hotelName}`
        : quote.airline || "Companhia Aérea",
      flightNumber: isOnlyHotel ? "HOSPEDAGEM" : quote.flightCode || "A DEFINIR",
      returnFlightNumber: isOnlyHotel ? undefined : quote.returnFlightCode || undefined,
      originAirport,
      destinationAirport,
      departureTime: quote.outboundDepartureTime || "A confirmar",
      arrivalTime: quote.outboundArrivalTime || "A confirmar",
      duration: "",
      stops: 0,
      stopsDescription: "Conforme proposta Sing Turismo",
      baggageIncluded: quote.baggageSummary || "Mala de mão 10kg + item pessoal",
      offerExpiresAt,
      bestSavingsVsOperatingAirline: savings,
      pricingBreakdown: {
        singFinalSalePriceTotal: singPrice,
        airlineDirectCashPriceTotal: airlineRef,
        totalMilesCostWithTaxes: 0, // nunca expor custo interno ao cliente
        singProfitAmount: 0, // nunca expor lucro interno ao cliente
        milesRequired: 0,
      },
      airlineDirectComparison: [
        {
          airlineCode,
          airlineName: isOnlyHotel
            ? hotel!.sourceProvider || "Tarifa Pública"
            : quote.airline || "Companhia Aérea",
          flightNumber: isOnlyHotel ? "" : quote.flightCode || "",
          directWebsitePriceTotal: airlineRef,
          differenceVsSing: savings,
          isSameOperatedFlight: true,
          baggageNote: "Tarifa referência Cia Aérea",
        },
      ],
    };

    const returnOffer =
      !isOnlyHotel && quote.tripType === "ROUND_TRIP" && quote.returnDate
        ? {
            ...outboundOffer,
            id: `quote-${quote.id}-ret`,
            legDirection: "RETURN",
            operatingAirlineName: quote.returnAirline || quote.airline || "Companhia Aérea",
            flightNumber: quote.returnFlightCode || quote.flightCode || "A DEFINIR",
            originAirport: destinationAirport,
            destinationAirport: originAirport,
            departureTime: quote.returnDepartureTime || "A confirmar",
            arrivalTime: quote.returnArrivalTime || "A confirmar",
            pricingBreakdown: {
              ...outboundOffer.pricingBreakdown,
              singFinalSalePriceTotal: 0, // preço consolidado no outboundOffer
              airlineDirectCashPriceTotal: 0,
            },
          }
        : null;

    const checkoutPayload = {
      assistedQuoteId: quote.id,
      onlyHotel: isOnlyHotel,
      hotelInclusion: hotel,
      hotelPriceBrl,
      offer: outboundOffer,
      outboundOffer,
      returnOffer,
      outboundPrice: isOnlyHotel
        ? 0
        : hotel && hotel.flightSingPriceBrl !== undefined
        ? Math.max(0, Number(hotel.flightSingPriceBrl))
        : Math.max(0, singPrice - hotelPriceBrl),
      returnPrice: 0,
      baseFlightPrice: isOnlyHotel
        ? 0
        : hotel && hotel.flightSingPriceBrl !== undefined
        ? Math.max(0, Number(hotel.flightSingPriceBrl))
        : Math.max(0, singPrice - hotelPriceBrl),
      baseAirlineRef: airlineRef,
      searchParams: {
        origin: quote.origin,
        destination: quote.destination,
        departureDate: quote.departureDate,
        returnDate:
          isOnlyHotel
            ? hotel?.checkOutDate || quote.returnDate || undefined
            : quote.tripType === "ROUND_TRIP"
            ? quote.returnDate
            : undefined,
        tripType: quote.tripType,
        searchScope: isOnlyHotel
          ? "HOTEL_ONLY"
          : hotel
          ? "FLIGHT_AND_HOTEL"
          : "FLIGHT_ONLY",
        adults: Math.max(1, Number(quote.adults || 1)),
        childrenAges: Array.isArray(quote.childrenAges) ? quote.childrenAges : [],
        cabinClass: quote.cabinClass || "ECONOMY",
      },
    };

    return NextResponse.json({
      ok: true,
      quoteId: quote.id,
      status: quote.status,
      alreadyConvertedOrderId: quote.convertedOrderId || null,
      customerPrefill: {
        name: quote.customerName || "",
        phone: quote.customerPhone || "",
        email: quote.customerEmail || "",
        cpf: quote.customerCpf || "",
      },
      passengersPrefill: Array.isArray(quote.passengersDetails)
        ? quote.passengersDetails.map((p) => ({
            typeLabel: p.typeLabel || "",
            firstName: p.firstName || "",
            lastName: p.lastName || "",
            fullName: p.fullName || "",
            birthDate: p.birthDate || "",
            cpf: p.cpf || "",
            email: p.email || "",
            phone: p.phone || "",
            passport: p.passport || "",
            passportExpiry: p.passportExpiry || "",
          }))
        : [],
      checkoutPayload,
    });
  } catch (err) {
    console.error("Failed to load public checkout quote:", err);
    return NextResponse.json(
      { ok: false, error: "Erro ao carregar proposta para checkout." },
      { status: 500 }
    );
  }
}
