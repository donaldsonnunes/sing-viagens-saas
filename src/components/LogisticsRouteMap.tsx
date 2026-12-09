"use client";

import React, { useMemo, useState } from "react";
import {
  MapPin,
  Plane,
  Car,
  ExternalLink,
  Clock,
  Navigation,
  Compass,
  Sparkles,
} from "lucide-react";
import type { GeoPoint, NearbyAirportOption, RoadRouteEstimate } from "@/lib/logistics/types";

export interface AirportRoadRouteItem {
  iata: string;
  airportName: string;
  airportCity: string;
  airportState: string;
  airportLat: number;
  airportLon: number;
  isPrimaryHub: boolean;
  distanceKm: number;
  durationMinutes: number;
  source: "OSRM_LIVE" | "HAVERSINE_ESTIMATED";
  polyline?: Array<[number, number]>;
}

interface LogisticsRouteMapProps {
  originPoint: GeoPoint | null;
  eventPoint: GeoPoint | null;
  radiusKm: number;
  originAirports: NearbyAirportOption[];
  destinationAirports: NearbyAirportOption[];
  airportRoutes: AirportRoadRouteItem[];
  directRoadRoute: RoadRouteEstimate | null;
  onImportAirForAirport?: (originIata: string, destIata: string, isAlt: boolean) => void;
  onPrefillGroundQuote?: (params: {
    originLabel: string;
    destinationLabel: string;
    originIata?: string;
    distanceKm: number;
    durationMinutes: number;
  }) => void;
  importingIata?: string | null;
}

