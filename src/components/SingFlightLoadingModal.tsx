"use client";

import React, { useEffect, useState } from "react";
import { Music2, Plane, ShieldCheck, Sparkles, Ticket } from "lucide-react";

export type SingLoadingVariant = "FLIGHT_SEARCH" | "RADAR" | "LOGISTICS";

interface SingFlightLoadingModalProps {
  open: boolean;
  origin?: string;
  destination?: string;
  variant?: SingLoadingVariant;
  subtitle?: string;
}

const STEP_MESSAGES: Record<SingLoadingVariant, string[]> = {
  FLIGHT_SEARCH: [
    "Conectando rotas e companhias aéreas em tempo real...",
    "Comparando tarifas em milhas lado a lado com o site das companhias...",
    "Verificando assentos disponíveis e melhores horários para o seu evento...",
    "Auditando o menor valor Sing Turismo para o seu embarque...",
  ],
  RADAR: [
    "Varrendo histórico real de tarifas observadas na rota...",
    "Identificando as datas mais baratas para voar...",
    "Montando comparativo entre companhias aéreas...",
  ],
  LOGISTICS: [
    "Mapeando aeroportos próximos e distâncias terrestres até o evento...",
    "Calculando rotas rodoviárias, capacidade de bagagens e horários...",
    "Otimizando os cenários logísticos de menor custo para o grupo...",
  ],
};

const HIGHLIGHTS = [
  { icon: ShieldCheck, text: "Comparativo auditado lado a lado com a cia aérea" },
  { icon: Ticket, text: "Código localizador oficial direto no app da companhia" },
  { icon: Music2, text: "Horários pensados para shows, festivais e grandes eventos" },
];

