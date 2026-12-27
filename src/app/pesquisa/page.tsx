"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { FlightSearchExperience } from "@/components/FlightSearchExperience";
import { Plane, ShieldCheck } from "lucide-react";
import Link from "next/link";

function SearchPageInner() {
  const searchParams = useSearchParams();
  const origin = searchParams.get("origin") || "";
  const destination = searchParams.get("destination") || "";
  const departureDate = searchParams.get("departureDate") || "";
  const returnDate = searchParams.get("returnDate") || "";
  const tripTypeParam = searchParams.get("tripType");
  const initialTripType: "ROUND_TRIP" | "ONE_WAY" =
    tripTypeParam === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP";
  const scopeParam = searchParams.get("scope");
  const initialSearchScope: "FLIGHT_ONLY" | "FLIGHT_AND_HOTEL" | "HOTEL_ONLY" =
    scopeParam === "FLIGHT_AND_HOTEL" || scopeParam === "HOTEL_ONLY"
      ? scopeParam
      : "FLIGHT_ONLY";
  const initialAdults = Math.max(1, Math.min(9, Number(searchParams.get("adults")) || 1));
  const childrenAgesParam = searchParams.get("childrenAges") || "";
  const initialChildrenAges = childrenAgesParam
    ? childrenAgesParam
        .split(",")
        .map((v) => Number(v.trim()))
        .filter((n) => Number.isFinite(n) && n >= 0 && n <= 17)
    : [];
  const cabinParam = searchParams.get("cabinClass");
  const initialCabinClass: "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS" =
    cabinParam === "BUSINESS" || cabinParam === "PREMIUM_ECONOMY"
      ? cabinParam
      : "ECONOMY";
  const cpfsParam = searchParams.get("passengerCpfs") || "";
  const initialPassengerCpfs = cpfsParam
    ? cpfsParam
        .split(",")
        .map((c) => c.replace(/\D/g, ""))
        .filter((c) => c.length === 11)
    : [];

  return (
    <FlightSearchExperience
      initialOrigin={origin}
      initialDestination={destination}
      initialDepartureDate={departureDate}
      initialReturnDate={returnDate}
      initialTripType={initialTripType}
      initialSearchScope={initialSearchScope}
      initialAdults={initialAdults}
      initialChildrenAges={initialChildrenAges}
      initialCabinClass={initialCabinClass}
      initialPassengerCpfs={initialPassengerCpfs}
    />
  );
}

export default function PesquisaPage() {
  return (
    <div className="min-h-screen bg-[#FAFAFA] pb-20">
      <section className="bg-[#09090B] text-white pt-24 pb-12 -mt-20 border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#BD9472]">
              <Plane className="w-3.5 h-3.5" />
              <span>Comparador de Passagens Aéreas</span>
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white">
              Pesquise seu Voo e Compare com as Companhias Aéreas
            </h1>
            <p className="text-sm text-zinc-400 max-w-2xl">
              Escolha sua cidade de origem e destino, informe adultos e crianças com suas idades e veja nossa tarifa lado a lado com o valor cobrado pelas principais companhias.
            </p>
          </div>

          <Link
            href="/conta"
            className="shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 text-xs font-bold text-white hover:bg-white/20 transition"
          >
            <ShieldCheck className="w-4 h-4 text-[#BD9472]" />
            <span>Meu Histórico de Buscas</span>
          </Link>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-6">
        <Suspense fallback={<div className="p-12 text-center">Carregando buscador de voos...</div>}>
          <SearchPageInner />
        </Suspense>
      </div>
    </div>
  );
}
