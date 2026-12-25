import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import {
  exchangeMetaEmbeddedSignupCode,
  getMetaWhatsAppConfigSummary,
  isMetaWhatsAppCloudConfigured,
  markMetaMessageAsRead,
  normalizeBrazilianPhoneForMeta,
  sendMetaWhatsAppImage,
  sendMetaWhatsAppTemplate,
  sendMetaWhatsAppText,
} from "@/lib/whatsappCloudApi";
import {
  hasOpen24hCustomerWindow,
  listWhatsAppConversationThreads,
  markThreadReadByTeamInSupabase,
  recordWhatsAppMessageInSupabase,
  resolveCustomerContextByPhone,
} from "@/lib/whatsappInboxDb";

export async function GET(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse || !session) return errorResponse!;

  const url = new URL(request.url);
  const siteOrigin = `${url.protocol}//${url.host}`;
  const config = getMetaWhatsAppConfigSummary(siteOrigin);
  const inbox = await listWhatsAppConversationThreads(500);

  return NextResponse.json({
    ok: true,
    config,
    threads: inbox.threads,
    totalUnreadMessages: inbox.totalUnreadMessages,
  });
}

export async function POST(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
    const action = String(body?.action || "SEND_TEXT").toUpperCase();

    if (action === "MARK_READ") {
      const phone = normalizeBrazilianPhoneForMeta(body?.phone);
      if (!phone) {
        return NextResponse.json(
          { error: "Informe o telefone da conversa." },
          { status: 400 }
        );
      }
      const metaIds = await markThreadReadByTeamInSupabase(phone);
      if (isMetaWhatsAppCloudConfigured() && metaIds.length > 0) {
        // Confirma leitura do último ID recebido na Meta API (dois ticks azuis no celular do cliente)
        const latestId = metaIds[0];
        markMetaMessageAsRead(latestId).catch(() => {});
      }
      return NextResponse.json({ ok: true, markedCount: metaIds.length });
    }

    if (action === "EXCHANGE_EMBEDDED_SIGNUP_CODE") {
      const code = String(body?.code || "").trim();
      const wabaId = String(body?.wabaId || "").trim();
      const phoneNumberId = String(body?.phoneNumberId || "").trim();
      if (!code) {
        return NextResponse.json(
          { error: "Código OAuth da Meta não informado." },
          { status: 400 }
        );
      }
      const exchanged = await exchangeMetaEmbeddedSignupCode({
        code,
        wabaId,
        phoneNumberId,
      });
      if (!exchanged.ok) {
        return NextResponse.json(
          { ok: false, error: exchanged.error },
          { status: 400 }
        );
      }
      return NextResponse.json(exchanged);
    }

    if (action === "SEND_TEXT") {
      const toPhone = normalizeBrazilianPhoneForMeta(body?.toPhone);
      const text = String(body?.text || "").trim();
      const fallbackTemplateIfOutside24h = Boolean(
        body?.fallbackTemplateIfOutside24h
      );
      if (!toPhone || toPhone.length < 10) {
        return NextResponse.json(
          { error: "Informe um número de WhatsApp válido do cliente." },
          { status: 400 }
        );
      }
      if (!text) {
        return NextResponse.json(
          { error: "Digite a mensagem a ser enviada." },
          { status: 400 }
        );
      }
      if (!isMetaWhatsAppCloudConfigured()) {
        return NextResponse.json(
          {
            ok: false,
            notConfigured: true,
            error:
              "API Oficial Meta ainda não configurada com WHATSAPP_CLOUD_ACCESS_TOKEN e WHATSAPP_CLOUD_PHONE_NUMBER_ID no Vercel.",
          },
          { status: 400 }
        );
      }

      const ctx = await resolveCustomerContextByPhone(toPhone);
      const contactName =
        String(body?.customerName || "").trim() || ctx.contactName;
      const linkedQuoteId =
        (body?.linkedQuoteId ? String(body.linkedQuoteId).trim() : null) ||
        ctx.linkedQuoteId;
      const linkedOrderId =
        (body?.linkedOrderId ? String(body.linkedOrderId).trim() : null) ||
        ctx.linkedOrderId;

      const sendRes = await sendMetaWhatsAppText({
        toPhone,
        body: text,
        replyToMetaMessageId: body?.replyToMetaMessageId
          ? String(body.replyToMetaMessageId)
          : undefined,
      });

      // Se a janela de 24h estiver fechada na Meta e o chamador autorizou fallback por Template
      if (
        !sendRes.ok &&
        sendRes.isOutside24hWindowError &&
        fallbackTemplateIfOutside24h
      ) {
        const tplName =
          String(body?.templateName || "").trim() ||
          process.env.WHATSAPP_CLOUD_QUOTE_TEMPLATE?.trim() ||
          process.env.WHATSAPP_CLOUD_ALERT_TEMPLATE?.trim() ||
          "cotacao_sing_viagens";
        const tplParams: string[] = Array.isArray(body?.templateParameters)
          ? body.templateParameters.map((x: unknown) => String(x || ""))
          : [contactName || "Cliente", text.slice(0, 220)];

        const tplRes = await sendMetaWhatsAppTemplate({
          toPhone,
          templateName: tplName,
          bodyParameters: tplParams,
        });

        await recordWhatsAppMessageInSupabase({
          metaMessageId: tplRes.messageId || null,
          phoneDigits: toPhone,
          contactName,
          direction: "OUTBOUND",
          sourceChannel: "AUTOMATION_TEMPLATE",
          messageType: "TEMPLATE",
          bodyText: `[Template ${tplName}] ${text}`,
          templateName: tplName,
          deliveryStatus: tplRes.ok ? "SENT" : "FAILED",
          errorDetail: tplRes.error || "",
          linkedQuoteId,
          linkedOrderId,
          sentByAdminEmail: session.email,
          isReadByTeam: true,
        });

        if (!tplRes.ok) {
          return NextResponse.json(
            {
              ok: false,
              outside24hWindow: true,
              error: `Janela de 24h fechada para texto livre e o template "${tplName}" falhou: ${tplRes.error}`,
            },
            { status: 502 }
          );
        }

        return NextResponse.json({
          ok: true,
          usedTemplateFallback: true,
          templateName: tplName,
          messageId: tplRes.messageId,
        });
      }

      await recordWhatsAppMessageInSupabase({
        metaMessageId: sendRes.messageId || null,
        phoneDigits: toPhone,
        contactName,
        direction: "OUTBOUND",
        sourceChannel: "ADMIN_PANEL",
        messageType: "TEXT",
        bodyText: text,
        deliveryStatus: sendRes.ok ? "SENT" : "FAILED",
        errorDetail: sendRes.error || "",
        linkedQuoteId,
        linkedOrderId,
        sentByAdminEmail: session.email,
        isReadByTeam: true,
      });

      if (!sendRes.ok) {
        return NextResponse.json(
          {
            ok: false,
            outside24hWindow: Boolean(sendRes.isOutside24hWindowError),
            error: sendRes.isOutside24hWindowError
              ? "O cliente não enviou mensagem nas últimas 24h. Envie um Template aprovado na Meta ou inicie a conversa pelo app no celular (Coexistência)."
              : sendRes.error || "Falha ao enviar mensagem pela Meta Cloud API.",
          },
          { status: 502 }
        );
      }

      const win = await hasOpen24hCustomerWindow(toPhone);
      return NextResponse.json({
        ok: true,
        messageId: sendRes.messageId,
        window24hOpen: win.isOpen,
      });
    }

    if (action === "SEND_IMAGE") {
      const toPhone = normalizeBrazilianPhoneForMeta(body?.toPhone);
      const imageBase64OrUrl = String(body?.imageBase64OrUrl || "").trim();
      const caption = String(body?.caption || "").trim();
      const fileName = String(
        body?.fileName || "proposta-sing-viagens.png"
      ).trim();

      if (!toPhone || toPhone.length < 10) {
        return NextResponse.json(
          { error: "Informe um número de WhatsApp válido do cliente." },
          { status: 400 }
        );
      }
      if (!imageBase64OrUrl) {
        return NextResponse.json(
          { error: "Imagem PNG não fornecida para envio." },
          { status: 400 }
        );
      }
      if (!isMetaWhatsAppCloudConfigured()) {
        return NextResponse.json(
          {
            ok: false,
            notConfigured: true,
            error:
              "API Oficial Meta ainda não configurada com WHATSAPP_CLOUD_ACCESS_TOKEN e WHATSAPP_CLOUD_PHONE_NUMBER_ID no Vercel.",
          },
          { status: 400 }
        );
      }

      const ctx = await resolveCustomerContextByPhone(toPhone);
      const contactName =
        String(body?.customerName || "").trim() || ctx.contactName;
      const linkedQuoteId =
        (body?.linkedQuoteId ? String(body.linkedQuoteId).trim() : null) ||
        ctx.linkedQuoteId;
      const linkedOrderId =
        (body?.linkedOrderId ? String(body.linkedOrderId).trim() : null) ||
        ctx.linkedOrderId;

      const imgRes = await sendMetaWhatsAppImage({
        toPhone,
        imageBase64OrUrl,
        caption,
        fileName,
      });

      await recordWhatsAppMessageInSupabase({
        metaMessageId: imgRes.messageId || null,
        phoneDigits: toPhone,
        contactName,
        direction: "OUTBOUND",
        sourceChannel: "ADMIN_PANEL",
        messageType: "IMAGE",
        bodyText: caption ? `🖼️ [Cartão PNG] ${caption}` : "🖼️ [Cartão PNG enviado]",
        mediaId: imgRes.mediaId || "",
        mediaMimeType: "image/png",
        mediaCaption: caption,
        deliveryStatus: imgRes.ok ? "SENT" : "FAILED",
        errorDetail: imgRes.error || "",
        linkedQuoteId,
        linkedOrderId,
        sentByAdminEmail: session.email,
        isReadByTeam: true,
      });

      if (!imgRes.ok) {
        return NextResponse.json(
          {
            ok: false,
            outside24hWindow: Boolean(imgRes.isOutside24hWindowError),
            error: imgRes.isOutside24hWindowError
              ? "Para enviar imagem PNG direto pela API, o cliente precisa ter interagido nas últimas 24h (ou envie antes um Template aprovado / chame no celular em Coexistência)."
              : imgRes.error || "Falha ao enviar imagem pela Meta Cloud API.",
          },
          { status: 502 }
        );
      }

      return NextResponse.json({
        ok: true,
        messageId: imgRes.messageId,
        mediaId: imgRes.mediaId,
      });
    }

    if (action === "SEND_TEMPLATE") {
      const toPhone = normalizeBrazilianPhoneForMeta(body?.toPhone);
      const templateName = String(body?.templateName || "").trim();
      const languageCode = String(body?.languageCode || "pt_BR").trim();
      const bodyParameters: string[] = Array.isArray(body?.bodyParameters)
        ? body.bodyParameters.map((p: unknown) => String(p || ""))
        : [];

      if (!toPhone || !templateName) {
        return NextResponse.json(
          { error: "Informe o telefone e o nome do template aprovado na Meta." },
          { status: 400 }
        );
      }
      if (!isMetaWhatsAppCloudConfigured()) {
        return NextResponse.json(
          {
            ok: false,
            notConfigured: true,
            error:
              "Configure WHATSAPP_CLOUD_ACCESS_TOKEN e WHATSAPP_CLOUD_PHONE_NUMBER_ID no Vercel.",
          },
          { status: 400 }
        );
      }

      const ctx = await resolveCustomerContextByPhone(toPhone);
      const contactName =
        String(body?.customerName || "").trim() || ctx.contactName;
      const tplRes = await sendMetaWhatsAppTemplate({
        toPhone,
        templateName,
        languageCode,
        bodyParameters,
      });

      await recordWhatsAppMessageInSupabase({
        metaMessageId: tplRes.messageId || null,
        phoneDigits: toPhone,
        contactName,
        direction: "OUTBOUND",
        sourceChannel: "AUTOMATION_TEMPLATE",
        messageType: "TEMPLATE",
        bodyText: `📋 [Template ${templateName}] ${bodyParameters.join(" • ")}`,
        templateName,
        deliveryStatus: tplRes.ok ? "SENT" : "FAILED",
        errorDetail: tplRes.error || "",
        linkedQuoteId:
          (body?.linkedQuoteId ? String(body.linkedQuoteId) : null) ||
          ctx.linkedQuoteId,
        linkedOrderId:
          (body?.linkedOrderId ? String(body.linkedOrderId) : null) ||
          ctx.linkedOrderId,
        sentByAdminEmail: session.email,
        isReadByTeam: true,
      });

      if (!tplRes.ok) {
        return NextResponse.json(
          { ok: false, error: tplRes.error },
          { status: 502 }
        );
      }
      return NextResponse.json({
        ok: true,
        messageId: tplRes.messageId,
      });
    }

    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err) {
    console.error("[API /api/admin/whatsapp] Erro:", err);
    return NextResponse.json(
      { error: "Erro interno no módulo WhatsApp Oficial." },
      { status: 500 }
    );
  }
}