export function SingFlightLoadingModal({
  open,
  origin,
  destination,
  variant = "FLIGHT_SEARCH",
  subtitle,
}: SingFlightLoadingModalProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  const messages = STEP_MESSAGES[variant] || STEP_MESSAGES.FLIGHT_SEARCH;

  useEffect(() => {
    if (!open) {
      setStepIdx(0);
      setElapsedSec(0);
      return;
    }
    const stepTimer = window.setInterval(() => {
      setStepIdx((prev) => (prev + 1) % messages.length);
    }, 2400);
    const hlTimer = window.setInterval(() => {
      setHighlightIdx((prev) => (prev + 1) % HIGHLIGHTS.length);
    }, 3400);
    const secTimer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    return () => {
      window.clearInterval(stepTimer);
      window.clearInterval(hlTimer);
      window.clearInterval(secTimer);
    };
  }, [open, messages.length]);

  if (!open) return null;

  const cleanOrigin = (origin || "ORIGEM").trim().toUpperCase().slice(0, 12);
  const cleanDest = (destination || "EVENTO").trim().toUpperCase().slice(0, 12);
  const ActiveHighlightIcon = HIGHLIGHTS[highlightIdx].icon;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#060912]/80 backdrop-blur-md p-4"
      role="status"
      aria-live="polite"
      aria-label="Buscando melhores passagens na Sing Viagens"
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl bg-[#0B0F19] border border-white/15 shadow-[0_30px_90px_-15px_rgba(37,99,235,0.45)] text-white p-6 sm:p-7">
        {/* Holofotes de palco sutis (Shows & Eventos) */}
        <div
          className="sing-spotlight pointer-events-none absolute -bottom-12 left-6 w-40 h-56 rounded-full bg-gradient-to-t from-purple-600/35 via-fuchsia-500/15 to-transparent blur-2xl"
        />
        <div
          className="sing-spotlight pointer-events-none absolute -bottom-12 right-6 w-40 h-56 rounded-full bg-gradient-to-t from-blue-600/35 via-emerald-500/15 to-transparent blur-2xl"
          style={{ animationDelay: "1.6s" }}
        />

        {/* Topo: Identidade Sing Turismo */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center overflow-hidden shadow-inner">
              <img
                src="/logo.png"
                alt="Sing Turismo"
                className="w-7 h-7 object-contain"
              />
            </div>
            <div>
              <div className="text-xs font-extrabold tracking-wide text-white leading-tight">
                Sing Turismo
              </div>
              <div className="text-[10px] font-bold uppercase tracking-widest bg-gradient-to-r from-purple-300 via-fuchsia-300 to-emerald-300 bg-clip-text text-transparent">
                Passagens &amp; Eventos
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/10 font-mono text-[10px] font-bold text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {elapsedSec > 0 ? `${elapsedSec}s` : "AO VIVO"}
          </span>
        </div>

        {/* Palco Aéreo Animado: Rota Curva + Avião + Equalizador de Show */}
        <div className="relative z-10 mt-5 rounded-2xl bg-white/[0.04] border border-white/10 px-4 pt-4 pb-3 overflow-hidden">
          <div className="relative w-full h-[112px] flex items-center justify-center">
            <svg
              viewBox="0 0 360 112"
              className="w-full h-full max-w-[340px] overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="singRouteGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#3B82F6" />
                  <stop offset="50%" stopColor="#A855F7" />
                  <stop offset="100%" stopColor="#10B981" />
                </linearGradient>
              </defs>

              {/* Estrelinhas sutis */}
              <circle cx="72" cy="24" r="1.3" fill="#E2E8F0" opacity="0.45" />
              <circle cx="152" cy="14" r="1.6" fill="#C084FC" opacity="0.7" />
              <circle cx="240" cy="22" r="1.2" fill="#34D399" opacity="0.6" />
              <circle cx="298" cy="34" r="1.4" fill="#93C5FD" opacity="0.5" />

              {/* Trilha base pontilhada */}
              <path
                d="M 36 92 Q 180 12 324 92"
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="2"
                strokeDasharray="4 6"
              />

              {/* Trilha luminosa animada */}
              <path
                d="M 36 92 Q 180 12 324 92"
                fill="none"
                stroke="url(#singRouteGrad)"
                strokeWidth="2.8"
                strokeLinecap="round"
                className="sing-flight-trail"
              />

              {/* Ponto Origem */}
              <circle cx="36" cy="92" r="5" fill="#3B82F6" />
              <circle cx="36" cy="92" r="10" fill="#3B82F6" opacity="0.22" />

              {/* Ponto Destino (Evento / Show) */}
              <circle cx="324" cy="92" r="5" fill="#10B981" />
              <circle cx="324" cy="92" r="11" fill="#10B981" opacity="0.24" />
            </svg>

            {/* Avião voando ao longo do arco */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="relative w-full max-w-[340px] h-[112px]">
                <div className="sing-plane-motion absolute top-0 left-0 -ml-3.5 -mt-3.5 w-7 h-7 rounded-full bg-gradient-to-br from-blue-500 via-indigo-500 to-purple-500 flex items-center justify-center shadow-[0_0_18px_rgba(99,102,241,0.85)]">
                  <Plane className="w-3.5 h-3.5 text-white rotate-45" />
                </div>
              </div>
            </div>
          </div>

          {/* Origem ↔ Equalizador de Show ↔ Destino */}
          <div className="flex items-end justify-between gap-2 pt-1">
            <div>
              <div className="text-[9px] uppercase tracking-wider text-slate-400 font-bold">
                Embarque
              </div>
              <div className="font-mono text-base font-black text-blue-300 tracking-wide">
                {cleanOrigin}
              </div>
            </div>

            {/* Ondas sonoras / Equalizador de Show */}
            <div className="flex items-end gap-1 h-5 pb-0.5" aria-hidden="true">
              {[0, 0.18, 0.36, 0.22, 0.08].map((delay, idx) => (
                <span
                  key={idx}
                  className={`sing-eq-bar w-1 rounded-full ${
                    idx % 2 === 0
                      ? "bg-gradient-to-t from-purple-500 to-fuchsia-400"
                      : "bg-gradient-to-t from-blue-500 to-emerald-400"
                  }`}
                  style={{
                    height: `${[14, 20, 16, 20, 12][idx]}px`,
                    animationDelay: `${delay}s`,
                  }}
                />
              ))}
            </div>

            <div className="text-right">
              <div className="text-[9px] uppercase tracking-wider text-slate-400 font-bold">
                Destino
              </div>
              <div className="font-mono text-base font-black text-emerald-300 tracking-wide">
                {cleanDest}
              </div>
            </div>
          </div>
        </div>

        {/* Mensagem Dinâmica da Etapa + Barra de Progresso */}
        <div className="relative z-10 mt-5 space-y-3 text-center">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-white min-h-[34px] items-center justify-center">
            <Sparkles className="w-3.5 h-3.5 text-purple-300 shrink-0" />
            <span>{subtitle || messages[stepIdx]}</span>
          </div>

          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div className="sing-progress-shimmer w-2/5 h-full rounded-full bg-gradient-to-r from-blue-500 via-purple-500 to-emerald-400" />
          </div>

          <div className="rounded-xl bg-white/[0.05] border border-white/10 px-3.5 py-2.5 flex items-center justify-center gap-2 text-[11px] text-slate-300">
            <ActiveHighlightIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{HIGHLIGHTS[highlightIdx].text}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
