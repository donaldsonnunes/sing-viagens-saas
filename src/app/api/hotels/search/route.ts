import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/authSession";
import {
  searchHotelsOnGoogleHotelsSerp,
  type GoogleHotelsSortBy,
} from "@/lib/googleHotelsSerpService";

export async function POST(request: Request) {
  // Proteção de créditos SerpApi: disponível para clientes autenticados e equipe Admin (com cache de 2h)
  const session = getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      {
        requiresAuth: true,
        loginUrl: "/conta?redirect=/pesquisa",
        error:
          "Faça login ou crie sua conta gratuita para pesquisar hotéis em tempo real.",
      },
      { status: 401 }
    );
  }
  const isAdmin = session.role === "ADMIN";

  try {
    const body = await request.json();
    const destination = String(body?.destination || "").trim();
    const locationHint = String(body?.locationHint || "").trim();
    const checkInDate = String(body?.checkInDate || "").trim();
    const checkOutDate = String(body?.checkOutDate || "").trim();

    if (!destination && !locationHint) {
      return NextResponse.json(
        { error: "Informe o destino (IATA ou cidade) para buscar hotéis." },
        { status: 400 }
      );
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(checkInDate)) {
      return NextResponse.json(
        { error: "Informe uma data de check-in válida (AAAA-MM-DD)." },
        { status: 400 }
      );
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    if (checkInDate < todayIso) {
      return NextResponse.json(
        { error: "A data de check-in não pode estar no passado." },
        { status: 400 }
      );
    }

    const maxRooms = isAdmin ? 20 : 10;
    const adults = Math.max(1, Math.min(30, Math.round(Number(body?.adults || 2))));
    const roomsCount = Math.max(
      1,
      Math.min(maxRooms, Math.round(Number(body?.roomsCount || 1)))
    );
    const childrenAges: number[] = Array.isArray(body?.childrenAges)
      ? body.childrenAges
          .map((n: unknown) => Math.round(Number(n)))
          .filter((n: number) => Number.isFinite(n) && n >= 0 && n <= 17)
      : [];

    const rawSort = String(body?.sortBy || "RELEVANCE").toUpperCase();
    const sortBy: GoogleHotelsSortBy =
      rawSort === "LOWEST_PRICE" ||
      rawSort === "HIGHEST_RATING" ||
      rawSort === "MOST_REVIEWED"
        ? rawSort
        : "RELEVANCE";

    const minStars = Number(body?.minStars || 0);
    const onlyFreeCancellation = Boolean(body?.onlyFreeCancellation);
    // Somente administradores podem forçar bypass do cache de 2h
    const bypassCache = isAdmin ? Boolean(body?.bypassCache) : false;

    const result = await searchHotelsOnGoogleHotelsSerp({
      destination,
      locationHint,
      checkInDate,
      checkOutDate,
      adults,
      childrenAges,
      roomsCount,
      sortBy,
      minStars: minStars >= 2 && minStars <= 5 ? minStars : undefined,
      onlyFreeCancellation,
      bypassCache,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ...result,
          error: result.errorMessage || "Não foi possível buscar hotéis agora.",
        },
        { status: result.isConfigured ? 502 : 200 }
      );
    }

    return NextResponse.json(result);
  } catch (err: any) {
    console.error("[API /api/hotels/search] Erro:", err);
    return NextResponse.json(
      { error: "Erro interno ao consultar hotéis ao vivo." },
      { status: 500 }
    );
  }
}
