"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Cookie, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import {
  captureAttributionFromWindow,
  getCookieConsent,
  isAutomatedOrNonProdClient,
  isLoggedInAdminClient,
  saveCookieConsent,
  trackSingEvent,
  type CookieConsentState,
} from "@/lib/clientTracking";

const GA4_ID = (process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID || "").trim();
const META_PIXEL_ID = (process.env.NEXT_PUBLIC_META_PIXEL_ID || "").trim();

function injectGa4Once(measurementId: string) {
  if (!measurementId || typeof window === "undefined") return;
  const win = window as any;
  if (win.__singGa4Loaded) return;
  win.__singGa4Loaded = true;

  win.dataLayer = win.dataLayer || [];
  win.gtag = function gtag() {
    win.dataLayer.push(arguments);
  };
  win.gtag("js", new Date());
  win.gtag("config", measurementId, { anonymize_ip: true });

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);
}

function injectMetaPixelOnce(pixelId: string) {
  if (!pixelId || typeof window === "undefined") return;
  const win = window as any;
  if (win.__singMetaPixelLoaded) return;
  win.__singMetaPixelLoaded = true;

  if (!win.fbq) {
    const fbq: any = function () {
      fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments);
    };
    if (!win._fbq) win._fbq = fbq;
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.queue = [];
    win.fbq = fbq;

    const script = document.createElement("script");
    script.async = true;
    script.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(script);
  }
  win.fbq("init", pixelId);
  win.fbq("track", "PageView");
}

