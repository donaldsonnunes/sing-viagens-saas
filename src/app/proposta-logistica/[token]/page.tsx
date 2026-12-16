"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Building2,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  Plane,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";

interface PublicScenario {
  id: string;
  scenarioCode: string;
  title: string;
  summary: string;
  isRecommended: boolean;
  feasible: boolean;
  priceClassification: string;
  totalCostBrl: number;
  costPerPassengerBrl: number;
  totalDurationMinutes: number;
  airCostBrl: number;
  groundCostBrl: number;
  legs: Array<{
    direction: string;
    mode: string;
    originLabel: string;
    destinationLabel: string;
    providerName: string;
    vehicleOrFlight: string;
    durationMinutes: number;
  }>;
  alerts: string[];
}

interface PublicProposalData {
  id: string;
  title: string;
  customerName: string;
  eventName: string;
  eventCity: string;
  eventAddress: string;
  originCity: string;
  tripType: string;
  departureDate: string;
  returnDate: string;
  passengersCount: number;
  checkedBagsCount: number;
  specialBagsCount: number;
  status: string;
  approvedScenarioCode: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  clientNotes: string;
  recommendedCode: string | null;
  scenarios: PublicScenario[];
  hotels: Array<{
    id: string;
    hotelName: string;
    roomType: string;
    roomsCount: number;
    nightsCount: number;
    distanceToVenueKm: number;
    breakfastIncluded: boolean;
    freeCancellation: boolean;
    totalCalculatedBrl: number;
    priceStatus: string;
  }>;
  carRentals: Array<{
    id: string;
    rentalAgency: string;
    vehicleCategory: string;
    pickupLocation: string;
    vehiclesCount: number;
    daysCount: number;
    unlimitedKm: boolean;
    freeCancellation: boolean;
    totalCalculatedBrl: number;
    priceStatus: string;
  }>;
}