function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}min`;
  return rem === 0 ? `${h}h` : `${h}h ${rem}min`;
}

export function LogisticsRouteMap({
  originPoint,
  eventPoint,
  radiusKm,
  originAirports,
  destinationAirports,
  airportRoutes,
  directRoadRoute,
  onImportAirForAirport,
  onPrefillGroundQuote,
  importingIata,
}: LogisticsRouteMapProps) {
  const [selectedAirportIata, setSelectedAirportIata] = useState<string>(
    airportRoutes[0]?.iata || destinationAirports[0]?.iata || ""
  );

  const activeRoute = useMemo(() => {
    return (
      airportRoutes.find((r) => r.iata === selectedAirportIata) ||
      airportRoutes[0] ||
      null
    );
  }, [airportRoutes, selectedAirportIata]);

  const primaryOriginIata = originAirports[0]?.iata || "GRU";

  // Bounding box para OpenStreetMap iframe abrangendo evento + aeroporto selecionado
  const osmEmbedUrl = useMemo(() => {
    if (!eventPoint) return null;
    const lats = [eventPoint.lat];
    const lons = [eventPoint.lon];
    if (activeRoute) {
      lats.push(activeRoute.airportLat);
      lons.push(activeRoute.airportLon);
    }
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);
    const padLat = Math.max(0.08, (maxLat - minLat) * 0.35);
    const padLon = Math.max(0.08, (maxLon - minLon) * 0.35);
    const bbox = `${(minLon - padLon).toFixed(5)},${(minLat - padLat).toFixed(5)},${(
      maxLon + padLon
    ).toFixed(5)},${(maxLat + padLat).toFixed(5)}`;
    return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${eventPoint.lat.toFixed(
      5
    )},${eventPoint.lon.toFixed(5)}`;
  }, [eventPoint, activeRoute]);

  if (!eventPoint) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
        Clique em <strong>Analisar Geografia &amp; Aeroportos Alternativos</strong> para geocodificar origem, destino do evento, raio de aeroportos e rotas rodoviárias.
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="bg-[#0B0F19] px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Compass className="w-4 h-4 text-emerald-400" />
          <div>
            <div className="text-xs font-extrabold tracking-tight">
              Mapa Logístico &amp; Aeroportos Alternativos (Raio de {radiusKm} km)
            </div>
            <div className="text-[11px] text-slate-400">
              {originPoint ? `${originPoint.label} → ` : ""}
              {eventPoint.label} • Fonte geo: {eventPoint.source}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          {directRoadRoute && (
            <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15 font-mono text-slate-200">
              Rodoviário Direto: {directRoadRoute.distanceKm} km (
              {formatDuration(directRoadRoute.durationMinutes)})
            </span>
          )}
          <a
            href={`https://www.openstreetmap.org/?mlat=${eventPoint.lat}&mlon=${eventPoint.lon}#map=11/${eventPoint.lat}/${eventPoint.lon}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition"
          >
            <span>Abrir Mapa</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {/* Coluna Esquerda: OpenStreetMap + Diagrama Multimodal */}
        <div className="lg:col-span-7 p-4 space-y-4">
          {osmEmbedUrl && (
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 h-64 relative">
              <iframe
                title="Mapa de Rotas Logísticas OpenStreetMap"
                src={osmEmbedUrl}
                className="w-full h-full border-0"
                loading="lazy"
              />
              <div className="absolute bottom-2 left-2 rounded-lg bg-[#0B0F19]/85 backdrop-blur px-2.5 py-1 text-[10px] text-white font-mono">
                Evento: {eventPoint.lat.toFixed(4)}, {eventPoint.lon.toFixed(4)}
              </div>
            </div>
          )}

          {/* Esquema Visual Multimodal (Origem -> Aeroporto Origem -> Aeroporto Destino -> Evento) */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Fluxo Multimodal Selecionado
              </span>
              {activeRoute && (
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                    activeRoute.source === "OSRM_LIVE"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  {activeRoute.source === "OSRM_LIVE"
                    ? "Rota OSRM Real"
                    : "Estimativa Haversine ×1.28"}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 text-xs">
              <div className="flex-1 rounded-lg bg-white border border-slate-200 p-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400 uppercase">
                  <MapPin className="w-3 h-3 text-indigo-600" />
                  <span>Origem</span>
                </div>
                <div className="font-extrabold text-slate-900 truncate mt-0.5">
                  {originPoint?.city || "Origem do Grupo"}
                </div>
                <div className="text-[10px] text-slate-500">
                  Aero ref.: <strong className="font-mono">{primaryOriginIata}</strong>
                </div>
              </div>

              <div className="hidden sm:flex flex-col items-center text-indigo-600 px-1">
                <Plane className="w-4 h-4" />
                <span className="text-[9px] font-mono font-bold">AÉREO</span>
              </div>

              <div className="flex-1 rounded-lg bg-indigo-50/70 border border-indigo-200 p-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-indigo-600 uppercase">
                  <Plane className="w-3 h-3" />
                  <span>Aeroporto Destino</span>
                </div>
                <div className="font-extrabold text-slate-900 truncate mt-0.5">
                  {activeRoute
                    ? `${activeRoute.iata} • ${activeRoute.airportCity}`
                    : "Sem aeroporto no raio"}
                </div>
                <div className="text-[10px] text-indigo-700 font-mono">
                  {activeRoute
                    ? `${activeRoute.distanceKm} km até evento`
                    : "Avaliar 100% rodoviário"}
                </div>
              </div>

              <div className="hidden sm:flex flex-col items-center text-emerald-600 px-1">
                <Car className="w-4 h-4" />
                <span className="text-[9px] font-mono font-bold">
                  {activeRoute ? formatDuration(activeRoute.durationMinutes) : "TERRA"}
                </span>
              </div>

              <div className="flex-1 rounded-lg bg-emerald-50/70 border border-emerald-200 p-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-700 uppercase">
                  <Navigation className="w-3 h-3" />
                  <span>Local do Evento</span>
                </div>
                <div className="font-extrabold text-slate-900 truncate mt-0.5">
                  {eventPoint.city}
                  {eventPoint.state ? `/${eventPoint.state}` : ""}
                </div>
                <div className="text-[10px] text-emerald-700 truncate">
                  {eventPoint.address || eventPoint.label}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Coluna Direita: Lista de Aeroportos Alternativos no Raio */}
        <div className="lg:col-span-5 p-4 space-y-3 bg-slate-50/50">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
              Aeroportos no Raio ({destinationAirports.length})
            </h4>
            {directRoadRoute && onPrefillGroundQuote && originPoint && (
              <button
                type="button"
                onClick={() =>
                  onPrefillGroundQuote({
                    originLabel: originPoint.label,
                    destinationLabel: eventPoint.label,
                    distanceKm: directRoadRoute.distanceKm,
                    durationMinutes: directRoadRoute.durationMinutes,
                  })
                }
                className="text-[11px] font-bold text-indigo-700 hover:underline"
              >
                + Cotar Rodoviário Direto
              </button>
            )}
          </div>

          {destinationAirports.length === 0 ? (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900">
              Nenhum aeroporto encontrado dentro de <strong>{radiusKm} km</strong>. Aumente o raio de busca (ex.: 300–400 km) ou utilize o cenário <strong>100% Rodoviário (Cenário E)</strong>.
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {destinationAirports.map((ap, idx) => {
                const road = airportRoutes.find((r) => r.iata === ap.iata);
                const distKm = road?.distanceKm ?? ap.estimatedRoadKm;
                const durMin = road?.durationMinutes ?? ap.estimatedDriveMinutes;
                const isSelected = activeRoute?.iata === ap.iata;
                const isAlternative = idx > 0 || ap.straightLineKm > 45;

                return (
                  <div
                    key={ap.iata}
                    onClick={() => setSelectedAirportIata(ap.iata)}
                    className={`cursor-pointer rounded-xl border p-3 transition ${
                      isSelected
                        ? "bg-white border-indigo-500 ring-2 ring-indigo-100 shadow-xs"
                        : "bg-white border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-black px-1.5 py-0.5 rounded bg-[#0B0F19] text-white">
                            {ap.iata}
                          </span>
                          <span className="text-xs font-bold text-slate-900">
                            {ap.city}/{ap.state}
                          </span>
                          {ap.isPrimaryHub && (
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">
                              Hub
                            </span>
                          )}
                          {isAlternative && (
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-purple-100 text-purple-700">
                              Alternativo
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[240px]">
                          {ap.name}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-xs font-extrabold text-slate-900">
                          {distKm} km
                        </div>
                        <div className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                          <Clock className="w-3 h-3" />
                          <span>{formatDuration(durMin)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {onImportAirForAirport && (
                        <button
                          type="button"
                          disabled={importingIata === ap.iata}
                          onClick={(e) => {
                            e.stopPropagation();
                            onImportAirForAirport(primaryOriginIata, ap.iata, isAlternative);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[10px] font-bold transition"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>
                            {importingIata === ap.iata
                              ? "Buscando voos..."
                              : `Buscar Voos (${primaryOriginIata}→${ap.iata})`}
                          </span>
                        </button>
                      )}
                      {onPrefillGroundQuote && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPrefillGroundQuote({
                              originLabel: `Aeroporto ${ap.iata} (${ap.city})`,
                              destinationLabel: eventPoint.label,
                              originIata: ap.iata,
                              distanceKm: distKm,
                              durationMinutes: durMin,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[10px] font-bold transition"
                        >
                          <Car className="w-3 h-3" />
                          <span>Cotar Transfer {ap.iata}→Evento</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
