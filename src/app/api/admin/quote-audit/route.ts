import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authSession";
import { SUPABASE_SERVER_KEY, SUPABASE_URL } from "@/lib/db";

/**
 * GET /api/admin/quote-audit (Admin)
 * Retorna os últimos registros detalhados de cotações + margem real (QUOTE_AUDIT_SUMMARY)
 * salvos em public.external_api_logs no Supabase.
 */
export async function GET(request: Request) {
  const { errorResponse } = requireAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/external_api_logs?provider_name=eq.QUOTE_AUDIT_SUMMARY&select=id,notes,created_at,request_payload,response_payload&order=created_at.desc&limit=10`,
      {
        headers: {
          apikey: SUPABASE_SERVER_KEY,
          Authorization: `Bearer ${SUPABASE_SERVER_KEY}`,
        },
        cache: "no-store",
      }
    );

    if (!res.ok) {
      return NextResponse.json({ audits: [] });
    }
    const rows = await res.json();
    return NextResponse.json({
      audits: Array.isArray(rows) ? rows : [],
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Erro ao consultar auditoria de cotações." },
      { status: 500 }
    );
  }
}
