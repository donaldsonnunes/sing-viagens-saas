"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isSameCityAirports } from "@/data/airports";
import { findNearbyAlternativeAirports } from "@/lib/logistics/geoService";
import { AirportCombobox } from "@/components/AirportCombobox";
import {
  fetchVisitorGeoSuggestion,
  getAttributionSnapshot,
  getOrCreateVisitorId,
  trackSingEvent,
} from "@/lib/clientTracking";
import {
  Calendar,
  MapPin,
  Plane,
  BellRing,
  CheckCircle2,
  ArrowRight,
  Music,
  PlaneTakeoff,
  PlaneLanding,
  MessageCircle,
  Sparkles,
} from "lucide-react";

interface FeaturedShowCard {
  id: string;
  title: string;
  artistOrTour: string;
  venueName: string;
  city: string;
  destinationIata: string;
  eventDateLabel: string;
  suggestedDepartureDate: string;
  suggestedReturnDate: string;
  categoryBadge: string;
  imageUrl?: string;
  active?: boolean;
}

type EventCategoryFilter = "ALL" | "SHOWS" | "ESPORTIVOS" | "DIVERSOS";

function classifyEventCategory(show: FeaturedShowCard): Exclude<EventCategoryFilter, "ALL"> {
  const haystack = `${show.categoryBadge || ""} ${show.title || ""} ${show.artistOrTour || ""}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (
    /tenis|tennis|esport|atp|wta|itf|cbt|cosat|open|slam|bowl|cup|maratona|ironman|corrida|campeonato|torneio|f1|futebol|atleta|olimp|mundial|roland garros/.test(
      haystack
    )
  ) {
    return "ESPORTIVOS";
  }

  if (
    /show|festival|turne|musica|eletronic|rock|pop|lollapalooza|the town|coachella|tomorrowland|primavera|ultra|acl|palco|artista|banda|concert/.test(
      haystack
    )
  ) {
    return "SHOWS";
  }

  return "DIVERSOS";
}

function resolveShowImage(show: FeaturedShowCard, idx: number): string {
  const custom = String(show.imageUrl || "").trim();
  if (custom) return custom;
  const cat = classifyEventCategory(show);
  if (cat === "ESPORTIVOS") {
    const t = `${show.title} ${show.artistOrTour}`.toLowerCase();
    if (t.includes("juvenil") || t.includes("junior") || t.includes("banana") || t.includes("cbt") || t.includes("orange")) {
      return "/event-media/tennis-junior-tournament.jpg";
    }
    if (t.includes("saibro") || t.includes("rio open") || t.includes("roland")) {
      return "/event-media/tennis-clay-stadium.jpg";
    }
    return "/event-media/tennis-hard-court-night.jpg";
  }
  const code = String(show.destinationIata || "").toUpperCase();
  if (code === "GIG" || code === "SDU" || code === "RIO") {
    return "/event-media/rock-in-rio-gig.jpg";
  }
  if (code === "GRU" || code === "CGH" || code === "VCP" || code === "SAO") {
    return "/event-media/the-town-gru.jpg";
  }
  if (code === "LIS" || code === "OPO") {
    return "/event-media/rock-in-rio-lis.jpg";
  }
  if (code === "MIA" || code === "MCO" || code === "JFK") {
    return "/event-media/arenas-miami-mia.jpg";
  }
  const fallbacks = [
    "/event-media/rock-in-rio-gig.jpg",
    "/event-media/the-town-gru.jpg",
    "/event-media/rock-in-rio-lis.jpg",
    "/event-media/arenas-miami-mia.jpg",
    "/event-media/festival-electronic-stage.jpg",
  ];
  return fallbacks[idx % fallbacks.length];
}

function slugifyTitle(title: string): string {
  return String(title || "show")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function formatWhatsAppInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 11);
  if (digits.length > 6) {
    return `(${digits.slice(0, 2)}) ${digits.slice(
      2,
      digits.length === 11 ? 7 : 6
    )}-${digits.slice(digits.length === 11 ? 7 : 6)}`;
  }
  if (digits.length > 2) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  }
  return digits;
}

function shiftIsoDate(isoDate: string, daysDelta: number): string {
  const clean = String(isoDate || "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return "";
  const dt = new Date(`${clean}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return "";
  dt.setUTCDate(dt.getUTCDate() + daysDelta);
  return dt.toISOString().slice(0, 10);
}

