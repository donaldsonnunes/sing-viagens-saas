import { findAirportByIata } from "@/data/airports";
import { findGlobalAirportByIata } from "@/lib/worldAirportsSearch";
import type { AirlineKey, PricingRuleConfig } from "@/lib/db";

export type AwardRouteZone =
  | "BR_DOMESTIC"
  | "SOUTH_AMERICA_CONE_SUL"
  | "SOUTH_AMERICA_NORTH"
  | "NORTH_AMERICA"
  | "EUROPE"
  | "OTHER_INTL";

export type AwardCabin = "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS";

export interface FixedAwardRule {
  id: string;
  programKey: AirlineKey;
  programName: string;
  operatingPartners: string;
  zone: AwardRouteZone;
  cabinClass: AwardCabin;
  seasonLabel?: string; // Ex.: "Baixa Temporada (Off-Peak)" | "Alta Temporada (Peak)" | "Ano Todo"
  milesPerLegPerPax: number;
  estimatedTaxPerLegBrl: number;
  notes: string;
  active: boolean;
}

export interface FixedAwardOpportunity {
  rule: FixedAwardRule;
  zone: AwardRouteZone;
  legsCount: number;
  paidSeatsCount: number;
  totalMilesRequired: number;
  mileCostPerThousandApplied: number;
  estimatedMilesCostBrl: number;
  estimatedTaxesBrl: number;
  estimatedTotalCostBrl: number;
  bestDynamicCostBrl: number;
  potentialSavingsBrl: number;
  isSweetSpot: boolean;
}

export const AWARD_ZONE_LABELS: Record<AwardRouteZone, string> = {
  BR_DOMESTIC: "Brasil Doméstico",
  SOUTH_AMERICA_CONE_SUL: "Brasil ↔ Cone Sul (AR, CL, UY, PY)",
  SOUTH_AMERICA_NORTH: "Brasil ↔ América do Sul Norte (CO, PE, EC)",
  NORTH_AMERICA: "Brasil ↔ EUA / Canadá / México",
  EUROPE: "Brasil ↔ Europa",
  OTHER_INTL: "Outros Internacionais",
};

/**
 * Catálogo oficial 2026 de Tabelas Fixas de Parceiras usadas por balcões/agências no Brasil.
 * Todos os valores são POR TRECHO (somente ida) e POR PASSAGEIRO.
 */
