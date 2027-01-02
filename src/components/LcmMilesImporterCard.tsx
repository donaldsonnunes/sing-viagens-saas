"use client";

import React, { useEffect, useState } from "react";
import { CurrencyBrlInput } from "@/components/FormattedValueInputs";
import {
  Bot,
  Check,
  ClipboardCopy,
  ExternalLink,
  RefreshCw,
  Send,
  Sparkles,
  Upload,
} from "lucide-react";

interface LcmMilesImporterCardProps {
  currentMileCosts: Record<string, number>;
  onPricingApplied: (newPricingConfig: any) => void;
}

export function LcmMilesImporterCard({
  currentMileCosts,
  onPricingApplied,
}: LcmMilesImporterCardProps) {
  const [rawText, setRawText] = useState("");
  const [safetyBuffer, setSafetyBuffer] = useState("0.50");
  const [preview, setPreview] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [registeringBot, setRegisteringBot] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [botStatus, setBotStatus] = useState<{
    botTokenConfigured: boolean;
    webhookSecretConfigured: boolean;
    allowedUsersConfigured: boolean;
    webhookUrl: string;
  } | null>(null);
  const [balcaoLoading, setBalcaoLoading] = useState(false);
  const [syncAzulPeloMundo, setSyncAzulPeloMundo] = useState(true);
  const [balcaoResult, setBalcaoResult] = useState<any>(null);
  const [balcaoStatus, setBalcaoStatus] = useState<{
    autoSyncEnabled: boolean;
    lastSync: {
      syncedAt: string;
      triggerSource: string;
      referenceDate: string | null;
      changedCount: number;
      safetyBufferBrl: number;
    } | null;
  } | null>(null);
  const [balcaoMsg, setBalcaoMsg] = useState("");
  const [balcaoErr, setBalcaoErr] = useState("");

  useEffect(() => {
    fetch("/api/admin/miles-import", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.telegramBot) setBotStatus(data.telegramBot);
        if (typeof data?.defaultSafetyBufferBrl === "number") {
          setSafetyBuffer(data.defaultSafetyBufferBrl.toFixed(2));
        }
      })
      .catch(() => {});

    fetch("/api/admin/balcao-sync", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.ok) {
          setBalcaoStatus({
            autoSyncEnabled: Boolean(data.autoSyncEnabled),
            lastSync: data.lastSync || null,
          });
        }
      })
      .catch(() => {});
  }, []);

  const handleBalcaoSync = async (action: "PREVIEW" | "SYNC_NOW") => {
    setBalcaoErr("");
    setBalcaoMsg("");
    setBalcaoLoading(true);
    try {
      const res = await fetch("/api/admin/balcao-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          safetyBufferBrl: Number(safetyBuffer.replace(",", ".")) || 0,
          syncAzulPeloMundo,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setBalcaoErr(
          data?.error || "Não foi possível consultar o Balcão de Milhas."
        );
        return;
      }
      setBalcaoResult(data);
      if (action === "SYNC_NOW") {
        if (data.pricingConfig) {
          onPricingApplied(data.pricingConfig);
        }
        setBalcaoStatus((prev) => ({
          autoSyncEnabled: prev?.autoSyncEnabled ?? true,
          lastSync: {
            syncedAt: data.syncedAt,
            triggerSource: "ADMIN_MANUAL_SYNC",
            referenceDate: data.referenceDate,
            changedCount: data.changedCount,
            safetyBufferBrl: data.safetyBufferBrl,
          },
        }));
        setBalcaoMsg(
          `Milheiros sincronizados (${data.changedCount} alterado(s)${
            data.referenceDate ? ` • Ref. ${data.referenceDate}` : ""
          }).`
        );
      }
    } catch {
      setBalcaoErr("Erro de rede ao consultar o Balcão de Milhas.");
    } finally {
      setBalcaoLoading(false);
    }
  };

  const handleAction = async (action: "PREVIEW" | "APPLY") => {
    setErrorMsg("");
    setSuccessMsg("");
    if (!rawText.trim()) {
      setErrorMsg("Cole a mensagem do boletim LCM ALERTAS antes de continuar.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/admin/miles-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          text: rawText,
          safetyBufferBrl: Number(safetyBuffer.replace(",", ".")) || 0.5,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "Não foi possível ler os milheiros.");
        if (data.parsed) setPreview(data.parsed);
        return;
      }
      if (data.parsed) setPreview(data.parsed);
      if (action === "APPLY" && data.pricingConfig) {
        onPricingApplied(data.pricingConfig);
        setSuccessMsg(
          `Milheiros atualizados com sucesso no Supabase (+R$ ${Number(
            data.parsed?.safetyBufferBrl ?? 0.5
          ).toFixed(2)} aplicados)!`
        );
      }
    } catch {
      setErrorMsg("Erro de rede ao importar boletim.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterWebhook = async () => {
    setErrorMsg("");
    setSuccessMsg("");
    setRegisteringBot(true);
    try {
      const res = await fetch("/api/admin/miles-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REGISTER_TELEGRAM_WEBHOOK" }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "Não foi possível ativar o webhook no Telegram.");
        return;
      }
      setSuccessMsg(
        `Webhook do Bot Telegram ativado! (${data.webhookUrl})`
      );
    } catch {
      setErrorMsg("Erro de rede ao registrar webhook do Telegram.");
    } finally {
      setRegisteringBot(false);
    }
  };

  const fmt = (v: number) =>
    Number(v || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });

  return (
    <div className="rounded-2xl bg-white border border-sky-200 p-6 sm:p-7 shadow-sm space-y-5">
      {/* Bloco Principal: Sincronização Recorrente Automática — Balcão de Milhas */}
      <div className="rounded-xl bg-[#FAF8F5] border border-emerald-200/90 p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 font-mono text-[11px] font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />
              {balcaoStatus?.autoSyncEnabled === false
                ? "Recorrência Pausada"
                : "Recorrência Ativa (6h + Crons)"}
            </span>
            <h3 className="font-display text-sm sm:text-base font-extrabold text-[#172C3B]">
              Sincronização Automática — Balcão de Milhas
            </h3>
            <a
              href="https://app.balcaodemilhas.com.br/cotacao"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 hover:underline"
            >
              <span>Fonte oficial</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {balcaoStatus?.lastSync && (
            <span className="text-[11px] font-mono text-zinc-600">
              Última sync:{" "}
              <strong>
                {new Date(balcaoStatus.lastSync.syncedAt).toLocaleString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </strong>
              {balcaoStatus.lastSync.referenceDate
                ? ` • Ref. ${balcaoStatus.lastSync.referenceDate}`
                : ""}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-zinc-600 font-semibold">Acréscimo (+R$):</span>
              <CurrencyBrlInput
                value={safetyBuffer}
                onChangeValue={(raw) => setSafetyBuffer(raw)}
                className="w-20 rounded-lg bg-white border border-zinc-300 px-2 py-1 font-mono text-xs font-bold text-[#172C3B]"
              />
            </div>

            <label className="inline-flex items-center gap-1.5 text-zinc-700 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={syncAzulPeloMundo}
                onChange={(e) => setSyncAzulPeloMundo(e.target.checked)}
              />
              <span>Azul Pelo Mundo = Azul</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={balcaoLoading}
              onClick={() => handleBalcaoSync("PREVIEW")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-zinc-300 text-[#172C3B] hover:bg-zinc-50 text-xs font-extrabold transition disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#BD9472]" />
              <span>{balcaoLoading ? "Consultando..." : "Consultar Hoje"}</span>
            </button>

            <button
              type="button"
              disabled={balcaoLoading}
              onClick={() => handleBalcaoSync("SYNC_NOW")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold transition shadow-sm disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${balcaoLoading ? "animate-spin" : ""}`}
              />
              <span>Sincronizar Agora</span>
            </button>
          </div>
        </div>

        {balcaoErr && (
          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-bold text-red-700">
            {balcaoErr}
          </div>
        )}
        {balcaoMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
            {balcaoMsg}
          </div>
        )}

        {balcaoResult &&
          Array.isArray(balcaoResult.diffs) &&
          balcaoResult.diffs.length > 0 && (
            <div className="rounded-xl bg-white border border-zinc-200 overflow-hidden">
              <div className="bg-zinc-50 px-3.5 py-2 text-[11px] font-bold text-[#172C3B] border-b border-zinc-200 flex items-center justify-between">
                <span>
                  Cotação Balcão de Milhas
                  {balcaoResult.referenceDate
                    ? ` • ${balcaoResult.referenceDate}`
                    : ""}
                </span>
                <span className="font-mono text-emerald-800">
                  +R$ {Number(balcaoResult.safetyBufferBrl ?? 0.5).toFixed(2)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-zinc-50/60 text-[10px] font-mono uppercase text-zinc-500">
                    <tr>
                      <th className="px-3 py-2">Programa</th>
                      <th className="px-3 py-2">Atual</th>
                      <th className="px-3 py-2">Balcão</th>
                      <th className="px-3 py-2">Novo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 font-mono">
                    {balcaoResult.diffs.map((d: any) => (
                      <tr key={d.targetKey}>
                        <td className="px-3 py-2 font-sans font-bold text-[#172C3B]">
                          {d.sourceLabel}
                          {d.variation30d ? (
                            <span className="ml-1.5 text-[10px] font-normal text-zinc-400">
                              ({d.variation30d})
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-zinc-500">
                          {fmt(d.previousRateBrl)}
                        </td>
                        <td className="px-3 py-2 text-zinc-700">
                          {fmt(d.rawBalcaoBrl)}
                        </td>
                        <td
                          className={`px-3 py-2 font-black ${
                            d.changed ? "text-emerald-700" : "text-zinc-600"
                          }`}
                        >
                          {fmt(d.newRateBrl)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#229ED9]/15 text-[#229ED9] flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-base sm:text-lg font-extrabold text-[#172C3B]">
              Importação Manual / Bot Telegram (Opcional)
            </h3>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-sky-50 border border-sky-200 font-mono text-[11px] font-bold text-sky-900">
          Buffer Padrão: +R$ 0,50
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Coluna Esquerda: Importador Manual por Texto */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-extrabold uppercase tracking-wider text-[#172C3B]">
              1. Colar Boletim LCM ALERTAS (Atualização Imediata)
            </label>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-zinc-500 font-semibold">Acréscimo (R$):</span>
              <CurrencyBrlInput
                value={safetyBuffer}
                onChangeValue={(raw) => setSafetyBuffer(raw)}
                className="w-24 rounded-lg border border-zinc-300 px-2 py-1 font-mono text-xs font-bold text-[#172C3B]"
              />
            </div>
          </div>

          <textarea
            rows={6}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setPreview(null);
            }}
            placeholder={`Cole aqui o texto do boletim diário:\n📊 Balcão de Milhas, últimas 24 horas (06/12/2026)\n🔴 Latam: R$ 25,01 o milheiro...\n🟠 Smiles: R$ 16,61 o milheiro...\n🔵 Azul: R$ 13,58 o milheiro...\n🇵🇹 Tap: R$ 46,30 o milheiro...`}
            className="w-full rounded-xl border border-zinc-300 bg-[#FAF8F5] px-3.5 py-3 text-xs font-mono text-[#09090B] focus:border-[#229ED9] focus:outline-none"
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => handleAction("PREVIEW")}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#172C3B] text-[#172C3B] hover:bg-zinc-50 text-xs font-extrabold transition disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#BD9472]" />
              <span>{loading ? "Analisando..." : "Ver Prévia"}</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => handleAction("APPLY")}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-[#BD9472] text-xs font-extrabold transition shadow disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {loading
                  ? "Salvando..."
                  : `Aplicar Milheiros Agora (+R$ ${Number(
                      safetyBuffer.replace(",", ".") || 0.5
                    ).toFixed(2)})`}
              </span>
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
              {successMsg}
            </div>
          )}

          {preview && Array.isArray(preview.matchedList) && preview.matchedList.length > 0 && (
            <div className="rounded-xl border border-zinc-200 overflow-hidden">
              <div className="bg-zinc-50 px-3.5 py-2 text-[11px] font-bold text-[#172C3B] border-b border-zinc-200 flex items-center justify-between">
                <span>
                  Prévia Extraída{preview.bulletinDate ? ` • Boletim ${preview.bulletinDate}` : ""}
                </span>
                <span className="font-mono text-sky-800">
                  +R$ {Number(preview.safetyBufferBrl ?? 0.5).toFixed(2)} aplicado
                </span>
              </div>
              <table className="w-full text-xs text-left">
                <thead className="bg-zinc-50/60 text-[10px] font-mono uppercase text-zinc-500">
                  <tr>
                    <th className="px-3 py-2">Companhia</th>
                    <th className="px-3 py-2">Atual</th>
                    <th className="px-3 py-2">Média LCM</th>
                    <th className="px-3 py-2">Novo (+0,50)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 font-mono">
                  {preview.matchedList.map((item: any) => (
                    <tr key={item.airlineKey}>
                      <td className="px-3 py-2 font-sans font-bold text-[#172C3B]">
                        {item.sourceLabel}
                      </td>
                      <td className="px-3 py-2 text-zinc-500">
                        {fmt(currentMileCosts?.[item.airlineKey] ?? 0)}
                      </td>
                      <td className="px-3 py-2 text-zinc-700">
                        {fmt(item.rawAverageBrl)}
                      </td>
                      <td className="px-3 py-2 font-black text-emerald-700">
                        {fmt(item.finalRateBrl)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {Array.isArray(preview.extraPrograms) && preview.extraPrograms.length > 0 && (
                <div className="bg-zinc-50 px-3.5 py-2 text-[11px] text-zinc-500 border-t border-zinc-200">
                  Informativo no boletim:{" "}
                  {preview.extraPrograms
                    .map((ex: any) => `${ex.label} (${fmt(ex.rawAverageBrl)})`)
                    .join(" • ")}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Coluna Direita: Bot do Telegram por Encaminhamento */}
        <div className="lg:col-span-5 rounded-xl bg-sky-50/70 border border-sky-200 p-4 space-y-3 h-fit">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-sky-900">
            <Send className="w-4 h-4 text-[#229ED9]" />
            <span>2. Bot do Telegram (Encaminhar Boletim)</span>
          </div>

          <p className="text-xs text-sky-950/80 leading-relaxed">
            Como o grupo <strong>LCM ALERTAS</strong> é privado, basta encaminhar o post das 10h para o seu Bot no Telegram — em 1 segundo o site atualiza os milheiros (+R$ 0,50) e responde confirmando.
          </p>

          <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
            <span
              className={`px-2 py-1 rounded-full border font-bold ${
                botStatus?.botTokenConfigured
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              TELEGRAM_BOT_TOKEN: {botStatus?.botTokenConfigured ? "OK" : "AUSENTE"}
            </span>
            <span
              className={`px-2 py-1 rounded-full border font-bold ${
                botStatus?.webhookSecretConfigured
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-zinc-100 text-zinc-600 border-zinc-200"
              }`}
            >
              SECRET: {botStatus?.webhookSecretConfigured ? "OK" : "OPCIONAL"}
            </span>
            <span
              className={`px-2 py-1 rounded-full border font-bold ${
                botStatus?.allowedUsersConfigured
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-zinc-100 text-zinc-600 border-zinc-200"
              }`}
            >
              USER IDs: {botStatus?.allowedUsersConfigured ? "RESTRITO" : "ABERTO"}
            </span>
          </div>

          {botStatus?.webhookUrl && (
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase text-sky-900">
                Endpoint Webhook do Bot:
              </div>
              <div className="flex items-center gap-1.5">
                <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-sky-200 font-mono text-[10px] text-sky-950 truncate">
                  {botStatus.webhookUrl}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(botStatus.webhookUrl);
                    setCopiedUrl(true);
                    setTimeout(() => setCopiedUrl(false), 2000);
                  }}
                  className="p-1.5 rounded-lg bg-white border border-sky-200 text-sky-800 hover:bg-sky-100 transition"
                  title="Copiar URL"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          )}

          <ol className="text-[11px] text-sky-950/85 space-y-1.5 list-decimal pl-4">
            <li>
              No Telegram, abra <strong>@BotFather</strong> → envie <code>/newbot</code> e copie o token.
            </li>
            <li>
              Na Vercel (Environment Variables), adicione <code>TELEGRAM_BOT_TOKEN</code> (e opcionalmente <code>TELEGRAM_WEBHOOK_SECRET</code> e <code>TELEGRAM_ALLOWED_USER_IDS</code>).
            </li>
            <li>
              Após o redeploy, clique no botão abaixo para conectar o Bot automaticamente e encaminhe a mensagem das 10h!
            </li>
          </ol>

          <button
            type="button"
            disabled={registeringBot || !botStatus?.botTokenConfigured}
            onClick={handleRegisterWebhook}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#229ED9] hover:bg-[#1b8abf] text-white text-xs font-extrabold transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${registeringBot ? "animate-spin" : ""}`} />
            <span>
              {registeringBot
                ? "Conectando ao Telegram..."
                : "Ativar Webhook do Bot no Telegram (1 Clique)"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
