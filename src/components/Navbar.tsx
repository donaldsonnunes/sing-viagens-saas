"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu,
  X,
  User,
  SlidersHorizontal,
  ArrowUpRight,
  Plane,
  LogOut,
} from "lucide-react";
import { resolveEffectiveAdminAccess, type AdminModule } from "@/lib/adminRbac";

export function SingCompactSymbol({ className = "w-10 h-10" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 128 128"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Sing Viagens e Turismo"
    >
      <defs>
        <linearGradient
          id="bgGradNav"
          x1="0"
          y1="0"
          x2="128"
          y2="128"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#0B151D" />
          <stop offset="60%" stopColor="#172C3B" />
          <stop offset="100%" stopColor="#0E1B24" />
        </linearGradient>
        <linearGradient
          id="copperGradNav"
          x1="20"
          y1="108"
          x2="108"
          y2="20"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#A87C58" />
          <stop offset="50%" stopColor="#BD9472" />
          <stop offset="100%" stopColor="#E8C9A9" />
        </linearGradient>
        <linearGradient
          id="silverRibbonNav"
          x1="28"
          y1="96"
          x2="88"
          y2="34"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#E8E2D9" />
          <stop offset="100%" stopColor="#FFFFFF" />
        </linearGradient>
      </defs>

      <rect
        x="4"
        y="4"
        width="120"
        height="120"
        rx="28"
        fill="url(#bgGradNav)"
        stroke="#BD9472"
        strokeWidth="3.5"
        strokeOpacity="0.55"
      />

      {/* Curva S em fita dupla (Cobre Suave + Areia Clara) fiel ao Logo Sing */}
      <path
        d="M32 94 C18 86, 22 68, 44 64 C66 60, 74 78, 56 92 C40 104, 20 96, 24 78"
        stroke="url(#copperGradNav)"
        strokeWidth="11"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M58 88 C74 76, 66 62, 44 56 C24 50, 26 34, 78 24"
        stroke="url(#silverRibbonNav)"
        strokeWidth="9"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M28 48 C22 36, 42 26, 80 22"
        stroke="url(#copperGradNav)"
        strokeWidth="6.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Avião Dourado/Cobre no topo direito do S */}
      <g transform="translate(76, 10) rotate(-18)">
        <path
          d="M2 16 L30 8 L18 18 L22 28 L14 20 L4 22 L8 17 Z"
          fill="url(#copperGradNav)"
        />
        <path d="M8 14 L30 8 L16 17 Z" fill="#FFF8F0" fillOpacity="0.85" />
      </g>

      {/* Pin de Destino/Show em Cobre Suave */}
      <path
        d="M94 58 C85.2 58 78 65.2 78 74 C78 85.5 94 100 94 100 C94 100 110 85.5 110 74 C110 65.2 102.8 58 94 58 Z"
        fill="url(#copperGradNav)"
      />
      <circle cx="94" cy="73" r="6.5" fill="#0E1B24" />
    </svg>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userName, setUserName] = useState<string | null>(null);
  const [adminModules, setAdminModules] = useState<AdminModule[]>([]);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleNavbarLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "LOGOUT" }),
      });
    } catch {
      // ignora erro de rede no logout
    } finally {
      localStorage.removeItem("sing_user");
      setUserName(null);
      setAdminModules([]);
      setMobileOpen(false);
      setLoggingOut(false);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("sing-auth-change"));
      }
      if (pathname.startsWith("/admin")) {
        router.push("/conta");
      }
    }
  };

  useEffect(() => {
    const syncUser = () => {
      const saved = localStorage.getItem("sing_user");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          setUserName(parsed.name || null);
          const access = resolveEffectiveAdminAccess(parsed);
          setAdminModules(access.isAdminStaff ? access.adminModules : []);
        } catch {
          setUserName(null);
          setAdminModules([]);
        }
      } else {
        setUserName(null);
        setAdminModules([]);
      }
    };

    syncUser();
    window.addEventListener("sing-auth-change", syncUser);
    return () => window.removeEventListener("sing-auth-change", syncUser);
  }, [pathname]);

  const isAdminStaff = adminModules.length > 0;
  const canOpenAdminPanel =
    adminModules.includes("gerenciamento") || adminModules.includes("operacao");
  const canOpenCrm =
    adminModules.includes("crm") || adminModules.includes("gerenciamento");

  // Separação estrita de escopo: Usuários Administradores veem apenas módulos administrativos;
  // Visitantes e Clientes veem a vitrine pública + CTA "Buscar Passagens".
  const customerNavLinks = [
    { href: "/", label: "Início" },
    { href: "/radar", label: "Melhores Datas" },
    { href: "/servicos", label: "Shows & Destinos" },
    { href: "/sobre", label: "Sobre a Sing" },
    { href: "/faq", label: "Dúvidas" },
    { href: "/contato", label: "Contato" },
  ];

  const adminNavLinks = [
    ...(canOpenAdminPanel ? [{ href: "/admin", label: "Painel Admin" }] : []),
    ...(canOpenCrm ? [{ href: "/admin/crm", label: "CRM Demandas" }] : []),
    { href: "/admin/cotacoes", label: "Cotações Atendente" },
    ...(canOpenAdminPanel ? [{ href: "/radar", label: "Radar Preços" }] : []),
  ];

  const activeNavLinks = isAdminStaff ? adminNavLinks : customerNavLinks;
  const brandHref = isAdminStaff
    ? canOpenAdminPanel
      ? "/admin"
      : "/admin/crm"
    : "/";

  return (
    <div className="sticky top-0 z-50 px-3 sm:px-6 pt-3 pb-1 pointer-events-none">
      <header className="pointer-events-auto max-w-7xl mx-auto rounded-2xl bg-[#12161E]/85 backdrop-blur-2xl saturate-150 border border-white/15 shadow-[0_12px_40px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.14)] text-white transition-all duration-300">
        <div className="px-4 sm:px-5 h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Logo Limpo (Escopo adaptado para Admin vs Cliente) */}
          <Link href={brandHref} className="flex items-center gap-2.5 shrink-0 group">
            <SingCompactSymbol className="w-9 h-9 transition-transform duration-300 group-hover:scale-105" />
            <div className="flex flex-col">
              <span className="font-display text-base font-bold tracking-tight text-white leading-none">
                Sing<span className="text-[#BD9472]">Turismo</span>
              </span>
              <span className="text-[10px] text-[#E8E2D9]/65 tracking-wider uppercase mt-0.5">
                {isAdminStaff ? "Workspace Admin" : "Passagens & Eventos"}
              </span>
            </div>
          </Link>

          {/* Navegação Central (Módulos Admin OU Vitrine Cliente) */}
          <nav className="hidden lg:flex items-center gap-1 min-w-0">
            {activeNavLinks.map((item) => {
              const isActive =
                item.href === "/" || item.href === "/admin"
                  ? pathname === item.href
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`whitespace-nowrap px-2.5 xl:px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 ${
                    isActive
                      ? isAdminStaff
                        ? "bg-[#BD9472]/20 text-[#E8C9A9] border border-[#BD9472]/40 font-bold"
                        : "bg-white/10 text-white shadow-inner"
                      : "text-zinc-300 hover:text-white hover:bg-white/5"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Ações Direita (Sem corte e respeitando escopo Admin vs Cliente) */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            {isAdminStaff ? (
              <>
                <span className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#BD9472]/15 border border-[#BD9472]/35 text-[10px] font-mono font-bold uppercase text-[#BD9472]">
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Admin</span>
                </span>
                <div className="inline-flex items-center rounded-xl bg-white/5 border border-white/15 overflow-hidden">
                  <Link
                    href="/conta"
                    className="whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-white/10 hover:text-white transition"
                  >
                    <User className="w-3.5 h-3.5 text-[#BD9472]" />
                    <span>{userName ? userName.split(" ")[0] : "Conta"}</span>
                  </Link>
                  {userName && (
                    <button
                      type="button"
                      disabled={loggingOut}
                      onClick={handleNavbarLogout}
                      title="Sair da conta"
                      className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1.5 border-l border-white/15 text-xs font-semibold text-zinc-300 hover:bg-red-500/20 hover:text-red-200 transition disabled:opacity-50"
                    >
                      <LogOut className="w-3.5 h-3.5 text-[#BD9472]" />
                      <span>Sair</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                {userName ? (
                  <div className="inline-flex items-center rounded-xl bg-white/5 border border-white/10 overflow-hidden">
                    <Link
                      href="/conta"
                      className="whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 hover:text-white transition"
                    >
                      <User className="w-3.5 h-3.5 text-[#BD9472]" />
                      <span>{userName.split(" ")[0]}</span>
                    </Link>
                    <button
                      type="button"
                      disabled={loggingOut}
                      onClick={handleNavbarLogout}
                      title="Sair da conta"
                      className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1.5 border-l border-white/10 text-xs font-medium text-zinc-300 hover:bg-red-500/20 hover:text-red-200 transition disabled:opacity-50"
                    >
                      <LogOut className="w-3.5 h-3.5 text-[#BD9472]" />
                      <span>Sair</span>
                    </button>
                  </div>
                ) : (
                  <Link
                    href="/conta"
                    className="whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/5 border border-white/10 text-zinc-200 hover:border-[#BD9472]/50 hover:text-white transition"
                  >
                    <User className="w-3.5 h-3.5 text-[#BD9472]" />
                    <span>Entrar / Cadastrar</span>
                  </Link>
                )}

                <Link
                  href="/pesquisa"
                  className="group relative whitespace-nowrap inline-flex items-center gap-1.5 px-3.5 xl:px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-[#BD9472] via-[#D4AF8E] to-[#BD9472] text-[#09090B] shadow-[0_0_20px_rgba(189,148,114,0.35)] hover:shadow-[0_0_28px_rgba(189,148,114,0.65)] transition-all duration-200"
                >
                  <Plane className="w-3.5 h-3.5" />
                  <span>Buscar Passagens</span>
                </Link>
              </>
            )}
          </div>

          {/* Mobile Menu Trigger */}
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="lg:hidden p-2 rounded-xl text-zinc-300 hover:text-white hover:bg-white/10 transition"
            aria-label="Menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden border-t border-white/10 px-4 pt-3 pb-5 space-y-1.5 animate-fade-up">
            {activeNavLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium text-zinc-300 hover:bg-white/10 hover:text-white"
              >
                <span>{item.label}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#BD9472]" />
              </Link>
            ))}
            <div className="pt-3 grid grid-cols-2 gap-2">
              <Link
                href="/conta"
                onClick={() => setMobileOpen(false)}
                className="text-center py-2.5 rounded-xl text-xs font-semibold bg-white/5 border border-white/10 text-white"
              >
                {userName ? userName.split(" ")[0] : "Entrar / Conta"}
              </Link>
              {userName ? (
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={handleNavbarLogout}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold bg-white/10 border border-white/15 text-zinc-100 hover:bg-red-500/20"
                >
                  <LogOut className="w-3.5 h-3.5 text-[#BD9472]" />
                  <span>Sair</span>
                </button>
              ) : !isAdminStaff ? (
                <Link
                  href="/pesquisa"
                  onClick={() => setMobileOpen(false)}
                  className="text-center py-2.5 rounded-xl text-xs font-bold bg-[#BD9472] text-[#09090B]"
                >
                  Buscar Passagens
                </Link>
              ) : null}
              {userName && !isAdminStaff && (
                <Link
                  href="/pesquisa"
                  onClick={() => setMobileOpen(false)}
                  className="col-span-2 text-center py-2.5 rounded-xl text-xs font-bold bg-[#BD9472] text-[#09090B]"
                >
                  Buscar Passagens
                </Link>
              )}
            </div>
          </div>
        )}
      </header>
    </div>
  );
}
