"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Compass, Route, ShieldCheck } from "lucide-react";
import { LogisticsIntelligenceWorkspace } from "@/components/LogisticsIntelligenceWorkspace";
import { resolveEffectiveAdminAccess } from "@/lib/adminRbac";

export default function AdminLogisticaPage() {
  const [allowed, setAllowed] = useState(false);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [assistedQuoteId, setAssistedQuoteId] = useState<string | null>(null);
  const [groupQuoteId, setGroupQuoteId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      setAssistedQuoteId(params.get("assistedQuoteId"));
      setGroupQuoteId(params.get("groupQuoteId"));

      // Leitura otimista do estado local igual ao /admin e Navbar
      const saved = localStorage.getItem("sing_user");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          const access = resolveEffectiveAdminAccess(parsed);
          if (
            access.isAdminStaff &&
            (access.adminModules.includes("crm") ||
              access.adminModules.includes("operacao") ||
              access.adminModules.includes("gerenciamento"))
          ) {
            setAllowed(true);
          }
        } catch {
          // ignora erro de parse
        }
      }
    }

    // Validação real no servidor via cookie HttpOnly (RBAC crm/operacao/gerenciamento)
    fetch("/api/logistics/plans", { cache: "no-store" })
      .then((res) => {
        if (res.status === 401 || res.status === 403) {
          setAllowed(false);
        } else if (res.ok) {
          setAllowed(true);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingAuth(false));
  }, []);

  if (loadingAuth && !allowed) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-xs font-bold text-slate-500">
        Verificando credenciais do módulo de Inteligência Logística...
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] py-20 px-4 flex items-center justify-center">
        <div className="max-w-md w-full rounded-2xl bg-white border border-slate-200 p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-[#0B0F19] text-emerald-400 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-extrabold text-slate-950">
            Acesso Restrito — Inteligência Logística
          </h1>
          <p className="text-xs text-slate-600">
            Este módulo operacional exige sessão administrativa ativa (perfis CRM, Operação ou Gerenciamento).
          </p>
          <Link
            href="/conta"
            className="inline-flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[#0B0F19] text-white font-bold text-xs hover:bg-indigo-600 transition"
          >
            <span>Entrar no Painel Admin</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-16">
      {/* Cabeçalho Dark Travel-Tech */}
      <section className="bg-[#0B0F19] text-white border-b border-slate-800">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-[10px] font-mono font-bold uppercase tracking-wider">
              <Compass className="w-3 h-3" />
              <span>Sing Viagens • Inteligência Logística Multimodal v5.0</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight flex items-center gap-2">
              <Route className="w-6 h-6 text-emerald-400" />
              <span>Logística de Eventos Esportivos, Atletas, Bandas &amp; Grandes Shows</span>
            </h1>
            <p className="text-xs text-slate-400 max-w-2xl">
              Compare automaticamente cenários aéreos + terrestres (A–G), aeroportos alternativos por raio, capacidade separada de passageiros vs. instrumentos e cotações confirmadas sem dupla contagem.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Painel Admin</span>
            </Link>
            <Link
              href="/admin/cotacoes"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold transition"
            >
              <span>Cotações Assistidas</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/admin/crm"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition"
            >
              <span>CRM de Demandas</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>

      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <LogisticsIntelligenceWorkspace
          initialAssistedQuoteId={assistedQuoteId}
          initialGroupQuoteId={groupQuoteId}
        />
      </main>
    </div>
  );
}
