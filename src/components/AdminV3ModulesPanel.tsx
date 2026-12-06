"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  Tag,
  Users,
  RefreshCw,
  Plus,
  MessageCircle,
  TrendingDown,
  ShieldCheck,
} from "lucide-react";

export function AdminV3ModulesPanel() {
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

  const loadAll = async () => {
    try {
      const [ecoRes, cpnRes, portalRes, intelRes, auditRes] = await Promise.all([
        fetch("/api/economilha/status", { cache: "no-store" }),
        fetch("/api/coupons", { cache: "no-store" }),
        fetch("/api/portal", { cache: "no-store" }),
        fetch("/api/intelligence/routes", { cache: "no-store" }),
        fetch("/api/admin/quote-audit", { cache: "no-store" }),
      ]);
      if (ecoRes.ok) setEcoStatus(await ecoRes.json());
      if (cpnRes.ok) {
        const d = await cpnRes.json();
        if (Array.isArray(d.coupons)) setCoupons(d.coupons);
      }
      if (portalRes.ok) {
        const p = await portalRes.json();
        if (Array.isArray(p.groupQuotes)) setGroupQuotes(p.groupQuotes);
      }
      if (intelRes.ok) {
        const ri = await intelRes.json();
        if (Array.isArray(ri.routes)) setLearnedRoutes(ri.routes);
      }
      if (auditRes.ok) {
        const qa = await auditRes.json();
        if (Array.isArray(qa.audits)) setQuoteAudits(qa.audits);
      }
    } catch {
      // ignore network error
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

  return (
    <div className="space-y-8 pt-4">
      {/* 5. Monitoramento EconoMilha API v1 + Testador de Histórico */}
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

      {/* 6. Cupons de Desconto + 7. Cotações de Grupos & Excursões (Fase 2) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Gestão de Cupons */}
        <div className="lg:col-span-6 rounded-2xl bg-white border border-zinc-200/80 p-7 shadow-sm space-y-5">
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
            <input
              type="number"
              required
              min={1}
              value={couponValue}
              onChange={(e) => setCouponValue(Number(e.target.value))}
              placeholder="Valor"
              className="px-3 py-2 rounded-xl border border-zinc-300 text-xs font-mono"
            />
            <input
              type="text"
              placeholder="Descrição do cupom"
              value={couponDesc}
              onChange={(e) => setCouponDesc(e.target.value)}
              className="col-span-2 sm:col-span-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs"
            />
            <input
              type="number"
              min={0}
              value={couponMinOrder}
              onChange={(e) => setCouponMinOrder(Number(e.target.value))}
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

        {/* Cotações de Grupos & Excursões (Fase 2) */}
        <div className="lg:col-span-6 rounded-2xl bg-white border border-zinc-200/80 p-7 shadow-sm space-y-5">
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
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 8. Inteligência de Rotas & Cias Aéreas Aprendidas por Trecho (v3.1) */}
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

      {/* 9. Auditoria de Cotações & Margem Real das APIs (APIVIAGENS + EconoMilha) */}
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
    </div>
  );
}
