import crypto from "crypto";

/**
 * Cliente nativo oficial da WhatsApp Business Cloud API (Meta Graph API) + Modo Coexistência
 * (WhatsApp Business App no celular + Cloud API operando simultaneamente no mesmo número).
 *
 * Variáveis de ambiente (Vercel):
 * - WHATSAPP_CLOUD_ACCESS_TOKEN: Token permanente (System User no Meta Business)
 * - WHATSAPP_CLOUD_PHONE_NUMBER_ID: ID do número de telefone no Meta for Developers
 * - WHATSAPP_CLOUD_WABA_ID: opcional (ID da conta do WhatsApp Business / WABA)
 * - WHATSAPP_CLOUD_VERIFY_TOKEN: Token secreto para handshake GET /api/webhooks/whatsapp-meta
 * - WHATSAPP_CLOUD_APP_SECRET: opcional (App Secret p/ validar assinatura HMAC X-Hub-Signature-256)
 * - NEXT_PUBLIC_META_APP_ID / META_APP_ID: opcional (App ID p/ Cadastro Incorporado de Coexistência)
 * - NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID: opcional (Config ID do Login do Facebook p/ Empresas com Coexistência)
 * - WHATSAPP_CLOUD_API_VERSION: opcional (padrão: v21.0)
 * - WHATSAPP_CLOUD_ALERT_TEMPLATE: opcional (padrão: alerta_tarifa_sing)
 * - WHATSAPP_CLOUD_QUOTE_TEMPLATE: opcional (padrão: cotacao_sing_viagens)
 * - WHATSAPP_CLOUD_TEMPLATE_LANG: opcional (padrão: pt_BR)
 */

export interface MetaWhatsAppSendResult {
  ok: boolean;
  provider: "META_CLOUD_API";
  messageId?: string;
  mediaId?: string;
  httpStatus?: number;
  errorCode?: number;
  isOutside24hWindowError?: boolean;
  error?: string;
}

export interface ParsedMetaInboundMessage {
  metaMessageId: string;
  fromPhoneDigits: string;
  contactName: string;
  messageType:
    | "TEXT"
    | "IMAGE"
    | "DOCUMENT"
    | "AUDIO"
    | "VIDEO"
    | "INTERACTIVE"
    | "REACTION"
    | "LOCATION"
    | "OTHER";
  bodyText: string;
  mediaId: string;
  mediaMimeType: string;
  mediaCaption: string;
  replyToMetaMessageId: string;
  timestampIso: string;
  rawMessage: Record<string, any>;
}

export interface ParsedMetaCoexistenceEcho {
  metaMessageId: string;
  toPhoneDigits: string;
  messageType:
    | "TEXT"
    | "IMAGE"
    | "DOCUMENT"
    | "AUDIO"
    | "VIDEO"
    | "OTHER";
  bodyText: string;
  mediaId: string;
  mediaMimeType: string;
  mediaCaption: string;
  timestampIso: string;
  rawEcho: Record<string, any>;
}

export interface ParsedMetaStatusUpdate {
  metaMessageId: string;
  recipientPhoneDigits: string;
  status: "SENT" | "DELIVERED" | "READ" | "FAILED";
  timestampIso: string;
  errorDetail: string;
}

export interface ParsedMetaWebhookSummary {
  inboundMessages: ParsedMetaInboundMessage[];
  coexistenceEchoes: ParsedMetaCoexistenceEcho[];
  statusUpdates: ParsedMetaStatusUpdate[];
}

export function isMetaWhatsAppCloudConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim() &&
      process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim()
  );
}

export function getMetaApiVersion(): string {
  return (process.env.WHATSAPP_CLOUD_API_VERSION || "v21.0").trim() || "v21.0";
}

