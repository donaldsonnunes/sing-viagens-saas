import { NextResponse } from "next/server";
import { verifyPartnerApiRequest } from "@/lib/partnerApiAuth";

export async function GET(request: Request) {
  const { partner, errorResponse } = await verifyPartnerApiRequest(request);
  if (errorResponse || !partner) {
    return errorResponse!;
  }

  return NextResponse.json({
    ok: true,
    service: "Sing Viagens Partner API",
    version: "1.0.0",
    authenticatedAs: {
      keyId: partner.keyId,
      keyName: partner.keyName,
      keyPrefix: partner.keyPrefix,
      scopes: partner.scopes,
      rateLimitPerMin: partner.rateLimitPerMin,
    },
    serverTime: new Date().toISOString(),
  });
}