export const DEFAULT_FIXED_AWARD_RULES: FixedAwardRule[] = [
  {
    id: "aa-gol-br-dom-eco",
    programKey: "AMERICAN",
    programName: "AAdvantage (American Airlines)",
    operatingPartners: "GOL Linhas Aéreas",
    zone: "BR_DOMESTIC",
    cabinClass: "ECONOMY",
    seasonLabel: "Ano Todo",
    milesPerLegPerPax: 7500,
    estimatedTaxPerLegBrl: 55,
    notes:
      "Qualquer trecho doméstico operado pela GOL custa 7.500 milhas AAdvantage (+ taxas, sem YQ). Excelente em trechos longos/caros ou véspera de eventos.",
    active: true,
  },
  {
    id: "aa-gol-conesul-eco",
    programKey: "AMERICAN",
    programName: "AAdvantage (American Airlines)",
    operatingPartners: "GOL / Parceiras oneworld",
    zone: "SOUTH_AMERICA_CONE_SUL",
    cabinClass: "ECONOMY",
    seasonLabel: "Ano Todo",
    milesPerLegPerPax: 10000,
    estimatedTaxPerLegBrl: 180,
    notes: "Tabela fixa América do Sul Região 2 (Argentina, Chile, Uruguai, Paraguai).",
    active: true,
  },
  {
    id: "aa-gol-conesul-biz",
    programKey: "AMERICAN",
    programName: "AAdvantage (American Airlines)",
    operatingPartners: "Parceiras oneworld",
    zone: "SOUTH_AMERICA_CONE_SUL",
    cabinClass: "BUSINESS",
    seasonLabel: "Ano Todo",
    milesPerLegPerPax: 20000,
    estimatedTaxPerLegBrl: 200,
    notes: "Executiva Cone Sul pela tabela fixa AAdvantage.",
    active: true,
  },
  {
    id: "aa-sa-north-eco",
    programKey: "AMERICAN",
    programName: "AAdvantage (American Airlines)",
    operatingPartners: "GOL / Parceiras oneworld",
    zone: "SOUTH_AMERICA_NORTH",
    cabinClass: "ECONOMY",
    seasonLabel: "Ano Todo",
    milesPerLegPerPax: 12500,
    estimatedTaxPerLegBrl: 190,
    notes: "Tabela fixa Brasil ↔ América do Sul Região 1 (Colômbia, Peru, Equador).",
    active: true,
  },
  {
    id: "aa-usa-eco",
    programKey: "AMERICAN",
    programName: "AAdvantage (American Airlines)",
    operatingPartners: "AA / Parceiras oneworld",
    zone: "NORTH_AMERICA",
    cabinClass: "ECONOMY",
    seasonLabel: "Ano Todo",
    milesPerLegPerPax: 30000,
    estimatedTaxPerLegBrl: 240,
    notes: "Tabela fixa parceiras Brasil ↔ EUA/Canadá em Econômica (sem YQ).",
    active: true,
  },
  {
    id: "aa-usa-prem",
    programKey: "AMERICAN",
    programName: "AAdvantage (American Airlines)",
    operatingPartners: "AA / Parceiras oneworld",
    zone: "NORTH_AMERICA",
    cabinClass: "PREMIUM_ECONOMY",
    seasonLabel: "Ano Todo",
    milesPerLegPerPax: 40000,
    estimatedTaxPerLegBrl: 250,
    notes: "Tabela fixa parceiras Brasil ↔ EUA/Canadá em Premium Economy.",
    active: true,
  },
  {
    id: "aa-usa-biz",
    programKey: "AMERICAN",
    programName: "AAdvantage (American Airlines)",
    operatingPartners: "AA / Parceiras oneworld",
    zone: "NORTH_AMERICA",
    cabinClass: "BUSINESS",
    seasonLabel: "Ano Todo",
    milesPerLegPerPax: 57500,
    estimatedTaxPerLegBrl: 260,
    notes: "Sweet spot clássico: Executiva Brasil ↔ EUA/Canadá por 57.500 mi AAdvantage.",
    active: true,
  },
  {
    id: "aa-eur-eco",
    programKey: "AMERICAN",
    programName: "AAdvantage (American Airlines)",
    operatingPartners: "Iberia, British Airways, Finnair",
    zone: "EUROPE",
    cabinClass: "ECONOMY",
    seasonLabel: "Ano Todo",
    milesPerLegPerPax: 50000,
    estimatedTaxPerLegBrl: 260,
    notes: "Tabela fixa parceiras oneworld Brasil ↔ Europa (preferir Iberia para evitar YQ da British).",
    active: true,
  },
  {
    id: "aa-eur-biz",
    programKey: "AMERICAN",
    programName: "AAdvantage (American Airlines)",
    operatingPartners: "Iberia, British Airways, Finnair",
    zone: "EUROPE",
    cabinClass: "BUSINESS",
    seasonLabel: "Ano Todo",
    milesPerLegPerPax: 87500,
    estimatedTaxPerLegBrl: 300,
    notes: "Executiva Brasil ↔ Europa via tabela fixa AAdvantage.",
    active: true,
  },
  {
    id: "iberia-eur-offpeak-eco",
    programKey: "IBERIA",
    programName: "Iberia Plus (Avios)",
    operatingPartners: "Iberia (GRU/GIG ↔ MAD)",
    zone: "EUROPE",
    cabinClass: "ECONOMY",
    seasonLabel: "Baixa Temporada (Off-Peak)",
    milesPerLegPerPax: 20000,
    estimatedTaxPerLegBrl: 280,
    notes: "Banda 6 Off-Peak (20.000 Avios/trecho). Avios transfere 1:1 de British/Qatar.",
    active: true,
  },
  {
    id: "iberia-eur-peak-eco",
    programKey: "IBERIA",
    programName: "Iberia Plus (Avios)",
    operatingPartners: "Iberia (GRU/GIG ↔ MAD)",
    zone: "EUROPE",
    cabinClass: "ECONOMY",
    seasonLabel: "Alta Temporada (Peak)",
    milesPerLegPerPax: 24250,
    estimatedTaxPerLegBrl: 280,
    notes: "Banda 6 Peak (24.250 Avios/trecho) — muito forte em alta temporada/shows na Europa.",
    active: true,
  },
  {
    id: "iberia-eur-offpeak-prem",
    programKey: "IBERIA",
    programName: "Iberia Plus (Avios)",
    operatingPartners: "Iberia (GRU/GIG ↔ MAD)",
    zone: "EUROPE",
    cabinClass: "PREMIUM_ECONOMY",
    seasonLabel: "Baixa Temporada (Off-Peak)",
    milesPerLegPerPax: 36750,
    estimatedTaxPerLegBrl: 310,
    notes: "Premium Economy Off-Peak Brasil ↔ Madrid.",
    active: true,
  },
  {
    id: "iberia-eur-offpeak-biz",
    programKey: "IBERIA",
    programName: "Iberia Plus (Avios)",
    operatingPartners: "Iberia (GRU/GIG ↔ MAD)",
    zone: "EUROPE",
    cabinClass: "BUSINESS",
    seasonLabel: "Baixa Temporada (Off-Peak)",
    milesPerLegPerPax: 50500,
    estimatedTaxPerLegBrl: 350,
    notes: "Um dos melhores sweet spots do mercado: Executiva Brasil ↔ Madrid por 50.500 Avios!",
    active: true,
  },
  {
    id: "iberia-eur-peak-biz",
    programKey: "IBERIA",
    programName: "Iberia Plus (Avios)",
    operatingPartners: "Iberia (GRU/GIG ↔ MAD)",
    zone: "EUROPE",
    cabinClass: "BUSINESS",
    seasonLabel: "Alta Temporada (Peak)",
    milesPerLegPerPax: 74000,
    estimatedTaxPerLegBrl: 350,
    notes: "Executiva Brasil ↔ Madrid em Alta Temporada (74.000 Avios).",
    active: true,
  },
  {
    id: "latam-partner-usa-eco",
    programKey: "LATAM",
    programName: "LATAM Pass (Tabela Fixa Parceiras)",
    operatingPartners: "Delta, Aeroméxico, parceiras",
    zone: "NORTH_AMERICA",
    cabinClass: "ECONOMY",
    seasonLabel: "Ano Todo",
    milesPerLegPerPax: 68400,
    estimatedTaxPerLegBrl: 240,
    notes: "Tabela fixa parceiras LATAM Pass Brasil ↔ América do Norte (protege contra picos).",
    active: true,
  },
  {
    id: "latam-partner-eur-eco",
    programKey: "LATAM",
    programName: "LATAM Pass (Tabela Fixa Parceiras)",
    operatingPartners: "Iberia, British, Lufthansa, Swiss, Air France, KLM, Qatar",
    zone: "EUROPE",
    cabinClass: "ECONOMY",
    seasonLabel: "Ano Todo",
    milesPerLegPerPax: 96840,
    estimatedTaxPerLegBrl: 290,
    notes: "Tabela fixa parceiras LATAM Pass Brasil ↔ Europa.",
    active: true,
  },
  {
    id: "tap-star-usa-eco",
    programKey: "TAP",
    programName: "TAP Miles&Go (Star Alliance)",
    operatingPartners: "United, Copa, Avianca, Air Canada",
    zone: "NORTH_AMERICA",
    cabinClass: "ECONOMY",
    seasonLabel: "Ano Todo (mai/2026)",
    milesPerLegPerPax: 65000,
    estimatedTaxPerLegBrl: 220,
    notes: "United, Copa e Avianca não cobram sobretaxa de combustível (YQ).",
    active: true,
  },
  {
    id: "tap-star-usa-biz",
    programKey: "TAP",
    programName: "TAP Miles&Go (Star Alliance)",
    operatingPartners: "United, Copa, Avianca, Air Canada",
    zone: "NORTH_AMERICA",
    cabinClass: "BUSINESS",
    seasonLabel: "Ano Todo (mai/2026)",
    milesPerLegPerPax: 105000,
    estimatedTaxPerLegBrl: 250,
    notes: "Executiva Star Alliance Brasil ↔ América do Norte (sem YQ em United/Copa/Avianca).",
    active: true,
  },
  {
    id: "tap-star-eur-eco",
    programKey: "TAP",
    programName: "TAP Miles&Go (Star Alliance)",
    operatingPartners: "Lufthansa, Swiss, Turkish, United",
    zone: "EUROPE",
    cabinClass: "ECONOMY",
    seasonLabel: "Ano Todo (mai/2026)",
    milesPerLegPerPax: 85000,
    estimatedTaxPerLegBrl: 380,
    notes: "Tabela fixa Star Alliance Brasil ↔ Europa (atenção a YQ em Lufthansa/Swiss).",
    active: true,
  },
  {
    id: "tap-star-eur-biz",
    programKey: "TAP",
    programName: "TAP Miles&Go (Star Alliance)",
    operatingPartners: "Lufthansa, Swiss, Turkish, United",
    zone: "EUROPE",
    cabinClass: "BUSINESS",
    seasonLabel: "Ano Todo (mai/2026)",
    milesPerLegPerPax: 130000,
    estimatedTaxPerLegBrl: 450,
    notes: "Executiva Star Alliance Brasil ↔ Europa via TAP Miles&Go.",
    active: true,
  },
];

