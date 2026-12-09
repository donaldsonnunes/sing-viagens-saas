/**
 * Serviço Geográfico Independente (Fase 2 — v5.0.0)
 * - Geocodificação (Nominatim OpenStreetMap c/ timeout + fallback catálogo Brasil)
 * - Busca de aeroportos alternativos por raio configurável (Haversine + estimativa rodoviária)
 * - Cálculo de distância e duração rodoviária (OSRM c/ timeout + fallback Haversine x 1.28)
 *
 * IMPORTANTE (Seção 8): Mapas fornecem geografia, distância e tempo de rota — NUNCA preço comercial.
 */

import {
  BRAZIL_CITY_COORDS_FALLBACK,
  GEO_AIRPORTS,
  type GeoAirportRecord,
} from "@/lib/logistics/brazilAirportCoords";
import type {
  GeoPoint,
  NearbyAirportOption,
  RoadRouteEstimate,
} from "@/lib/logistics/types";

const EARTH_RADIUS_KM = 6371;
const ROAD_CIRCUITY_FACTOR = 1.28; // fator médio rodoviário Brasil sobre linha reta
const AVG_HIGHWAY_SPEED_KMH = 72;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 10) / 10;
}

export function findGeoAirportByIata(iata: string): GeoAirportRecord | null {
  const code = String(iata || "").trim().toUpperCase();
  if (!code) return null;
  return GEO_AIRPORTS.find((a) => a.iata === code) || null;
}

/**
 * Identifica aeroportos relevantes próximos a um ponto geográfico (origem ou endereço do evento)
 * respeitando o raio configurável (padrão 200 km).
 */
export function findNearbyAlternativeAirports(
  lat: number,
  lon: number,
  radiusKm = 200,
  limit = 5
): NearbyAirportOption[] {
  const safeRadius = Math.max(30, Math.min(800, Number(radiusKm) || 200));

  const ranked: NearbyAirportOption[] = GEO_AIRPORTS.map((ap) => {
    const straight = haversineDistanceKm(lat, lon, ap.lat, ap.lon);
    const estRoadKm = Math.max(5, Math.round(straight * ROAD_CIRCUITY_FACTOR));
    const estMinutes = Math.max(
      15,
      Math.round((estRoadKm / AVG_HIGHWAY_SPEED_KMH) * 60)
    );
    return {
      iata: ap.iata,
      name: ap.name,
      city: ap.city,
      state: ap.state,
      country: ap.country,
      lat: ap.lat,
      lon: ap.lon,
      straightLineKm: straight,
      estimatedRoadKm: estRoadKm,
      estimatedDriveMinutes: estMinutes,
      isPrimaryHub: ap.isPrimaryHub,
    };
  })
    .filter((a) => a.straightLineKm <= safeRadius)
    .sort((a, b) => a.straightLineKm - b.straightLineKm);

  if (ranked.length > 0) {
    return ranked.slice(0, limit);
  }

  // Fallback se destino remoto estiver fora do raio inicial: devolve o aeroporto mais próximo disponível
  return GEO_AIRPORTS.map((ap) => {
    const straight = haversineDistanceKm(lat, lon, ap.lat, ap.lon);
    const estRoadKm = Math.max(5, Math.round(straight * ROAD_CIRCUITY_FACTOR));
    return {
      iata: ap.iata,
      name: ap.name,
      city: ap.city,
      state: ap.state,
      country: ap.country,
      lat: ap.lat,
      lon: ap.lon,
      straightLineKm: straight,
      estimatedRoadKm: estRoadKm,
      estimatedDriveMinutes: Math.max(
        15,
        Math.round((estRoadKm / AVG_HIGHWAY_SPEED_KMH) * 60)
      ),
      isPrimaryHub: ap.isPrimaryHub,
    };
  })
    .sort((a, b) => a.straightLineKm - b.straightLineKm)
    .slice(0, Math.min(2, limit));
}

