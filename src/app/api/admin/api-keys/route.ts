import { NextResponse } from "next/server";
import { requireAdminModule } from "@/lib/authSession";
import {
  ALL_PARTNER_API_SCOPES,
  createPartnerApiKey,
  deletePartnerApiKey,
  listPartnerApiKeys,
  togglePartnerApiKey,
  type PartnerApiScope,
} from "@/lib/partnerApiAuth";

export async function GET(request: Request) {
  const { session, errorResponse } = requireAdminModule(request, "gerenciamento");
  if (errorResponse || !session) return errorResponse!;

  const keys = await listPartnerApiKeys();
  return NextResponse.json({
    ok: true,
    keys,
    availableScopes: ALL_PARTNER_API_SCOPES,
    envMasterKeyConfigured: Boolean(process.env.SING_PARTNER_API_KEY?.trim()),
    resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
    whatsappWebhookConfigured: Boolean(process.env.WHATSAPP_WEBHOOK_URL?.trim()),
  });
}

export async function POST(request: Request) {
  const { session, errorResponse } = requireAdminModule(request, "gerenciamento");
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
    const action = String(body?.action || "").toUpperCase();

    if (action === "CREATE_KEY") {
      const scopes = Array.isArray(body?.scopes)
        ? (body.scopes.filter((s: unknown) =>
            ALL_PARTNER_API_SCOPES.includes(s as PartnerApiScope)
          ) as PartnerApiScope[])
        : [...ALL_PARTNER_API_SCOPES];

      const result = await createPartnerApiKey({
        name: String(body?.name || ""),
        scopes,
        rateLimitPerMin: Number(body?.rateLimitPerMin || 60),
        createdBy: session.email,
      });

      if (!result.ok) {
        return NextResponse.json(
          { error: result.error || "Não foi possível gerar a chave de API." },
          { status: 400 }
        );
      }

      const keys = await listPartnerApiKeys();
      return NextResponse.json(
        {
          ok: true,
          rawKey: result.rawKey,
          record: result.record,
          keys,
        },
        { status: 201 }
      );
    }

    if (action === "TOGGLE_KEY") {
      const id = String(body?.id || "").trim();
      if (!id) {
        return NextResponse.json({ error: "ID da chave obrigatório." }, { status: 400 });
      }
      const res = await togglePartnerApiKey(id, Boolean(body?.active));
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error || "Falha ao atualizar chave." },
          { status: 500 }
        );
      }
      const keys = await listPartnerApiKeys();
      return NextResponse.json({ ok: true, keys });
    }

    if (action === "DELETE_KEY") {
      const id = String(body?.id || "").trim();
      if (!id) {
        return NextResponse.json({ error: "ID da chave obrigatório." }, { status: 400 });
      }
      const res = await deletePartnerApiKey(id);
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error || "Falha ao excluir chave." },
          { status: 500 }
        );
      }
      const keys = await listPartnerApiKeys();
      return NextResponse.json({ ok: true, keys });
    }

    return NextResponse.json(
      { error: "Ação desconhecida. Use CREATE_KEY, TOGGLE_KEY ou DELETE_KEY." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[Admin API Keys] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao gerenciar chaves de API." },
      { status: 500 }
    );
  }
}
