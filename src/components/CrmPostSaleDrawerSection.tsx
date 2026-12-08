"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";
import {
  ALL_POST_SALE_EVENT_TYPES,
  computeAdjustedOrderFinancials,
  POST_SALE_EVENT_META,
  type PostSaleEventItem,
  type PostSaleEventType,
} from "@/lib/postSaleAdjustments";

export interface CrmPostSaleDemandInput {
  id: string;
  pnr: string;
  finalAmountBrl: number;
  singTotalPrice: number;
  milesPurchaseAmountBrl?: number | null;
  milesCostTotal?: number;
  postSaleEvents?: PostSaleEventItem[];
  clientExtraFeeBrl?: number;
  clientRefundBrl?: number;
  supplierAdjustmentBrl?: number;
  paymentConfirmedWaSentAt?: string | null;
  ticketIssuedWaSentAt?: string | null;
  checkinReminderSentAt?: string | null;
  postTripNpsSentAt?: string | null;
}

interface CrmPostSaleDrawerSectionProps {
  demand: CrmPostSaleDemandInput;
  onDemandUpdated: (updatedDemand: any) => void;
}

function fmtBrl(val: number): string {
  return Number(val || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function fmtShortDt(iso?: string | null): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function CrmPostSaleDrawerSection({
  demand,
  onDemandUpdated,
}: CrmPostSaleDrawerSectionProps) {
  const [sendingStage, setSendingStage] = useState<string | null>(null);
  const [waFeedback, setWaFeedback] = useState<{
    message: string;
    deepLink?: string;
    ok: boolean;
  } | null>(null);

  const [showEventForm, setShowEventForm] = useState(false);
  const [eventType, setEventType] = useState<PostSaleEventType>("REMARCACAO");
  const [description, setDescription] = useState("");
  const [clientExtraFee, setClientExtraFee] = useState("");
  const [clientRefund, setClientRefund] = useState("");
  const [supplierAdjustment, setSupplierAdjustment] = useState("");
  const [newPnr, setNewPnr] = useState("");
  const [newDepartureDate, setNewDepartureDate] = useState("");
  const [newReturnDate, setNewReturnDate] = useState("");
  const [newFlightCode, setNewFlightCode] = useState("");
  const [savingEvent, setSavingEvent] = useState(false);
  const [eventFeedback, setEventFeedback] = useState("");

  const adjusted = computeAdjustedOrderFinancials(demand);
  const events: PostSaleEventItem[] = Array.isArray(demand.postSaleEvents)
    ? demand.postSaleEvents
    : [];

  const handleSendPostSaleStage = async (
    stage: "PAYMENT_CONFIRMED" | "TICKET_ISSUED" | "POST_TRIP_NPS"
  ) => {
    setSendingStage(stage);
    setWaFeedback(null);
    try {
      const res = await fetch("/api/admin/demands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SEND_POST_SALE_WHATSAPP",
          orderId: demand.id,
          stage,
          markSent: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWaFeedback({
          ok: false,
          message: data?.error || "Não foi possível disparar a mensagem.",
        });
        return;
      }
      if (data.demand) {
        onDemandUpdated(data.demand);
      }
      const wa = data.postSaleWhatsApp;
      if (wa?.sent) {
        setWaFeedback({
          ok: true,
          message: `Disparado automaticamente via ${wa.provider} para ${wa.targetPhone}!`,
        });
      } else {
        setWaFeedback({
          ok: true,
          message:
            "Meta Cloud API ainda não ativa — clique no botão ao lado para abrir a mensagem pronta no WhatsApp:",
          deepLink: wa?.whatsappDeepLink || "",
        });
      }
    } catch {
      setWaFeedback({ ok: false, message: "Erro de conexão ao acionar pós-venda." });
    } finally {
      setSendingStage(null);
    }
  };

  const handleSavePostSaleEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEvent(true);
    setEventFeedback("");
    try {
      const res = await fetch("/api/admin/demands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RECORD_POST_SALE_EVENT",
          orderId: demand.id,
          eventType,
          description: description.trim(),
          clientExtraFeeBrl: Number(clientExtraFee.replace(",", ".") || 0),
          clientRefundBrl: Number(clientRefund.replace(",", ".") || 0),
          supplierAdjustmentBrl: Number(supplierAdjustment.replace(",", ".") || 0),
          newPnr: newPnr.trim().toUpperCase(),
          newDepartureDate: newDepartureDate.trim(),
          newReturnDate: newReturnDate.trim(),
          newFlightCode: newFlightCode.trim().toUpperCase(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEventFeedback(data?.error || "Não foi possível salvar a ocorrência.");
        return;
      }
      if (data.demand) {
        onDemandUpdated(data.demand);
      }
      setDescription("");
      setClientExtraFee("");
      setClientRefund("");
      setSupplierAdjustment("");
      setNewPnr("");
      setNewDepartureDate("");
      setNewReturnDate("");
      setNewFlightCode("");
      setShowEventForm(false);
      setEventFeedback("✓ Ocorrência registrada e Lucro Líquido Real recalculado!");
    } catch {
      setEventFeedback("Erro de conexão ao registrar ocorrência.");
    } finally {
      setSavingEvent(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 4A. AUTOMAÇÃO DE PÓS-VENDA VIA WHATSAPP OFICIAL (META CLOUD API) */}
      <div className="rounded-2xl bg-white border border-emerald-200/90 p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
            <MessageCircle className="w-4 h-4 text-emerald-600" />
            <span>4. Pós-Venda Automático (WhatsApp Oficial Meta)</span>
          </div>
          <span className="text-[10px] font-semibold text-slate-500">
            Dispara sozinho no Webhook/CRM/Cron ou 1-clique manual
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          {[
            {
              key: "PAYMENT_CONFIRMED" as const,
              label: "1. PIX / Cartão Confirmado",
              sentAt: demand.paymentConfirmedWaSentAt,
              canTrigger: true,
            },
            {
              key: "TICKET_ISSUED" as const,
              label: "2. Bilhete / PNR Emitido",
              sentAt: demand.ticketIssuedWaSentAt,
              canTrigger: true,
            },
            {
              key: "CHECKIN" as const,
              label: "3. Lembrete Check-in (48h/24h)",
              sentAt: demand.checkinReminderSentAt,
              canTrigger: false,
            },
            {
              key: "POST_TRIP_NPS" as const,
              label: "4. Pós-Viagem (+2d NPS + Cupom)",
              sentAt: demand.postTripNpsSentAt,
              canTrigger: true,
            },
          ].map((item) => (
            <div
              key={item.key}
              className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
                item.sentAt
                  ? "bg-emerald-50/70 border-emerald-200"
                  : "bg-slate-50 border-slate-200"
              }`}
            >
              <div className="min-w-0">
                <div className="font-bold text-[#0B0F19] truncate">{item.label}</div>
                <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1">
                  {item.sentAt ? (
                    <>
                      <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span className="text-emerald-700 font-semibold">
                        Enviado em {fmtShortDt(item.sentAt)}
                      </span>
                    </>
                  ) : (
                    <span>
                      {item.canTrigger
                        ? "Aguardando marco automático"
                        : "Cron diário 10h BRT"}
                    </span>
                  )}
                </div>
              </div>
              {item.canTrigger && item.key !== "CHECKIN" && (
                <button
                  type="button"
                  disabled={sendingStage === item.key}
                  onClick={() => handleSendPostSaleStage(item.key)}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-extrabold transition disabled:opacity-60"
                >
                  <Send className="w-3 h-3" />
                  <span>
                    {sendingStage === item.key
                      ? "..."
                      : item.sentAt
                      ? "Reenviar"
                      : "Enviar"}
                  </span>
                </button>
              )}
            </div>
          ))}
        </div>

        {waFeedback && (
          <div
            className={`rounded-xl px-3 py-2.5 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
              waFeedback.ok
                ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
                : "bg-red-50 border border-red-200 text-red-700"
            }`}
          >
            <span>{waFeedback.message}</span>
            {waFeedback.deepLink && (
              <a
                href={waFeedback.deepLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px] hover:bg-emerald-700"
              >
                <span>Abrir no WhatsApp</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}
      </div>

      {/* 4B. PÓS-EMISSÃO: REMARCAÇÃO, ALTERAÇÃO DE MALHA E REEMBOLSO PARCIAL */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#172C3B] flex items-center gap-1.5">
            <RefreshCw className="w-4 h-4 text-[#2563EB]" />
            <span>5. Pós-Emissão: Remarcação, Alteração de Malha &amp; Reembolso Parcial</span>
          </div>
          <button
            type="button"
            onClick={() => setShowEventForm((prev) => !prev)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-extrabold transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showEventForm ? "Fechar Formulário" : "Registrar Ocorrência"}</span>
          </button>
        </div>

        {/* Resumo Financeiro Real Ajustado */}
        <div className="grid grid-cols-3 gap-2.5 text-xs">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500">
              Receita Líquida
            </div>
            <div className="font-mono text-sm font-black text-[#0B0F19] mt-0.5 tabular-nums">
              {fmtBrl(adjusted.netRevenueBrl)}
            </div>
            {(adjusted.clientExtraFeeBrl > 0 || adjusted.clientRefundBrl > 0) && (
              <div className="text-[10px] text-slate-500 mt-0.5">
                {adjusted.clientExtraFeeBrl > 0 && `+${fmtBrl(adjusted.clientExtraFeeBrl)} `}
                {adjusted.clientRefundBrl > 0 && `-${fmtBrl(adjusted.clientRefundBrl)}`}
              </div>
            )}
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500">
              Custo Líquido Milhas
            </div>
            <div className="font-mono text-sm font-black text-slate-800 mt-0.5 tabular-nums">
              {fmtBrl(adjusted.netMilesCostBrl)}
            </div>
            {adjusted.supplierAdjustmentBrl !== 0 && (
              <div className="text-[10px] text-slate-500 mt-0.5">
                Ajuste: {adjusted.supplierAdjustmentBrl > 0 ? "+" : ""}
                {fmtBrl(adjusted.supplierAdjustmentBrl)}
              </div>
            )}
          </div>

          <div
            className={`rounded-xl border p-3 ${
              adjusted.netProfitBrl >= 0
                ? "bg-emerald-50/80 border-emerald-200"
                : "bg-red-50 border-red-200"
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-emerald-800">
              Lucro Líquido Real
            </div>
            <div
              className={`font-mono text-sm font-black mt-0.5 tabular-nums ${
                adjusted.netProfitBrl >= 0 ? "text-emerald-700" : "text-red-700"
              }`}
            >
              {fmtBrl(adjusted.netProfitBrl)}
            </div>
          </div>
        </div>

        {showEventForm && (
          <form
            onSubmit={handleSavePostSaleEvent}
            className="rounded-xl bg-[#F8FAFC] border border-blue-200 p-4 space-y-3 text-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Tipo de Ocorrência *
                </label>
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as PostSaleEventType)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#0B0F19]"
                >
                  {ALL_POST_SALE_EVENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {POST_SALE_EVENT_META[t].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Taxa / Diferença Cobrada do Cliente (+R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={clientExtraFee}
                  onChange={(e) => setClientExtraFee(e.target.value)}
                  placeholder="0,00"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Estorno / Reembolso Devolvido ao Cliente (-R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={clientRefund}
                  onChange={(e) => setClientRefund(e.target.value)}
                  placeholder="0,00"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Ajuste Fornecedor (+custo extra / -estorno recebido)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={supplierAdjustment}
                  onChange={(e) => setSupplierAdjustment(e.target.value)}
                  placeholder="Ex.: -450 ou 180"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="text"
                value={newPnr}
                onChange={(e) => setNewPnr(e.target.value.toUpperCase())}
                placeholder="Novo PNR (opcional)"
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs uppercase"
              />
              <input
                type="text"
                value={newFlightCode}
                onChange={(e) => setNewFlightCode(e.target.value.toUpperCase())}
                placeholder="Novo Voo (ex: LA3420)"
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs uppercase"
              />
              <input
                type="date"
                value={newDepartureDate}
                onChange={(e) => setNewDepartureDate(e.target.value)}
                title="Nova data de ida (opcional)"
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs"
              />
              <input
                type="date"
                value={newReturnDate}
                onChange={(e) => setNewReturnDate(e.target.value)}
                title="Nova data de volta (opcional)"
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs"
              />
            </div>

            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descreva o motivo (ex.: Cia alterou horário em 2h, reacomodação gratuita no voo LA3420 / Cliente pediu reembolso parcial com retenção de multa)..."
              className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs"
            />

            <button
              type="submit"
              disabled={savingEvent}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B0F19] hover:bg-[#1E293B] text-white text-xs font-extrabold transition disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {savingEvent
                  ? "Salvando e Recalculando..."
                  : "Salvar Ocorrência & Recalcular Financeiro"}
              </span>
            </button>
          </form>
        )}

        {eventFeedback && (
          <div
            className={`rounded-lg px-3 py-2 text-xs font-bold ${
              eventFeedback.startsWith("✓")
                ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
                : "bg-red-50 border border-red-200 text-red-700"
            }`}
          >
            {eventFeedback}
          </div>
        )}

        {events.length > 0 ? (
          <div className="space-y-2">
            {events.map((ev) => {
              const meta = POST_SALE_EVENT_META[ev.type] || POST_SALE_EVENT_META.REMARCACAO;
              return (
                <div
                  key={ev.id}
                  className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.badgeClass}`}
                    >
                      {meta.shortLabel}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {fmtShortDt(ev.at)} • {ev.actorName || ev.actorEmail}
                    </span>
                  </div>
                  <div className="text-slate-700 font-medium">{ev.description}</div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                    {ev.clientExtraFeeBrl > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                        +{fmtBrl(ev.clientExtraFeeBrl)} cliente
                      </span>
                    )}
                    {ev.clientRefundBrl > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                        -{fmtBrl(ev.clientRefundBrl)} estorno cliente
                      </span>
                    )}
                    {ev.supplierAdjustmentBrl !== 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-bold">
                        Fornecedor: {ev.supplierAdjustmentBrl > 0 ? "+" : ""}
                        {fmtBrl(ev.supplierAdjustmentBrl)}
                      </span>
                    )}
                    {ev.newPnr && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-bold">
                        Novo PNR: {ev.newPnr}
                      </span>
                    )}
                    {ev.newFlightCode && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-bold">
                        Voo: {ev.newFlightCode}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-slate-300" />
            <span>
              Nenhuma remarcação, alteração de malha ou reembolso parcial registrado nesta emissão.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