export function getMetaWhatsAppConfigSummary(siteOrigin?: string) {
  const token = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim() || "";
  const phoneId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim() || "";
  const wabaId = process.env.WHATSAPP_CLOUD_WABA_ID?.trim() || "";
  const verifyToken = process.env.WHATSAPP_CLOUD_VERIFY_TOKEN?.trim() || "";
  const appSecret = process.env.WHATSAPP_CLOUD_APP_SECRET?.trim() || "";
  const metaAppId = (
    process.env.NEXT_PUBLIC_META_APP_ID ||
    process.env.META_APP_ID ||
    ""
  ).trim();
  const embeddedConfigId = (
    process.env.NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID ||
    process.env.META_EMBEDDED_SIGNUP_CONFIG_ID ||
    ""
  ).trim();
  const baseOrigin =
    (siteOrigin || process.env.NEXT_PUBLIC_SITE_URL || "https://www.singviagens.com.br")
      .trim()
      .replace(/\/+$/, "");

  return {
    isConfigured: Boolean(token && phoneId),
    hasAccessToken: Boolean(token),
    hasPhoneNumberId: Boolean(phoneId),
    phoneNumberIdMasked: phoneId
      ? `${phoneId.slice(0, 4)}...${phoneId.slice(-4)}`
      : "",
    wabaIdMasked: wabaId ? `${wabaId.slice(0, 4)}...${wabaId.slice(-4)}` : "",
    hasVerifyToken: Boolean(verifyToken),
    hasAppSecret: Boolean(appSecret),
    metaAppId,
    embeddedSignupConfigId: embeddedConfigId,
    coexistenceEmbeddedReady: Boolean(metaAppId && embeddedConfigId),
    apiVersion: getMetaApiVersion(),
    alertTemplateName:
      process.env.WHATSAPP_CLOUD_ALERT_TEMPLATE?.trim() || "alerta_tarifa_sing",
    quoteTemplateName:
      process.env.WHATSAPP_CLOUD_QUOTE_TEMPLATE?.trim() ||
      "cotacao_sing_viagens",
    officialNumberDisplay: "(48) 99180-7905",
    officialNumberE164: "5548991807905",
    webhookCallbackUrl: `${baseOrigin}/api/webhooks/whatsapp-meta`,
    requiredWebhookFields: ["messages", "smb_message_echoes", "history"],
  };
}

/**
 * Normaliza telefone brasileiro/internacional para o formato exigido pela Meta Cloud API
 * (somente dígitos em E.164 sem '+'; ex.: "(11) 99800-7464" -> "5511998007464").
 */
