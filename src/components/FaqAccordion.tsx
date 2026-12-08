"use client";

import React, { useState } from "react";
import { FAQ_ITEMS } from "@/data/siteContent";
import { ChevronDown } from "lucide-react";

export function FaqAccordion({ maxItems }: { maxItems?: number }) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const items =
    typeof maxItems === "number" && maxItems > 0
      ? FAQ_ITEMS.slice(0, maxItems)
      : FAQ_ITEMS;

  return (
    <div className="space-y-3 max-w-3xl mx-auto">
      {items.map((item, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div
            key={idx}
            className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
              isOpen
                ? "bg-white border-[#2563EB]/40 shadow-[0_12px_30px_-14px_rgba(37,99,235,0.22)]"
                : "bg-white border-slate-200/90 hover:border-slate-300"
            }`}
          >
            <button
              type="button"
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              aria-expanded={isOpen}
              className="w-full text-left px-5 sm:px-6 py-4 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-slate-100 text-[#2563EB] shrink-0">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <span className="font-display text-sm sm:text-base font-bold text-[#0F172A]">
                  {item.question}
                </span>
              </div>
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  isOpen ? "bg-[#2563EB] text-white" : "bg-slate-100 text-slate-500"
                }`}
              >
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    isOpen ? "rotate-180" : ""
                  }`}
                />
              </span>
            </button>

            {isOpen && (
              <div className="px-5 sm:px-6 pb-5 pt-2 text-xs sm:text-sm text-slate-600 leading-relaxed border-t border-slate-100 animate-fade-up">
                {item.answer}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
