import worldAirportsRaw from "@/data/worldAirportsCompact.json" with { type: "json" };
import {
  AIRPORTS,
  METRO_CITY_GROUPS,
  type Airport,
  findAirportByIata,
  getAirportAliases,
  isSameCityAirports,
  normalizeAirportText,
} from "@/data/airports";

type CompactWorldRow = [
  iata: string,
  city: string,
  name: string,
  stateOrCountry: string,
  country: string,
  isoCountry: string,
  rank: number,
];

interface IndexedAirport {
  airport: Airport;
  rank: number;
  iataNorm: string;
  cityNorm: string;
  nameNorm: string;
  stateNorm: string;
  countryNorm: string;
  groupNorm: string;
  aliases: Array<{ raw: string; norm: string }>;
}

let cachedIndex: IndexedAirport[] | null = null;
let cachedByIata: Map<string, Airport> | null = null;

function buildGlobalIndex(): { index: IndexedAirport[]; byIata: Map<string, Airport> } {
  if (cachedIndex && cachedByIata) {
    return { index: cachedIndex, byIata: cachedByIata };
  }

  const byIata = new Map<string, Airport>();
  const index: IndexedAirport[] = [];

  const pushEntry = (airport: Airport, rank: number, isMetro = false) => {
    const aliases = getAirportAliases(airport.iata).map((raw) => ({
      raw,
      norm: normalizeAirportText(raw),
    }));
    index.push({
      airport,
      rank,
      iataNorm: airport.iata.toLowerCase(),
      cityNorm: normalizeAirportText(airport.city),
      nameNorm: normalizeAirportText(airport.name),
      stateNorm: normalizeAirportText(airport.stateOrCountry),
      countryNorm: normalizeAirportText(airport.country),
      groupNorm: normalizeAirportText(airport.cityGroup || ""),
      aliases,
    });
    if (!isMetro || !byIata.has(airport.iata)) {
      byIata.set(airport.iata, airport);
    }
  };

  // 1. Grupos metropolitanos ("Todos os aeroportos" — SAO, RIO, NYC, LON, PAR...)
  for (const metro of METRO_CITY_GROUPS) {
    pushEntry(metro, 5, true);
  }

  // 2. Aeroportos curados em português (alta prioridade)
  const curatedSet = new Set<string>();
  for (const ap of AIRPORTS) {
    curatedSet.add(ap.iata);
    pushEntry(ap, ap.country === "Brasil" ? 4 : 3.5, false);
  }

  // 3. Base mundial completa (~5.500 aeroportos comerciais IATA do mundo)
  const rows = worldAirportsRaw as CompactWorldRow[];
  for (const row of rows) {
    const iata = row[0];
    if (!iata || curatedSet.has(iata)) continue;
    const isoCountry = row[5];
    const airport: Airport = {
      iata,
      city: row[1] || iata,
      name: row[2] || `Aeroporto ${iata}`,
      stateOrCountry: row[3] || row[4] || isoCountry,
      country: row[4] || isoCountry,
      isInternational: isoCountry !== "BR",
    };
    const rank = (row[6] || 1) + (isoCountry === "BR" ? 0.5 : 0);
    pushEntry(airport, rank, false);
  }

  cachedIndex = index;
  cachedByIata = byIata;
  return { index, byIata };
}

export function getGlobalAirportsStats(): {
  totalAirports: number;
  totalMetroGroups: number;
  brazilAirports: number;
} {
  const { index } = buildGlobalIndex();
  let totalAirports = 0;
  let totalMetroGroups = 0;
  let brazilAirports = 0;
  for (const entry of index) {
    if (entry.airport.isMetroGroup) {
      totalMetroGroups++;
    } else {
      totalAirports++;
      if (entry.airport.country === "Brasil") brazilAirports++;
    }
  }
  return { totalAirports, totalMetroGroups, brazilAirports };
}

export function findGlobalAirportByIata(iata?: string | null): Airport | null {
  const code = String(iata || "").trim().toUpperCase();
  if (!code) return null;
  const curated = findAirportByIata(code);
  if (curated) return curated;
  const { byIata } = buildGlobalIndex();
  return byIata.get(code) || null;
}