const CONE_SUL_COUNTRIES = new Set([
  "argentina",
  "ar",
  "chile",
  "cl",
  "uruguai",
  "uruguay",
  "uy",
  "paraguai",
  "paraguay",
  "py",
]);
const SA_NORTH_COUNTRIES = new Set([
  "colômbia",
  "colombia",
  "co",
  "peru",
  "pe",
  "equador",
  "ecuador",
  "ec",
  "bolívia",
  "bolivia",
  "bo",
]);
const NORTH_AMERICA_COUNTRIES = new Set([
  "eua",
  "estados unidos",
  "usa",
  "us",
  "united states",
  "united states of america",
  "canadá",
  "canada",
  "ca",
  "méxico",
  "mexico",
  "mx",
  "panamá",
  "panama",
  "pa",
  "república dominicana",
  "republica dominicana",
  "dominican republic",
  "do",
]);
const EUROPE_COUNTRIES = new Set([
  "portugal",
  "pt",
  "espanha",
  "spain",
  "es",
  "frança",
  "franca",
  "france",
  "fr",
  "reino unido",
  "inglaterra",
  "united kingdom",
  "uk",
  "gb",
  "itália",
  "italia",
  "italy",
  "it",
  "alemanha",
  "germany",
  "de",
  "holanda",
  "netherlands",
  "nl",
  "suíça",
  "suica",
  "switzerland",
  "ch",
  "bélgica",
  "belgica",
  "belgium",
  "be",
  "irlanda",
  "ireland",
  "ie",
  "áustria",
  "austria",
  "at",
  "grécia",
  "grecia",
  "greece",
  "gr",
  "suécia",
  "suecia",
  "sweden",
  "se",
  "dinamarca",
  "denmark",
  "dk",
  "noruega",
  "norway",
  "no",
  "finlândia",
  "finlandia",
  "finland",
  "fi",
  "polônia",
  "polonia",
  "poland",
  "pl",
  "turquia",
  "turkey",
  "tr",
]);

