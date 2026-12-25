"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  ExternalLink,
  Laptop,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react";
import type {
  WhatsAppConversationThread,
  WhatsAppDeliveryStatus,
} from "@/lib/whatsappInboxDb";

interface MetaConfigSummary {
  isConfigured: boolean;
  hasAccessToken: boolean;
  hasPhoneNumberId: boolean;
  phoneNumberIdMasked: string;
  wabaIdMasked: string;
  hasVerifyToken: boolean;
  hasAppSecret: boolean;
  metaAppId: string;
  embeddedSignupConfigId: string;
  coexistenceEmbeddedReady: boolean;
  apiVersion: string;
  alertTemplateName: string;
  quoteTemplateName: string;
  officialNumberDisplay: string;
  officialNumberE164: string;
  webhookCallbackUrl: string;
  requiredWebhookFields: string[];
}

declare global {
  interface Window {
    FB?: any;
    fbAsyncInit?: () => void;
  }
}

function formatPhoneBrDisplay(digits: string): string {
  const clean = String(digits || "").replace(/\D/g, "");
  if (clean.startsWith("55") && clean.length === 13) {
    return `(${clean.slice(2, 4)}) ${clean.slice(4, 9)}-${clean.slice(9)}`;
  }
  if (clean.startsWith("55") && clean.length === 12) {
    return `(${clean.slice(2, 4)}) ${clean.slice(4, 8)}-${clean.slice(8)}`;
  }
  return clean || "Sem número";
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    const isToday = d.toDateString() === new Date().toDateString();
    return isToday
      ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
      : d.toLocaleString("pt-BR", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        });
  } catch {
    return "";
  }
}

function DeliveryStatusIcon({ status }: { status: WhatsAppDeliveryStatus }) {
  if (status === "READ") {
    return (
      <span title="Lida pelo cliente" className="inline-flex text-sky-400">
        <CheckCheck className="w-3.5 h-3.5" />
      </span>
    );
  }
  if (status === "DELIVERED") {
    return (
      <span title="Entregue no aparelho" className="inline-flex text-slate-300">
        <CheckCheck className="w-3.5 h-3.5" />
      </span>
    );
  }
  if (status === "FAILED") {
    return (
      <span title="Falha no envio" className="inline-flex text-rose-400">
        <AlertTriangle className="w-3.5 h-3.5" />
      </span>
    );
  }
  return (
    <span title="Enviada" className="inline-flex text-slate-300">
      <Check className="w-3.5 h-3.5" />
    </span>
  );
}

