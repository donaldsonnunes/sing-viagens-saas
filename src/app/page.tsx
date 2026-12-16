import React from "react";
import Link from "next/link";
import { FlightSearchExperience } from "@/components/FlightSearchExperience";
import { PortalShowsAndAlertSection } from "@/components/PortalShowsAndAlertSection";
import { FaqAccordion } from "@/components/FaqAccordion";
import {
  ArrowRight,
  Music,
  Plane,
  TrendingDown,
  ShieldCheck,
  Headphones,
  CheckCircle2,
  Clock,
  Ticket,
  Crown,
  Users,
  BadgeCheck,
  MessageCircle,
  Sparkles,
} from "lucide-react";

const WHATSAPP_URL =
  "https://wa.me/5548991807905?text=Ol%C3%A1%20Sing%20Turismo!%20Quero%20falar%20com%20um%20especialista%20sobre%20passagens%20a%C3%A9reas.";

const AIRLINE_BRANDS = [
  { name: "LATAM", sub: "AIRLINES" },
  { name: "GOL", sub: "LINHAS AÉREAS" },
  { name: "Azul", sub: "LINHAS AÉREAS" },
  { name: "TAP", sub: "AIR PORTUGAL" },
  { name: "American Airlines", sub: "USA & GLOBAL" },
  { name: "AIR FRANCE", sub: "EUROPA" },
];

const EMISSION_MODALITIES = [
  {
    slug: "viagens-para-shows-e-eventos",
    title: "Shows & Eventos",
    badge: "Música & Esportes",
    badgeGradient: "from-purple-600 to-fuchsia-600",
    description:
      "Voos planejados para shows, festivais, eventos esportivos, campeonatos e arenas com horários seguros antes e depois do evento.",
    icon: Music,
    accentBg: "bg-purple-50 text-purple-600",
  },
  {
    slug: "passagens-aereas-inteligentes",
    title: "Menor Tarifa Auditada",
    badge: "Comparativo Real",
    badgeGradient: "from-emerald-600 to-teal-600",
    description:
      "O mesmo voo e horário exibidos lado a lado com o site oficial da companhia aérea para você enxergar a economia em reais.",
    icon: TrendingDown,
    accentBg: "bg-emerald-50 text-[#10B981]",
  },
  {
    slug: "hospedagens-e-pacotes-vip",
    title: "Classe Executiva (até 40% off)",
    badge: "Cabine Premium",
    badgeGradient: "from-blue-600 to-indigo-600",
    description:
      "Emissões estratégicas em Business e Econômica Premium para Europa, EUA e destinos de longa distância com atendimento VIP.",
    icon: Crown,
    accentBg: "bg-blue-50 text-[#2563EB]",
  },
  {
    slug: "viagens-corporativas-e-grupos",
    title: "Grupos, Bandas & Atletas",
    badge: "4+ Passageiros",
    badgeGradient: "from-indigo-600 to-violet-600",
    description:
      "Logística coordenada para delegações esportivas, atletas, bandas, equipes de produção, excursões e viagens corporativas.",
    icon: Users,
    accentBg: "bg-indigo-50 text-[#4F46E5]",
  },
];

