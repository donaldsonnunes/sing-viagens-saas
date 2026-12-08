import { NextResponse } from "next/server";
import { extractVercelGeoFromHeaders } from "@/lib/leadIntelligence";

/**
 * GET /api/geo
 * Retorna a localização aproximada do visitante (cidade/UF/país) a partir dos
 * headers nativos da Vercel (x-vercel-ip-*) e o aeroporto IATA mais próximo.
 * Zero latência externa, zero custo e 100% compatível com LGPD.
 */
export async function GET(request: Request) {
  const geo = extractVercelGeoFromHeaders(request.headers);
  return NextResponse.json(
    {
      city: geo.city,
      region: geo.region,
      country: geo.country,
      suggestedOriginIata: geo.suggestedOriginIata,
    },
    {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
      },
    }
  );
}