export function LeadTelemetryAndPixels() {
  const pathname = usePathname() || "/";
  const [consent, setConsent] = useState<CookieConsentState>({
    decided: true, // evita flash no SSR; sincronizado no mount
    analytics: false,
    marketing: false,
    updatedAt: "",
  });
  const [showBanner, setShowBanner] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefAnalytics, setPrefAnalytics] = useState(true);
  const [prefMarketing, setPrefMarketing] = useState(true);
  const lastTrackedPathRef = useRef<string>("");

  // 1. Inicializa consentimento, UTMs e escuta eventos de auth/preferências
  useEffect(() => {
    captureAttributionFromWindow();
    const current = getCookieConsent();
    setConsent(current);
    setPrefAnalytics(current.decided ? current.analytics : true);
    setPrefMarketing(current.decided ? current.marketing : true);
    if (!current.decided) {
      setShowBanner(true);
    }

    if (!isLoggedInAdminClient() && !isAutomatedOrNonProdClient()) {
      if (current.analytics && GA4_ID) {
        injectGa4Once(GA4_ID);
      }
      if (current.marketing && META_PIXEL_ID) {
        injectMetaPixelOnce(META_PIXEL_ID);
      }
    }

    const onOpenPrefs = () => {
      const latest = getCookieConsent();
      setPrefAnalytics(latest.decided ? latest.analytics : true);
      setPrefMarketing(latest.decided ? latest.marketing : true);
      setShowBanner(true);
      setShowPrefs(true);
    };

    const onAuthChange = () => {
      try {
        const raw = localStorage.getItem("sing_user");
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed?.email) {
          trackSingEvent(
            "IDENTITY_LINKED",
            { source: "auth_session" },
            {
              userId: parsed.id || "",
              userEmail: parsed.email || "",
              customerName: parsed.name || "",
              customerWhatsapp: parsed.phone || "",
            }
          );
        }
      } catch {
        // ignore storage error
      }
    };

    window.addEventListener("sing-open-cookie-prefs", onOpenPrefs);
    window.addEventListener("sing-auth-change", onAuthChange);
    return () => {
      window.removeEventListener("sing-open-cookie-prefs", onOpenPrefs);
      window.removeEventListener("sing-auth-change", onAuthChange);
    };
  }, []);

  // 2. Rastreia PAGE_VIEW e SHOW_VIEW em mudanças de rota (ignora /admin e sessões ADMIN)
  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin") || isLoggedInAdminClient()) return;
    if (lastTrackedPathRef.current === pathname) return;
    lastTrackedPathRef.current = pathname;

    captureAttributionFromWindow();

    const isShowPage =
      pathname.startsWith("/shows/") ||
      pathname === "/servicos/viagens-para-shows-e-eventos";
    if (isShowPage) {
      trackSingEvent("SHOW_VIEW", {
        pagePath: pathname,
        showTitle: pathname.startsWith("/shows/")
          ? pathname.replace("/shows/", "").replace(/-/g, " ")
          : "Viagens para Shows e Eventos",
      });
    } else {
      trackSingEvent("PAGE_VIEW", { pagePath: pathname });
    }
  }, [pathname]);

  const applyConsent = (analytics: boolean, marketing: boolean) => {
    const saved = saveCookieConsent({ analytics, marketing });
    setConsent(saved);
    setShowBanner(false);
    setShowPrefs(false);

    if (analytics && GA4_ID) {
      injectGa4Once(GA4_ID);
    }
    if (marketing && META_PIXEL_ID) {
      injectMetaPixelOnce(META_PIXEL_ID);
    }
    if (analytics && !pathname.startsWith("/admin")) {
      trackSingEvent("PAGE_VIEW", { pagePath: pathname, consentAccepted: true });
    }
  };

  if (!showBanner || pathname.startsWith("/admin")) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-label="Preferências de Cookies e Privacidade LGPD"
      className="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-lg z-50 rounded-2xl bg-[#0B0F19]/95 backdrop-blur-xl text-white border border-white/15 shadow-[0_20px_50px_rgba(11,15,25,0.65)] p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
          <Cookie className="w-4 h-4 shrink-0" />
          <span>Privacidade &amp; Cookies (LGPD)</span>
        </div>
        {consent.decided && (
          <button
            type="button"
            onClick={() => {
              setShowBanner(false);
              setShowPrefs(false);
            }}
            aria-label="Fechar preferências de cookies"
            className="text-slate-400 hover:text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <p className="mt-2 text-xs text-slate-300 leading-relaxed">
        Usamos cookies e localização aproximada para sugerir aeroportos próximos, monitorar quedas de tarifas e oferecer alertas relevantes. Leia nossa{" "}
        <Link
          href="/privacidade"
          className="underline text-blue-300 hover:text-blue-200 font-semibold"
        >
          Política de Privacidade
        </Link>
        .
      </p>

      {showPrefs && (
        <div className="mt-3 space-y-2.5 rounded-xl bg-white/5 border border-white/10 p-3 text-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="font-bold text-white flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Essenciais</span>
              </div>
              <div className="text-[11px] text-slate-400">
                Login seguro, busca de voos e proteção contra fraudes.
              </div>
            </div>
            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
              Sempre ativo
            </span>
          </div>

          <label className="flex items-center justify-between gap-3 cursor-pointer pt-2 border-t border-white/10">
            <div>
              <div className="font-bold text-white">Analytics &amp; Inteligência de Rotas</div>
              <div className="text-[11px] text-slate-400">
                Ajuda a sugerir origens próximas, medir desempenho e aprimorar tarifas (GA4 e métricas internas).
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefAnalytics}
              onChange={(e) => setPrefAnalytics(e.target.checked)}
              className="w-4 h-4 accent-[#2563EB] rounded shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-3 cursor-pointer pt-2 border-t border-white/10">
            <div>
              <div className="font-bold text-white">Marketing &amp; Remarketing</div>
              <div className="text-[11px] text-slate-400">
                Permite exibir ofertas de shows e passagens relevantes em redes sociais (Meta Pixel).
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefMarketing}
              onChange={(e) => setPrefMarketing(e.target.checked)}
              className="w-4 h-4 accent-[#2563EB] rounded shrink-0"
            />
          </label>
        </div>
      )}

      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => applyConsent(true, true)}
          className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold transition shadow-xs"
        >
          Aceitar todos
        </button>
        {showPrefs ? (
          <button
            type="button"
            onClick={() => applyConsent(prefAnalytics, prefMarketing)}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
          >
            Salvar preferências
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowPrefs(true)}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Configurar</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => applyConsent(false, false)}
          className="px-3 py-2 rounded-xl text-slate-300 hover:text-white text-xs font-semibold transition"
        >
          Apenas essenciais
        </button>
      </div>
    </div>
  );
}
