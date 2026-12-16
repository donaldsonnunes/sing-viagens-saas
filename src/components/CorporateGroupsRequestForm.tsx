"use client";

import React, { useState } from "react";
import {
  Building2,
  Bus,
  Calendar,
  CheckCircle2,
  MapPin,
  Music,
  Send,
  Sparkles,
  Users,
} from "lucide-react";

type RequestType = "BANDA" | "CORPORATIVO" | "GRUPO" | "EXCURSAO";

const REQUEST_TYPE_OPTIONS: Array<{
  value: RequestType;
  label: string;
  hint: string;
}> = [
  {
    value: "BANDA",
    label: "Atletas / Bandas / Equipes",
    hint: "Eventos esportivos, shows, turnês e equipamentos",
  },
  {
    value: "CORPORATIVO",
    label: "Viagem Corporativa",
    hint: "Equipes, feiras, convenções e clientes",
  },
  {
    value: "GRUPO",
    label: "Grupo de Amigos / Família",
    hint: "4+ passageiros no mesmo roteiro",
  },
  {
    value: "EXCURSAO",
    label: "Excursão / Caravana",
    hint: "Ônibus fretado, vans ou aéreo + transfer",
  },
];

function defaultDatePlus(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function CorporateGroupsRequestForm() {
  const [requestType, setRequestType] = useState<RequestType>("BANDA");
  const [leaderName, setLeaderName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [leaderWhatsapp, setLeaderWhatsapp] = useState("");
  const [leaderEmail, setLeaderEmail] = useState("");
  const [eventOrDestination, setEventOrDestination] = useState("");
  const [originCity, setOriginCity] = useState("");
  const [eventCity, setEventCity] = useState("");
  const [eventAddress, setEventAddress] = useState("");
  const [departureDate, setDepartureDate] = useState(() => defaultDatePlus(20));
  const [returnDate, setReturnDate] = useState(() => defaultDatePlus(22));
  const [eventArrivalDeadline, setEventArrivalDeadline] = useState("");
  const [passengersCount, setPassengersCount] = useState(12);
  const [checkedBagsCount, setCheckedBagsCount] = useState(12);
  const [specialBagsCount, setSpecialBagsCount] = useState(0);
  const [instrumentsNotes, setInstrumentsNotes] = useState("");
  const [needsGroundTransport, setNeedsGroundTransport] = useState(true);
  const [needsHotel, setNeedsHotel] = useState(false);
  const [splitPaymentLink, setSplitPaymentLink] = useState(false);
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [createdId, setCreatedId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_GROUP_QUOTE",
          requestType,
          leaderName,
          companyName,
          leaderWhatsapp,
          leaderEmail,
          eventOrDestination: eventOrDestination.trim() || eventCity.trim(),
          originCity,
          eventCity,
          eventAddress,
          departureDate,
          returnDate,
          eventArrivalDeadline: eventArrivalDeadline || null,
          passengersCount,
          checkedBagsCount,
          specialBagsCount,
          instrumentsNotes,
          needsGroundTransport,
          needsHotel,
          splitPaymentLink,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Não foi possível enviar sua solicitação.");
        return;
      }
      setCreatedId(data.quote?.id || "OK");
    } catch {
      setErrorMsg("Erro de conexão. Tente novamente ou fale no WhatsApp (48) 99180-7905.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="solicitar-logistica-grupo"
      className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-12"
    >
      <div className="rounded-3xl bg-[#0B0F19] text-white border border-indigo-500/30 p-6 sm:p-10 shadow-xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
          <div className="space-y-1.5 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/35 text-indigo-300 text-[11px] font-mono font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Solicitação Integrada ao Motor de Inteligência Logística</span>
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
              Solicite a Logística Completa para Atletas, Bandas, Grupos ou Empresas
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Preencha origem, local do show ou evento esportivo, datas e equipamentos. Nossa equipe compara automaticamente voos, aeroportos alternativos, vans, ônibus fretados, carros e hotéis — entregando a opção mais econômica e viável.
            </p>
          </div>
          <div className="rounded-2xl bg-white/5 border border-white/10 px-4 py-3 text-xs text-slate-300 space-y-1">
            <div className="font-bold text-emerald-400 flex items-center gap-1.5">
              <Bus className="w-4 h-4" />
              <span>Aéreo + Terrestre Integrados</span>
            </div>
            <div>• Aeroportos alternativos por raio</div>
            <div>• Capacidade de bagagens e instrumentos</div>
          </div>
        </div>

        {createdId ? (
          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/40 p-8 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <h3 className="text-xl font-extrabold text-white">
              Solicitação de Logística Recebida com Sucesso!
            </h3>
            <p className="text-sm text-slate-200 max-w-xl mx-auto">
              Protocolo <strong className="font-mono text-emerald-300">{createdId}</strong> já está na nossa central de Inteligência Logística para{" "}
              <strong>{passengersCount} passageiros</strong> ({originCity} → {eventCity}). Retornaremos no WhatsApp{" "}
              <strong>{leaderWhatsapp}</strong> com o comparativo completo de cenários.
            </p>
            <button
              type="button"
              onClick={() => {
                setCreatedId(null);
                setEventOrDestination("");
                setNotes("");
              }}
              className="mt-2 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-white text-slate-950 font-extrabold text-xs hover:bg-slate-100 transition"
            >
              Enviar outra solicitação
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {errorMsg && (
              <div className="rounded-xl bg-rose-500/20 border border-rose-400/50 px-4 py-3 text-xs font-bold text-rose-100">
                {errorMsg}
              </div>
            )}

            {/* Seletor de Perfil */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {REQUEST_TYPE_OPTIONS.map((opt) => {
                const active = requestType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRequestType(opt.value)}
                    className={`text-left rounded-xl p-3 border transition ${
                      active
                        ? "bg-indigo-600/30 border-indigo-400 text-white ring-1 ring-indigo-400/40"
                        : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <div className="text-xs font-extrabold">{opt.label}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{opt.hint}</div>
                  </button>
                );
              })}
            </div>

            {/* Dados do Responsável */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  Nome do Responsável *
                </label>
                <input
                  required
                  value={leaderName}
                  onChange={(e) => setLeaderName(e.target.value)}
                  placeholder="Seu nome completo"
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  Banda / Empresa / Grupo
                </label>
                <input
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Ex.: Banda XYZ ou Empresa ABC"
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  WhatsApp *
                </label>
                <input
                  required
                  value={leaderWhatsapp}
                  onChange={(e) => setLeaderWhatsapp(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  E-mail *
                </label>
                <input
                  type="email"
                  required
                  value={leaderEmail}
                  onChange={(e) => setLeaderEmail(e.target.value)}
                  placeholder="contato@empresa.com.br"
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                />
              </div>
            </div>

            {/* Origem, Cidade do Evento e Casa de Show / Local */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  <MapPin className="w-3 h-3 inline mr-1 text-indigo-400" />
                  Cidade de Saída *
                </label>
                <input
                  required
                  value={originCity}
                  onChange={(e) => setOriginCity(e.target.value)}
                  placeholder="Ex.: São Paulo, SP"
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  <MapPin className="w-3 h-3 inline mr-1 text-emerald-400" />
                  Cidade / UF do Evento *
                </label>
                <input
                  required
                  value={eventCity}
                  onChange={(e) => setEventCity(e.target.value)}
                  placeholder="Ex.: Barretos, SP ou Gramado, RS"
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  <Building2 className="w-3 h-3 inline mr-1 text-purple-400" />
                  Casa de Show / Arena / Local
                </label>
                <input
                  value={eventAddress}
                  onChange={(e) => setEventAddress(e.target.value)}
                  placeholder="Ex.: Parque do Peão, Espaço Unimed..."
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  Nome do Show / Evento
                </label>
                <input
                  value={eventOrDestination}
                  onChange={(e) => setEventOrDestination(e.target.value)}
                  placeholder="Ex.: Festa do Peão / Convenção 2027"
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                />
              </div>
            </div>

            {/* Datas, Prazo e Capacidade */}
            <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  <Calendar className="w-3 h-3 inline mr-1 text-indigo-400" />
                  Data Ida *
                </label>
                <input
                  type="date"
                  required
                  value={departureDate}
                  onChange={(e) => setDepartureDate(e.target.value)}
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2.5 text-white focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  Data Volta
                </label>
                <input
                  type="date"
                  value={returnDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2.5 text-white focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-slate-300 font-bold mb-1">
                  Prazo Máximo de Chegada no Local (Opcional)
                </label>
                <input
                  type="datetime-local"
                  value={eventArrivalDeadline}
                  onChange={(e) => setEventArrivalDeadline(e.target.value)}
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2.5 text-white focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  <Users className="w-3 h-3 inline mr-1 text-emerald-400" />
                  Passageiros *
                </label>
                <input
                  type="number"
                  min={2}
                  max={500}
                  required
                  value={passengersCount}
                  onChange={(e) =>
                    setPassengersCount(Math.max(2, Number(e.target.value) || 2))
                  }
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2.5 font-mono font-bold text-white focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  Malas / Especiais
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={0}
                    value={checkedBagsCount}
                    onChange={(e) =>
                      setCheckedBagsCount(Math.max(0, Number(e.target.value) || 0))
                    }
                    title="Malas despachadas"
                    className="w-full rounded-xl bg-white/10 border border-white/15 px-2 py-2.5 font-mono text-white"
                  />
                  <input
                    type="number"
                    min={0}
                    value={specialBagsCount}
                    onChange={(e) =>
                      setSpecialBagsCount(Math.max(0, Number(e.target.value) || 0))
                    }
                    title="Bagagens especiais"
                    className="w-full rounded-xl bg-white/10 border border-white/15 px-2 py-2.5 font-mono text-white"
                  />
                </div>
              </div>
            </div>

            {/* Instrumentos + Checkboxes */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  <Music className="w-3 h-3 inline mr-1 text-purple-400" />
                  Instrumentos, Equipamentos Esportivos ou Cases (se houver)
                </label>
                <input
                  value={instrumentsNotes}
                  onChange={(e) => setInstrumentsNotes(e.target.value)}
                  placeholder="Ex.: bikes, pranchas, tatames, bateria, racks de som..."
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  Observações Gerais
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Preferência de horário, centro de custo, notas adicionais..."
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="flex flex-wrap gap-4 text-xs text-slate-200">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={needsGroundTransport}
                    onChange={(e) => setNeedsGroundTransport(e.target.checked)}
                    className="accent-indigo-500"
                  />
                  <span>Incluir transporte terrestre (van, transfer, ônibus ou carro)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={needsHotel}
                    onChange={(e) => setNeedsHotel(e.target.checked)}
                    className="accent-indigo-500"
                  />
                  <span>Incluir hospedagem</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={splitPaymentLink}
                    onChange={(e) => setSplitPaymentLink(e.target.checked)}
                    className="accent-indigo-500"
                  />
                  <span>Pagamento dividido / faturado</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-extrabold text-xs sm:text-sm transition shadow-lg"
              >
                <Send className="w-4 h-4" />
                <span>
                  {submitting
                    ? "Enviando para Logística..."
                    : `Solicitar Logística para ${passengersCount} Passageiros`}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