export function classifyAwardRouteZone(originIata: string, destinationIata: string): AwardRouteZone {
  const cleanOrig = String(originIata || "").trim().toUpperCase();
  const cleanDest = String(destinationIata || "").trim().toUpperCase();
  const orig = findAirportByIata(cleanOrig) || findGlobalAirportByIata(cleanOrig);
  const dest = findAirportByIata(cleanDest) || findGlobalAirportByIata(cleanDest);

  const origCountry = String(orig?.country || "").toLowerCase().trim();
  const destCountry = String(dest?.country || "").toLowerCase().trim();

  if (orig && dest && !orig.isInternational && !dest.isInternational) {
    return "BR_DOMESTIC";
  }

  const foreignCountries = [origCountry, destCountry].filter(
    (c) => c && c !== "brasil" && c !== "brazil" && c !== "br"
  );

  for (const c of foreignCountries) {
    if (EUROPE_COUNTRIES.has(c)) return "EUROPE";
    if (NORTH_AMERICA_COUNTRIES.has(c)) return "NORTH_AMERICA";
    if (CONE_SUL_COUNTRIES.has(c)) return "SOUTH_AMERICA_CONE_SUL";
    if (SA_NORTH_COUNTRIES.has(c)) return "SOUTH_AMERICA_NORTH";
  }

  return "OTHER_INTL";
}

