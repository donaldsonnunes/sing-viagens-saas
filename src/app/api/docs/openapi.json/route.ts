import { NextResponse } from "next/server";
import { buildSingOpenApiSpec } from "@/lib/openApiSpec";

export async function GET(request: Request) {
  let baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "https://www.singviagens.com.br";
  try {
    const reqUrl = new URL(request.url);
    baseUrl = `${reqUrl.protocol}//${reqUrl.host}`;
  } catch {
    // mantém default
  }

  const spec = buildSingOpenApiSpec(baseUrl);
  return NextResponse.json(spec, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
