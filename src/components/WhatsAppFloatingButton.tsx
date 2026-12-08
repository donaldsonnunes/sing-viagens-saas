"use client";

import React from "react";
import { MessageCircle } from "lucide-react";
import { trackSingEvent } from "@/lib/clientTracking";

export function WhatsAppFloatingButton() {
  const message = encodeURIComponent(
    "Olá! Estou no portal da Sing Viagens e gostaria de cotar passagens aéreas para um show/viagem."
  );

  return (
    <a
      href={`https://wa.me/5511998007464?text=${message}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Atendimento via WhatsApp"
      onClick={() => {
        trackSingEvent("WHATSAPP_CLICK", { source: "floating_button" });
      }}
      className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 px-4 py-3 rounded-full bg-[#0B0F19] text-white border border-emerald-500/40 shadow-[0_12px_32px_rgba(11,15,25,0.45)] hover:bg-[#111827] hover:scale-105 transition-all duration-200 group"
    >
      <span className="w-7 h-7 rounded-full bg-[#10B981] text-white flex items-center justify-center shadow-xs">
        <MessageCircle className="w-4 h-4 fill-current" />
      </span>
      <div className="pr-1 hidden sm:block">
        <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 leading-none">
          Atendimento Sing
        </div>
        <div className="text-xs font-extrabold text-white leading-tight mt-0.5">
          Falar no WhatsApp
        </div>
      </div>
    </a>
  );
}