export function searchGlobalAirports(
  query: string,
  options?: {
    excludeSameCityAsIata?: string | null;
    limit?: number;
    includeMetroGroups?: boolean;
  }
): {
  results: Airport[];
  blockedBySameCity: boolean;
  totalCatalogCount: number;
} {
  const { index, byIata } = buildGlobalIndex();
  const excludeIata = String(options?.excludeSameCityAsIata || "").trim().toUpperCase();
  const limit = Math.max(1, Math.min(60, options?.limit ?? 25));
  const includeMetroGroups = options?.includeMetroGroups !== false;
  const totalCatalogCount = index.filter((e) => !e.airport.isMetroGroup).length;

  const q = normalizeAirportText(query);

  if (!q) {
    const ordered: Airport[] = [];
    const seen = new Set<string>();
    const pushIfAllowed = (ap: Airport) => {
      if (!includeMetroGroups && ap.isMetroGroup) return;
      if (excludeIata && isSameCityAirports(ap.iata, excludeIata)) return;
      const key = `${ap.isMetroGroup ? "M" : "A"}:${ap.iata}`;
      if (seen.has(key)) return;
      seen.add(key);
      ordered.push(ap);
    };

    for (const metroCode of ["SAO", "RIO", "BHZ"]) {
      const m = METRO_CITY_GROUPS.find((x) => x.iata === metroCode);
      if (m) {
        pushIfAllowed(m);
        for (const member of m.memberIatas || []) {
          const ap = byIata.get(member);
          if (ap) pushIfAllowed(ap);
        }
      }
    }
    for (const ap of AIRPORTS) {
      pushIfAllowed(ap);
      if (ordered.length >= limit) break;
    }

    return { results: ordered.slice(0, limit), blockedBySameCity: false, totalCatalogCount };
  }

  const scoredAll: Array<{ airport: Airport; score: number; excluded: boolean }> = [];

  for (const entry of index) {
    if (!includeMetroGroups && entry.airport.isMetroGroup) continue;

    let baseScore = 0;
    let matchedAlias: string | undefined;

    if (entry.iataNorm === q) {
      baseScore = entry.airport.isMetroGroup ? 130 : 125;
    } else if (entry.iataNorm.startsWith(q)) {
      baseScore = entry.airport.isMetroGroup ? 105 : 100;
    } else if (entry.cityNorm === q) {
      baseScore = entry.airport.isMetroGroup ? 115 : 102;
    } else if (entry.cityNorm.startsWith(q)) {
      baseScore = entry.airport.isMetroGroup ? 96 : 88;
    } else if (entry.cityNorm.includes(q)) {
      baseScore = entry.airport.isMetroGroup ? 76 : 68;
    } else if (entry.groupNorm && entry.groupNorm === q) {
      baseScore = entry.airport.isMetroGroup ? 110 : 72;
    } else {
      const aliasHit = entry.aliases.find(
        (al) => al.norm === q || al.norm.startsWith(q)
      );
      if (aliasHit) {
        baseScore = aliasHit.norm === q ? 92 : 82;
        matchedAlias = aliasHit.raw;
      } else if (entry.nameNorm.includes(q)) {
        baseScore = 58;
      } else if (entry.stateNorm.includes(q) || entry.countryNorm.includes(q)) {
        baseScore = entry.airport.isMetroGroup ? 42 : 36;
      }
    }

    if (baseScore > 0) {
      const finalScore = baseScore + entry.rank * 2;
      const excluded = Boolean(
        excludeIata && isSameCityAirports(entry.airport.iata, excludeIata)
      );
      scoredAll.push({
        airport: matchedAlias ? { ...entry.airport, matchedAlias } : entry.airport,
        score: finalScore,
        excluded,
      });
    }
  }

  scoredAll.sort((a, b) => b.score - a.score);

  const allowed = scoredAll.filter((s) => !s.excluded);
  const blockedBySameCity = allowed.length === 0 && scoredAll.some((s) => s.excluded);

  // Árvore de aeroportos: sempre posiciona os aeroportos de um grupo metropolitano logo abaixo dele
  const finalList: Airport[] = [];
  const addedKeys = new Set<string>();
  const pushUnique = (item: Airport) => {
    const key = `${item.isMetroGroup ? "M" : "A"}:${item.iata}`;
    if (addedKeys.has(key)) return;
    if (excludeIata && isSameCityAirports(item.iata, excludeIata)) return;
    addedKeys.add(key);
    finalList.push(item);
  };

  for (const entry of allowed) {
    if (finalList.length >= limit) break;
    pushUnique(entry.airport);
    if (entry.airport.isMetroGroup && entry.airport.memberIatas?.length) {
      for (const memberCode of entry.airport.memberIatas) {
        if (finalList.length >= limit) break;
        const memberAp = byIata.get(memberCode);
        if (memberAp) {
          pushUnique(
            entry.airport.matchedAlias
              ? { ...memberAp, matchedAlias: entry.airport.matchedAlias }
              : memberAp
          );
        }
      }
    }
  }

  return {
    results: finalList.slice(0, limit),
    blockedBySameCity,
    totalCatalogCount,
  };
}
