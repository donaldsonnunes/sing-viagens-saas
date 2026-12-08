"use client";

import React, { useEffect, useState } from "react";
import { BellRing, CheckCircle2, MessageCircle, Sparkles } from "lucide-react";
import {
  getAttributionSnapshot,
  getOrCreateVisitorId,
  trackSingEvent,
} from "@/lib/clientTracking";

interface QuickSearchPriceAlertBannerProps {
  originIata: string;
  destinationIata: string;
  departureDate: string;
  returnDate?: string;
  lowestOfferPriceBrl?: number | null;
  cabinClass?: string;
}

function formatBrDate(iso?: string): string {
  if (!iso) return "";
  const parts = iso.split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
}

function formatWhatsApp(raw: string): string {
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

export function QuickSearchPriceAlertBanner({
  originIata,
  destinationIata,
  departureDate,
  returnDate,
  lowestOfferPriceBrl,
  cabinClass,
}: QuickSearchPriceAlertBannerProps) {
  const [whatsapp, setWhatsapp] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem("sing_user");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.name) setCustomerName(String(parsed.name));
        if (parsed?.email) setCustomerEmail(String(parsed.email));
        if (parsed?.phone) setWhatsapp(formatWhatsApp(String(parsed.phone)));
      }
    } catch {
      // ignore storage error
    }
  }, []);

  // Reset saved state if user changes searched route/date
  useEffect(() => {
    setSaved(false);
    setError("");
  }, [originIata, destinationIata, departureDate, returnDate]);

  if (!originIata || !destinationIata || !departureDate) {
    return null;
  }

  const datesLabel = returnDate
    ? `${formatBrDate(departureDate)} a ${formatBrDate(returnDate)}`
    : formatBrDate(departureDate);

  const handleQuickAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const digits = whatsapp.replace(/\D/g, "");
    if (digits.length < 10) {
      setError("Informe um WhatsApp válido com DDD (ex.: (11) 99800-7464).");
      return;
    }

    setSaving(true);
    try {
      const visitorId = getOrCreateVisitorId();
      const attr = getAttributionSnapshot();
      const eventLabel = `Rota ${originIata} → ${destinationIata}${
        cabinClass === "BUSINESS" ? " (Classe Executiva)" : ""
      }`;

      const res = await fetch("/api/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_PRICE_ALERT",
          customerName: customerName || "Viajante Sing Turismo",
          customerWhatsapp: whatsapp.trim(),
          customerEmail,
          showOrEventName: eventLabel,
          originIata,
          destinationIata,
          targetMonthOrDate: datesLabel,
          targetDepartureDate: departureDate,
          targetReturnDate: returnDate || "",
          visitorId,
          utmSource: attr.lastUtmSource || attr.firstUtmSource,
          utmMedium: attr.lastUtmMedium || attr.firstUtmMedium,
          utmCampaign: attr.lastUtmCampaign || attr.firstUtmCampaign,
          sourceContext: "search_results",
          targetMaxPrice: lowestOfferPriceBrl || null,
          lgpdWhatsappOptin: true,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error || "Não foi possível ativar o alerta agora.");
        return;
      }

      setSaved(true);
      trackSingEvent(
        "PRICE_ALERT_CREATED",
        {
          origin: originIata,
          destination: destinationIata,
          departureDate,
          returnDate: returnDate || "",
          showOrEventName: eventLabel,
          sourceContext: "search_results",
          targetMaxPrice: lowestOfferPriceBrl || undefined,
          cabinClass,
        },
        {
          customerName: customerName || "Viajante Sing Turismo",
          userEmail: customerEmail,
          customerWhatsapp: whatsapp.trim(),
        }
      );
    } catch {
      setError("Erro de conexão ao registrar alerta.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl bg-gradient-to-r from-[#ECFDF5] via-white to-[#EFF6FF] border border-emerald-200/90 p-4 sm:p-5 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Alerta 1-Clique no WhatsApp</span>
          </div>
          <div className="text-sm sm:text-base font-extrabold text-[#0B0F19]">
            Quer ser avisado se{" "}
            <span className="font-mono text-[#2563EB]">
              {originIata} → {destinationIata}
            </span>{" "}
            ({datesLabel}) baixar de preço?
          </div>
          <p className="text-xs text-slate-600">
            {lowestOfferPriceBrl && lowestOfferPriceBrl > 0 ? (
              <>
                Monitoramos esta rota diariamente e enviamos alerta automático se aparecer tarifa abaixo de{" "}
                <strong className="text-emerald-700 tabular-nums">
                  {lowestOfferPriceBrl.toLocaleString("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                    maximumFractionDigits: 0,
                  })}
                </strong>
                .
              </>
            ) : (
              "Já preenchemos sua rota e datas. Informe apenas seu WhatsApp para monitorarmos diariamente sem custo."
            )}
          </p>
        </div>

        {saved ? (
          <div className="inline-flex items-center gap-2.5 px-4 py-3 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-xs shrink-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Alerta ativado para {originIata} → {destinationIata}! Avisaremos no WhatsApp.
            </span>
          </div>
        ) : (
          <form
            onSubmit={handleQuickAlert}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0"
          >
            <div className="flex items-center gap-2 rounded-xl bg-white border border-slate-200 focus-within:border-emerald-500 focus-within:ring-4 focus-within:ring-emerald-500/15 px-3 py-2.5 transition min-w-[210px]">
              <MessageCircle className="w-4 h-4 text-[#10B981] shrink-0" />
              <input
                type="text"
                required
                value={whatsapp}
                onChange={(e) => setWhatsapp(formatWhatsApp(e.target.value))}
                placeholder="(11) 99800-7464"
                aria-label="Seu WhatsApp para alerta de tarifa"
                className="w-full bg-transparent text-xs sm:text-sm font-semibold text-[#0F172A] placeholder:text-slate-400 focus:outline-none tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white font-bold text-xs sm:text-sm shadow-xs transition whitespace-nowrap disabled:opacity-60"
            >
              <BellRing className="w-4 h-4" />
              <span>{saving ? "Ativando..." : "Monitorar Rota"}</span>
            </button>
          </form>
        )}
      </div>

      {error && <div className="mt-2 text-xs font-semibold text-red-600">{error}</div>}
      {!saved && (
        <p className="mt-2 text-[10px] text-slate-500">
          Ao ativar, você autoriza o recebimento de avisos de tarifa desta rota via WhatsApp Oficial Sing Turismo (LGPD). Cancelamento a qualquer momento.
        </p>
      )}
    </div>
  );
}