function normalizeGeoString(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function lookupFallbackGeoPoint(query: string): GeoPoint | null {
  const norm = normalizeGeoString(query);
  if (!norm) return null;

  // 1. Código IATA exato (3 letras)
  const upper3 = query.trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(upper3)) {
    const ap = findGeoAirportByIata(upper3);
    if (ap) {
      return {
        label: `${ap.city} (${ap.iata})`,
        city: ap.city,
        state: ap.state,
        country: ap.country,
        lat: ap.lat,
        lon: ap.lon,
        source: "AIRPORT_CATALOG",
      };
    }
  }

  // 2. Catálogo offline de cidades brasileiras (inclui destinos sem aeroporto como Barretos, Gramado, Jaguariúna)
  for (const item of BRAZIL_CITY_COORDS_FALLBACK) {
    if (norm === item.match || norm.includes(item.match)) {
      return {
        label: `${item.city}, ${item.state}`,
        city: item.city,
        state: item.state,
        country: "BR",
        address: query.trim(),
        lat: item.lat,
        lon: item.lon,
        source: "CITY_CATALOG_FALLBACK",
      };
    }
  }

  // 3. Matching por cidade de aeroporto
  for (const ap of GEO_AIRPORTS) {
    const apCityNorm = normalizeGeoString(ap.city);
    if (apCityNorm && (norm === apCityNorm || norm.includes(apCityNorm))) {
      return {
        label: `${ap.city}, ${ap.state}`,
        city: ap.city,
        state: ap.state,
        country: ap.country,
        address: query.trim(),
        lat: ap.lat,
        lon: ap.lon,
        source: "AIRPORT_CATALOG",
      };
    }
  }

  return null;
}

/**
 * Geocodifica endereço ou cidade via Nominatim (OpenStreetMap) com timeout de 4s
 * e fallback automático para o catálogo local (nunca trava nem derruba o portal).
 */
export async function geocodeLocation(
  query: string,
  options?: { allowExternalApi?: boolean; timeoutMs?: number }
): Promise<GeoPoint | null> {
  const trimmed = String(query || "").trim();
  if (!trimmed) return null;

  const allowExternal = options?.allowExternalApi !== false;
  const timeoutMs = options?.timeoutMs ?? 4000;

  if (allowExternal) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&q=${encodeURIComponent(
        trimmed
      )}`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "SingViagensLogistics/5.0 (contato@singviagens.com.br)",
          "Accept-Language": "pt-BR,pt;q=0.9",
        },
        signal: controller.signal,
        cache: "no-store",
      });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          const hit = rows[0];
          const lat = Number(hit.lat);
          const lon = Number(hit.lon);
          if (Number.isFinite(lat) && Number.isFinite(lon)) {
            const addr = hit.address || {};
            const city =
              addr.city ||
              addr.town ||
              addr.municipality ||
              addr.village ||
              trimmed.split(",")[0].trim();
            const state = addr.state_code || addr.state || "";
            const country = String(addr.country_code || "br").toUpperCase();
            return {
              label: hit.display_name || trimmed,
              city,
              state,
              country,
              address: trimmed,
              lat,
              lon,
              source: "NOMINATIM_LIVE",
            };
          }
        }
      }
    } catch {
      // Timeout ou falha de rede -> segue para fallback local silenciosamente
    } finally {
      clearTimeout(timer);
    }
  }

  return lookupFallbackGeoPoint(trimmed);
}

/**
 * Calcula distância e tempo rodoviário entre dois pontos via OSRM (timeout 4s)
 * com fallback resiliente para Haversine × 1,28 (sempre sinalizado em `source`).
 */
export async function calculateRoadRoute(
  originLat: number,
  originLon: number,
  destLat: number,
  destLon: number,
  options?: { allowExternalApi?: boolean; timeoutMs?: number }
): Promise<RoadRouteEstimate> {
  const allowExternal = options?.allowExternalApi !== false;
  const timeoutMs = options?.timeoutMs ?? 4000;

  if (allowExternal) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${originLon},${originLat};${destLon},${destLat}?overview=simplified&geometries=geojson`;
      const res = await fetch(url, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        const route = data?.routes?.[0];
        if (route && Number.isFinite(route.distance) && Number.isFinite(route.duration)) {
          const coords: Array<[number, number]> = Array.isArray(
            route.geometry?.coordinates
          )
            ? route.geometry.coordinates
                .slice(0, 80)
                .map((c: [number, number]) => [Number(c[1]), Number(c[0])])
            : [];
          return {
            originLat,
            originLon,
            destLat,
            destLon,
            distanceKm: Math.max(1, Math.round((route.distance / 1000) * 10) / 10),
            durationMinutes: Math.max(5, Math.round(route.duration / 60)),
            source: "OSRM_LIVE",
            polyline: coords,
          };
        }
      }
    } catch {
      // Timeout ou falha externa -> fallback determinístico
    } finally {
      clearTimeout(timer);
    }
  }

  const straight = haversineDistanceKm(originLat, originLon, destLat, destLon);
  const roadKm = Math.max(2, Math.round(straight * ROAD_CIRCUITY_FACTOR * 10) / 10);
  const durationMinutes = Math.max(
    10,
    Math.round((roadKm / AVG_HIGHWAY_SPEED_KMH) * 60)
  );

  return {
    originLat,
    originLon,
    destLat,
    destLon,
    distanceKm: roadKm,
    durationMinutes,
    source: "HAVERSINE_ESTIMATED",
    polyline: [
      [originLat, originLon],
      [destLat, destLon],
    ],
  };
}