export default function HomePage() {
  return (
    <div className="bg-[#F8FAFC] text-[#0F172A]">
      {/* =====================================================================
          1. HERO SECTION DE ALTA CONVERSÃO (ACIMA DA DOBRA — #0B0F19)
         ===================================================================== */}
      <section className="relative bg-[#0B0F19] text-white pt-10 sm:pt-14 pb-16 sm:pb-20 bg-grid-pattern-dark">
        {/* Glows atmosféricos sutis contidos em wrapper próprio para não cortar dropdowns */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="absolute -top-32 left-1/4 w-[680px] h-[420px] rounded-full opacity-30 blur-[130px]"
            style={{
              background:
                "radial-gradient(circle, rgba(37,99,235,0.65) 0%, rgba(79,70,229,0.35) 55%, transparent 80%)",
            }}
          />
          <div
            className="absolute top-16 right-0 w-[480px] h-[360px] rounded-full opacity-20 blur-[120px]"
            style={{
              background:
                "radial-gradient(circle, rgba(168,85,247,0.5) 0%, rgba(236,72,153,0.28) 50%, transparent 80%)",
            }}
          />
        </div>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          {/* Topo da Hero: Esquerda (Headline + Proposta) | Direita (Card Glassmorphism Comparativo Real) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Lado Esquerdo */}
            <div className="lg:col-span-7 space-y-5 animate-fade-up">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.06] border border-white/15 backdrop-blur-md">
                <span className="w-2 h-2 rounded-full bg-gradient-to-r from-purple-400 to-fuchsia-400 animate-pulse" />
                <span className="text-[11px] font-bold uppercase tracking-widest text-slate-200">
                  SING TURISMO • PASSAGENS &amp; EVENTOS
                </span>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight text-white leading-[1.07]">
                Voe para os maiores shows e eventos do mundo{" "}
                <span className="bg-gradient-to-r from-[#60A5FA] via-[#818CF8] to-[#E879F9] bg-clip-text text-transparent">
                  pagando menos que na companhia aérea
                </span>
              </h1>

              <p className="text-sm sm:text-base text-slate-300 max-w-xl leading-relaxed">
                O elo entre pessoas e eventos. Pesquise sua passagem aérea e compare na mesma tela o preço real da Sing Turismo ao lado do valor direto das companhias aéreas — no mesmo voo e com localizador oficial.
              </p>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
                  <span>Mesmo voo, menor tarifa</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
                  <span>Código localizador oficial</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
                  <span>Atendimento via WhatsApp</span>
                </span>
              </div>
            </div>

            {/* Lado Direito: Card Flutuante Glassmorphism "Comparativo Real" */}
            <div className="lg:col-span-5 animate-fade-up">
              <div className="relative rounded-3xl sing-glass-dark p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
                    <span className="text-xs font-bold text-white tracking-tight">
                      Comparativo Real
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#10B981]/20 border border-[#10B981]/40 text-emerald-300 text-[11px] font-bold tabular-nums">
                    Economia de R$ 250
                  </span>
                </div>

                {/* Rota / Voo */}
                <div className="flex items-center justify-between text-xs text-slate-300 bg-white/[0.04] rounded-2xl px-4 py-2.5 border border-white/[0.08]">
                  <div className="flex items-center gap-2 font-mono font-bold text-white">
                    <span>GRU</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#60A5FA]" />
                    <span>GIG</span>
                  </div>
                  <span className="text-[11px] text-slate-300">
                    LATAM • <strong className="text-white font-mono">LA3418</strong>
                  </span>
                </div>

                {/* Comparação Visual */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Card Sing Turismo */}
                  <div className="rounded-2xl bg-gradient-to-br from-[#2563EB]/25 via-[#4F46E5]/20 to-[#10B981]/15 border border-[#3B82F6]/60 p-4 space-y-1.5 shadow-inner">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#2563EB] text-white">
                        Sing Turismo
                      </span>
                      <BadgeCheck className="w-4 h-4 text-[#10B981]" />
                    </div>
                    <div className="font-display text-2xl sm:text-3xl font-extrabold text-white pt-1 tabular-nums">
                      R$ 1.250
                    </div>
                    <div className="text-[11px] font-bold text-[#10B981] flex items-center gap-1 tabular-nums">
                      <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                      <span>Economia de R$ 250</span>
                    </div>
                  </div>

                  {/* Card Direto na Cia Aérea */}
                  <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-1.5">
                    <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/10 text-slate-300">
                      Direto na Cia Aérea
                    </span>
                    <div className="font-display text-2xl sm:text-3xl font-bold text-slate-400 line-through pt-1 tabular-nums">
                      R$ 1.500
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Mesmo voo <span className="font-mono text-slate-300">LA3418</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                  <span>Exemplo ilustrativo • Mesmo assento e horário</span>
                  <span className="text-emerald-400 font-semibold">PNR Oficial</span>
                </div>
              </div>
            </div>
          </div>

          {/* Base da Hero: Buscador Integrado logo na primeira dobra */}
          <div id="pesquisa-motor" className="scroll-mt-24">
            <FlightSearchExperience compactHeroMode={true} />
          </div>
        </div>
      </section>

      {/* =====================================================================
          2. BARRA DE LOGOS (SOCIAL PROOF — COMPANHIAS COMPARADAS)
         ===================================================================== */}
      <section className="py-8 bg-white border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <p className="text-center text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
            Comparamos tarifas lado a lado nas principais companhias aéreas
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-6 items-center justify-items-center">
            {AIRLINE_BRANDS.map((brand) => (
              <div
                key={brand.name}
                className="flex flex-col items-center opacity-55 hover:opacity-95 transition-opacity select-none"
              >
                <span className="font-display text-sm sm:text-base font-extrabold tracking-tight text-slate-700">
                  {brand.name}
                </span>
                <span className="text-[9px] font-semibold tracking-[0.2em] text-slate-400 uppercase">
                  {brand.sub}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          3. AGENDA DE SHOWS & DESTINOS CONECTADOS (#0B0F19)
          4. MONITORAMENTO INTELIGENTE DE TARIFAS (ALERTA WHATSAPP 3 CAMPOS)
         ===================================================================== */}
      <PortalShowsAndAlertSection />

      {/* =====================================================================
          5. DIFERENCIAIS DA SING (BENTO GRID ASSIMÉTRICO DE 4 CARDS)
         ===================================================================== */}
      <section id="diferenciais" className="py-20 sm:py-24 bg-white border-y border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[#2563EB]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Por que escolher a Sing Turismo</span>
            </span>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A]">
              Tecnologia de comparativo real com suporte ágil em cada embarque
            </h2>
            <p className="text-sm sm:text-base text-slate-500 leading-relaxed">
              Sem letras miúdas nem surpresas: você compara o preço real na mesma tela e viaja com bilhete oficial e suporte dedicado.
            </p>
          </div>

          {/* Bento Grid Assimétrico: 7 + 5 na linha 1, 5 + 7 na linha 2 */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            {/* Card 1: Comparativo Lado a Lado */}
            <div className="md:col-span-7 rounded-3xl bg-[#0B0F19] text-white p-7 sm:p-8 border border-slate-800 flex flex-col justify-between gap-6 relative overflow-hidden">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-12 -top-12 w-56 h-56 rounded-full opacity-25 blur-3xl bg-[#2563EB]"
              />
              <div className="relative space-y-3">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#10B981]/15 border border-[#10B981]/35 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
                  <TrendingDown className="w-3.5 h-3.5" />
                  <span>Comparativo Lado a Lado</span>
                </div>
                <h3 className="font-display text-2xl sm:text-[26px] font-extrabold tracking-tight leading-snug">
                  Economia auditada na mesma tela, voo por voo.
                </h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-xl">
                  Mostramos o valor da Sing Turismo exatamente ao lado do preço praticado no site da companhia aérea para o mesmo número de voo e horário — assim você decide com transparência total.
                </p>
              </div>

              <div className="relative pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-white/10 font-mono font-bold text-white tabular-nums">
                    Adultos • Crianças • Bebês
                  </span>
                </div>
                <a
                  href="#pesquisa-motor"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#60A5FA] hover:text-white transition"
                >
                  <span>Comparar agora</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
              </div>
            </div>

            {/* Card 2: Logística de Evento */}
            <div className="md:col-span-5 rounded-3xl bg-[#F8FAFC] border border-slate-200/90 p-7 sm:p-8 flex flex-col justify-between gap-6 hover:border-purple-300 transition">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gradient-to-r from-purple-600/15 to-fuchsia-600/15 border border-purple-300/60 text-purple-700 text-[11px] font-bold uppercase tracking-wider">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Logística de Evento</span>
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A] leading-snug">
                  Horários pensados para você não perder o show.
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Selecionamos chegadas com margem segura antes da abertura dos portões e retornos confortáveis no pós-evento, evitando conexões arriscadas.
                </p>
              </div>
              <Link
                href="/servicos/viagens-para-shows-e-eventos"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-700 hover:text-purple-900 transition"
              >
                <span>Ver página de shows &amp; eventos</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {/* Card 3: Código Localizador Oficial */}
            <div className="md:col-span-5 rounded-3xl bg-white border border-slate-200/90 p-7 sm:p-8 shadow-xs flex flex-col justify-between gap-6 hover:border-[#2563EB]/50 transition">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-50 text-[#2563EB] flex items-center justify-center">
                  <Ticket className="w-5 h-5" />
                </div>
                <h3 className="font-display text-xl font-extrabold text-[#0F172A]">
                  Código Localizador Oficial
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Após a emissão, você recebe o localizador (PNR) oficial para consultar seu bilhete, escolher assentos e fazer check-in direto no app da companhia aérea.
                </p>
              </div>
              <div className="inline-flex items-center gap-2 text-[11px] font-bold text-[#10B981]">
                <ShieldCheck className="w-4 h-4" />
                <span>Bilhete 100% verificável na companhia</span>
              </div>
            </div>

            {/* Card 4: Atendimento via WhatsApp */}
            <div className="md:col-span-7 rounded-3xl bg-gradient-to-br from-[#2563EB] to-[#4F46E5] text-white p-7 sm:p-8 flex flex-col justify-between gap-6 shadow-[0_20px_45px_-20px_rgba(37,99,235,0.55)]">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-white text-[11px] font-bold uppercase tracking-wider">
                  <Headphones className="w-3.5 h-3.5" />
                  <span>Atendimento via WhatsApp</span>
                </div>
                <h3 className="font-display text-2xl font-extrabold leading-snug">
                  Suporte rápido antes, durante e depois do voo.
                </h3>
                <p className="text-xs sm:text-sm text-blue-100 leading-relaxed max-w-xl">
                  Se precisar remarcar, incluir bagagem ou tirar qualquer dúvida sobre o seu embarque, nosso canal no WhatsApp acompanha a sua viagem de ponta a ponta.
                </p>
              </div>

              <div className="pt-4 border-t border-white/20 flex flex-wrap items-center justify-between gap-4">
                <span className="text-xs font-semibold text-blue-100 tabular-nums">
                  Atendimento direto: (48) 99180-7905
                </span>
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-[#0B0F19] font-display font-bold text-xs hover:bg-blue-50 transition shadow-sm"
                >
                  <MessageCircle className="w-4 h-4 text-[#10B981]" />
                  <span>Chamar no WhatsApp</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          6. MODALIDADES DE EMISSÃO (CARDS HORIZONTAIS COMPACTOS)
         ===================================================================== */}
      <section className="py-20 bg-[#F8FAFC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <span className="text-xs font-bold uppercase tracking-widest text-[#2563EB]">
                Modalidades de Emissão
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F172A]">
                A emissão certa para cada perfil de viagem
              </h2>
            </div>
            <Link
              href="/servicos"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2563EB] hover:text-[#1D4ED8] transition"
            >
              <span>Ver todas as modalidades</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {EMISSION_MODALITIES.map((mod) => {
              const Icon = mod.icon;
              return (
                <Link
                  key={mod.slug}
                  href={`/servicos/${mod.slug}`}
                  className="group rounded-2xl bg-white border border-slate-200/90 hover:border-[#2563EB]/60 p-5 sm:p-6 shadow-2xs hover:shadow-lg transition-all duration-200 flex items-start gap-4"
                >
                  <div
                    className={`w-12 h-12 rounded-2xl ${mod.accentBg} flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-base font-extrabold text-[#0F172A] group-hover:text-[#2563EB] transition">
                        {mod.title}
                      </h3>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-gradient-to-r ${mod.badgeGradient} text-white`}
                      >
                        {mod.badge}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {mod.description}
                    </p>
                    <div className="pt-1 inline-flex items-center gap-1 text-xs font-bold text-[#2563EB]">
                      <span>Conhecer modalidade</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* =====================================================================
          7. FAQ (ACCORDION LIMPO — 5 DÚVIDAS PRINCIPAIS)
         ===================================================================== */}
      <section id="faq" className="py-20 bg-white border-t border-slate-200/80 scroll-mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="text-xs font-bold uppercase tracking-widest text-[#2563EB]">
              Dúvidas Frequentes
            </span>
            <h2 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A]">
              Tudo o que você precisa saber antes de embarcar
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Transparência total sobre emissão oficial, economia comparada, bagagens e atendimento.
            </p>
          </div>

          <FaqAccordion maxItems={5} />

          <div className="text-center pt-2">
            <Link
              href="/faq"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2563EB] hover:underline"
            >
              <span>Ver central completa de dúvidas</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