export function WhatsAppOfficialInboxPanel({
  initialPhone,
}: {
  initialPhone?: string;
}) {
  const [config, setConfig] = useState<MetaConfigSummary | null>(null);
  const [threads, setThreads] = useState<WhatsAppConversationThread[]>([]);
  const [totalUnread, setTotalUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSetupDrawer, setShowSetupDrawer] = useState(false);

  // Composer de nova conversa / mensagem
  const [showNewChatInput, setShowNewChatInput] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState(initialPhone || "");
  const [newChatName, setNewChatName] = useState("");
  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);

  // Envio rápido de Template Meta (quando janela 24h está fechada)
  const [showTemplateBar, setShowTemplateBar] = useState(false);
  const [tplName, setTplName] = useState("alerta_tarifa_sing");
  const [tplParamsText, setTplParamsText] = useState("");

  // Estado do Cadastro Incorporado Meta (Coexistência)
  const [coexistenceResult, setCoexistenceResult] = useState<{
    accessToken?: string;
    wabaId?: string;
    phoneNumberId?: string;
    webhookSubscribed?: boolean;
  } | null>(null);
  const [coexistenceBusy, setCoexistenceBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const latestSessionInfoRef = useRef<{
    wabaId?: string;
    phoneNumberId?: string;
  }>({});

  const loadInbox = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/admin/whatsapp", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.config) {
        setConfig(data.config);
        setTplName(
          data.config.quoteTemplateName ||
            data.config.alertTemplateName ||
            "alerta_tarifa_sing"
        );
      }
      const list: WhatsAppConversationThread[] = Array.isArray(data.threads)
        ? data.threads
        : [];
      setThreads(list);
      setTotalUnread(Number(data.totalUnreadMessages || 0));

      if (list.length > 0) {
        setSelectedKey((prev) => {
          if (prev && list.some((t) => t.canonicalPhoneKey === prev)) {
            return prev;
          }
          if (initialPhone) {
            const digits = initialPhone.replace(/\D/g, "");
            const hit = list.find((t) => t.phoneDigits.endsWith(digits.slice(-8)));
            if (hit) return hit.canonicalPhoneKey;
          }
          return list[0].canonicalPhoneKey;
        });
      }
    } catch {
      // silencioso no polling
    } finally {
      if (!silent) setLoading(false);
    }
  }, [initialPhone]);

  useEffect(() => {
    loadInbox(false);
    const timer = setInterval(() => {
      loadInbox(true);
    }, 12000);
    return () => clearInterval(timer);
  }, [loadInbox]);

  // Listener oficial da Meta para capturar waba_id + phone_number_id do Embedded Signup v3/v4 (Coexistência)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        !event.origin.endsWith("facebook.com") &&
        !event.origin.endsWith("meta.com")
      ) {
        return;
      }
      try {
        const parsed =
          typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (parsed?.type === "WA_EMBEDDED_SIGNUP") {
          if (parsed?.data?.phone_number_id || parsed?.data?.waba_id) {
            latestSessionInfoRef.current = {
              wabaId: parsed.data.waba_id,
              phoneNumberId: parsed.data.phone_number_id,
            };
          }
        }
      } catch {
        // ignora mensagens não-JSON
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const activeThread = useMemo(
    () => threads.find((t) => t.canonicalPhoneKey === selectedKey) || null,
    [threads, selectedKey]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeThread?.totalMessages, selectedKey]);

  // Marca automaticamente como lida quando o operador abre uma conversa com não-lidas
  useEffect(() => {
    if (activeThread && activeThread.unreadCount > 0) {
      fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "MARK_READ",
          phone: activeThread.phoneDigits,
        }),
      })
        .then(() => loadInbox(true))
        .catch(() => {});
    }
  }, [activeThread, loadInbox]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter((t) => {
      const hay = [
        t.contactName,
        t.phoneDigits,
        t.linkedQuoteId,
        t.linkedOrderId,
        t.lastMessageText,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [threads, searchQuery]);

  const copyValue = (key: string, val: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleSendTextMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetPhone = showNewChatInput
      ? newChatPhone.trim()
      : activeThread?.phoneDigits || "";
    const targetName = showNewChatInput
      ? newChatName.trim()
      : activeThread?.contactName || "";

    if (!targetPhone || !messageText.trim()) return;
    setSending(true);
    setErrorMsg("");
    setFeedback("");
    try {
      const res = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SEND_TEXT",
          toPhone: targetPhone,
          customerName: targetName,
          text: messageText.trim(),
          linkedQuoteId: activeThread?.linkedQuoteId || undefined,
          linkedOrderId: activeThread?.linkedOrderId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(
          data.error || "Não foi possível enviar a mensagem pela API Meta."
        );
        if (data.outside24hWindow) {
          setShowTemplateBar(true);
        }
        return;
      }
      setMessageText("");
      setShowNewChatInput(false);
      await loadInbox(true);
      setFeedback("Mensagem enviada oficialmente via Meta Cloud API!");
    } catch {
      setErrorMsg("Erro de rede ao disparar mensagem.");
    } finally {
      setSending(false);
    }
  };

  const handleSendTemplateMessage = async () => {
    const targetPhone = showNewChatInput
      ? newChatPhone.trim()
      : activeThread?.phoneDigits || "";
    if (!targetPhone || !tplName.trim()) {
      setErrorMsg("Informe o telefone do cliente e o nome do template.");
      return;
    }
    setSending(true);
    setErrorMsg("");
    try {
      const paramsList = tplParamsText
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SEND_TEMPLATE",
          toPhone: targetPhone,
          customerName: activeThread?.contactName || newChatName,
          templateName: tplName.trim(),
          bodyParameters: paramsList,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Falha ao disparar template Meta.");
        return;
      }
      setShowTemplateBar(false);
      setTplParamsText("");
      await loadInbox(true);
      setFeedback(`Template "${tplName}" enviado com sucesso!`);
    } catch {
      setErrorMsg("Erro de conexão ao disparar template.");
    } finally {
      setSending(false);
    }
  };

  const handleLaunchCoexistenceEmbeddedSignup = () => {
    if (!config?.metaAppId || !config?.embeddedSignupConfigId) {
      setErrorMsg(
        "Para abrir o popup oficial de Coexistência (QR Code do Celular), adicione NEXT_PUBLIC_META_APP_ID e NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID nas variáveis do Vercel."
      );
      setShowSetupDrawer(true);
      return;
    }

    setCoexistenceBusy(true);
    setErrorMsg("");

    const launchFbLogin = () => {
      if (!window.FB) {
        setCoexistenceBusy(false);
        setErrorMsg("Não foi possível carregar o SDK da Meta. Verifique bloqueadores de anúncios.");
        return;
      }
      window.FB.init({
        appId: config.metaAppId,
        autoLogAppEvents: true,
        xfbml: true,
        version: config.apiVersion || "v27.0",
      });

      window.FB.login(
        async (response: any) => {
          if (response?.authResponse?.code) {
            try {
              const exRes = await fetch("/api/admin/whatsapp", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "EXCHANGE_EMBEDDED_SIGNUP_CODE",
                  code: response.authResponse.code,
                  wabaId: latestSessionInfoRef.current.wabaId || "",
                  phoneNumberId:
                    latestSessionInfoRef.current.phoneNumberId || "",
                }),
              });
              const exData = await exRes.json();
              if (!exRes.ok || !exData.ok) {
                setErrorMsg(
                  exData.error || "Falha ao concluir troca de token da Coexistência."
                );
              } else {
                setCoexistenceResult(exData);
                setShowSetupDrawer(true);
                setFeedback(
                  "Coexistência conectada na Meta! Copie o Phone Number ID e Token gerados abaixo para salvar no Vercel."
                );
              }
            } catch {
              setErrorMsg("Erro de rede ao validar código de Coexistência.");
            }
          } else {
            setErrorMsg("Conexão cancelada ou não concluída na janela da Meta.");
          }
          setCoexistenceBusy(false);
        },
        {
          config_id: config.embeddedSignupConfigId,
          response_type: "code",
          override_default_response_type: true,
          extras: {
            setup: {},
            featureType: "whatsapp_business_app_onboarding",
            sessionInfoVersion: "3",
          },
        }
      );
    };

    if (window.FB) {
      launchFbLogin();
    } else {
      window.fbAsyncInit = launchFbLogin;
      const script = document.createElement("script");
      script.src = "https://connect.facebook.net/pt_BR/sdk.js";
      script.async = true;
      script.defer = true;
      script.crossOrigin = "anonymous";
      document.body.appendChild(script);
    }
  };

  return (
    <div className="space-y-4">
      {/* Barra Superior de Status Oficial Meta + Coexistência (Celular + API) */}
      <div className="rounded-2xl bg-[#0E1B24] text-white border border-[#BD9472]/40 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-[#BD9472]">
            <ShieldCheck className="w-4 h-4" />
            <span>
              WhatsApp Business Oficial Meta • Modo Coexistência (Celular + API)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-lg font-extrabold text-white">
              Central de Conversas — {config?.officialNumberDisplay || "(48) 99180-7905"}
            </h3>
            {config?.isConfigured ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[11px] font-extrabold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                API Cloud Conectada ({config.phoneNumberIdMasked})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[11px] font-extrabold">
                <AlertTriangle className="w-3.5 h-3.5" />
                Aguardando Chaves Meta no Vercel
              </span>
            )}
            {totalUnread > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-black">
                {totalUnread} não lida(s)
              </span>
            )}
          </div>
          <p className="text-xs text-[#E8E2D9]/80">
            Mensagens recebidas dos clientes, enviadas por este painel e enviadas pelo aplicativo WhatsApp Business no celular ficam sincronizadas na mesma conversa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={coexistenceBusy}
            onClick={handleLaunchCoexistenceEmbeddedSignup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-[#0E1B24] text-xs font-extrabold transition shadow-sm disabled:opacity-60"
          >
            <QrCode className="w-4 h-4" />
            <span>
              {coexistenceBusy
                ? "Abrindo Meta..."
                : "Vincular Celular + API (Coexistência)"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowSetupDrawer((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white transition"
          >
            <Settings className="w-3.5 h-3.5 text-[#BD9472]" />
            <span>Webhook &amp; Configuração</span>
          </button>

          <button
            type="button"
            onClick={() => loadInbox(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-300 px-4 py-3 text-xs font-bold text-emerald-950 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback("")}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-300 px-4 py-3 text-xs font-bold text-rose-900 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg("")}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Gaveta de Configuração Guiada (Coexistência + Webhook URL + Variáveis Vercel) */}
      {showSetupDrawer && config && (
        <div className="rounded-2xl bg-white border-2 border-[#BD9472]/50 p-5 shadow-md space-y-4 text-xs">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#BD9472]" />
              <h4 className="text-sm font-extrabold text-[#172C3B]">
                Guia Rápido de Conexão — Coexistência (App WhatsApp Business no Celular + Cloud API)
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setShowSetupDrawer(false)}
              className="p-1 rounded-lg hover:bg-gray-100 text-gray-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {coexistenceResult && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-4 space-y-2">
              <div className="font-extrabold text-emerald-950">
                ✓ Coexistência autenticada com sucesso na Meta! Salve os dados abaixo no Vercel:
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[11px]">
                <div className="bg-white p-2 rounded-lg border border-emerald-200">
                  <strong>WHATSAPP_CLOUD_PHONE_NUMBER_ID:</strong>{" "}
                  {coexistenceResult.phoneNumberId || "Ver no painel Meta"}
                </div>
                <div className="bg-white p-2 rounded-lg border border-emerald-200">
                  <strong>WHATSAPP_CLOUD_WABA_ID:</strong>{" "}
                  {coexistenceResult.wabaId || "Ver no painel Meta"}
                </div>
                {coexistenceResult.accessToken && (
                  <div className="md:col-span-2 bg-white p-2 rounded-lg border border-emerald-200 flex items-center justify-between gap-2">
                    <span className="truncate">
                      <strong>WHATSAPP_CLOUD_ACCESS_TOKEN:</strong>{" "}
                      {coexistenceResult.accessToken.slice(0, 22)}...
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyValue("coex-token", coexistenceResult.accessToken!)
                      }
                      className="px-2.5 py-1 rounded bg-emerald-600 text-white font-sans font-bold shrink-0"
                    >
                      {copiedField === "coex-token" ? "Copiado!" : "Copiar Token"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl bg-[#FAF8F5] border border-gray-200 p-4 space-y-2.5">
              <div className="font-extrabold text-[#172C3B]">
                1. URL Oficial do Webhook (colar no painel Meta → WhatsApp → Configuração)
              </div>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={config.webhookCallbackUrl}
                  className="flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => copyValue("wh-url", config.webhookCallbackUrl)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#172C3B] text-white font-bold"
                >
                  {copiedField === "wh-url" ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <ClipboardCopy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedField === "wh-url" ? "Copiado" : "Copiar"}</span>
                </button>
              </div>
              <div className="text-[11px] text-gray-600">
                Assine (`Subscribe`) os 3 campos no Webhook para sincronizar também o celular:{" "}
                <code className="px-1.5 py-0.5 rounded bg-white border font-bold text-[#172C3B]">
                  messages
                </code>{" "}
                <code className="px-1.5 py-0.5 rounded bg-white border font-bold text-[#172C3B]">
                  smb_message_echoes
                </code>{" "}
                <code className="px-1.5 py-0.5 rounded bg-white border font-bold text-[#172C3B]">
                  history
                </code>
              </div>
            </div>

            <div className="rounded-xl bg-[#FAF8F5] border border-gray-200 p-4 space-y-2">
              <div className="font-extrabold text-[#172C3B]">
                2. Checklist das Variáveis no Vercel
              </div>
              <ul className="space-y-1.5 text-[11px]">
                <li className="flex items-center justify-between">
                  <span className="font-mono">WHATSAPP_CLOUD_ACCESS_TOKEN</span>
                  <span className={config.hasAccessToken ? "text-emerald-700 font-extrabold" : "text-amber-700 font-bold"}>
                    {config.hasAccessToken ? "✓ Configurado" : "Pendente"}
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="font-mono">WHATSAPP_CLOUD_PHONE_NUMBER_ID</span>
                  <span className={config.hasPhoneNumberId ? "text-emerald-700 font-extrabold" : "text-amber-700 font-bold"}>
                    {config.hasPhoneNumberId ? `✓ ${config.phoneNumberIdMasked}` : "Pendente"}
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="font-mono">WHATSAPP_CLOUD_VERIFY_TOKEN</span>
                  <span className={config.hasVerifyToken ? "text-emerald-700 font-extrabold" : "text-amber-700 font-bold"}>
                    {config.hasVerifyToken ? "✓ Configurado" : "Pendente"}
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="font-mono">WHATSAPP_CLOUD_APP_SECRET</span>
                  <span className={config.hasAppSecret ? "text-emerald-700 font-extrabold" : "text-gray-500"}>
                    {config.hasAppSecret ? "✓ Assinatura HMAC ativa" : "Opcional (recomendado)"}
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="font-mono">NEXT_PUBLIC_META_APP_ID + CONFIG_ID</span>
                  <span className={config.coexistenceEmbeddedReady ? "text-emerald-700 font-extrabold" : "text-gray-500"}>
                    {config.coexistenceEmbeddedReady ? "✓ Popup QR Code pronto" : "P/ botão Vincular Celular"}
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Caixa de Entrada Unificada (2 Colunas: Lista de Conversas + Chat em Tempo Real) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl bg-white border border-gray-200 shadow-xs overflow-hidden min-h-[580px]">
        {/* Coluna Esquerda: Conversas */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-gray-200 flex flex-col bg-[#FAF8F5]/60">
          <div className="p-3.5 border-b border-gray-200 space-y-2.5 bg-white">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#172C3B]">
                Conversas ({threads.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowNewChatInput((v) => !v);
                  setErrorMsg("");
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#172C3B] hover:bg-[#0E1B24] text-[#BD9472] text-[11px] font-extrabold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova Mensagem</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar cliente, telefone, COT ou DEM..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-gray-300 bg-gray-50 text-xs"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-gray-100 max-h-[520px]">
            {filteredThreads.length === 0 ? (
              <div className="p-8 text-center space-y-2 text-xs text-gray-500">
                <MessageCircle className="w-8 h-8 text-gray-300 mx-auto" />
                <div className="font-bold text-[#172C3B]">
                  Nenhuma conversa registrada ainda
                </div>
                <p className="text-[11px]">
                  Assim que clientes enviarem mensagens para{" "}
                  <strong>(48) 99180-7905</strong> ou você disparar propostas pela
                  API / celular em Coexistência, o histórico aparecerá aqui.
                </p>
              </div>
            ) : (
              filteredThreads.map((th) => {
                const selected = th.canonicalPhoneKey === selectedKey && !showNewChatInput;
                return (
                  <button
                    key={th.canonicalPhoneKey}
                    type="button"
                    onClick={() => {
                      setShowNewChatInput(false);
                      setSelectedKey(th.canonicalPhoneKey);
                    }}
                    className={`w-full text-left p-3.5 transition space-y-1 ${
                      selected
                        ? "bg-[#172C3B]/8 border-l-4 border-l-[#BD9472]"
                        : "hover:bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#172C3B] truncate">
                        {th.contactName || formatPhoneBrDisplay(th.phoneDigits)}
                      </span>
                      <span className="text-[10px] font-mono text-gray-400 shrink-0">
                        {formatShortTime(th.lastMessageAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-gray-600 truncate">
                        {th.lastDirection === "OUTBOUND" && (
                          <span className="font-bold text-gray-500">
                            {th.lastSourceChannel === "MOBILE_APP_COEXISTENCE"
                              ? "📱 "
                              : "Você: "}
                          </span>
                        )}
                        {th.lastMessageText}
                      </span>
                      {th.unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white font-mono text-[10px] font-black shrink-0">
                          {th.unreadCount}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold ${
                          th.hasOpen24hWindow
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        {th.hasOpen24hWindow ? "🟢 Janela 24h Livre" : "⚪ Janela 24h Fechada"}
                      </span>
                      {th.linkedQuoteId && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-mono text-[9px] font-bold">
                          {th.linkedQuoteId}
                        </span>
                      )}
                      {th.linkedOrderId && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-900 font-mono text-[9px] font-bold">
                          {th.linkedOrderId}
                        </span>
                      )}
                      {th.hasApprovalIntent && (
                        <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 text-[9px] font-extrabold">
                          🔥 Aprovou!
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Coluna Direita: Histórico de Mensagens + Envio */}
        <div className="lg:col-span-8 flex flex-col bg-[#F4F1EC]">
          {showNewChatInput ? (
            <div className="p-4 bg-white border-b border-gray-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-600 mb-1">
                  WhatsApp do Cliente (com DDD) *
                </label>
                <input
                  type="text"
                  value={newChatPhone}
                  onChange={(e) => setNewChatPhone(e.target.value)}
                  placeholder="Ex.: (48) 99999-8888"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-600 mb-1">
                  Nome do Cliente (opcional)
                </label>
                <input
                  type="text"
                  value={newChatName}
                  onChange={(e) => setNewChatName(e.target.value)}
                  placeholder="Ex.: Delcimar Nunes"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2"
                />
              </div>
            </div>
          ) : activeThread ? (
            <div className="px-5 py-3.5 bg-white border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-[#172C3B]">
                    {activeThread.contactName ||
                      formatPhoneBrDisplay(activeThread.phoneDigits)}
                  </span>
                  <span className="text-xs font-mono text-gray-500">
                    {formatPhoneBrDisplay(activeThread.phoneDigits)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px]">
                  {activeThread.hasOpen24hWindow ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                      <Clock className="w-3 h-3" />
                      Janela gratuita 24h aberta até{" "}
                      {formatShortTime(activeThread.window24hExpiresAt)}
                    </span>
                  ) : (
                    <span className="text-amber-800 font-semibold">
                      Fora da janela de 24h — use Template aprovado ou chame pelo celular (Coexistência)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {activeThread.linkedQuoteId && (
                  <Link
                    href="/admin/cotacoes"
                    className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-bold"
                  >
                    Cotação {activeThread.linkedQuoteId}
                  </Link>
                )}
                {activeThread.linkedOrderId && (
                  <Link
                    href={`/admin/crm?demandId=${encodeURIComponent(
                      activeThread.linkedOrderId
                    )}`}
                    className="px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-300 text-sky-950 font-bold"
                  >
                    Demanda {activeThread.linkedOrderId}
                  </Link>
                )}
                <a
                  href={`https://wa.me/${activeThread.phoneDigits}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-gray-300 bg-white hover:border-[#BD9472] font-bold text-[#172C3B]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir Zap Web</span>
                </a>
              </div>
            </div>
          ) : null}

          {/* Área das Bolhas de Mensagem */}
          <div className="flex-1 p-5 overflow-y-auto space-y-3 max-h-[430px]">
            {!activeThread && !showNewChatInput ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-gray-500 py-16 space-y-2">
                <MessageCircle className="w-10 h-10 text-gray-300" />
                <div className="text-sm font-bold text-[#172C3B]">
                  Selecione uma conversa ao lado ou clique em &ldquo;Nova Mensagem&rdquo;
                </div>
              </div>
            ) : showNewChatInput ? (
              <div className="rounded-xl bg-white/80 border border-gray-200 p-4 text-xs text-gray-600">
                Digite a mensagem abaixo para disparar pela API Oficial da Meta (se o cliente já falou nas últimas 24h) ou clique em <strong>Enviar Template Oficial</strong> para iniciar uma nova conversa ativa.
              </div>
            ) : (
              activeThread?.messages.map((m) => {
                const isOutbound = m.direction === "OUTBOUND";
                const fromMobileCoexistence =
                  m.sourceChannel === "MOBILE_APP_COEXISTENCE";
                const isTemplate = m.sourceChannel === "AUTOMATION_TEMPLATE";

                return (
                  <div
                    key={m.id}
                    className={`flex ${isOutbound ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-2.5 shadow-2xs space-y-1 text-xs ${
                        isOutbound
                          ? "bg-[#172C3B] text-white rounded-br-xs"
                          : "bg-white text-[#172C3B] border border-gray-200 rounded-bl-xs"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 text-[10px] opacity-80">
                        <span className="inline-flex items-center gap-1 font-bold">
                          {isOutbound ? (
                            fromMobileCoexistence ? (
                              <>
                                <Smartphone className="w-3 h-3 text-[#25D366]" />
                                <span className="text-[#25D366]">
                                  Enviada pelo Celular (Coexistência)
                                </span>
                              </>
                            ) : isTemplate ? (
                              <>
                                <Sparkles className="w-3 h-3 text-[#BD9472]" />
                                <span className="text-[#BD9472]">
                                  Template Meta ({m.templateName || "Oficial"})
                                </span>
                              </>
                            ) : (
                              <>
                                <Laptop className="w-3 h-3 text-[#BD9472]" />
                                <span className="text-[#BD9472]">
                                  Painel Sing ({m.sentByAdminEmail || "Equipe"})
                                </span>
                              </>
                            )
                          ) : (
                            <span className="text-emerald-700">
                              {m.contactName || "Cliente"}
                            </span>
                          )}
                        </span>
                        {m.isApprovalIntent && (
                          <span className="px-1.5 py-0.5 rounded bg-purple-600 text-white font-extrabold">
                            APROVAÇÃO DETECTADA
                          </span>
                        )}
                      </div>

                      <div className="whitespace-pre-wrap break-words leading-relaxed">
                        {m.bodyText}
                      </div>

                      {m.errorDetail && (
                        <div className="text-[10px] text-rose-300 bg-rose-950/50 rounded px-2 py-1">
                          Erro Meta: {m.errorDetail}
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-1.5 text-[10px] opacity-75 pt-0.5">
                        <span className="font-mono">
                          {formatShortTime(m.messageTimestamp)}
                        </span>
                        {isOutbound && (
                          <DeliveryStatusIcon status={m.deliveryStatus} />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Barra Opcional de Disparo de Template Aprovado Meta */}
          {showTemplateBar && (
            <div className="px-4 py-3 bg-amber-50 border-t border-amber-200 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-amber-950">
                  📋 Disparar Template Aprovado na Meta (funciona fora da janela de 24h)
                </span>
                <button
                  type="button"
                  onClick={() => setShowTemplateBar(false)}
                  className="text-amber-800 hover:text-amber-950"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="Nome do template (ex.: alerta_tarifa_sing)"
                  className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 font-mono text-xs"
                />
                <input
                  type="text"
                  value={tplParamsText}
                  onChange={(e) => setTplParamsText(e.target.value)}
                  placeholder="Variáveis separadas por | (ex.: João | CNF → MAD | R$ 4.518)"
                  className="sm:col-span-2 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={sending}
                  onClick={handleSendTemplateMessage}
                  className="px-4 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-extrabold"
                >
                  Disparar Template Agora
                </button>
              </div>
            </div>
          )}

          {/* Barra de Digitação & Envio via API Oficial */}
          {(activeThread || showNewChatInput) && (
            <form
              onSubmit={handleSendTextMessage}
              className="p-3.5 bg-white border-t border-gray-200 flex flex-col gap-2"
            >
              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="Digite sua mensagem para enviar via API Oficial Meta (ou use Shift+Enter p/ quebrar linha)..."
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      if (messageText.trim() && !sending) {
                        handleSendTextMessage(e as unknown as React.FormEvent);
                      }
                    }
                  }}
                  className="flex-1 rounded-xl border border-gray-300 px-3.5 py-2 text-xs resize-none focus:outline-none focus:border-[#172C3B]"
                />
                <div className="flex flex-col gap-1.5 shrink-0">
                  <button
                    type="submit"
                    disabled={sending || !messageText.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sending ? "Enviando..." : "Enviar API"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTemplateBar((v) => !v)}
                    className="px-3 py-1 rounded-lg bg-[#FAF8F5] border border-gray-300 hover:border-[#BD9472] text-[10px] font-bold text-[#172C3B]"
                  >
                    Usar Template
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
