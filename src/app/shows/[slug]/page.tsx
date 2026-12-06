import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  DEFAULT_FEATURED_SHOWS,
  findShowBySlug,
  slugifyShowTitle,
} from "@/lib/showsHelper";
import { FlightSearchExperience } from "@/components/FlightSearchExperience";
import { GroupQuoteAndHotelsCard } from "@/components/GroupQuoteAndHotelsCard";
import { ArrowLeft, Calendar, MapPin, Music, Sparkles } from "lucide-react";

export function generateStaticParams() {
  return DEFAULT_FEATURED_SHOWS.map((s) => ({
    slug: slugifyShowTitle(s.title),
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const show = await findShowBySlug(slug);
  if (!show) {
    return {
      title: "Show não encontrado | Sing Viagens",
    };
  }

  return {
    title: `Passagens Aéreas para ${show.title} (${show.city}) | Sing Viagens`,
    description: `Compare passagens aéreas para ${show.title} em ${show.venueName}, ${show.city} (${show.destinationIata}). Tarifas inteligentes com milheiro + spread, histórico de preços EconoMilha e cotação para grupos.`,
    openGraph: {
      title: `Passagens para ${show.title} — ${show.city} | Sing Viagens`,
      description: `Voe para ${show.venueName} (${show.city}) economizando frente ao valor direto das companhias aéreas.`,
      type: "website",
    },
  };
}

export default async function ShowSeoLandingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const show = await findShowBySlug(slug);

  if (!show) {
    notFound();
  }

  const eventJsonLd = {
    "@context": "https://schema.org",
    "@type": "MusicEvent",
    name: show.title,
    description: `Passagens aéreas e logística de viagem para ${show.title} (${show.artistOrTour}) em ${show.venueName}, ${show.city}.`,
    startDate: show.suggestedDepartureDate,
    endDate: show.suggestedReturnDate,
    location: {
      "@type": "Place",
      name: show.venueName,
      address: {
        "@type": "PostalAddress",
        addressLocality: show.city,
      },
    },
    organizer: {
      "@type": "Organization",
      name: "Sing Viagens e Turismo",
      url: "https://www.singviagens.com.br",
    },
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] pb-20">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd) }}
      />

      <section className="bg-[#09090B] text-white pt-24 pb-14 -mt-20 border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-5">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#BD9472] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar para Início</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#BD9472]/20 border border-[#BD9472]/40 text-[#BD9472] text-xs font-bold">
              <Music className="w-3.5 h-3.5" />
              <span>{show.categoryBadge}</span>
            </span>
            <span className="font-mono text-xs px-2.5 py-1 rounded-full bg-white/10 text-[#E8E2D9]">
              Aeroporto Destino: {show.destinationIata}
            </span>
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white max-w-4xl leading-tight">
            Passagens Aéreas para {show.title}
          </h1>
          <p className="text-sm sm:text-base text-zinc-300 max-w-3xl">
            {show.artistOrTour} • Compare agora voos para <strong>{show.city}</strong> com comparativo transparente nas companhias aéreas, histórico de preços EconoMilha e suporte VIP.
          </p>

          <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-[#E8E2D9]">
            <div className="flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#BD9472]" />
              <span>
                {show.venueName} — <strong>{show.city}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#BD9472]" />
              <span>{show.eventDateLabel}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#BD9472]" />
              <span>
                Datas sugeridas: {show.suggestedDepartureDate} a {show.suggestedReturnDate}
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-6 space-y-14">
        <FlightSearchExperience
          initialOrigin={show.destinationIata === "GRU" ? "GIG" : "GRU"}
          initialDestination={show.destinationIata}
          initialDepartureDate={show.suggestedDepartureDate}
          initialReturnDate={show.suggestedReturnDate}
        />

        <GroupQuoteAndHotelsCard
          eventTitle={show.title}
          venueName={show.venueName}
          city={show.city}
          destinationIata={show.destinationIata}
          suggestedDepartureDate={show.suggestedDepartureDate}
          suggestedReturnDate={show.suggestedReturnDate}
          nearbyHotels={show.nearbyHotels}
        />
      </div>
    </div>
  );
}