function fmtBRL(n: number) {
  return Number(n || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function fmtDate(iso?: string) {
  if (!iso) return "—";
  const parts = iso.slice(0, 10).split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
}

export default function PublicLogisticsProposalPage() {
  const params = useParams();
  const token = String(params?.token || "");

  const [proposal, setProposal] = useState<PublicProposalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedCode, setSelectedCode] = useState<string>("");
  const [approverName, setApproverName] = useState("");
  const [approverEmail, setApproverEmail] = useState("");
  const [clientNotes, setClientNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    fetch(`/api/logistics/proposal/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.proposal) {
          setError(data.error || "Proposta logística não encontrada.");
          return;
        }
        setProposal(data.proposal);
        setApproverName(data.proposal.customerName || "");
        const defaultCode =
          data.proposal.approvedScenarioCode ||
          data.proposal.recommendedCode ||
          data.proposal.scenarios?.[0]?.scenarioCode ||
          "";
        setSelectedCode(defaultCode);
      })
      .catch(() => setError("Erro ao carregar proposta logística."))
      .finally(() => setLoading(false));
  }, [token]);

  const handleApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCode || !proposal) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      const res = await fetch(`/api/logistics/proposal/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenarioCode: selectedCode,
          approverName,
          approverEmail,
          clientNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || "Não foi possível registrar sua aprovação.");
        return;
      }
      setProposal((prev) =>
        prev
          ? {
              ...prev,
              status: "APROVADO",
              approvedScenarioCode: data.approvedScenarioCode,
              approvedByName: data.approvedByName,
              approvedAt: data.approvedAt,
              clientNotes,
            }
          : prev
      );
    } catch {
      setSubmitError("Erro de conexão ao enviar aprovação.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-sm font-semibold text-slate-600">
          Carregando proposta logística Sing Viagens...
        </div>
      </div>
    );
  }

  if (error || !proposal) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-white border border-slate-200 p-8 text-center space-y-4 shadow-sm">
          <h1 className="text-lg font-extrabold text-slate-900">Proposta indisponível</h1>
          <p className="text-sm text-slate-600">{error || "Link inválido ou expirado."}</p>
          <Link
            href="/"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold"
          >
            Voltar para Sing Viagens
          </Link>
        </div>
      </div>
    );
  }

  const isApproved = Boolean(proposal.approvedScenarioCode);
  const selectedScenario =
    proposal.scenarios.find((s) => s.scenarioCode === selectedCode) || null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 pb-16">
      {/* Header */}
      <header className="bg-[#0B0F19] text-white border-b border-white/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-3">
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-emerald-400">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Sing Viagens &amp; Turismo • Proposta Logística Oficial</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold leading-tight">
            {proposal.title || proposal.eventName}
          </h1>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-blue-400" />
              {proposal.originCity} → {proposal.eventCity}
              {proposal.eventAddress ? ` (${proposal.eventAddress})` : ""}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-blue-400" />
              Ida: {fmtDate(proposal.departureDate)}
              {proposal.returnDate ? ` • Volta: ${fmtDate(proposal.returnDate)}` : ""}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              {proposal.passengersCount} passageiro(s)
              {proposal.specialBagsCount > 0
                ? ` • ${proposal.specialBagsCount} bagagem(ns) especial(is)`
                : ""}
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {isApproved && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-extrabold text-emerald-950">
                  Proposta Aprovada — Cenário {proposal.approvedScenarioCode}
                </h2>
                <p className="text-xs text-emerald-800 mt-0.5">
                  Aprovada online por <strong>{proposal.approvedByName}</strong>
                  {proposal.approvedAt ? ` em ${fmtDate(proposal.approvedAt)}` : ""}. Nossa equipe já recebeu o aviso para iniciar a emissão e reservas.
                </p>
              </div>
            </div>
            <a
              href="https://wa.me/5548991807905"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Falar no WhatsApp (48) 99180-7905</span>
            </a>
          </div>
        )}

        {/* Cenários Logísticos */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-slate-900">
              Cenários Logísticos Comparados
            </h2>
            <span className="text-xs text-slate-500">
              {isApproved
                ? "Cenário aprovado destacado abaixo"
                : "Selecione o cenário desejado para aprovar"}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {proposal.scenarios.map((sc) => {
              const isSelected = selectedCode === sc.scenarioCode;
              const isChosenApproved = proposal.approvedScenarioCode === sc.scenarioCode;
              return (
                <button
                  key={sc.id}
                  type="button"
                  disabled={isApproved}
                  onClick={() => setSelectedCode(sc.scenarioCode)}
                  className={`text-left rounded-2xl p-5 border transition bg-white shadow-xs space-y-3 ${
                    isChosenApproved
                      ? "border-emerald-500 ring-2 ring-emerald-500/30"
                      : isSelected
                      ? "border-blue-600 ring-2 ring-blue-600/25"
                      : "border-slate-200 hover:border-blue-400"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-bold">
                          Cenário {sc.scenarioCode}
                        </span>
                        {sc.isRecommended && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-extrabold uppercase">
                            Recomendado Sing
                          </span>
                        )}
                        {isChosenApproved && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold uppercase">
                            Aprovado ✓
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-extrabold text-slate-900 mt-1.5">
                        {sc.title}
                      </h3>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-black font-mono text-slate-900 tabular-nums">
                        {sc.totalCostBrl > 0 ? fmtBRL(sc.totalCostBrl) : "A confirmar"}
                      </div>
                      {sc.costPerPassengerBrl > 0 && (
                        <div className="text-[11px] text-slate-500 font-mono">
                          {fmtBRL(sc.costPerPassengerBrl)} / pessoa
                        </div>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{sc.summary}</p>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                    <div>
                      <span className="text-slate-400 block">Aéreo</span>
                      <strong className="font-mono text-slate-800">
                        {sc.airCostBrl > 0 ? fmtBRL(sc.airCostBrl) : "—"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Terrestre</span>
                      <strong className="font-mono text-slate-800">
                        {sc.groundCostBrl > 0 ? fmtBRL(sc.groundCostBrl) : "—"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Tempo est.</span>
                      <strong className="font-mono text-slate-800 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {Math.floor(sc.totalDurationMinutes / 60)}h{" "}
                        {sc.totalDurationMinutes % 60}m
                      </strong>
                    </div>
                  </div>

                  {sc.legs.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-slate-100">
                      {sc.legs.slice(0, 4).map((leg, i) => (
                        <div
                          key={i}
                          className="text-[11px] text-slate-600 flex items-center gap-1.5"
                        >
                          <Plane className="w-3 h-3 text-blue-500 shrink-0" />
                          <span className="truncate">
                            <strong>{leg.originLabel} → {leg.destinationLabel}</strong> ({leg.providerName} • {leg.vehicleOrFlight})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Hospedagem & Locação de Veículos (se houver) */}
        {(proposal.hotels.length > 0 || proposal.carRentals.length > 0) && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {proposal.hotels.length > 0 && (
              <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-indigo-600" />
                  <span>Hospedagem Cotada</span>
                </h3>
                <div className="space-y-2.5">
                  {proposal.hotels.map((h) => (
                    <div
                      key={h.id}
                      className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-start justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-extrabold text-slate-900">{h.hotelName}</div>
                        <div className="text-[11px] text-slate-500">
                          {h.roomsCount} quarto(s) {h.roomType} × {h.nightsCount} noite(s)
                          {h.breakfastIncluded ? " • c/ café da manhã" : ""}
                        </div>
                      </div>
                      <div className="font-mono font-black text-slate-900 shrink-0">
                        {fmtBRL(h.totalCalculatedBrl)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {proposal.carRentals.length > 0 && (
              <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Car className="w-4 h-4 text-blue-600" />
                  <span>Locação de Veículos</span>
                </h3>
                <div className="space-y-2.5">
                  {proposal.carRentals.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-start justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-extrabold text-slate-900">
                          {c.rentalAgency} • {c.vehicleCategory}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {c.vehiclesCount} veículo(s) × {c.daysCount} diária(s)
                          {c.unlimitedKm ? " • Km Livre" : ""}
                          {c.pickupLocation ? ` • ${c.pickupLocation}` : ""}
                        </div>
                      </div>
                      <div className="font-mono font-black text-slate-900 shrink-0">
                        {fmtBRL(c.totalCalculatedBrl)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Formulário de Aprovação Online */}
        {!isApproved && (
          <section className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-extrabold text-slate-900">
                Aprovar Proposta Online (1 Clique)
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              Ao aprovar, nossa equipe recebe a confirmação imediata para travar as tarifas e iniciar a emissão do{" "}
              <strong>
                {selectedScenario
                  ? `Cenário ${selectedScenario.scenarioCode} — ${selectedScenario.title} (${fmtBRL(
                      selectedScenario.totalCostBrl
                    )})`
                  : "cenário selecionado"}
              </strong>
              .
            </p>

            {submitError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-700">
                {submitError}
              </div>
            )}

            <form onSubmit={handleApprove} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Seu Nome Completo</label>
                <input
                  required
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                  placeholder="Ex: Produtor / Responsável pela Delegação"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Seu E-mail</label>
                <input
                  required
                  type="email"
                  value={approverEmail}
                  onChange={(e) => setApproverEmail(e.target.value)}
                  placeholder="voce@empresa.com.br"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">
                  Observações ou ajustes (opcional)
                </label>
                <textarea
                  rows={2}
                  value={clientNotes}
                  onChange={(e) => setClientNotes(e.target.value)}
                  placeholder="Ex: Confirmar horário do voo de ida, incluir hotel cotado, etc."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
                <a
                  href="https://wa.me/5548991807905"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Tirar dúvida no WhatsApp (48) 99180-7905</span>
                </a>
                <button
                  type="submit"
                  disabled={submitting || !selectedCode}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold shadow-sm disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {submitting
                      ? "Registrando aprovação..."
                      : `Aprovar Cenário ${selectedCode || ""}`}
                  </span>
                </button>
              </div>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