export function evaluateFixedAwardOpportunities(params: {
  origin: string;
  destination: string;
  cabinClass: AwardCabin;
  tripType: "ONE_WAY" | "ROUND_TRIP";
  paidSeatsCount?: number;
  bestDynamicCostBrl?: number;
  pricingConfig?: PricingRuleConfig | null;
  customRules?: FixedAwardRule[] | null;
}): FixedAwardOpportunity[] {
  const zone = classifyAwardRouteZone(params.origin, params.destination);
  const legsCount = params.tripType === "ROUND_TRIP" ? 2 : 1;
  const paidSeatsCount = Math.max(1, Math.round(Number(params.paidSeatsCount || 1)));
  const bestDynamic = Math.max(0, Number(params.bestDynamicCostBrl || 0));

  const rulesSource =
    Array.isArray(params.customRules) && params.customRules.length > 0
      ? params.customRules
      : Array.isArray(params.pricingConfig?.fixedAwardRules) &&
        params.pricingConfig!.fixedAwardRules!.length > 0
      ? params.pricingConfig!.fixedAwardRules!
      : DEFAULT_FIXED_AWARD_RULES;

  const matching = rulesSource.filter(
    (r) => r.active !== false && r.zone === zone && r.cabinClass === params.cabinClass
  );

  const table = params.pricingConfig?.mileCostPerThousand;
  const fallbackOther = Number(table?.OUTRAS) > 0 ? Number(table?.OUTRAS) : 80;

  return matching
    .map((rule) => {
      const rate = Number(table?.[rule.programKey]);
      const mileCostPerThousandApplied =
        Number.isFinite(rate) && rate > 0 ? rate : fallbackOther;
      const totalMilesRequired = Math.round(
        rule.milesPerLegPerPax * legsCount * paidSeatsCount
      );
      const estimatedMilesCostBrl =
        Math.round(((totalMilesRequired / 1000) * mileCostPerThousandApplied) * 100) / 100;
      const estimatedTaxesBrl =
        Math.round(rule.estimatedTaxPerLegBrl * legsCount * paidSeatsCount * 100) / 100;
      const estimatedTotalCostBrl =
        Math.round((estimatedMilesCostBrl + estimatedTaxesBrl) * 100) / 100;

      const potentialSavingsBrl =
        bestDynamic > 0
          ? Math.round((bestDynamic - estimatedTotalCostBrl) * 100) / 100
          : 0;
      const isSweetSpot =
        bestDynamic > 0 ? estimatedTotalCostBrl < bestDynamic : true;

      return {
        rule,
        zone,
        legsCount,
        paidSeatsCount,
        totalMilesRequired,
        mileCostPerThousandApplied,
        estimatedMilesCostBrl,
        estimatedTaxesBrl,
        estimatedTotalCostBrl,
        bestDynamicCostBrl: bestDynamic,
        potentialSavingsBrl,
        isSweetSpot,
      };
    })
    .sort((a, b) => a.estimatedTotalCostBrl - b.estimatedTotalCostBrl);
}