export function normalizeBrazilianPhoneForMeta(rawPhone?: string | null): string {
  const digits = String(rawPhone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

/**
 * Gera chave canônica para casamento de telefones brasileiros com ou sem o nono dígito
 * (contas antigas de WhatsApp no Brasil frequentemente chegam da Meta com 12 dígitos: 55 + DDD + 8 dígitos).
 */
export function normalizeBrPhoneCanonicalKey(rawPhone?: string | null): string {
  const e164 = normalizeBrazilianPhoneForMeta(rawPhone);
  if (!e164) return "";
  if (e164.startsWith("55") && e164.length === 13 && e164[4] === "9") {
    return `${e164.slice(0, 4)}${e164.slice(5)}`;
  }
  return e164;
}

/**
 * Verifica assinatura HMAC-SHA256 (`X-Hub-Signature-256: sha256=...`) enviada pela Meta.
 * Quando `appSecret` está configurado, compara em tempo constante.
 */
export function verifyMetaWebhookSignature(
  rawBody: string,
  signatureHeader?: string | null,
  appSecret?: string | null
): boolean {
  const secret = String(appSecret ?? process.env.WHATSAPP_CLOUD_APP_SECRET ?? "").trim();
  if (!secret) return true;
  const sig = String(signatureHeader || "").trim();
  if (!sig.startsWith("sha256=")) return false;
  const receivedHex = sig.slice("sha256=".length).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(receivedHex)) return false;

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex")
    .toLowerCase();

  const a = Buffer.from(receivedHex, "hex");
  const b = Buffer.from(expectedHex, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Detecta se a resposta do cliente indica aprovação direta de cotação/emissão.
 */
export function detectQuoteApprovalIntent(rawText?: string | null): boolean {
  const norm = String(rawText || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (!norm) return false;
  return /\b(quero emitir|quero reservar|pode emitir|pode reservar|pode fechar|vamos fechar|aprovo a cotacao|cotacao aprovada|quero fechar)\b/.test(
    norm
  );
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
    text:
      String(val || "-")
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

function parseMetaGraphError(data: any, status: number): {
  error: string;
  errorCode?: number;
  isOutside24hWindowError: boolean;
} {
  const code = Number(data?.error?.code || 0) || undefined;
  const subcode = Number(data?.error?.error_subcode || 0) || undefined;
  const rawMsg =
    data?.error?.error_data?.details ||
    data?.error?.message ||
    `Meta Cloud API retornou HTTP ${status}`;
  const isOutside24h =
    code === 131047 ||
    subcode === 131047 ||
    /re-engagement|24 hours|more than 24 hours|janela de 24/i.test(String(rawMsg));
  return {
    error: String(rawMsg),
    errorCode: code,
    isOutside24hWindowError: isOutside24h,
  };
}

/**
 * Envia mensagem de modelo (Template aprovado na Meta — funciona fora da janela de 24h).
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
      error:
        "WHATSAPP_CLOUD_ACCESS_TOKEN ou WHATSAPP_CLOUD_PHONE_NUMBER_ID não configurados.",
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

  const apiVersion = getMetaApiVersion();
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
      `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(
        phoneNumberId
      )}/messages`,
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
      const parsedErr = parseMetaGraphError(data, res.status);
      return {
        ok: false,
        provider: "META_CLOUD_API",
        httpStatus: res.status,
        ...parsedErr,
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
  replyToMetaMessageId?: string;
}): Promise<MetaWhatsAppSendResult> {
  const token = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) {
    return {
      ok: false,
      provider: "META_CLOUD_API",
      error:
        "WHATSAPP_CLOUD_ACCESS_TOKEN ou WHATSAPP_CLOUD_PHONE_NUMBER_ID não configurados.",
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

  const apiVersion = getMetaApiVersion();
  try {
    const reqBody: Record<string, any> = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: {
        preview_url: true,
        body: params.body.slice(0, 4096),
      },
    };
    if (params.replyToMetaMessageId) {
      reqBody.context = { message_id: params.replyToMetaMessageId };
    }

    const res = await fetch(
      `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(
        phoneNumberId
      )}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(reqBody),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const parsedErr = parseMetaGraphError(data, res.status);
      return {
        ok: false,
        provider: "META_CLOUD_API",
        httpStatus: res.status,
        ...parsedErr,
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
 * Faz upload de mídia binária (ex.: Cartão PNG da Proposta ou Voucher) para a Meta Cloud API
 * e retorna o `media_id` oficial.
 */
export async function uploadMetaWhatsAppMedia(params: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
}): Promise<{ ok: boolean; mediaId?: string; error?: string }> {
  const token = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) {
    return {
      ok: false,
      error:
        "WHATSAPP_CLOUD_ACCESS_TOKEN ou WHATSAPP_CLOUD_PHONE_NUMBER_ID não configurados.",
    };
  }

  const apiVersion = getMetaApiVersion();
  try {
    const formData = new FormData();
    formData.append("messaging_product", "whatsapp");
    formData.append("type", params.mimeType);
    const uint8 = new Uint8Array(params.buffer);
    const blob = new Blob([uint8], { type: params.mimeType });
    formData.append("file", blob, params.fileName);

    const res = await fetch(
      `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(
        phoneNumberId
      )}/media`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.id) {
      return {
        ok: false,
        error:
          data?.error?.message ||
          `Falha ao subir mídia na Meta API (HTTP ${res.status}).`,
      };
    }
    return {
      ok: true,
      mediaId: String(data.id),
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || "Erro de rede ao subir imagem na Meta API.",
    };
  }
}

/**
 * Envia imagem (Cartão PNG de Cotação / Voucher) via Meta Cloud API.
 * Aceita Data URL (`data:image/png;base64,...`), base64 puro ou URL pública HTTPS.
 */
export async function sendMetaWhatsAppImage(params: {
  toPhone: string;
  imageBase64OrUrl: string;
  caption?: string;
  fileName?: string;
}): Promise<MetaWhatsAppSendResult> {
  const token = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) {
    return {
      ok: false,
      provider: "META_CLOUD_API",
      error:
        "WHATSAPP_CLOUD_ACCESS_TOKEN ou WHATSAPP_CLOUD_PHONE_NUMBER_ID não configurados.",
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

  const raw = String(params.imageBase64OrUrl || "").trim();
  if (!raw) {
    return {
      ok: false,
      provider: "META_CLOUD_API",
      error: "Imagem não informada para envio.",
    };
  }

  let imageObject: Record<string, any>;
  let uploadedMediaId: string | undefined;

  if (/^https?:\/\//i.test(raw)) {
    imageObject = {
      link: raw,
      ...(params.caption ? { caption: params.caption.slice(0, 1024) } : {}),
    };
  } else {
    let mimeType = "image/png";
    let base64Data = raw;
    const dataUrlMatch = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (dataUrlMatch) {
      mimeType = dataUrlMatch[1];
      base64Data = dataUrlMatch[2];
    }
    const buf = Buffer.from(base64Data, "base64");
    const uploadRes = await uploadMetaWhatsAppMedia({
      buffer: buf,
      mimeType,
      fileName: params.fileName || "proposta-sing-viagens.png",
    });
    if (!uploadRes.ok || !uploadRes.mediaId) {
      return {
        ok: false,
        provider: "META_CLOUD_API",
        error: uploadRes.error || "Falha ao carregar imagem na Meta API.",
      };
    }
    uploadedMediaId = uploadRes.mediaId;
    imageObject = {
      id: uploadedMediaId,
      ...(params.caption ? { caption: params.caption.slice(0, 1024) } : {}),
    };
  }

  const apiVersion = getMetaApiVersion();
  try {
    const res = await fetch(
      `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(
        phoneNumberId
      )}/messages`,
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
          type: "image",
          image: imageObject,
        }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const parsedErr = parseMetaGraphError(data, res.status);
      return {
        ok: false,
        provider: "META_CLOUD_API",
        httpStatus: res.status,
        mediaId: uploadedMediaId,
        ...parsedErr,
      };
    }
    return {
      ok: true,
      provider: "META_CLOUD_API",
      httpStatus: res.status,
      mediaId: uploadedMediaId,
      messageId: data?.messages?.[0]?.id || undefined,
    };
  } catch (err: any) {
    return {
      ok: false,
      provider: "META_CLOUD_API",
      error: err?.message || "Erro de rede ao enviar imagem pela Meta API.",
    };
  }
}

/**
 * Envia confirmação de leitura (`read`) para a Meta Cloud API (dois ticks azuis p/ cliente).
 */
export async function markMetaMessageAsRead(metaMessageId: string): Promise<boolean> {
  const token = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId || !metaMessageId) return false;

  const apiVersion = getMetaApiVersion();
  try {
    const res = await fetch(
      `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(
        phoneNumberId
      )}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          status: "read",
          message_id: metaMessageId,
        }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

function unixSecondsToIso(rawTs: unknown): string {
  const sec = Number(rawTs || 0);
  if (Number.isFinite(sec) && sec > 1000000000) {
    return new Date(sec * 1000).toISOString();
  }
  return new Date().toISOString();
}

function extractMessageContentFields(msg: any): {
  messageType: ParsedMetaInboundMessage["messageType"];
  bodyText: string;
  mediaId: string;
  mediaMimeType: string;
  mediaCaption: string;
} {
  const rawType = String(msg?.type || "text").toLowerCase();

  if (rawType === "text") {
    return {
      messageType: "TEXT",
      bodyText: String(msg?.text?.body || "").trim(),
      mediaId: "",
      mediaMimeType: "",
      mediaCaption: "",
    };
  }

  if (rawType === "button") {
    return {
      messageType: "INTERACTIVE",
      bodyText: String(msg?.button?.text || msg?.button?.payload || "").trim(),
      mediaId: "",
      mediaMimeType: "",
      mediaCaption: "",
    };
  }

  if (rawType === "interactive") {
    const btnTitle = msg?.interactive?.button_reply?.title;
    const listTitle = msg?.interactive?.list_reply?.title;
    const listDesc = msg?.interactive?.list_reply?.description;
    return {
      messageType: "INTERACTIVE",
      bodyText:
        [btnTitle || listTitle, listDesc].filter(Boolean).join(" — ").trim() ||
        "[Resposta interativa]",
      mediaId: "",
      mediaMimeType: "",
      mediaCaption: "",
    };
  }

  if (rawType === "image") {
    const caption = String(msg?.image?.caption || "").trim();
    return {
      messageType: "IMAGE",
      bodyText: caption || "📷 [Imagem recebida]",
      mediaId: String(msg?.image?.id || ""),
      mediaMimeType: String(msg?.image?.mime_type || "image/jpeg"),
      mediaCaption: caption,
    };
  }

  if (rawType === "document") {
    const fileName = String(msg?.document?.filename || "documento").trim();
    const caption = String(msg?.document?.caption || "").trim();
    return {
      messageType: "DOCUMENT",
      bodyText: caption ? `📄 ${fileName} — ${caption}` : `📄 [Documento: ${fileName}]`,
      mediaId: String(msg?.document?.id || ""),
      mediaMimeType: String(msg?.document?.mime_type || "application/pdf"),
      mediaCaption: caption,
    };
  }

  if (rawType === "audio" || rawType === "voice") {
    return {
      messageType: "AUDIO",
      bodyText: "🎤 [Mensagem de áudio]",
      mediaId: String(msg?.audio?.id || msg?.voice?.id || ""),
      mediaMimeType: String(msg?.audio?.mime_type || "audio/ogg"),
      mediaCaption: "",
    };
  }

  if (rawType === "video") {
    const caption = String(msg?.video?.caption || "").trim();
    return {
      messageType: "VIDEO",
      bodyText: caption || "🎥 [Vídeo recebido]",
      mediaId: String(msg?.video?.id || ""),
      mediaMimeType: String(msg?.video?.mime_type || "video/mp4"),
      mediaCaption: caption,
    };
  }

  if (rawType === "location") {
    const locName = String(msg?.location?.name || msg?.location?.address || "").trim();
    const lat = msg?.location?.latitude;
    const lon = msg?.location?.longitude;
    return {
      messageType: "LOCATION",
      bodyText: `📍 Localização${locName ? `: ${locName}` : ""}${
        lat !== undefined && lon !== undefined ? ` (${lat}, ${lon})` : ""
      }`,
      mediaId: "",
      mediaMimeType: "",
      mediaCaption: "",
    };
  }

  if (rawType === "reaction") {
    return {
      messageType: "REACTION",
      bodyText: String(msg?.reaction?.emoji || "👍"),
      mediaId: "",
      mediaMimeType: "",
      mediaCaption: "",
    };
  }

  return {
    messageType: "OTHER",
    bodyText: `[Mensagem ${rawType}]`,
    mediaId: "",
    mediaMimeType: "",
    mediaCaption: "",
  };
}

/**
 * Interpreta o payload oficial do Webhook da Meta (Cloud API + Modo Coexistência):
 * - `messages`: mensagens recebidas de clientes
 * - `smb_message_echoes` / `message_echoes` / `history`: mensagens enviadas pelo atendente direto no App WhatsApp Business do celular (Coexistência!)
 * - `statuses`: confirmações `sent`, `delivered`, `read`, `failed`
 */
export function parseMetaWebhookPayload(payload: any): ParsedMetaWebhookSummary {
  const inboundMessages: ParsedMetaInboundMessage[] = [];
  const coexistenceEchoes: ParsedMetaCoexistenceEcho[] = [];
  const statusUpdates: ParsedMetaStatusUpdate[] = [];

  const entries: any[] = Array.isArray(payload?.entry) ? payload.entry : [];

  for (const entry of entries) {
    const changes: any[] = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const field = String(change?.field || "messages").toLowerCase();
      const val = change?.value || {};

      // Mapa de nomes de perfil dos contatos no evento
      const contactsMap = new Map<string, string>();
      if (Array.isArray(val.contacts)) {
        for (const c of val.contacts) {
          const waId = normalizeBrazilianPhoneForMeta(c?.wa_id);
          const name = String(c?.profile?.name || "").trim();
          if (waId && name) {
            contactsMap.set(waId, name);
          }
        }
      }

      // 1) Mensagens recebidas de clientes (`messages`)
      if (Array.isArray(val.messages)) {
        for (const msg of val.messages) {
          const id = String(msg?.id || "").trim();
          const fromDigits = normalizeBrazilianPhoneForMeta(msg?.from);
          if (!id || !fromDigits) continue;
          const extracted = extractMessageContentFields(msg);
          inboundMessages.push({
            metaMessageId: id,
            fromPhoneDigits: fromDigits,
            contactName: contactsMap.get(fromDigits) || "",
            messageType: extracted.messageType,
            bodyText: extracted.bodyText,
            mediaId: extracted.mediaId,
            mediaMimeType: extracted.mediaMimeType,
            mediaCaption: extracted.mediaCaption,
            replyToMetaMessageId: String(msg?.context?.id || ""),
            timestampIso: unixSecondsToIso(msg?.timestamp),
            rawMessage: msg,
          });
        }
      }

      // 2) Modo Coexistência: mensagens enviadas pela equipe através do App WhatsApp Business no Celular (`smb_message_echoes`)
      if (
        field === "smb_message_echoes" ||
        Array.isArray(val.message_echoes)
      ) {
        const echoes: any[] = Array.isArray(val.message_echoes)
          ? val.message_echoes
          : [];
        for (const echo of echoes) {
          const id = String(echo?.id || "").trim();
          const toDigits = normalizeBrazilianPhoneForMeta(echo?.to);
          if (!id || !toDigits) continue;
          const extracted = extractMessageContentFields(echo);
          const mappedType: ParsedMetaCoexistenceEcho["messageType"] =
            extracted.messageType === "TEXT" ||
            extracted.messageType === "IMAGE" ||
            extracted.messageType === "DOCUMENT" ||
            extracted.messageType === "AUDIO" ||
            extracted.messageType === "VIDEO"
              ? extracted.messageType
              : "OTHER";
          coexistenceEchoes.push({
            metaMessageId: id,
            toPhoneDigits: toDigits,
            messageType: mappedType,
            bodyText: extracted.bodyText,
            mediaId: extracted.mediaId,
            mediaMimeType: extracted.mediaMimeType,
            mediaCaption: extracted.mediaCaption,
            timestampIso: unixSecondsToIso(echo?.timestamp),
            rawEcho: echo,
          });
        }
      }

      // 3) Sincronização inicial de histórico de Coexistência (`history`)
      if (field === "history" && Array.isArray(val.history)) {
        for (const hChunk of val.history) {
          const threads: any[] = Array.isArray(hChunk?.threads)
            ? hChunk.threads
            : [];
          for (const th of threads) {
            const threadCustomerPhone = normalizeBrazilianPhoneForMeta(th?.id);
            const hMsgs: any[] = Array.isArray(th?.messages) ? th.messages : [];
            for (const hm of hMsgs) {
              const id = String(hm?.id || "").trim();
              if (!id) continue;
              const fromDigits = normalizeBrazilianPhoneForMeta(hm?.from);
              const toDigits =
                normalizeBrazilianPhoneForMeta(hm?.to) || threadCustomerPhone;
              const extracted = extractMessageContentFields(hm);
              const isFromCustomer =
                Boolean(threadCustomerPhone) &&
                fromDigits === threadCustomerPhone;

              if (isFromCustomer && fromDigits) {
                inboundMessages.push({
                  metaMessageId: id,
                  fromPhoneDigits: fromDigits,
                  contactName: contactsMap.get(fromDigits) || "",
                  messageType: extracted.messageType,
                  bodyText: extracted.bodyText,
                  mediaId: extracted.mediaId,
                  mediaMimeType: extracted.mediaMimeType,
                  mediaCaption: extracted.mediaCaption,
                  replyToMetaMessageId: "",
                  timestampIso: unixSecondsToIso(hm?.timestamp),
                  rawMessage: hm,
                });
              } else if (toDigits) {
                coexistenceEchoes.push({
                  metaMessageId: id,
                  toPhoneDigits: toDigits,
                  messageType: "TEXT",
                  bodyText: extracted.bodyText,
                  mediaId: extracted.mediaId,
                  mediaMimeType: extracted.mediaMimeType,
                  mediaCaption: extracted.mediaCaption,
                  timestampIso: unixSecondsToIso(hm?.timestamp),
                  rawEcho: hm,
                });
              }
            }
          }
        }
      }

      // 4) Confirmações de Entrega e Leitura (`statuses`)
      if (Array.isArray(val.statuses)) {
        for (const st of val.statuses) {
          const id = String(st?.id || "").trim();
          const rawStatus = String(st?.status || "").toLowerCase();
          if (!id) continue;
          const mappedStatus: ParsedMetaStatusUpdate["status"] | null =
            rawStatus === "read"
              ? "READ"
              : rawStatus === "delivered"
              ? "DELIVERED"
              : rawStatus === "sent"
              ? "SENT"
              : rawStatus === "failed"
              ? "FAILED"
              : null;
          if (!mappedStatus) continue;

          const errObj = Array.isArray(st?.errors) ? st.errors[0] : null;
          const errorDetail = errObj
            ? `${errObj.code || ""} ${errObj.title || errObj.message || ""}`.trim()
            : "";

          statusUpdates.push({
            metaMessageId: id,
            recipientPhoneDigits: normalizeBrazilianPhoneForMeta(
              st?.recipient_id
            ),
            status: mappedStatus,
            timestampIso: unixSecondsToIso(st?.timestamp),
            errorDetail,
          });
        }
      }
    }
  }

  return {
    inboundMessages,
    coexistenceEchoes,
    statusUpdates,
  };
}

/**
 * Finaliza o Cadastro Incorporado (Embedded Signup de Coexistência):
 * Troca o `code` retornado pelo popup da Meta pelo Access Token e assina os webhooks
 * `messages` + `smb_message_echoes` na WABA conectada.
 */
export async function exchangeMetaEmbeddedSignupCode(params: {
  code: string;
  wabaId?: string;
  phoneNumberId?: string;
}): Promise<{
  ok: boolean;
  accessToken?: string;
  wabaId?: string;
  phoneNumberId?: string;
  webhookSubscribed?: boolean;
  error?: string;
}> {
  const appId = (
    process.env.NEXT_PUBLIC_META_APP_ID ||
    process.env.META_APP_ID ||
    ""
  ).trim();
  const appSecret = (process.env.WHATSAPP_CLOUD_APP_SECRET || "").trim();

  if (!appId || !appSecret) {
    return {
      ok: false,
      error:
        "Configure NEXT_PUBLIC_META_APP_ID e WHATSAPP_CLOUD_APP_SECRET no Vercel para trocar o código do Cadastro Incorporado.",
    };
  }

  const apiVersion = getMetaApiVersion();
  try {
    const qs = new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      code: params.code.trim(),
    });
    const tokenRes = await fetch(
      `https://graph.facebook.com/${apiVersion}/oauth/access_token?${qs.toString()}`,
      { method: "GET", cache: "no-store" }
    );
    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData?.access_token) {
      return {
        ok: false,
        error:
          tokenData?.error?.message ||
          `Falha ao trocar código OAuth na Meta (HTTP ${tokenRes.status}).`,
      };
    }

    const accessToken = String(tokenData.access_token);
    let webhookSubscribed = false;

    if (params.wabaId) {
      const subRes = await fetch(
        `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(
          params.wabaId
        )}/subscribed_apps`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
        }
      );
      webhookSubscribed = subRes.ok;
    }

    return {
      ok: true,
      accessToken,
      wabaId: params.wabaId || "",
      phoneNumberId: params.phoneNumberId || "",
      webhookSubscribed,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || "Erro de rede ao finalizar Cadastro Incorporado Meta.",
    };
  }
}
