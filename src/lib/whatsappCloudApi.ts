/**
 * Cliente nativo oficial da WhatsApp Business Cloud API (Meta Graph API).
 *
 * Variáveis de ambiente (Vercel):
 * - WHATSAPP_CLOUD_ACCESS_TOKEN: Token permanente (System User no Meta Business)
 * - WHATSAPP_CLOUD_PHONE_NUMBER_ID: ID do número de telefone no Meta for Developers
 * - WHATSAPP_CLOUD_API_VERSION: opcional (padrão: v21.0)
 * - WHATSAPP_CLOUD_ALERT_TEMPLATE: opcional (padrão: alerta_tarifa_sing)
 * - WHATSAPP_CLOUD_TEMPLATE_LANG: opcional (padrão: pt_BR)
 * - WHATSAPP_CLOUD_VERIFY_TOKEN: opcional (para handshake GET /api/webhooks/whatsapp-meta)
 */

export interface MetaWhatsAppSendResult {
  ok: boolean;
  provider: "META_CLOUD_API";
  messageId?: string;
  httpStatus?: number;
  error?: string;
}

export function isMetaWhatsAppCloudConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim() &&
      process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim()
  );
}

/**
 * Normaliza telefone brasileiro/internacional para o formato exigido pela Meta Cloud API
 * (somente dígitos em E.164 sem '+'; ex.: "(11) 99800-7464" -> "5511998007464").
 */
export function normalizeBrazilianPhoneForMeta(rawPhone?: string | null): string {
  const digits = String(rawPhone || "").replace(/\D/g, "");
  if (!digits) return "";
  // Já possui DDI 55 (12 ou 13 dígitos) ou DDI internacional (>= 12 dígitos)
  if (digits.length >= 12) return digits;
  // DDD + número no Brasil (10 ou 11 dígitos)
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export function buildMetaTemplatePayload(params: {
  toPhone: string;
  templateName: string;
  languageCode?: string;
  bodyParameters: string[];
}) {
  const to = normalizeBrazilianPhoneForMeta(params.toPhone);
  const lang = (params.languageCode || "pt_BR").trim() || "pt_BR";
  const cleanedParams = params.bodyParameters.map((val) => ({
    type: "text" as const,
    text: String(val || "-")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim()
      .slice(0, 240) || "-",
  }));

  return {
    messaging_product: "whatsapp" as const,
    recipient_type: "individual" as const,
    to,
    type: "template" as const,
    template: {
      name: params.templateName.trim(),
      language: { code: lang },
      ...(cleanedParams.length > 0
        ? {
            components: [
              {
                type: "body" as const,
                parameters: cleanedParams,
              },
            ],
          }
        : {}),
    },
  };
}

/**
 * Envia mensagem de modelo (Template aprovado na Meta — ideal para alertas iniciados pela empresa,
 * categoria Utility, sem risco de bloqueio e funcionando fora da janela de 24h).
 */
export async function sendMetaWhatsAppTemplate(params: {
  toPhone: string;
  templateName?: string;
  languageCode?: string;
  bodyParameters: string[];
}): Promise<MetaWhatsAppSendResult> {
  const token = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) {
    return {
      ok: false,
      provider: "META_CLOUD_API",
      error: "WHATSAPP_CLOUD_ACCESS_TOKEN ou WHATSAPP_CLOUD_PHONE_NUMBER_ID não configurados.",
    };
  }

  const to = normalizeBrazilianPhoneForMeta(params.toPhone);
  if (!to || to.length < 10) {
    return {
      ok: false,
      provider: "META_CLOUD_API",
      error: "Número de WhatsApp de destino inválido.",
    };
  }

  const apiVersion = (process.env.WHATSAPP_CLOUD_API_VERSION || "v21.0").trim();
  const templateName =
    params.templateName?.trim() ||
    process.env.WHATSAPP_CLOUD_ALERT_TEMPLATE?.trim() ||
    "alerta_tarifa_sing";
  const languageCode =
    params.languageCode?.trim() ||
    process.env.WHATSAPP_CLOUD_TEMPLATE_LANG?.trim() ||
    "pt_BR";

  const payload = buildMetaTemplatePayload({
    toPhone: to,
    templateName,
    languageCode,
    bodyParameters: params.bodyParameters,
  });

  try {
    const res = await fetch(
      `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg =
        data?.error?.message || `Meta Cloud API retornou HTTP ${res.status}`;
      return {
        ok: false,
        provider: "META_CLOUD_API",
        httpStatus: res.status,
        error: errMsg,
      };
    }
    return {
      ok: true,
      provider: "META_CLOUD_API",
      httpStatus: res.status,
      messageId: data?.messages?.[0]?.id || undefined,
    };
  } catch (err: any) {
    return {
      ok: false,
      provider: "META_CLOUD_API",
      error: err?.message || "Erro de rede ao contatar Meta Graph API.",
    };
  }
}

/**
 * Envia mensagem de texto livre (válida dentro da janela de 24h após interação do cliente).
 */
export async function sendMetaWhatsAppText(params: {
  toPhone: string;
  body: string;
}): Promise<MetaWhatsAppSendResult> {
  const token = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) {
    return {
      ok: false,
      provider: "META_CLOUD_API",
      error: "WHATSAPP_CLOUD_ACCESS_TOKEN ou WHATSAPP_CLOUD_PHONE_NUMBER_ID não configurados.",
    };
  }

  const to = normalizeBrazilianPhoneForMeta(params.toPhone);
  if (!to || to.length < 10) {
    return {
      ok: false,
      provider: "META_CLOUD_API",
      error: "Número de WhatsApp de destino inválido.",
    };
  }

  const apiVersion = (process.env.WHATSAPP_CLOUD_API_VERSION || "v21.0").trim();
  try {
    const res = await fetch(
      `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "text",
          text: {
            preview_url: true,
            body: params.body.slice(0, 4096),
          },
        }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        provider: "META_CLOUD_API",
        httpStatus: res.status,
        error: data?.error?.message || `Meta Cloud API retornou HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      provider: "META_CLOUD_API",
      httpStatus: res.status,
      messageId: data?.messages?.[0]?.id || undefined,
    };
  } catch (err: any) {
    return {
      ok: false,
      provider: "META_CLOUD_API",
      error: err?.message || "Erro de rede ao contatar Meta Graph API.",
    };
  }
}
