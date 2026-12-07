import { NextResponse } from "next/server";
import {
  fetchDatabaseFromSupabase,
  fetchFrequentPassengersFromSupabase,
  insertSearchHistoryToSupabase,
  logExternalApiTestToSupabase,
  writeDb,
} from "@/lib/db";
import type { FlightSearchParams } from "@/lib/flightEngine";
import {
  searchFlightsUnifiedGateway,
  type FlightProviderMode,
} from "@/lib/flightGateway";
import type { SearchOptimizationStrategy } from "@/lib/apiViagensService";
import {
  formatCpfInput,
  isValidCpf,
  normalizeCpfDigits,
} from "@/lib/documentValidation";
import {
  calculateAgeOnDate,
  isValidWhatsAppPhone,
  normalizeWhatsAppDigits,
  verifyPartnerApiRequest,
} from "@/lib/partnerApiAuth";
import { sendApiSearchResultsToAdminWhatsApp } from "@/lib/alertNotifier";
import { isSameCityAirports } from "@/data/airports";

const IATA_REGEX = /^[A-Z]{3}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function resolvePublicBaseUrl(request: Request): string {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.SITE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  try {
    const url = new URL(request.url);
    return `${url.protocol}//${url.host}`;
  } catch {
    return "https://www.singviagens.com.br";
  }
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const { partner, errorResponse } = await verifyPartnerApiRequest(
    request,
    "flights:search"
  );
  if (errorResponse || !partner) {
    return errorResponse!;
  }

  try {
    const body = await request.json();

    // 1. Validação obrigatória do e-mail do administrador e lista de CPFs dos passageiros
    const adminEmail = String(body?.adminEmail || body?.accountEmail || "")
      .trim()
      .toLowerCase();
    if (!EMAIL_REGEX.test(adminEmail)) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message:
            "O campo 'adminEmail' (e-mail do administrador do grupo) é obrigatório para realizar pesquisas via API.",
        },
        { status: 400 }
      );
    }

    const rawPassengerCpfs: unknown[] = Array.isArray(body?.passengerCpfs)
      ? body.passengerCpfs
      : [];
    if (rawPassengerCpfs.length === 0) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message:
            "O campo 'passengerCpfs' é obrigatório e deve conter pelo menos 1 CPF de passageiro cadastrado na conta do administrador.",
        },
        { status: 400 }
      );
    }
    if (rawPassengerCpfs.length > 9) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message: "Cada pesquisa suporta no máximo 9 passageiros por consulta.",
        },
        { status: 400 }
      );
    }

    const invalidCpfs: string[] = [];
    const uniqueCpfDigits: string[] = [];
    const seenDigits = new Set<string>();
    for (const raw of rawPassengerCpfs) {
      const str = String(raw || "").trim();
      if (!isValidCpf(str)) {
        invalidCpfs.push(str || "(vazio)");
        continue;
      }
      const digits = normalizeCpfDigits(str);
      if (!seenDigits.has(digits)) {
        seenDigits.add(digits);
        uniqueCpfDigits.push(digits);
      }
    }

    if (invalidCpfs.length > 0 || uniqueCpfDigits.length === 0) {
      return NextResponse.json(
        {
          error: "INVALID_CPFS",
          message: "Um ou mais CPFs informados em 'passengerCpfs' são inválidos.",
          invalidCpfs,
        },
        { status: 400 }
      );
    }

    // 2. Validação dos dados do voo
    const origin = String(body?.origin || "").trim().toUpperCase();
    const destination = String(body?.destination || "").trim().toUpperCase();
    const departureDate = String(body?.departureDate || "").trim();
    const tripType: "ROUND_TRIP" | "ONE_WAY" =
      body?.tripType === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP";
    const returnDate =
      tripType === "ROUND_TRIP" ? String(body?.returnDate || "").trim() : undefined;
    const cabinClass =
      body?.cabinClass === "BUSINESS" || body?.cabinClass === "PREMIUM_ECONOMY"
        ? body.cabinClass
        : "ECONOMY";

    if (!IATA_REGEX.test(origin) || !IATA_REGEX.test(destination)) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message:
            "Origem (origin) e destino (destination) devem ser códigos IATA válidos de 3 letras (ex.: GRU, REC, FLN).",
        },
        { status: 400 }
      );
    }

    if (isSameCityAirports(origin, destination)) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message:
            "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes.",
        },
        { status: 400 }
      );
    }

    if (!DATE_REGEX.test(departureDate)) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message: "Data de ida (departureDate) obrigatória no formato YYYY-MM-DD.",
        },
        { status: 400 }
      );
    }

    if (tripType === "ROUND_TRIP" && (!returnDate || !DATE_REGEX.test(returnDate))) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message:
            "Para viagens ROUND_TRIP (ida e volta), informe returnDate no formato YYYY-MM-DD.",
        },
        { status: 400 }
      );
    }

    if (returnDate && returnDate < departureDate) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message: "A data de volta (returnDate) não pode ser anterior à data de ida.",
        },
        { status: 400 }
      );
    }

    // 3. Confirma existência do administrador (chave: email) e dos passageiros (chave: adminEmail + cpf)
    const db = await fetchDatabaseFromSupabase();
    const matchedUser = db.users.find(
      (u) => u.email.trim().toLowerCase() === adminEmail
    );
    if (!matchedUser) {
      return NextResponse.json(
        {
          error: "ADMIN_NOT_FOUND",
          message: `Administrador '${adminEmail}' não encontrado. Cadastre primeiro via POST /api/v1/users/batch.`,
        },
        { status: 404 }
      );
    }

    const accountPassengers = await fetchFrequentPassengersFromSupabase(adminEmail);
    const resolvedPassengers: Array<{
      id: string;
      fullName: string;
      cpf: string;
      birthDate: string;
      phone: string;
      ageOnDeparture: number;
      ageGroup: "ADULT" | "CHILD" | "INFANT";
    }> = [];
    const missingCpfs: string[] = [];

    for (const digits of uniqueCpfDigits) {
      const paxMatch = accountPassengers.find(
        (p) => normalizeCpfDigits(p.cpf) === digits
      );
      if (paxMatch) {
        const age = calculateAgeOnDate(paxMatch.birthDate, departureDate);
        const ageGroup: "ADULT" | "CHILD" | "INFANT" =
          age >= 12 ? "ADULT" : age >= 2 ? "CHILD" : "INFANT";
        resolvedPassengers.push({
          id: paxMatch.id,
          fullName: `${paxMatch.firstName} ${paxMatch.lastName}`.trim(),
          cpf: paxMatch.cpf,
          birthDate: paxMatch.birthDate,
          phone: paxMatch.phone || "",
          ageOnDeparture: age,
          ageGroup,
        });
        continue;
      }

      // Fallback seguro: caso o próprio administrador esteja viajando e seu CPF esteja em users.cpf
      if (matchedUser.cpf && normalizeCpfDigits(matchedUser.cpf) === digits) {
        const age = calculateAgeOnDate(matchedUser.birthDate || "", departureDate);
        const ageGroup: "ADULT" | "CHILD" | "INFANT" =
          age >= 12 ? "ADULT" : age >= 2 ? "CHILD" : "INFANT";
        resolvedPassengers.push({
          id: matchedUser.id,
          fullName: matchedUser.name,
          cpf: matchedUser.cpf,
          birthDate: matchedUser.birthDate || "",
          phone: matchedUser.phone || "",
          ageOnDeparture: age,
          ageGroup,
        });
        continue;
      }

      missingCpfs.push(formatCpfInput(digits));
    }

    if (missingCpfs.length > 0) {
      return NextResponse.json(
        {
          error: "PASSENGERS_NOT_FOUND",
          message:
            "Um ou mais CPFs informados não estão cadastrados na carteira de passageiros deste administrador. Cadastre os passageiros faltantes em POST /api/v1/users/batch antes de pesquisar.",
          adminEmail,
          missingCpfs,
        },
        { status: 400 }
      );
    }

    // 4. Deriva automaticamente adults e childrenAges pelas datas de nascimento reais dos CPFs
    const adults = resolvedPassengers.filter((p) => p.ageGroup === "ADULT").length;
    const childrenAges = resolvedPassengers
      .filter((p) => p.ageGroup !== "ADULT")
      .map((p) => p.ageOnDeparture);

    if (adults < 1) {
      return NextResponse.json(
        {
          error: "ADULT_REQUIRED",
          message:
            "É necessário pelo menos 1 passageiro adulto (12+ anos na data do voo) entre os CPFs informados.",
          passengers: resolvedPassengers,
        },
        { status: 400 }
      );
    }

    const explicitAdminWhatsapp = String(body?.adminWhatsapp || "").trim();
    const targetWhatsappRaw =
      explicitAdminWhatsapp ||
      matchedUser.phone ||
      process.env.SING_ADMIN_WHATSAPP?.trim() ||
      "5511999990000";

    if (explicitAdminWhatsapp && !isValidWhatsAppPhone(explicitAdminWhatsapp)) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message:
            "O campo 'adminWhatsapp' informado é inválido. Informe DDD + número (10 a 15 dígitos).",
        },
        { status: 400 }
      );
    }

    const searchParams: FlightSearchParams = {
      origin,
      destination,
      departureDate,
      returnDate: returnDate || departureDate,
      tripType,
      adults,
      childrenAges,
      cabinClass,
    };

    const strategy: SearchOptimizationStrategy =
      body?.strategy === "CASH_FIRST" ||
      body?.strategy === "ALL_ELIGIBLE" ||
      body?.strategy === "CUSTOM"
        ? body.strategy
        : "SMART_ECONOMY";

    const providerMode: FlightProviderMode =
      body?.providerMode === "APIVIAGENS" || body?.providerMode === "ECONOMILHA"
        ? body.providerMode
        : "HYBRID";

    const allowLiveCreditSpend = body?.allowLiveCreditSpend !== false;
    const sendWhatsapp = body?.sendWhatsapp !== false;
    const externalSource =
      String(body?.externalSource || partner.keyName || "partner_api")
        .trim()
        .slice(0, 80);

    const { offers, returnOffers, telemetry } = await searchFlightsUnifiedGateway({
      searchParams,
      pricingConfig: db.pricingConfig,
      providerMode,
      strategy,
      forceRefresh: Boolean(body?.forceRefresh),
      allowLiveCreditSpend,
    });

    const seatedPaxCount = Math.max(
      1,
      adults + childrenAges.filter((age) => age >= 2).length
    );

    const mapOfferSummary = (o: (typeof offers)[number]) => {
      const sameFlightComp = o.airlineDirectComparison.find(
        (c) => c.isSameOperatedFlight
      );
      const singTotal = Number(o.pricingBreakdown.singFinalSalePriceTotal || 0);
      const singPerPax =
        Number(o.pricingBreakdown.singPricePerPersonAvg || 0) ||
        Math.round(singTotal / seatedPaxCount);
      const airlineDirectTotal = Number(
        sameFlightComp?.directWebsitePriceTotal || singTotal
      );
      const savingsTotal = Math.max(0, airlineDirectTotal - singTotal);

      return {
        id: o.id,
        airline: o.operatingAirlineName,
        flightNumber: o.flightNumber,
        departureAirport: o.originAirport?.iata || origin,
        arrivalAirport: o.destinationAirport?.iata || destination,
        departureTime: o.departureTime,
        arrivalTime: o.arrivalTime,
        durationLabel: o.duration,
        stops: o.stops,
        availableSeats: o.availableSeats ?? null,
        baggageIncluded: o.baggageIncluded,
        singPerPax,
        singTotal,
        airlineDirectTotal,
        savingsTotal,
      };
    };

    const outboundSummaries = offers.map(mapOfferSummary);
    const returnSummaries =
      tripType === "ROUND_TRIP" ? returnOffers.map(mapOfferSummary) : [];

    const bestOut = outboundSummaries[0] || null;
    const bestRet = returnSummaries[0] || null;

    const lowestSingPrice =
      (bestOut?.singTotal || 0) + (bestRet?.singTotal || 0);
    const lowestAirlineDirectPrice =
      (bestOut?.airlineDirectTotal || 0) + (bestRet?.airlineDirectTotal || 0);
    const totalSavings = Math.max(0, lowestAirlineDirectPrice - lowestSingPrice);

    const searchId = `sch-api-${Date.now()}`;
    if (offers.length > 0 && body?.saveToHistory !== false) {
      const historyItem = {
        id: searchId,
        userId: matchedUser.id,
        userEmail: adminEmail,
        origin,
        destination,
        departureDate,
        returnDate: tripType === "ROUND_TRIP" ? returnDate : undefined,
        tripType,
        adults,
        childrenAges,
        cabinClass,
        lowestSingPrice,
        lowestAirlineDirectPrice,
        createdViaApi: true,
        externalSource,
        createdAt: new Date().toISOString(),
      };
      db.searchHistory.unshift(historyItem);
      db.searchHistory = db.searchHistory.slice(0, 30);
      await insertSearchHistoryToSupabase(historyItem);
      writeDb(db);
    }

    const baseUrl = resolvePublicBaseUrl(request);
    const qs = new URLSearchParams({
      origin,
      destination,
      departureDate,
      tripType,
      adults: String(adults),
      cabinClass,
    });
    if (tripType === "ROUND_TRIP" && returnDate) {
      qs.set("returnDate", returnDate);
    }
    if (childrenAges.length > 0) {
      qs.set("childrenAges", childrenAges.join(","));
    }
    if (uniqueCpfDigits.length > 0) {
      qs.set("passengerCpfs", uniqueCpfDigits.join(","));
    }
    const searchUrl = `${baseUrl}/pesquisa?${qs.toString()}`;

    const childrenCount = childrenAges.filter((a) => a >= 2).length;
    const infantsCount = childrenAges.filter((a) => a < 2).length;
    const passengersSummaryParts = [`${adults} adulto(s)`];
    if (childrenCount > 0) passengersSummaryParts.push(`${childrenCount} criança(s)`);
    if (infantsCount > 0) passengersSummaryParts.push(`${infantsCount} bebê(s)`);
    const namesLabel = resolvedPassengers.map((p) => p.fullName).join(", ");
    const passengersSummary = `${passengersSummaryParts.join(", ")} (${namesLabel})`;

    const whatsappDispatch = sendWhatsapp
      ? await sendApiSearchResultsToAdminWhatsApp({
          adminName: matchedUser.name,
          targetWhatsappPhone: normalizeWhatsAppDigits(targetWhatsappRaw),
          origin,
          destination,
          departureDate,
          returnDate,
          tripType,
          passengersSummary,
          cabinClass,
          outboundTop: outboundSummaries.slice(0, 3),
          returnTop: returnSummaries.slice(0, 3),
          searchUrl,
        })
      : {
          whatsappSent: false,
          targetPhone: normalizeWhatsAppDigits(targetWhatsappRaw),
          formattedMessage: "",
          whatsappDeepLink: "",
        };

    await logExternalApiTestToSupabase({
      providerName: "PARTNER_API_V1_FLIGHTS_SEARCH",
      endpoint: "/api/v1/flights/search",
      requestPayload: {
        partnerKeyPrefix: partner.keyPrefix,
        externalSource,
        adminEmail,
        passengerCpfs: resolvedPassengers.map((p) => p.cpf),
        ...searchParams,
        sendWhatsapp,
      },
      responsePayload: {
        searchId,
        outboundCount: outboundSummaries.length,
        returnCount: returnSummaries.length,
        lowestSingPrice,
        lowestAirlineDirectPrice,
        totalSavings,
        whatsappSent: whatsappDispatch.whatsappSent,
        createdViaApi: true,
      },
      httpStatus: 200,
      latencyMs: Date.now() - startedAt,
      notes: `Busca via API (${partner.keyName}) ${origin}->${destination} | Admin:${adminEmail} | Pax:${resolvedPassengers.length} | WhatsApp:${whatsappDispatch.whatsappSent}`,
    });

    return NextResponse.json({
      ok: true,
      searchId,
      createdViaApi: true,
      externalSource,
      priceScope: "PER_LEG",
      adminUser: {
        id: matchedUser.id,
        name: matchedUser.name,
        email: matchedUser.email,
        phone: matchedUser.phone,
      },
      passengers: resolvedPassengers,
      searchParams,
      searchUrl,
      summary: {
        outboundOptionsCount: outboundSummaries.length,
        returnOptionsCount: returnSummaries.length,
        bestCombinedSingTotal: lowestSingPrice,
        bestCombinedAirlineDirectTotal: lowestAirlineDirectPrice,
        bestCombinedSavingsTotal: totalSavings,
        cacheHit: telemetry.cacheHit,
      },
      outboundOffers: outboundSummaries,
      returnOffers: returnSummaries,
      whatsappDispatch,
    });
  } catch (err) {
    console.error("[API v1 /flights/search] Erro:", err);
    return NextResponse.json(
      {
        error: "INTERNAL_ERROR",
        message: "Erro ao executar pesquisa automática de voos via API.",
      },
      { status: 500 }
    );
  }
}
