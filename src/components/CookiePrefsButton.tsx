"use client";

import React from "react";
import { SlidersHorizontal } from "lucide-react";
import { openCookiePreferencesModal } from "@/lib/clientTracking";

export function CookiePrefsButton({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={openCookiePreferencesModal}
      className={
        className ||
        "inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B0F19] hover:bg-[#1E293B] text-white text-xs font-bold transition"
      }
    >
      <SlidersHorizontal className="w-3.5 h-3.5" />
      <span>Gerenciar Preferências de Cookies</span>
    </button>
  );
}