function getBrowserOriginIata(fallbackIata: string): Promise<string> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      resolve(fallbackIata);
      return;
    }
    let settled = false;
    const finish = (iata: string) => {
      if (settled) return;
      settled = true;
      resolve(iata);
    };
    const safetyTimer = setTimeout(() => finish(fallbackIata), 5000);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(safetyTimer);
        const nearby = findNearbyAlternativeAirports(
          pos.coords.latitude,
          pos.coords.longitude,
          300,
          1
        );
        finish(nearby[0]?.iata || fallbackIata);
      },
      () => {
        clearTimeout(safetyTimer);
        finish(fallbackIata);
      },
      { enableHighAccuracy: false, timeout: 4500, maximumAge: 300000 }
    );
  });
}

export function PortalShowsAndAlertSection() {
  const router = useRouter();
  const [shows, setShows] = useState<FeaturedShowCard[]>([]);
  const [eventFilter, setEventFilter] = useState<EventCategoryFilter>("ALL");
  const [simulatingShowId, setSimulatingShowId] = useState<string | null>(null);
  const [showOrEventName, setShowOrEventName] = useState("");
  const [originIata, setOriginIata] = useState("");
  const [destinationIata, setDestinationIata] = useState("");
  const [targetDepartureDate, setTargetDepartureDate] = useState("");
  const [targetReturnDate, setTargetReturnDate] = useState("");
  const alertReturnDateRef = useRef<HTMLInputElement | null>(null);
  const [customerWhatsapp, setCustomerWhatsapp] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [alertSaved, setAlertSaved] = useState(false);
  const [alertError, setAlertError] = useState("");

  useEffect(() => {
    fetch("/api/portal", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.shows)) {
          const activeShows = data.shows.filter((s: any) => s.active !== false);
          setShows(activeShows);
        } else {
          setShows([]);
        }
      })
      .catch(() => setShows([]));

    // Pré-sugere a cidade de saída via GeoIP da Vercel se o campo estiver vazio
    fetchVisitorGeoSuggestion().then((geo) => {
      if (geo?.suggestedOriginIata) {
        setOriginIata((prev) => prev || geo.suggestedOriginIata);
      }
    });
  }, []);

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlertError("");
    const cleanShow = showOrEventName.trim();
    const cleanPhone = customerWhatsapp.trim();
    const cleanOrigin = originIata.trim().toUpperCase();
    const cleanDestination = destinationIata.trim().toUpperCase();
    const cleanDepDate = targetDepartureDate.trim();
    const cleanRetDate = targetReturnDate.trim();

    if (!cleanShow || !cleanOrigin || !cleanDestination || !cleanDepDate || !cleanPhone) {
      setAlertError(
        "Preencha o show/evento, cidade de origem, cidade de destino, data de ida e WhatsApp."
      );
      return;
    }

    if (isSameCityAirports(cleanOrigin, cleanDestination)) {
      setAlertError(
        "A cidade de destino não pode ser a mesma cidade de origem, mesmo em aeroportos diferentes."
      );
      return;
    }

    if (cleanRetDate && cleanRetDate < cleanDepDate) {
      setAlertError("A data de volta não pode ser anterior à data de ida.");
      return;
    }

    const fmtDate = (iso: string) => {
      const p = iso.split("-");
      return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso;
    };
    const formattedDateLabel = cleanRetDate
      ? `${fmtDate(cleanDepDate)} a ${fmtDate(cleanRetDate)}`
      : fmtDate(cleanDepDate);

    setSubmitting(true);
    setAlertSaved(false);
    try {
      const visitorId = getOrCreateVisitorId();
      const attr = getAttributionSnapshot();
      const res = await fetch("/api/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_PRICE_ALERT",
          customerName: "Fã Sing Turismo",
          customerWhatsapp: cleanPhone,
          customerEmail: "",
          showOrEventName: cleanShow,
          originIata: cleanOrigin,
          destinationIata: cleanDestination,
          targetMonthOrDate: formattedDateLabel,
          targetDepartureDate: cleanDepDate,
          targetReturnDate: cleanRetDate,
          visitorId,
          utmSource: attr.lastUtmSource || attr.firstUtmSource,
          utmMedium: attr.lastUtmMedium || attr.firstUtmMedium,
          utmCampaign: attr.lastUtmCampaign || attr.firstUtmCampaign,
          sourceContext: "homepage",
          lgpdWhatsappOptin: true,
        }),
      });
      if (res.ok) {
        setAlertSaved(true);
        setShowOrEventName("");
        trackSingEvent(
          "PRICE_ALERT_CREATED",
          {
            origin: cleanOrigin,
            destination: cleanDestination,
            departureDate: cleanDepDate,
            returnDate: cleanRetDate,
            showOrEventName: cleanShow,
            sourceContext: "homepage",
          },
          { customerWhatsapp: cleanPhone }
        );
      } else {
        const err = await res.json().catch(() => null);
        setAlertError(err?.error || "Não foi possível salvar seu alerta agora.");
      }
    } catch {
      setAlertError("Erro de conexão ao registrar o alerta.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSimulateEventFlight = async (show: FeaturedShowCard) => {
    setSimulatingShowId(show.id);
    try {
      const resolvedOrigin = await getBrowserOriginIata(originIata);
      const destIata = String(show.destinationIata || "").trim().toUpperCase().slice(0, 3);
      const safeOrigin =
        resolvedOrigin && (!destIata || !isSameCityAirports(resolvedOrigin, destIata))
          ? resolvedOrigin
          : "";

      const depMinus1 = shiftIsoDate(show.suggestedDepartureDate, -1);
      const retPlus1 = shiftIsoDate(
        show.suggestedReturnDate || show.suggestedDepartureDate,
        1
      );

      const params = new URLSearchParams();
      if (safeOrigin) params.set("origin", safeOrigin);
      if (destIata) params.set("destination", destIata);
      if (depMinus1) params.set("departureDate", depMinus1);
      if (retPlus1) params.set("returnDate", retPlus1);
      params.set("tripType", "ROUND_TRIP");

      router.push(`/pesquisa?${params.toString()}`);
    } finally {
      setSimulatingShowId(null);
    }
  };

  return (
    <div id="shows-agenda" className="scroll-mt-20">
      {/* 3. SEÇÃO "AGENDA DE SHOWS & DESTINOS CONECTADOS" — 100% DINÂMICA VIA SUPABASE (/admin → Shows & Cupons) */}
      {shows.length > 0 && (
        <section className="relative bg-[#0B0F19] text-white py-20 sm:py-24 overflow-hidden border-y border-white/10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 right-0 w-[560px] h-[560px] rounded-full opacity-20 blur-[130px]"
            style={{
              background:
                "radial-gradient(circle, rgba(168,85,247,0.55) 0%, rgba(236,72,153,0.3) 45%, transparent 75%)",
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-0 w-[520px] h-[520px] rounded-full opacity-20 blur-[130px]"
            style={{
              background:
                "radial-gradient(circle, rgba(37,99,235,0.55) 0%, rgba(79,70,229,0.25) 50%, transparent 75%)",
            }}
          />

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
              <div className="space-y-3 max-w-2xl">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gradient-to-r from-purple-600/25 to-fuchsia-600/25 border border-fuchsia-400/35 text-[11px] font-bold uppercase tracking-widest text-fuchsia-200">
                  <Music className="w-3.5 h-3.5 text-fuchsia-300" />
                  <span>Agenda de Shows, Eventos &amp; Destinos Conectados</span>
                </span>
                <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-white leading-[1.1]">
                  Os maiores palcos, arenas e eventos do mundo com voo pronto para embarcar
                </h2>
              </div>
              <p className="text-sm text-slate-400 max-w-md leading-relaxed">
                Simule passagens para shows, festivais e eventos esportivos com datas pensadas para chegar descansado e economizar frente às companhias aéreas.
              </p>
            </div>

            {/* Filtros por categoria: Todos | Shows & Festivais | Eventos Esportivos | Eventos Diversos */}
            {(() => {
              const counts = {
                ALL: shows.length,
                SHOWS: shows.filter((s) => classifyEventCategory(s) === "SHOWS").length,
                ESPORTIVOS: shows.filter((s) => classifyEventCategory(s) === "ESPORTIVOS").length,
                DIVERSOS: shows.filter((s) => classifyEventCategory(s) === "DIVERSOS").length,
              };
              const filteredShows =
                eventFilter === "ALL"
                  ? shows
                  : shows.filter((s) => classifyEventCategory(s) === eventFilter);
              const filterTabs: Array<{ key: EventCategoryFilter; label: string }> = [
                { key: "ALL", label: "Todos os Eventos" },
                { key: "SHOWS", label: "Shows & Festivais" },
                { key: "ESPORTIVOS", label: "Eventos Esportivos" },
                { key: "DIVERSOS", label: "Eventos Diversos" },
              ];

              const handleSimulateEventFlight = async (show: FeaturedShowCard) => {
    setSimulatingShowId(show.id);
    try {
      const resolvedOrigin = await getBrowserOriginIata(originIata);
      const destIata = String(show.destinationIata || "").trim().toUpperCase().slice(0, 3);
      const safeOrigin =
        resolvedOrigin && (!destIata || !isSameCityAirports(resolvedOrigin, destIata))
          ? resolvedOrigin
          : "";

      const depMinus1 = shiftIsoDate(show.suggestedDepartureDate, -1);
      const retPlus1 = shiftIsoDate(
        show.suggestedReturnDate || show.suggestedDepartureDate,
        1
      );

      const params = new URLSearchParams();
      if (safeOrigin) params.set("origin", safeOrigin);
      if (destIata) params.set("destination", destIata);
      if (depMinus1) params.set("departureDate", depMinus1);
      if (retPlus1) params.set("returnDate", retPlus1);
      params.set("tripType", "ROUND_TRIP");

      router.push(`/pesquisa?${params.toString()}`);
    } finally {
      setSimulatingShowId(null);
    }
  };

  return (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {filterTabs.map((tab) => {
                      const active = eventFilter === tab.key;
                      const handleSimulateEventFlight = async (show: FeaturedShowCard) => {
    setSimulatingShowId(show.id);
    try {
      const resolvedOrigin = await getBrowserOriginIata(originIata);
      const destIata = String(show.destinationIata || "").trim().toUpperCase().slice(0, 3);
      const safeOrigin =
        resolvedOrigin && (!destIata || !isSameCityAirports(resolvedOrigin, destIata))
          ? resolvedOrigin
          : "";

      const depMinus1 = shiftIsoDate(show.suggestedDepartureDate, -1);
      const retPlus1 = shiftIsoDate(
        show.suggestedReturnDate || show.suggestedDepartureDate,
        1
      );

      const params = new URLSearchParams();
      if (safeOrigin) params.set("origin", safeOrigin);
      if (destIata) params.set("destination", destIata);
      if (depMinus1) params.set("departureDate", depMinus1);
      if (retPlus1) params.set("returnDate", retPlus1);
      params.set("tripType", "ROUND_TRIP");

      router.push(`/pesquisa?${params.toString()}`);
    } finally {
      setSimulatingShowId(null);
    }
  };

  return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setEventFilter(tab.key)}
                          className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold border transition ${
                            active
                              ? "bg-[#2563EB] text-white border-[#3B82F6] shadow-[0_6px_20px_rgba(37,99,235,0.4)]"
                              : "bg-white/[0.05] text-slate-300 border-white/15 hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          <span>{tab.label}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                              active ? "bg-white/20 text-white" : "bg-white/10 text-slate-400"
                            }`}
                          >
                            {counts[tab.key]}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {filteredShows.length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-white/20 bg-white/[0.03] p-10 text-center space-y-3">
                      <p className="text-sm font-bold text-white">
                        Em breve novos eventos nesta categoria!
                      </p>
                      <p className="text-xs text-slate-400 max-w-md mx-auto">
                        Já tem um congresso, feira, formatura ou evento específico em mente? Cadastre seu alerta gratuito logo abaixo ou simule direto no buscador.
                      </p>
                      <button
                        type="button"
                        onClick={() => setEventFilter("ALL")}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white"
                      >
                        Ver todos os eventos
                      </button>
                    </div>
                  ) : (
                    <div
                      className={`grid grid-cols-1 gap-5 ${
                        filteredShows.length === 1
                          ? "max-w-md mx-auto"
                          : filteredShows.length === 2
                          ? "sm:grid-cols-2 max-w-3xl mx-auto"
                          : filteredShows.length === 3
                          ? "sm:grid-cols-2 lg:grid-cols-3"
                          : "sm:grid-cols-2 lg:grid-cols-4"
                      }`}
                    >
                      {filteredShows.map((show, idx) => (
                <div
                  key={show.id}
                  className="group relative rounded-3xl overflow-hidden bg-[#111827] border border-white/10 hover:border-[#3B82F6]/60 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.8)] transition-all duration-300 hover:-translate-y-1.5 flex flex-col justify-between min-h-[430px]"
                >
                  {/* Imagem atmosférica de show com overlay escuro */}
                  <div className="absolute inset-0">
                    <img
                      src={resolveShowImage(show, idx)}
                      alt={`${show.title} — ${show.city}`}
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (!img.dataset.fallbackApplied) {
                          img.dataset.fallbackApplied = "1";
                          img.src =
                            classifyEventCategory(show) === "ESPORTIVOS"
                              ? "/event-media/tennis-clay-stadium.jpg"
                              : "/event-media/rock-in-rio-gig.jpg";
                        }
                      }}
                      className="w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F19] via-[#0B0F19]/80 to-[#0B0F19]/30" />
                  </div>

                  {/* Topo do Card: Tag Roxo-Magenta + Badge Aeroporto */}
                  <div className="relative z-10 p-5 flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-gradient-to-r from-purple-600 to-fuchsia-600 text-white text-[10px] font-bold uppercase tracking-wider shadow-md">
                      {show.categoryBadge}
                    </span>
                    <span className="font-mono text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#0B0F19]/85 border border-white/15 text-blue-200 backdrop-blur-md">
                      Destino: {show.destinationIata}
                    </span>
                  </div>

                  {/* Conteúdo Inferior do Card */}
                  <div className="relative z-10 p-5 pt-20 space-y-4">
                    <div className="space-y-1.5">
                      <h3 className="font-display text-xl font-extrabold text-white leading-snug group-hover:text-blue-200 transition">
                        {show.title}
                      </h3>
                      <p className="text-xs font-semibold text-fuchsia-300">
                        {show.artistOrTour}
                      </p>
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-300 pt-2 border-t border-white/10">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                        <span className="truncate">{show.eventDateLabel}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-fuchsia-400 shrink-0" />
                        <span className="truncate">
                          {show.venueName} •{" "}
                          <strong className="text-white">{show.city}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2 pt-1">
                      <button
                        type="button"
                        disabled={simulatingShowId === show.id}
                        onClick={() => handleSimulateEventFlight(show)}
                        className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-70 text-white font-display font-bold text-xs shadow-[0_8px_24px_rgba(37,99,235,0.45)] transition-all"
                      >
                        <Plane className="w-3.5 h-3.5" />
                        <span>
                          {simulatingShowId === show.id
                            ? "Localizando sua cidade..."
                            : "Simular Voo para este Evento"}
                        </span>
                      </button>
                      <Link
                        href={`/shows/${slugifyTitle(show.title)}`}
                        className="w-full inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-semibold text-slate-300 hover:text-white transition"
                      >
                        <span>Ver guia do evento</span>
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                </div>
                      ))}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </section>
      )}

      {/* 4. MONITORAMENTO INTELIGENTE DE TARIFAS — ALERTA WHATSAPP COMPLETO E ENXUTO */}
      <section className="py-16 sm:py-20 bg-[#F8FAFC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="relative rounded-3xl bg-white border border-slate-200/90 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.1)] p-6 sm:p-8 lg:p-10">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden"
            >
              <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full opacity-15 blur-3xl bg-gradient-to-br from-[#2563EB] to-[#10B981]" />
            </div>

            <div className="relative z-10 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold uppercase tracking-wider">
                    <BellRing className="w-3.5 h-3.5 text-[#10B981]" />
                    <span>Monitoramento Inteligente de Tarifas</span>
                  </div>
                  <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight">
                    Avisa no WhatsApp quando a passagem do seu evento cair de preço
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-slate-500 max-w-md">
                  Informe o show, competição ou evento, origem e destino, datas de ida e volta e seu WhatsApp — monitoramos a tarifa diariamente e avisamos na melhor janela.
                </p>
              </div>

              {alertSaved ? (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="w-8 h-8 text-[#10B981] shrink-0" />
                    <div>
                      <div className="font-display text-sm sm:text-base font-extrabold text-[#0F172A]">
                        Alerta Gratuito Ativado!
                      </div>
                      <p className="text-xs text-slate-600">
                        Monitorando{" "}
                        <strong>
                          {originIata} → {destinationIata}
                        </strong>{" "}
                        nas datas informadas. Assim que a tarifa baixar, avisaremos no WhatsApp{" "}
                        <strong className="tabular-nums">{customerWhatsapp}</strong>.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAlertSaved(false)}
                    className="px-4 py-2 rounded-xl bg-[#0B0F19] text-white text-xs font-bold hover:bg-[#1E293B] transition shrink-0"
                  >
                    Criar Outro Alerta
                  </button>
                </div>
              ) : (
                <form onSubmit={handleCreateAlert} className="space-y-3">
                  {/* Linha 1: Show/Artista + Cidade de Origem + Cidade de Destino */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                        Qual Show, Evento, Competição ou Destino? *
                      </label>
                      <div className="flex items-center gap-2 rounded-xl bg-[#F8FAFC] border border-slate-200 focus-within:border-[#2563EB] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#2563EB]/15 px-3.5 py-2.5 transition">
                        <Sparkles className="w-4 h-4 text-purple-500 shrink-0" />
                        <input
                          type="text"
                          required
                          value={showOrEventName}
                          onChange={(e) => setShowOrEventName(e.target.value)}
                          placeholder="Ex: Rock in Rio, Maratona, Campeonato, Coldplay..."
                          className="w-full bg-transparent text-xs sm:text-sm font-semibold text-[#0F172A] placeholder:text-slate-400 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                        Cidade de Origem *
                      </label>
                      <AirportCombobox
                        label="Cidade de Origem"
                        placeholder="Ex: São Paulo, BH, Florianópolis..."
                        value={originIata}
                        onChange={(iata) => {
                          setOriginIata(iata);
                          if (destinationIata && isSameCityAirports(iata, destinationIata)) {
                            setDestinationIata("");
                          }
                        }}
                        excludeSameCityAs={destinationIata}
                        variant="compact"
                        icon={<PlaneTakeoff className="w-4 h-4" />}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                        Cidade de Destino (Show) *
                      </label>
                      <AirportCombobox
                        label="Cidade de Destino"
                        placeholder="Ex: Rio de Janeiro, Lisboa, Miami..."
                        value={destinationIata}
                        onChange={(iata) => {
                          setDestinationIata(iata);
                          if (originIata && isSameCityAirports(originIata, iata)) {
                            setOriginIata("");
                          }
                        }}
                        excludeSameCityAs={originIata}
                        variant="compact"
                        icon={<PlaneLanding className="w-4 h-4" />}
                      />
                    </div>
                  </div>

                  {/* Linha 2: Data de Ida + Data de Volta + WhatsApp + Botão CTA */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[0.9fr_0.9fr_1.1fr_auto] gap-3 items-end">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                        Data de Ida *
                      </label>
                      <div className="flex items-center gap-2 rounded-xl bg-[#F8FAFC] border border-slate-200 focus-within:border-[#2563EB] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#2563EB]/15 px-3.5 py-2.5 transition">
                        <Calendar className="w-4 h-4 text-[#2563EB] shrink-0" />
                        <input
                          type="date"
                          required
                          value={targetDepartureDate}
                          onChange={(e) => {
                            const next = e.target.value;
                            setTargetDepartureDate(next);
                            if (/^\d{4}-\d{2}-\d{2}$/.test(next)) {
                              if (!targetReturnDate || targetReturnDate <= next) {
                                const plus1 = shiftIsoDate(next, 1);
                                if (plus1) setTargetReturnDate(plus1);
                              }
                              setTimeout(() => {
                                const el = alertReturnDateRef.current;
                                if (el) {
                                  el.focus();
                                  try {
                                    (el as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                                  } catch {
                                    // ignora se navegador bloquear
                                  }
                                }
                              }, 60);
                            }
                          }}
                          className="w-full min-w-0 bg-transparent font-mono text-xs font-bold text-[#0F172A] focus:outline-none tabular-nums"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                        Data de Volta{" "}
                        <span className="font-normal text-slate-400">(opcional)</span>
                      </label>
                      <div className="flex items-center gap-2 rounded-xl bg-[#F8FAFC] border border-slate-200 focus-within:border-[#2563EB] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#2563EB]/15 px-3.5 py-2.5 transition">
                        <Calendar className="w-4 h-4 text-[#2563EB] shrink-0" />
                        <input
                          ref={alertReturnDateRef}
                          type="date"
                          min={targetDepartureDate || undefined}
                          value={targetReturnDate}
                          onChange={(e) => setTargetReturnDate(e.target.value)}
                          className="w-full min-w-0 bg-transparent font-mono text-xs font-bold text-[#0F172A] focus:outline-none tabular-nums"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                        Seu WhatsApp *
                      </label>
                      <div className="flex items-center gap-2 rounded-xl bg-[#F8FAFC] border border-slate-200 focus-within:border-[#2563EB] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#2563EB]/15 px-3.5 py-2.5 transition">
                        <MessageCircle className="w-4 h-4 text-[#10B981] shrink-0" />
                        <input
                          type="text"
                          required
                          value={customerWhatsapp}
                          onChange={(e) =>
                            setCustomerWhatsapp(formatWhatsAppInput(e.target.value))
                          }
                          placeholder="(48) 99180-7905"
                          className="w-full bg-transparent text-xs sm:text-sm font-semibold text-[#0F172A] placeholder:text-slate-400 focus:outline-none tabular-nums"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="sm:col-span-2 lg:col-span-1 h-[46px] px-6 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white font-display font-bold text-xs sm:text-sm shadow-[0_8px_24px_rgba(16,185,129,0.35)] transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60"
                    >
                      <BellRing className="w-4 h-4" />
                      <span>{submitting ? "Ativando..." : "Ativar Alerta Gratuito"}</span>
                    </button>
                  </div>
                </form>
              )}

              <p className="text-[11px] text-slate-400">
                As datas de ida e volta são preenchidas e confirmadas pelo próprio viajante, pois programações de eventos podem sofrer alterações. Ao ativar, você autoriza o envio automático de alertas desta rota pelo WhatsApp Oficial Sing Turismo (LGPD).
              </p>

              {alertError && (
                <div className="text-xs font-semibold text-red-600">{alertError}</div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
