"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { SingFlightLoadingModal } from "@/components/SingFlightLoadingModal";
import {
  CurrencyBrlInput,
  FormattedIntegerInput,
} from "@/components/FormattedValueInputs";
import {
  Activity,
  Tag,
  Users,
  RefreshCw,
  Plus,
  MessageCircle,
  TrendingDown,
  ShieldCheck,
  BellRing,
  Pause,
  Play,
  Trash2,
  KeyRound,
  Copy,
  Check,
  BookOpen,
} from "lucide-react";

export type AdminV3VisibleGroup =
  | "ALL"
  | "CUPONS"
  | "INTEGRACOES"
  | "MOTORES"
  | "ALERTAS_GRUPOS";

export function AdminV3ModulesPanel({
  canManage = true,
  canOperate = true,
  visibleGroup = "ALL",
}: {
  canManage?: boolean;
  canOperate?: boolean;
  visibleGroup?: AdminV3VisibleGroup;
}) {
  const [ecoStatus, setEcoStatus] = useState<any>(null);
  const [histOrigin, setHistOrigin] = useState("GRU");
  const [histDest, setHistDest] = useState("LIS");
  const [histResult, setHistResult] = useState<any>(null);
  const [loadingHist, setLoadingHist] = useState(false);

  const [coupons, setCoupons] = useState<any[]>([]);
  const [couponCode, setCouponCode] = useState("");
  const [couponDesc, setCouponDesc] = useState("");
  const [couponType, setCouponType] = useState<"FIXED" | "PERCENT">("FIXED");
  const [couponValue, setCouponValue] = useState(50);
  const [couponMinOrder, setCouponMinOrder] = useState(500);
  const [couponMaxUses, setCouponMaxUses] = useState(100);
  const [couponMsg, setCouponMsg] = useState("");

  const [groupQuotes, setGroupQuotes] = useState<any[]>([]);
  const [learnedRoutes, setLearnedRoutes] = useState<any[]>([]);
  const [quoteAudits, setQuoteAudits] = useState<any[]>([]);

  // Alertas Automáticos EconoMilha (via MCP Streamable HTTP — até 10 vagas gratuitas)
  const [ecoAlerts, setEcoAlerts] = useState<any[]>([]);
  const [ecoAlertsUsed, setEcoAlertsUsed] = useState(0);
  const [ecoAlertsLimit, setEcoAlertsLimit] = useState(10);
  const [ecoAlertsConfigured, setEcoAlertsConfigured] = useState(true);
  const [ecoAlertsLoading, setEcoAlertsLoading] = useState(false);
  const [ecoAlertsError, setEcoAlertsError] = useState("");
  const [ecoAlertsSuccess, setEcoAlertsSuccess] = useState("");
  const [alertName, setAlertName] = useState("");
  const [alertOrigin, setAlertOrigin] = useState("GRU");
  const [alertDest, setAlertDest] = useState("LIS");
  const [alertDepDates, setAlertDepDates] = useState("2027-03-10");
  const [alertRetDates, setAlertRetDates] = useState("");
  const [alertPriceType, setAlertPriceType] = useState<"MILES" | "CASH">("MILES");
  const [alertMaxPrice, setAlertMaxPrice] = useState(45000);
  const [alertCabin, setAlertCabin] = useState<"ECONOMY" | "BUSINESS">("ECONOMY");
  const [alertPassengers, setAlertPassengers] = useState(1);
  const [alertMaxStops, setAlertMaxStops] = useState<string>("");
  const [alertPrograms, setAlertPrograms] = useState<string[]>([
    "LATAM",
    "SMILES",
    "AZUL",
  ]);

  // Seção 11: Chaves de API Externa (Partner API v1) & Swagger
  const [apiKeys, setApiKeys] = useState<any[]>([]);
  const [apiKeysStatus, setApiKeysStatus] = useState<{
    resendConfigured?: boolean;
    whatsappWebhookConfigured?: boolean;
    envMasterKeyConfigured?: boolean;
  }>({});
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyRateLimit, setNewKeyRateLimit] = useState(60);
  const [newKeyScopes, setNewKeyScopes] = useState<string[]>([
    "users:write",
    "passengers:write",
    "flights:search",
  ]);
  const [createdRawKey, setCreatedRawKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [apiKeysLoading, setApiKeysLoading] = useState(false);
  const [apiKeysError, setApiKeysError] = useState("");

  const loadAll = async () => {
    try {
      const [ecoRes, cpnRes, portalRes, intelRes, auditRes, alertsRes, keysRes] =
        await Promise.all([
          canOperate ? fetch("/api/economilha/status", { cache: "no-store" }) : Promise.resolve(null),
          canManage ? fetch("/api/coupons", { cache: "no-store" }) : Promise.resolve(null),
          canOperate ? fetch("/api/portal", { cache: "no-store" }) : Promise.resolve(null),
          canOperate ? fetch("/api/intelligence/routes", { cache: "no-store" }) : Promise.resolve(null),
          canManage ? fetch("/api/admin/quote-audit", { cache: "no-store" }) : Promise.resolve(null),
          canOperate ? fetch("/api/admin/economilha-alerts", { cache: "no-store" }) : Promise.resolve(null),
          canManage ? fetch("/api/admin/api-keys", { cache: "no-store" }) : Promise.resolve(null),
        ]);
      if (ecoRes && ecoRes.ok) setEcoStatus(await ecoRes.json());
      if (cpnRes && cpnRes.ok) {
        const d = await cpnRes.json();
        if (Array.isArray(d.coupons)) setCoupons(d.coupons);
      }
      if (portalRes && portalRes.ok) {
        const p = await portalRes.json();
        if (Array.isArray(p.groupQuotes)) setGroupQuotes(p.groupQuotes);
      }
      if (intelRes && intelRes.ok) {
        const ri = await intelRes.json();
        if (Array.isArray(ri.routes)) setLearnedRoutes(ri.routes);
      }
      if (auditRes && auditRes.ok) {
        const qa = await auditRes.json();
        if (Array.isArray(qa.audits)) setQuoteAudits(qa.audits);
      }
      if (alertsRes && alertsRes.ok) {
        const al = await alertsRes.json();
        setEcoAlertsConfigured(al.configured !== false);
        setEcoAlerts(Array.isArray(al.alerts) ? al.alerts : []);
        setEcoAlertsUsed(Number(al.used ?? 0));
        setEcoAlertsLimit(Number(al.limit ?? 10));
        if (al.error) setEcoAlertsError(al.error);
      }
      if (keysRes && keysRes.ok) {
        const kd = await keysRes.json();
        setApiKeys(Array.isArray(kd.keys) ? kd.keys : []);
        setApiKeysStatus({
          resendConfigured: Boolean(kd.resendConfigured),
          whatsappWebhookConfigured: Boolean(kd.whatsappWebhookConfigured),
          envMasterKeyConfigured: Boolean(kd.envMasterKeyConfigured),
        });
      }
    } catch {
      // ignore network error
    }
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiKeysError("");
    setCreatedRawKey(null);
    if (!newKeyName.trim()) {
      setApiKeysError("Informe o nome do parceiro/sistema.");
      return;
    }
    setApiKeysLoading(true);
    try {
      const res = await fetch("/api/admin/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_KEY",
          name: newKeyName.trim(),
          scopes: newKeyScopes,
          rateLimitPerMin: newKeyRateLimit,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setApiKeysError(data.error || "Não foi possível gerar a chave.");
        return;
      }
      if (data.rawKey) setCreatedRawKey(data.rawKey);
      if (Array.isArray(data.keys)) setApiKeys(data.keys);
      setNewKeyName("");
    } catch {
      setApiKeysError("Erro de conexão ao gerar chave de API.");
    } finally {
      setApiKeysLoading(false);
    }
  };

  const handleToggleApiKey = async (id: string, active: boolean) => {
    setApiKeysLoading(true);
    setApiKeysError("");
    try {
      const res = await fetch("/api/admin/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TOGGLE_KEY", id, active }),
      });
      const data = await res.json();
      if (Array.isArray(data.keys)) setApiKeys(data.keys);
    } finally {
      setApiKeysLoading(false);
    }
  };

  const handleDeleteApiKey = async (id: string) => {
    setApiKeysLoading(true);
    setApiKeysError("");
    try {
      const res = await fetch("/api/admin/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DELETE_KEY", id }),
      });
      const data = await res.json();
      if (Array.isArray(data.keys)) setApiKeys(data.keys);
    } finally {
      setApiKeysLoading(false);
    }
  };

  const handleCreateEcoAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setEcoAlertsError("");
    setEcoAlertsSuccess("");
    setEcoAlertsLoading(true);
    try {
      const res = await fetch("/api/admin/economilha-alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE",
          name: alertName || undefined,
          origin: alertOrigin,
          destination: alertDest,
          departureDates: alertDepDates,
          returnDates: alertRetDates || undefined,
          priceType: alertPriceType,
          maxPrice: alertMaxPrice,
          cabin: alertCabin,
          passengers: alertPassengers,
          maxStops: alertMaxStops === "" ? null : Number(alertMaxStops),
          programs: alertPrograms.length > 0 ? alertPrograms : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEcoAlertsError(data.error || "Não foi possível criar o alerta.");
        return;
      }
      setEcoAlerts(Array.isArray(data.alerts) ? data.alerts : []);
      setEcoAlertsUsed(Number(data.used ?? 0));
      setEcoAlertsLimit(Number(data.limit ?? 10));
      setAlertName("");
      setEcoAlertsSuccess(
        `Alerta criado para ${alertOrigin.toUpperCase()}→${alertDest.toUpperCase()}! Verificado automaticamente 1x/dia sem gastar créditos.`
      );
    } finally {
      setEcoAlertsLoading(false);
    }
  };

  const handleToggleEcoAlert = async (alertId: string, nextActive: boolean) => {
    setEcoAlertsError("");
    setEcoAlertsSuccess("");
    setEcoAlertsLoading(true);
    try {
      const res = await fetch("/api/admin/economilha-alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TOGGLE",
          alertId,
          active: nextActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEcoAlertsError(data.error || "Não foi possível alterar o alerta.");
        return;
      }
      setEcoAlerts(Array.isArray(data.alerts) ? data.alerts : []);
      setEcoAlertsUsed(Number(data.used ?? 0));
    } finally {
      setEcoAlertsLoading(false);
    }
  };

  const handleDeleteEcoAlert = async (alertId: string) => {
    setEcoAlertsError("");
    setEcoAlertsSuccess("");
    setEcoAlertsLoading(true);
    try {
      const res = await fetch("/api/admin/economilha-alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DELETE",
          alertId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEcoAlertsError(data.error || "Não foi possível excluir o alerta.");
        return;
      }
      setEcoAlerts(Array.isArray(data.alerts) ? data.alerts : []);
      setEcoAlertsUsed(Number(data.used ?? 0));
      setEcoAlertsSuccess("Alerta excluído e vaga liberada.");
    } finally {
      setEcoAlertsLoading(false);
    }
  };

  const handleResetRouteIntel = async (origin: string, destination: string) => {
    const res = await fetch("/api/intelligence/routes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "RESET_ROUTE",
        origin,
        destination,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.routes)) setLearnedRoutes(data.routes);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleTestHistory = async () => {
    setLoadingHist(true);
    try {
      const res = await fetch(
        `/api/flights/history?origin=${encodeURIComponent(
          histOrigin
        )}&destination=${encodeURIComponent(histDest)}`
      );
      if (res.ok) {
        const d = await res.json();
        setHistResult(d.history);
      }
    } finally {
      setLoadingHist(false);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setCouponMsg("");
    const res = await fetch("/api/coupons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_COUPON",
        code: couponCode,
        description: couponDesc,
        discountType: couponType,
        discountValue: couponValue,
        minOrderBrl: couponMinOrder,
        maxUses: couponMaxUses,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCouponMsg(data.error || "Erro ao criar cupom.");
      return;
    }
    if (Array.isArray(data.coupons)) setCoupons(data.coupons);
    setCouponCode("");
    setCouponDesc("");
    setCouponMsg("Cupom criado e ativado no Checkout!");
  };

  const handleToggleCoupon = async (couponId: string, active: boolean) => {
    const res = await fetch("/api/coupons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "TOGGLE_COUPON",
        couponId,
        active,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.coupons)) setCoupons(data.coupons);
    }
  };

  const showEcoAndRoutes =
    canOperate && (visibleGroup === "ALL" || visibleGroup === "MOTORES");
  const showCoupons =
    canManage && (visibleGroup === "ALL" || visibleGroup === "CUPONS");
  const showGroups =
    canOperate && (visibleGroup === "ALL" || visibleGroup === "ALERTAS_GRUPOS");
  const showAudit =
    canManage && (visibleGroup === "ALL" || visibleGroup === "INTEGRACOES");
  const showMcpAlerts =
    canOperate && (visibleGroup === "ALL" || visibleGroup === "ALERTAS_GRUPOS");
  const showApiKeys =
    canManage && (visibleGroup === "ALL" || visibleGroup === "INTEGRACOES");

  return (
    <div className="space-y-6">
      <SingFlightLoadingModal
        open={loadingHist}
        origin={histOrigin}
        destination={histDest}
        variant="RADAR"
      />
      {/* 5. Monitoramento EconoMilha API v1 + Testador de Histórico (Módulo Operação) */}
      {showEcoAndRoutes && (
      <div className="rounded-2xl bg-[#09090B] text-white border border-[#BD9472]/40 p-7 shadow-lg space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-[#BD9472]" />
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">
                5. Integração EconoMilha API v1 (Busca Multi-Programas + Histórico de Preços)
              </h2>
              <p className="text-xs text-zinc-400">
                Base URL: <code className="text-[#BD9472]">{ecoStatus?.baseUrl || "https://api.economilha.com"}</code> • Autenticação:{" "}
                <code className="text-[#E8E2D9]">x-api-key</code>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`px-3 py-1 rounded-full font-mono text-xs font-bold ${
                ecoStatus?.keyAuthenticated && (ecoStatus?.quota?.remaining ?? 0) > 0
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                  : ecoStatus?.keyAuthenticated
                  ? "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                  : "bg-zinc-700/60 text-zinc-200 border border-zinc-500/40"
              }`}
            >
              {ecoStatus?.keyAuthenticated && (ecoStatus?.quota?.remaining ?? 0) > 0
                ? `● LIVE ATIVO (${ecoStatus.quota.remaining}/${ecoStatus.quota.limit} créd.)`
                : ecoStatus?.keyAuthenticated
                ? `▲ KEY AUTENTICADA • SALDO: ${ecoStatus?.quota?.remaining ?? 0}/${ecoStatus?.quota?.limit ?? 0} créd.`
                : "○ MODO SANDBOX (Configure ECONOMILHA_API_KEY nas variáveis de ambiente)"}
            </span>
            <button
              type="button"
              onClick={loadAll}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
              title="Atualizar métricas"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-white/5 border border-white/10">
            <div className="text-zinc-400">Quota Restante (Live)</div>
            <div className="font-mono text-xl font-extrabold text-[#BD9472] mt-1">
              {ecoStatus?.quota
                ? `${Number(ecoStatus.quota.remaining).toLocaleString("pt-BR")} / ${Number(ecoStatus.quota.limit).toLocaleString("pt-BR")}`
                : "N/A"}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-white/5 border border-white/10">
            <div className="text-zinc-400">Créditos Consumidos (Real)</div>
            <div className="font-mono text-xl font-extrabold text-amber-300 mt-1">
              {ecoStatus?.quota
                ? `${Number(ecoStatus.quota.consumed ?? 0).toLocaleString("pt-BR")} créd.`
                : "N/A"}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-white/5 border border-white/10">
            <div className="text-zinc-400">Buscas Sessão / Cache Hits</div>
            <div className="font-mono text-xl font-extrabold text-emerald-400 mt-1">
              {ecoStatus?.metrics?.totalSearches ?? 0} / {ecoStatus?.metrics?.cacheHits ?? 0}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-white/5 border border-white/10">
            <div className="text-zinc-400">Última Latência</div>
            <div className="font-mono text-xl font-extrabold text-white mt-1">
              {ecoStatus?.metrics?.lastLatencyMs ?? 0} ms
            </div>
          </div>
        </div>

        {Array.isArray(ecoStatus?.quota?.usageByCompany) &&
          ecoStatus.quota.usageByCompany.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-zinc-400 font-semibold">
                Consumo real por companhia (EconoMilha):
              </span>
              {ecoStatus.quota.usageByCompany.map((u: any) => (
                <span
                  key={u.airlineLoyalty}
                  className="font-mono px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[#E8E2D9]"
                >
                  <strong className="text-[#BD9472]">{u.airlineLoyalty}</strong>:{" "}
                  {u.consumed} créd.
                </span>
              ))}
            </div>
          )}

        {!ecoStatus?.keyAuthenticated && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-4 py-2.5 text-xs text-amber-200">
            <strong>Variável ausente neste ambiente:</strong> adicione{" "}
            <code>ECONOMILHA_API_KEY</code> nas variáveis de ambiente do servidor/hospedagem (ex.: Vercel → Project Settings → Environment Variables) e faça um novo deploy para ativar a quota ao vivo em produção.
          </div>
        )}

        {ecoStatus?.keyAuthenticated && (ecoStatus?.quota?.remaining ?? 0) === 0 && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-4 py-2.5 text-xs text-amber-200">
            Sua <code>x-api-key</code> EconoMilha autenticou com sucesso em <code>GET /quota</code>, mas o saldo atual está em <strong>0 créditos</strong>. Assim que você contratar/recarregar créditos na EconoMilha, o modo Live retorna tarifas reais automaticamente (sem alterar código).
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <input
            type="text"
            maxLength={3}
            value={histOrigin}
            onChange={(e) => setHistOrigin(e.target.value.toUpperCase())}
            className="w-24 px-3 py-2 rounded-xl bg-white/10 border border-white/15 font-mono text-xs uppercase text-white"
            placeholder="GRU"
          />
          <span className="text-zinc-400 text-xs">→</span>
          <input
            type="text"
            maxLength={3}
            value={histDest}
            onChange={(e) => setHistDest(e.target.value.toUpperCase())}
            className="w-24 px-3 py-2 rounded-xl bg-white/10 border border-white/15 font-mono text-xs uppercase text-white"
            placeholder="LIS"
          />
          <button
            type="button"
            disabled={loadingHist}
            onClick={handleTestHistory}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#BD9472] text-[#09090B] font-extrabold text-xs hover:bg-[#D4AF8E] transition"
          >
            <TrendingDown className="w-3.5 h-3.5" />
            <span>{loadingHist ? "Consultando..." : "Testar Histórico de Preços"}</span>
          </button>

          {histResult && (
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono bg-white/5 border border-white/10 rounded-xl px-3.5 py-2">
              <span className="text-[#BD9472] font-bold">{histResult.route}</span>
              <span>
                Menor: <strong className="text-emerald-400">R$ {histResult.lowestBrl?.toLocaleString("pt-BR")}</strong>
              </span>
              <span>
                Média: <strong>R$ {histResult.averageBrl?.toLocaleString("pt-BR")}</strong>
              </span>
              <span className="text-zinc-300">({histResult.trendLabel})</span>
            </div>
          )}
        </div>
      </div>
      )}

      {/* 6. Cupons de Desconto (Gerenciamento) + 7. Cotações de Grupos & Excursões (Operação) */}
      {(showCoupons || showGroups) && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Gestão de Cupons */}
        {showCoupons && (
        <div className={`${showGroups ? "lg:col-span-6" : "lg:col-span-12"} rounded-2xl bg-white border border-zinc-200/80 p-7 shadow-sm space-y-5`}>
          <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
            <div className="flex items-center gap-2">
              <Tag className="w-5 h-5 text-[#BD9472]" />
              <div>
                <h2 className="font-display text-lg font-extrabold text-[#09090B]">
                  6. Cupons de Desconto (Validados no Servidor)
                </h2>
                <p className="text-xs text-zinc-500">
                  Cupons aplicados diretamente no Checkout com controle de usos e valor mínimo.
                </p>
              </div>
            </div>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>

          <form onSubmit={handleCreateCoupon} className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              placeholder="Código (ex.: ROCK50)"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
              className="px-3 py-2 rounded-xl border border-zinc-300 text-xs font-mono uppercase"
            />
            <select
              value={couponType}
              onChange={(e) => setCouponType(e.target.value as "FIXED" | "PERCENT")}
              className="px-3 py-2 rounded-xl border border-zinc-300 text-xs"
            >
              <option value="FIXED">Valor Fixo (R$)</option>
              <option value="PERCENT">Percentual (%)</option>
            </select>
            {couponType === "FIXED" ? (
              <CurrencyBrlInput
                value={couponValue}
                onChangeValue={(_, num) => setCouponValue(num)}
                required
                placeholder="Valor R$"
                className="px-3 py-2 rounded-xl border border-zinc-300 text-xs font-mono"
              />
            ) : (
              <input
                type="number"
                required
                min={1}
                max={100}
                value={couponValue}
                onChange={(e) => setCouponValue(Number(e.target.value))}
                placeholder="Percentual %"
                className="px-3 py-2 rounded-xl border border-zinc-300 text-xs font-mono"
              />
            )}
            <input
              type="text"
              placeholder="Descrição do cupom"
              value={couponDesc}
              onChange={(e) => setCouponDesc(e.target.value)}
              className="col-span-2 sm:col-span-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs"
            />
            <CurrencyBrlInput
              value={couponMinOrder}
              onChangeValue={(_, num) => setCouponMinOrder(num)}
              emptyWhenZero
              placeholder="Pedido mín. R$"
              className="px-3 py-2 rounded-xl border border-zinc-300 text-xs font-mono"
            />
            <input
              type="number"
              min={1}
              value={couponMaxUses}
              onChange={(e) => setCouponMaxUses(Number(e.target.value))}
              placeholder="Limite usos"
              className="px-3 py-2 rounded-xl border border-zinc-300 text-xs font-mono"
            />
            <button
              type="submit"
              className="col-span-2 sm:col-span-3 py-2.5 rounded-xl bg-[#09090B] text-[#BD9472] font-bold text-xs hover:bg-[#172C3B] transition inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Criar Cupom Promocional</span>
            </button>
          </form>

          {couponMsg && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              {couponMsg}
            </div>
          )}

          <div className="space-y-2.5 max-h-[260px] overflow-y-auto">
            {coupons.map((cpn) => (
              <div
                key={cpn.id}
                className="p-3 rounded-xl border border-zinc-200 flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-extrabold text-[#172C3B] px-2 py-0.5 rounded bg-zinc-100">
                      {cpn.code}
                    </span>
                    <span className="font-bold text-emerald-700">
                      {cpn.discountType === "PERCENT"
                        ? `${cpn.discountValue}% OFF`
                        : `R$ ${cpn.discountValue} OFF`}
                    </span>
                    <span className="text-[11px] text-zinc-500 font-mono">
                      Usos: {cpn.currentUses}/{cpn.maxUses}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-0.5">
                    {cpn.description} (Mín. R$ {cpn.minOrderBrl})
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleCoupon(cpn.id, !cpn.active)}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] shrink-0 ${
                    cpn.active
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-zinc-200 text-zinc-600"
                  }`}
                >
                  {cpn.active ? "Ativo" : "Pausado"}
                </button>
              </div>
            ))}
          </div>
        </div>
        )}

        {/* Cotações de Grupos & Excursões (Módulo Operação) */}
        {showGroups && (
        <div className={`${showCoupons ? "lg:col-span-6" : "lg:col-span-12"} rounded-2xl bg-white border border-zinc-200/80 p-7 shadow-sm space-y-5`}>
          <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[#BD9472]" />
              <div>
                <h2 className="font-display text-lg font-extrabold text-[#09090B]">
                  7. Cotações de Grupos & Excursões (Fase 2)
                </h2>
                <p className="text-xs text-zinc-500">
                  Pedidos para 4+ passageiros vindos das páginas /shows/[slug] com opção de hotel e link dividido.
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[#172C3B] text-[#BD9472] font-mono text-xs font-bold">
              {groupQuotes.length} grupos
            </span>
          </div>

          {groupQuotes.length === 0 ? (
            <div className="p-6 rounded-xl bg-zinc-50 border border-dashed border-zinc-300 text-center text-xs text-zinc-500">
              Nenhuma cotação de grupo recebida ainda. As solicitações feitas nas páginas <code>/shows/[slug]</code> aparecerão aqui automaticamente.
            </div>
          ) : (
            <div className="space-y-3 max-h-[340px] overflow-y-auto">
              {groupQuotes.map((gq) => {
                const cleanPhone = String(gq.leaderWhatsapp || "").replace(/\D/g, "");
                const waText = encodeURIComponent(
                  `Olá ${gq.leaderName}! Recebemos a cotação do seu grupo de ${gq.passengersCount} passageiros (${gq.originIata} -> ${gq.destinationIata}) para ${gq.eventOrDestination}. Vamos montar a proposta Sing Viagens!`
                );
                return (
                  <div
                    key={gq.id}
                    className="p-4 rounded-xl border border-zinc-200 bg-zinc-50/70 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#09090B]">
                        {gq.leaderName} • {gq.passengersCount} passageiros
                      </span>
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#172C3B] text-[#BD9472] font-bold">
                        {gq.originIata} → {gq.destinationIata}
                      </span>
                    </div>
                    <div className="text-zinc-600">
                      <strong>{gq.eventOrDestination}</strong> ({gq.departureDate}
                      {gq.returnDate ? ` a ${gq.returnDate}` : ""})
                    </div>
                    <div className="flex flex-wrap gap-2 text-[10px] font-semibold">
                      {gq.needsHotel && (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                          + Hotel próximo à arena
                        </span>
                      )}
                      {gq.splitPaymentLink && (
                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                          Link de pagamento dividido
                        </span>
                      )}
                    </div>
                    <div className="pt-2 border-t border-zinc-200 flex items-center justify-between">
                      <span className="font-mono text-[11px] text-zinc-500">
                        {gq.leaderWhatsapp}
                      </span>
                      <div className="flex items-center gap-2">
                        <a
                          href={`/admin/logistica?groupQuoteId=${encodeURIComponent(gq.id)}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-bold text-[11px] hover:bg-indigo-700"
                        >
                          <span>Abrir Logística</span>
                        </a>
                        <a
                          href={`https://wa.me/55${cleanPhone}?text=${waText}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold text-[11px] hover:bg-emerald-700"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Atender Grupo</span>
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}
      </div>
      )}

      {/* 8. Inteligência de Rotas & Cias Aéreas Aprendidas por Trecho (Módulo Operação) */}
      {showEcoAndRoutes && (
      <div className="rounded-2xl bg-white border border-zinc-200/80 p-7 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#BD9472]" />
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#09090B]">
                8. Inteligência de Rotas — Cias Aprendidas por Trecho (Economia de Créditos)
              </h2>
              <p className="text-xs text-zinc-500">
                A cada pesquisa, o motor registra quais companhias/programas realmente retornaram voos na rota e passa a consultar somente elas por 7 dias.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-mono text-xs font-bold">
            {learnedRoutes.length} trecho(s) aprendido(s)
          </span>
        </div>

        {learnedRoutes.length === 0 ? (
          <div className="p-6 rounded-xl bg-zinc-50 border border-dashed border-zinc-300 text-center text-xs text-zinc-500">
            Nenhum trecho treinado ainda nesta instância. Assim que pesquisas reais forem executadas em <code>/pesquisa</code>, as companhias ativas por trecho aparecerão aqui automaticamente.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {learnedRoutes.map((rt) => (
              <div
                key={rt.routeKey}
                className="p-4 rounded-xl border border-zinc-200 bg-zinc-50/70 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-extrabold text-sm text-[#172C3B]">
                    {rt.origin} → {rt.destination}
                  </span>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                    {rt.totalSearches} busca(s)
                  </span>
                </div>
                <div className="text-[11px] text-zinc-600">
                  <strong>Cias ativas:</strong>{" "}
                  {rt.activeAirlines?.length > 0 ? rt.activeAirlines.join(", ") : "—"}
                </div>
                <div className="text-[11px] text-zinc-600">
                  <strong>EconoMilha:</strong>{" "}
                  {rt.activeEconomilhaPrograms?.length > 0
                    ? rt.activeEconomilhaPrograms.join(", ")
                    : "—"}
                </div>
                {Array.isArray(rt.learnedBestPaths) &&
                  rt.learnedBestPaths.length > 0 && (
                    <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2 space-y-1">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-900">
                        🏆 Caminhos mais baratos aprendidos:
                      </div>
                      {rt.learnedBestPaths.slice(0, 3).map((lp: any, idx: number) => (
                        <div
                          key={`${lp.gateway}-${lp.program}`}
                          className="text-[11px] font-mono text-emerald-950 flex flex-wrap items-center justify-between gap-1"
                        >
                          <span>
                            <strong>
                              {idx + 1}º {lp.program}
                            </strong>
                            {lp.bestOperatingCarrier
                              ? ` (${lp.bestOperatingCarrier})`
                              : ""}
                          </span>
                          <span>
                            ~R$ {Number(lp.avgCostPerPaxBrl || 0).toLocaleString("pt-BR")}/pax
                            {lp.winsAsCheapestCount > 0
                              ? ` • ${lp.winsAsCheapestCount}x`
                              : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                {rt.emptyProviders?.length > 0 && (
                  <div className="text-[11px] text-amber-700">
                    <strong>Poupados (sem retorno):</strong> {rt.emptyProviders.join(", ")}
                  </div>
                )}
                <div className="pt-2 border-t border-zinc-200 flex items-center justify-between">
                  <span className="text-[10px] text-zinc-400">
                    Re-sondagem: {String(rt.reprobeAfter || "").slice(0, 10)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleResetRouteIntel(rt.origin, rt.destination)}
                    className="text-[11px] font-bold text-[#172C3B] hover:text-[#BD9472] underline"
                  >
                    Re-sondar todas
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      {/* 9. Auditoria de Cotações & Margem Real das APIs (Módulo Gerenciamento) */}
      {showAudit && (
      <div className="rounded-2xl bg-white border border-zinc-200/80 p-7 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#BD9472]" />
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#09090B]">
                9. Auditoria de Cotações & Margem Real das APIs
              </h2>
              <p className="text-xs text-zinc-500">
                Detalhamento gravado no Supabase de cada busca real: milhas, custo total (milhas + money + taxas), preço na Cia, lucro Sing e preço final.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[#172C3B] text-[#BD9472] font-mono text-xs font-bold">
            {quoteAudits.length} auditoria(s)
          </span>
        </div>

        {quoteAudits.length === 0 ? (
          <div className="p-6 rounded-xl bg-zinc-50 border border-dashed border-zinc-300 text-center text-xs text-zinc-500">
            Nenhuma auditoria detalhada registrada ainda. Faça uma pesquisa real em <code>/pesquisa</code> para ver a composição completa de custos e margem aqui.
          </div>
        ) : (
          <div className="space-y-4">
            {quoteAudits.slice(0, 4).map((audit) => {
              const req = audit.request_payload || {};
              const offers = Array.isArray(audit.response_payload?.offers)
                ? audit.response_payload.offers
                : [];
              return (
                <div
                  key={audit.id}
                  className="rounded-xl border border-zinc-200 overflow-hidden"
                >
                  <div className="bg-zinc-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs border-b border-zinc-200">
                    <span className="font-mono font-extrabold text-[#172C3B]">
                      {req.origin} → {req.destination} ({req.departureDate}
                      {req.returnDate ? ` a ${req.returnDate}` : ""}) • Margem{" "}
                      {req.profitSharePercent ?? 50}%
                    </span>
                    <span className="text-[11px] text-zinc-500 font-mono">
                      {new Date(audit.created_at).toLocaleString("pt-BR")}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] text-left">
                      <thead className="bg-zinc-100/70 text-zinc-500 font-mono uppercase">
                        <tr>
                          <th className="px-3 py-2">Fonte</th>
                          <th className="px-3 py-2">Cia / Voo</th>
                          <th className="px-3 py-2">Milhas (Milheiro)</th>
                          <th className="px-3 py-2">Custo Total</th>
                          <th className="px-3 py-2">Cia (R$)</th>
                          <th className="px-3 py-2">Lucro Sing</th>
                          <th className="px-3 py-2">Venda Sing</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 font-mono">
                        {offers.map((o: any, i: number) => (
                          <tr key={i} className="hover:bg-zinc-50">
                            <td className="px-3 py-2 font-bold">
                              {o.sourceGateway}
                            </td>
                            <td className="px-3 py-2">
                              {o.airline} {o.flightNumber}
                            </td>
                            <td className="px-3 py-2">
                              {Number(o.totalMilesRequired || 0).toLocaleString("pt-BR")} (R${" "}
                              {o.mileCostPerThousand})
                            </td>
                            <td className="px-3 py-2 text-zinc-700">
                              R$ {Number(o.totalCostWithTaxes || 0).toLocaleString("pt-BR")}
                            </td>
                            <td className="px-3 py-2 text-zinc-500 line-through">
                              R$ {Number(o.airlineDirectCashPrice || 0).toLocaleString("pt-BR")}
                            </td>
                            <td className="px-3 py-2 font-extrabold text-emerald-700">
                              R$ {Number(o.singProfitAmount || 0).toLocaleString("pt-BR")} (
                              {o.profitSharePercent}%)
                            </td>
                            <td className="px-3 py-2 font-extrabold text-[#172C3B]">
                              R$ {Number(o.singFinalSalePrice || 0).toLocaleString("pt-BR")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* 10. Alertas Automáticos de Preço (EconoMilha MCP — Módulo Operação) */}
      {showMcpAlerts && (
      <div className="rounded-2xl bg-white border border-[#BD9472]/50 p-6 sm:p-7 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#172C3B] text-[#BD9472] flex items-center justify-center">
              <BellRing className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-base sm:text-lg font-extrabold text-[#172C3B]">
                10. Alertas Automáticos de Preço (Monitoramento Diário • 0 Créditos)
              </h3>
              <p className="text-xs text-zinc-500">
                Conectado diretamente ao servidor oficial EconoMilha (<code>mcp.economilha.com</code>): monitora até 7 datas por alerta 1x por dia e avisa por e-mail sem gastar créditos de busca.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-[#172C3B] text-[#BD9472] font-mono text-xs font-bold">
              {ecoAlertsUsed} / {ecoAlertsLimit} vagas em uso
            </span>
            <button
              type="button"
              onClick={loadAll}
              className="p-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-[#172C3B] transition"
              title="Atualizar alertas"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {!ecoAlertsConfigured && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 text-amber-800 px-4 py-3 text-xs">
            Configure <code>ECONOMILHA_API_KEY</code> nas variáveis de ambiente para criar e gerenciar alertas automáticos neste ambiente.
          </div>
        )}

        {/* Formulário de Criação de Alerta */}
        <form
          onSubmit={handleCreateEcoAlert}
          className="rounded-xl bg-[#FAF8F5] border border-zinc-200 p-4 space-y-3"
        >
          <div className="text-xs font-extrabold text-[#172C3B] uppercase tracking-wider">
            Criar Novo Alerta Automático (até 7 datas por alerta)
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                Nome / Evento (opcional)
              </label>
              <input
                type="text"
                value={alertName}
                onChange={(e) => setAlertName(e.target.value)}
                placeholder="Ex.: Rock in Rio ou Lisboa Março"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-[#09090B]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                Origem (IATA) *
              </label>
              <input
                type="text"
                required
                maxLength={3}
                value={alertOrigin}
                onChange={(e) => setAlertOrigin(e.target.value.toUpperCase())}
                placeholder="GRU"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-mono uppercase text-[#09090B]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                Destino (IATA) *
              </label>
              <input
                type="text"
                required
                maxLength={3}
                value={alertDest}
                onChange={(e) => setAlertDest(e.target.value.toUpperCase())}
                placeholder="LIS"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-mono uppercase text-[#09090B]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                Tipo de Alvo
              </label>
              <select
                value={alertPriceType}
                onChange={(e) => {
                  const next = e.target.value as "MILES" | "CASH";
                  setAlertPriceType(next);
                  setAlertMaxPrice(next === "MILES" ? 45000 : 1200);
                  setAlertPrograms(
                    next === "MILES"
                      ? ["LATAM", "SMILES", "AZUL"]
                      : ["LATAM", "AZUL", "GOL"]
                  );
                }}
                className="w-full rounded-xl border border-zinc-300 bg-white px-2.5 py-2 text-xs font-semibold text-[#09090B]"
              >
                <option value="MILES">Milhas (por pax)</option>
                <option value="CASH">Dinheiro R$ (por pax)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                Valor Máx. ({alertPriceType === "MILES" ? "milhas" : "R$"}) *
              </label>
              {alertPriceType === "MILES" ? (
                <FormattedIntegerInput
                  value={alertMaxPrice}
                  onChangeValue={(_, num) => setAlertMaxPrice(num)}
                  required
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-mono font-bold text-[#09090B]"
                />
              ) : (
                <CurrencyBrlInput
                  value={alertMaxPrice}
                  onChangeValue={(_, num) => setAlertMaxPrice(num)}
                  required
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-mono font-bold text-[#09090B]"
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                Datas de Ida (1 a 7 datas AAAA-MM-DD separadas por vírgula) *
              </label>
              <input
                type="text"
                required
                value={alertDepDates}
                onChange={(e) => setAlertDepDates(e.target.value)}
                placeholder="2027-03-10, 2027-03-11, 2027-03-12"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-mono text-[#09090B]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                Datas de Volta (opcional)
              </label>
              <input
                type="text"
                value={alertRetDates}
                onChange={(e) => setAlertRetDates(e.target.value)}
                placeholder="Omitir p/ só ida"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-mono text-[#09090B]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                Cabine / Pax
              </label>
              <div className="flex gap-1.5">
                <select
                  value={alertCabin}
                  onChange={(e) =>
                    setAlertCabin(e.target.value as "ECONOMY" | "BUSINESS")
                  }
                  className="flex-1 rounded-xl border border-zinc-300 bg-white px-2 py-2 text-xs text-[#09090B]"
                >
                  <option value="ECONOMY">Econômica</option>
                  <option value="BUSINESS">Executiva</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={9}
                  value={alertPassengers}
                  onChange={(e) => setAlertPassengers(Number(e.target.value))}
                  className="w-14 rounded-xl border border-zinc-300 bg-white px-2 py-2 text-xs font-mono text-center text-[#09090B]"
                  title="Passageiros"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                Máx. Paradas
              </label>
              <select
                value={alertMaxStops}
                onChange={(e) => setAlertMaxStops(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-2.5 py-2 text-xs text-[#09090B]"
              >
                <option value="">Qualquer</option>
                <option value="0">Somente Direto</option>
                <option value="1">Até 1 parada</option>
                <option value="2">Até 2 paradas</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-bold text-zinc-600">Programas:</span>
              {(alertPriceType === "MILES"
                ? ["LATAM", "SMILES", "AZUL", "TAP", "AADVANTAGE"]
                : ["LATAM", "GOL", "AZUL"]
              ).map((prog) => {
                const selected = alertPrograms.includes(prog);
                return (
                  <button
                    key={prog}
                    type="button"
                    onClick={() =>
                      setAlertPrograms((prev) =>
                        prev.includes(prog)
                          ? prev.filter((p) => p !== prog)
                          : [...prev, prog]
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg font-mono font-bold border transition ${
                      selected
                        ? "bg-[#172C3B] text-[#BD9472] border-[#172C3B]"
                        : "bg-white text-zinc-500 border-zinc-300 hover:border-[#172C3B]"
                    }`}
                  >
                    {prog}
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={ecoAlertsLoading || !ecoAlertsConfigured || ecoAlertsUsed >= ecoAlertsLimit}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#172C3B] hover:bg-[#BD9472] hover:text-[#0E1B24] text-white font-extrabold text-xs transition disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {ecoAlertsLoading
                  ? "Salvando alerta..."
                  : "Criar Alerta Automático (0 créd.)"}
              </span>
            </button>
          </div>
        </form>

        {ecoAlertsError && (
          <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 text-xs font-semibold">
            {ecoAlertsError}
          </div>
        )}
        {ecoAlertsSuccess && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-2.5 text-xs font-semibold">
            {ecoAlertsSuccess}
          </div>
        )}

        {/* Lista de Alertas Ativos / Pausados */}
        {ecoAlerts.length === 0 ? (
          <div className="p-6 rounded-xl bg-zinc-50 border border-dashed border-zinc-300 text-center text-xs text-zinc-500">
            Nenhum alerta criado na sua chave ({ecoAlertsUsed} de {ecoAlertsLimit} vagas usadas). Crie um alerta acima para monitorar automaticamente suas rotas estratégicas todos os dias.
          </div>
        ) : (
          <div className="space-y-3">
            {ecoAlerts.map((al: any) => {
              const id = al.alert_id || al.id;
              const isActive = al.active !== false && al.status !== "PAUSED";
              const depList: string[] = Array.isArray(al.departure_dates)
                ? al.departure_dates
                : [];
              const progsList: string[] = Array.isArray(al.programs)
                ? al.programs
                : [];
              return (
                <div
                  key={id}
                  className="rounded-xl border border-zinc-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[#BD9472]/60 transition"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-sm text-[#172C3B]">
                        {al.origin} → {al.destination}
                      </span>
                      {al.name && (
                        <span className="text-xs font-semibold text-zinc-700">
                          • {al.name}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold ${
                          isActive
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                      >
                        {isActive ? "ATIVO" : "PAUSADO"}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-600 font-mono">
                      Alvo: ≤{" "}
                      <strong>
                        {al.price_type === "CASH"
                          ? `R$ ${Number(al.max_price || 0).toLocaleString("pt-BR")}`
                          : `${Number(al.max_price || 0).toLocaleString("pt-BR")} milhas`}
                      </strong>
                      /pax • {al.cabin || "ECONOMY"} • {al.passengers || 1} pax
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Datas: <span className="font-mono">{depList.join(", ") || "—"}</span>
                      {progsList.length > 0 && (
                        <span> • Programas: {progsList.join(", ")}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={ecoAlertsLoading}
                      onClick={() => handleToggleEcoAlert(id, !isActive)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-100 text-xs font-bold text-[#172C3B] transition"
                    >
                      {isActive ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>Pausar</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          <span>Retomar</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={ecoAlertsLoading}
                      onClick={() => handleDeleteEcoAlert(id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-xs font-bold text-red-700 transition"
                      title="Excluir alerta e liberar vaga"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Excluir</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* 11. APIs de Integração Externa (Partner API v1 — Módulo Gerenciamento) */}
      {showApiKeys && (
      <div className="rounded-2xl bg-white border border-[#172C3B]/25 p-6 sm:p-7 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0E1B24] text-[#BD9472] flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-base sm:text-lg font-extrabold text-[#172C3B]">
                11. APIs de Integração (Chaves Partner API v1 & Swagger)
              </h3>
              <p className="text-xs text-zinc-500">
                Gere chaves seguras (<code>sk_sing_...</code>) para receber grupos de integrantes, passageiros frequentes e pesquisas automáticas com envio no WhatsApp.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/api-docs"
              target="_blank"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-white text-xs font-extrabold transition"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#BD9472]" />
              <span>Abrir Swagger (/api-docs)</span>
            </Link>
            <a
              href="/api/docs/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-[#172C3B] text-xs font-mono font-bold transition"
            >
              openapi.json
            </a>
          </div>
        </div>

        {/* Status dos Canais de Disparo Automático */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span
            className={`px-2.5 py-1 rounded-full border font-bold ${
              apiKeysStatus.resendConfigured
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-amber-50 text-amber-800 border-amber-200"
            }`}
          >
            E-mail Onboarding (RESEND_API_KEY):{" "}
            {apiKeysStatus.resendConfigured ? "ATIVO" : "NÃO CONFIGURADO"}
          </span>
          <span
            className={`px-2.5 py-1 rounded-full border font-bold ${
              apiKeysStatus.whatsappWebhookConfigured
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-amber-50 text-amber-800 border-amber-200"
            }`}
          >
            WhatsApp Automático (WHATSAPP_WEBHOOK_URL):{" "}
            {apiKeysStatus.whatsappWebhookConfigured ? "ATIVO" : "MODO DEEP-LINK"}
          </span>
          {apiKeysStatus.envMasterKeyConfigured && (
            <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-bold">
              SING_PARTNER_API_KEY (.env): ATIVA
            </span>
          )}
        </div>

        {createdRawKey && (
          <div className="rounded-xl bg-emerald-50 border-2 border-emerald-400 p-4 space-y-2">
            <div className="text-xs font-extrabold text-emerald-900 uppercase tracking-wider">
              Nova Chave Gerada — Copie agora (exibida apenas 1 vez por segurança!)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-white border border-emerald-300 font-mono text-xs font-bold text-[#09090B] break-all">
                {createdRawKey}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(createdRawKey);
                  setCopiedKey(true);
                  setTimeout(() => setCopiedKey(false), 2500);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition"
              >
                {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey ? "Copiada!" : "Copiar Chave"}</span>
              </button>
            </div>
            <p className="text-[11px] text-emerald-800">
              Envie no header <code>x-sing-api-key</code> ou <code>Authorization: Bearer &lt;chave&gt;</code>. No banco armazenamos apenas o hash SHA-256.
            </p>
          </div>
        )}

        <form
          onSubmit={handleCreateApiKey}
          className="rounded-xl bg-[#FAF8F5] border border-zinc-200 p-4 space-y-3"
        >
          <div className="text-xs font-extrabold text-[#172C3B] uppercase tracking-wider">
            Gerar Nova Chave de Integração
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                Nome do Sistema / Parceiro *
              </label>
              <input
                type="text"
                required
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="Ex.: ERP Corporativo, CRM Eventos SP"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-[#09090B]"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                Rate Limit (req/min)
              </label>
              <input
                type="number"
                min={5}
                max={600}
                value={newKeyRateLimit}
                onChange={(e) => setNewKeyRateLimit(Number(e.target.value) || 60)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-mono text-[#09090B]"
              />
            </div>
            <div className="sm:col-span-4 flex items-end">
              <button
                type="submit"
                disabled={apiKeysLoading}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#BD9472] hover:bg-[#D4AF8E] text-[#0E1B24] font-extrabold text-xs transition disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{apiKeysLoading ? "Gerando..." : "Gerar Chave sk_sing_"}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="text-[11px] font-bold text-zinc-600">Escopos:</span>
            {["users:write", "passengers:write", "flights:search"].map((scope) => {
              const checked = newKeyScopes.includes(scope);
              return (
                <label
                  key={scope}
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setNewKeyScopes((prev) =>
                          prev.includes(scope) ? prev : [...prev, scope]
                        );
                      } else {
                        setNewKeyScopes((prev) => prev.filter((s) => s !== scope));
                      }
                    }}
                  />
                  <span>{scope}</span>
                </label>
              );
            })}
          </div>

          {apiKeysError && (
            <div className="text-xs font-bold text-red-700">{apiKeysError}</div>
          )}
        </form>

        {apiKeys.length === 0 ? (
          <div className="p-5 rounded-xl bg-zinc-50 border border-dashed border-zinc-300 text-center text-xs text-zinc-500">
            Nenhuma chave de API cadastrada ainda. Crie sua primeira chave acima e teste em{" "}
            <Link href="/api-docs" className="underline font-bold text-[#172C3B]">
              /api-docs
            </Link>
            .
          </div>
        ) : (
          <div className="space-y-2.5">
            {apiKeys.map((k) => (
              <div
                key={k.id}
                className="rounded-xl border border-zinc-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-[#172C3B]">{k.name}</span>
                    <code className="px-2 py-0.5 rounded bg-zinc-100 text-[11px] font-mono text-zinc-700">
                      {k.keyPrefix}••••••
                    </code>
                    <span
                      className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold ${
                        k.active
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-red-50 text-red-700 border border-red-200"
                      }`}
                    >
                      {k.active ? "ATIVA" : "REVOGADA"}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-500 font-mono">
                    Escopos: {(k.scopes || []).join(", ")} • Limite: {k.rateLimitPerMin}/min • Usos:{" "}
                    {k.usageCount || 0}
                    {k.lastUsedAt
                      ? ` • Último uso: ${new Date(k.lastUsedAt).toLocaleString("pt-BR")}`
                      : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={apiKeysLoading}
                    onClick={() => handleToggleApiKey(k.id, !k.active)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-100 text-xs font-bold text-[#172C3B] transition"
                  >
                    {k.active ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>Revogar</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>Reativar</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={apiKeysLoading}
                    onClick={() => handleDeleteApiKey(k.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-xs font-bold text-red-700 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Excluir</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
