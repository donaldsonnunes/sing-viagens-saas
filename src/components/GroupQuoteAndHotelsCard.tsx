"use client";

import React, { useState } from "react";
import { Building2, Users, CheckCircle2, Sparkles, MapPin, Send } from "lucide-react";

interface NearbyHotel {
  name: string;
  distanceToVenue: string;
  nightlyEstimateBrl: number;
  highlight: string;
}

interface GroupQuoteAndHotelsCardProps {
  eventTitle: string;
  venueName: string;
  city: string;
  destinationIata: string;
  suggestedDepartureDate: string;
  suggestedReturnDate: string;
  nearbyHotels: NearbyHotel[];
}

export function GroupQuoteAndHotelsCard({
  eventTitle,
  venueName,
  city,
  destinationIata,
  suggestedDepartureDate,
  suggestedReturnDate,
  nearbyHotels,
}: GroupQuoteAndHotelsCardProps) {
  const [leaderName, setLeaderName] = useState("");
  const [leaderEmail, setLeaderEmail] = useState("");
  const [leaderWhatsapp, setLeaderWhatsapp] = useState("");
  const [originIata, setOriginIata] = useState("GRU");
  const [passengersCount, setPassengersCount] = useState(4);
  const [needsHotel, setNeedsHotel] = useState(true);
  const [splitPaymentLink, setSplitPaymentLink] = useState(true);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_GROUP_QUOTE",
          leaderName,
          leaderEmail,
          leaderWhatsapp,
          eventOrDestination: eventTitle,
          originIata,
          destinationIata,
          departureDate: suggestedDepartureDate,
          returnDate: suggestedReturnDate,
          passengersCount,
          needsHotel,
          splitPaymentLink,
          notes,
        }),
      });
      if (res.ok) {
        setSubmitted(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Hospedagens Próximas à Arena (Fase 2) */}
      <div className="lg:col-span-5 rounded-3xl bg-white border border-zinc-200 p-6 sm:p-7 space-y-5 shadow-xs">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#BD9472]">
            <Building2 className="w-3.5 h-3.5" />
            <span>Hospedagens Próximas à Arena</span>
          </span>
          <h3 className="font-display text-xl font-extrabold text-[#09090B]">
            Onde ficar perto de {venueName}
          </h3>
          <p className="text-xs text-zinc-500">
            Curadoria de hotéis parceiros em {city} com logística otimizada para ida e volta do show.
          </p>
        </div>

        <div className="space-y-3">
          {nearbyHotels.map((hotel, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="font-display text-sm font-bold text-[#09090B]">
                  {hotel.name}
                </div>
                <span className="font-mono text-xs font-extrabold text-[#172C3B] shrink-0">
                  ~R$ {hotel.nightlyEstimateBrl.toLocaleString("pt-BR")}/noite
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-semibold">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{hotel.distanceToVenue}</span>
              </div>
              <p className="text-xs text-zinc-600">{hotel.highlight}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl bg-[#172C3B] text-[#E8E2D9] p-3.5 text-xs flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 text-[#BD9472] shrink-0" />
          <span>
            Marque <strong>Incluir hospedagem</strong> na cotação ao lado para receber o pacote Voo + Hotel com tarifa negociada.
          </span>
        </div>
      </div>

      {/* Cotação de Grupos & Excursões (4+ amigos) */}
      <div className="lg:col-span-7 rounded-3xl bg-[#09090B] text-white border border-[#BD9472]/35 p-6 sm:p-8 space-y-5 shadow-xl">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#BD9472]">
            <Users className="w-3.5 h-3.5" />
            <span>Grupos & Amigos (4+ Passageiros)</span>
          </span>
          <h3 className="font-display text-xl sm:text-2xl font-extrabold text-white">
            Vai com a turma para {eventTitle}? Peça cotação com link dividido
          </h3>
          <p className="text-xs text-zinc-400">
            Emitimos todos no mesmo voo com tarifa especial em grupo e opção de link individual de pagamento para cada amigo.
          </p>
        </div>

        {submitted ? (
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/40 p-6 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
            <h4 className="font-display text-lg font-bold text-white">
              Cotação de Grupo Recebida!
            </h4>
            <p className="text-xs text-zinc-300">
              Nosso especialista de grupos já recebeu os dados para {passengersCount} passageiros ({originIata} → {destinationIata}) e chamará no WhatsApp {leaderWhatsapp}.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Nome do organizador do grupo"
                value={leaderName}
                onChange={(e) => setLeaderName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#BD9472]"
              />
              <input
                type="email"
                required
                placeholder="E-mail de contato"
                value={leaderEmail}
                onChange={(e) => setLeaderEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#BD9472]"
              />
              <input
                type="text"
                required
                placeholder="WhatsApp (ex.: 11 99999-8888)"
                value={leaderWhatsapp}
                onChange={(e) => setLeaderWhatsapp(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#BD9472]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={3}
                  required
                  placeholder="Origem (GRU)"
                  value={originIata}
                  onChange={(e) => setOriginIata(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs font-mono text-white uppercase focus:outline-none focus:border-[#BD9472]"
                />
                <input
                  type="number"
                  min={4}
                  max={50}
                  value={passengersCount}
                  onChange={(e) => setPassengersCount(Math.max(4, Number(e.target.value)))}
                  className="w-full px-3 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs font-mono text-white focus:outline-none focus:border-[#BD9472]"
                  title="Quantidade de passageiros"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={needsHotel}
                  onChange={(e) => setNeedsHotel(e.target.checked)}
                  className="accent-[#BD9472]"
                />
                <span>Incluir hospedagem próxima à arena</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={splitPaymentLink}
                  onChange={(e) => setSplitPaymentLink(e.target.checked)}
                  className="accent-[#BD9472]"
                />
                <span>Quero link de pagamento dividido por pessoa</span>
              </label>
            </div>

            <textarea
              rows={2}
              placeholder="Observações (preferência de horário, bagagem ou setor do show)..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#BD9472]"
            />

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl bg-[#BD9472] text-[#09090B] font-extrabold text-xs hover:bg-[#D4AF8E] transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {submitting
                  ? "Enviando cotação..."
                  : `Solicitar Cotação para ${passengersCount} Passageiros`}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
