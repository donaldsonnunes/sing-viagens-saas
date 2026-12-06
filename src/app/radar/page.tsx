import type { Metadata } from "next";
import { PriceRadarExperience } from "@/components/PriceRadarExperience";
import { Compass } from "lucide-react";

export const metadata: Metadata = {
  title: "Radar de Preços & Melhores Datas — Sing Viagens e Turismo",
  description:
    "Descubra quanto custa voar em cada rota, compare os dias mais baratos do mês e saiba na hora se vale a pena emitir sua passagem agora.",
};

export default async function RadarPage({
  searchParams,
}: {
  searchParams?: Promise<{ origin?: string; destination?: string }>;
}) {
  const sp = searchParams ? await searchParams : {};
  const initialOrigin = (sp?.origin || "GRU").toUpperCase();
  const initialDestination = (sp?.destination || "LIS").toUpperCase();

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] pb-20">
      <section className="relative overflow-hidden bg-[#0E1B24] text-[#E8E2D9] pt-14 pb-20 border-b border-[#BD9472]/25">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(189,148,114,0.18),transparent_55%)] pointer-events-none" />
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-[#BD9472]/40 text-[#BD9472] text-xs font-mono font-bold uppercase tracking-wider">
            <Compass className="w-3.5 h-3.5" />
            <span>Radar de Preços Sing • Consultas Gratuitas</span>
          </div>
          <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-white tracking-tight max-w-3xl">
            Os menores preços já vistos, por rota e data de partida
          </h1>
          <p className="text-sm sm:text-base text-[#E8E2D9]/80 max-w-2xl leading-relaxed">
            Descubra quanto cada destino costuma custar em Econômica ou Executiva, encontre o dia mais barato para viajar e avalie instantaneamente se uma oferta está abaixo da média.
          </p>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-10 relative z-10">
        <PriceRadarExperience
          initialOrigin={initialOrigin}
          initialDestination={initialDestination}
        />
      </div>
    </div>
  );
}
