import type { EconomilhaProgram } from "@/lib/economilhaService";
import type { AwardRouteZone } from "@/lib/fixedAwardTable";

export interface PartnerProgramRecommendation {
  program: EconomilhaProgram;
  /** Peso estratégico combinando força da parceria + custo do milheiro no Brasil + disponibilidade via API */
  weight: number;
  /** Papel do programa nesta escolha */
  role: "OWN_OR_LOCAL" | "PARTNER_CHEAP_MILES" | "ALLIANCE_FIXED_TABLE";
  /** Explicação curta para transparência no painel do atendente */
  reason: string;
}

export interface CarrierPartnershipProfile {
  iataPrefixes: string[];
  nameTokens: string[];
  displayName: string;
  domesticPrograms: PartnerProgramRecommendation[];
  internationalPrograms: PartnerProgramRecommendation[];
}

/**
 * Companhias ultra low-cost que NÃO possuem emissão via programas de milhas na EconoMilha.
 * Continuam visíveis normalmente em dinheiro (Google Flights), mas não ocupam vaga na busca paga de milhas.
 */
export const PURE_LOW_COST_PREFIXES = new Set([
  "NK", // Spirit
  "F9", // Frontier
  "DM", // Arajet
  "JA", // JetSmart
  "H2", // SKY Airline
  "FO", // Flybondi
  "FR", // Ryanair
  "U2", // easyJet
  "W6", // Wizz Air
  "WN", // Southwest
  "SY", // Sun Country
  "G4", // Allegiant
]);

export const PURE_LOW_COST_NAME_TOKENS = [
  "spirit",
  "frontier",
  "arajet",
  "jetsmart",
  "sky airline",
  "flybondi",
  "ryanair",
  "easyjet",
  "wizz",
  "southwest",
  "sun country",
  "allegiant",
];

/**
 * Cias aéreas locais de referência com programas fortes de milhas em cada região geográfica
 * (ex.: Iberia e TAP para Europa; AAdvantage e Copa para EUA/Américas).
 */
export const REGIONAL_LOCAL_PROGRAMS_BY_ZONE: Record<
  AwardRouteZone,
  Array<{
    program: EconomilhaProgram;
    partnerPrefixes: string[];
    label: string;
  }>
> = {
  BR_DOMESTIC: [
    { program: "LATAM", partnerPrefixes: ["LA", "JJ"], label: "Cia local Brasil (LATAM)" },
    { program: "SMILES", partnerPrefixes: ["G3"], label: "Cia local Brasil (GOL Smiles)" },
    { program: "AZUL", partnerPrefixes: ["AD"], label: "Cia local Brasil (TudoAzul)" },
  ],
  NORTH_AMERICA: [
    {
      program: "AADVANTAGE",
      partnerPrefixes: ["AA", "AS", "G3", "B6"],
      label: "Cia local EUA (AAdvantage)",
    },
    {
      program: "COPA",
      partnerPrefixes: ["CM", "UA", "AC", "AV"],
      label: "Hub Américas / Star Alliance (Copa ConnectMiles)",
    },
  ],
  EUROPE: [
    {
      program: "IBERIA",
      partnerPrefixes: ["IB", "BA", "AY", "LA", "JJ", "QR", "AA"],
      label: "Cia local Europa (Iberia Plus Avios)",
    },
    {
      program: "TAP",
      partnerPrefixes: ["TP", "LH", "LX", "OS", "TK", "UA", "AD"],
      label: "Cia local Europa (TAP Miles&Go)",
    },
  ],
  SOUTH_AMERICA_CONE_SUL: [
    {
      program: "LATAM",
      partnerPrefixes: ["LA", "JJ", "4C", "LP", "XL"],
      label: "Hub local América do Sul (LATAM Pass)",
    },
    {
      program: "SMILES",
      partnerPrefixes: ["G3", "AR", "AV"],
      label: "Malha Cone Sul + Parceira Aerolíneas (Smiles)",
    },
    {
      program: "AADVANTAGE",
      partnerPrefixes: ["AA", "G3"],
      label: "Tabela Fixa Cone Sul 10k (AAdvantage)",
    },
  ],
  SOUTH_AMERICA_NORTH: [
    {
      program: "SMILES",
      partnerPrefixes: ["G3", "AV", "CM"],
      label: "Parceira Avianca/Copa América do Sul (Smiles)",
    },
    {
      program: "LATAM",
      partnerPrefixes: ["LA", "JJ", "4C", "LP", "XL"],
      label: "Hub local Bogotá/Lima/Quito (LATAM Pass)",
    },
    {
      program: "COPA",
      partnerPrefixes: ["CM", "AV"],
      label: "Hub Panamá/Colômbia (Copa ConnectMiles)",
    },
  ],
  OTHER_INTL: [
    {
      program: "SMILES",
      partnerPrefixes: ["QR", "TK", "EK", "ET", "SA", "AT", "AF", "KL"],
      label: "Hub Parceiras Globais (GOL Smiles)",
    },
    {
      program: "LATAM",
      partnerPrefixes: ["LA", "JJ", "QR", "DL", "LH", "LX", "BA", "IB"],
      label: "Parceiras Globais (LATAM Pass)",
    },
  ],
};

/**
 * Matriz Oficial de Parcerias Aéreas (Cia Operadora no Voo -> Programas Emissores em Milhas).
 * Ordenada combinando:
 *  1) Programas brasileiros parceiros com milheiro barato (Smiles ~R$ 17, Azul ~R$ 14-24, LATAM ~R$ 25)
 *  2) Programa próprio / cia aérea local da região (AAdvantage nos EUA, Iberia/TAP na Europa, Copa nas Américas)
 *  3) Tabelas fixas de alianças (oneworld / Star Alliance)
 */
export const CARRIER_PARTNERSHIP_CATALOG: CarrierPartnershipProfile[] = [
  {
    iataPrefixes: ["QR"],
    nameTokens: ["qatar"],
    displayName: "Qatar Airways",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira GOL Smiles emite Qatar (QR)",
      },
      {
        program: "LATAM",
        weight: 92,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira LATAM Pass emite Qatar (QR)",
      },
      {
        program: "AADVANTAGE",
        weight: 82,
        role: "ALLIANCE_FIXED_TABLE",
        reason: "Parceira oneworld AAdvantage emite Qatar (QR)",
      },
      {
        program: "IBERIA",
        weight: 76,
        role: "ALLIANCE_FIXED_TABLE",
        reason: "Ecossistema Avios 1:1 com Qatar (QR)",
      },
    ],
  },
  {
    iataPrefixes: ["AA", "AS"],
    nameTokens: ["american", "alaska"],
    displayName: "American Airlines",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "AADVANTAGE",
        weight: 100,
        role: "OWN_OR_LOCAL",
        reason: "Cia local EUA (AAdvantage + Tabela Fixa)",
      },
      {
        program: "SMILES",
        weight: 96,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira GOL Smiles emite American (AA)",
      },
    ],
  },
  {
    iataPrefixes: ["IB"],
    nameTokens: ["iberia"],
    displayName: "Iberia",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "IBERIA",
        weight: 100,
        role: "OWN_OR_LOCAL",
        reason: "Cia local Europa Iberia Plus (Avios 20k/24.25k)",
      },
      {
        program: "SMILES",
        weight: 93,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira GOL Smiles emite Iberia (IB)",
      },
      {
        program: "LATAM",
        weight: 90,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira LATAM Pass emite Iberia (IB)",
      },
      {
        program: "AADVANTAGE",
        weight: 80,
        role: "ALLIANCE_FIXED_TABLE",
        reason: "Parceira oneworld AAdvantage emite Iberia (IB)",
      },
    ],
  },
  {
    iataPrefixes: ["BA", "AY"],
    nameTokens: ["british", "finnair"],
    displayName: "British Airways / Finnair",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "IBERIA",
        weight: 95,
        role: "OWN_OR_LOCAL",
        reason: "Avios Europa (Iberia/British)",
      },
      {
        program: "LATAM",
        weight: 92,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira LATAM Pass emite British/Finnair",
      },
      {
        program: "SMILES",
        weight: 88,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira GOL Smiles emite British",
      },
      {
        program: "AADVANTAGE",
        weight: 82,
        role: "ALLIANCE_FIXED_TABLE",
        reason: "Tabela Fixa oneworld AAdvantage",
      },
    ],
  },
  {
    iataPrefixes: ["TP"],
    nameTokens: ["tap"],
    displayName: "TAP Air Portugal",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "TAP",
        weight: 100,
        role: "OWN_OR_LOCAL",
        reason: "Cia local Europa (TAP Miles&Go)",
      },
      {
        program: "SMILES",
        weight: 94,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira GOL Smiles emite TAP (TP)",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 90,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira Azul Pelo Mundo emite TAP (TP)",
      },
    ],
  },
  {
    iataPrefixes: ["UA"],
    nameTokens: ["united"],
    displayName: "United Airlines",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "AZUL_INTERLINE",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira Azul Pelo Mundo emite United (UA)",
      },
      {
        program: "COPA",
        weight: 96,
        role: "ALLIANCE_FIXED_TABLE",
        reason: "Parceira Star Alliance ConnectMiles emite United (sem YQ)",
      },
      {
        program: "TAP_STAR_ALLIANCE",
        weight: 80,
        role: "ALLIANCE_FIXED_TABLE",
        reason: "Tabela Fixa Star Alliance TAP emite United (UA)",
      },
    ],
  },
  {
    iataPrefixes: ["CM"],
    nameTokens: ["copa"],
    displayName: "Copa Airlines",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "COPA",
        weight: 100,
        role: "OWN_OR_LOCAL",
        reason: "Programa próprio ConnectMiles Copa (CM)",
      },
      {
        program: "SMILES",
        weight: 96,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira GOL Smiles emite Copa (CM)",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 90,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira Azul Pelo Mundo emite Copa (CM)",
      },
    ],
  },
  {
    iataPrefixes: ["DL"],
    nameTokens: ["delta"],
    displayName: "Delta Air Lines",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "LATAM",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        reason: "Joint Venture LATAM Pass emite Delta (DL)",
      },
    ],
  },
  {
    iataPrefixes: ["LA", "JJ", "4C", "LP", "XL"],
    nameTokens: ["latam"],
    displayName: "LATAM Airlines",
    domesticPrograms: [
      {
        program: "LATAM",
        weight: 100,
        role: "OWN_OR_LOCAL",
        reason: "Programa próprio LATAM Pass",
      },
    ],
    internationalPrograms: [
      {
        program: "LATAM",
        weight: 100,
        role: "OWN_OR_LOCAL",
        reason: "Programa próprio LATAM Pass",
      },
    ],
  },
  {
    iataPrefixes: ["G3"],
    nameTokens: ["gol"],
    displayName: "GOL Linhas Aéreas",
    domesticPrograms: [
      {
        program: "SMILES",
        weight: 100,
        role: "OWN_OR_LOCAL",
        reason: "Programa próprio GOL Smiles",
      },
    ],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 100,
        role: "OWN_OR_LOCAL",
        reason: "Programa próprio GOL Smiles",
      },
      {
        program: "AADVANTAGE",
        weight: 86,
        role: "ALLIANCE_FIXED_TABLE",
        reason: "Parceira AAdvantage Tabela Fixa em voos GOL",
      },
    ],
  },
  {
    iataPrefixes: ["AD"],
    nameTokens: ["azul"],
    displayName: "Azul Linhas Aéreas",
    domesticPrograms: [
      {
        program: "AZUL",
        weight: 100,
        role: "OWN_OR_LOCAL",
        reason: "Programa próprio TudoAzul",
      },
    ],
    internationalPrograms: [
      {
        program: "AZUL_INTERLINE",
        weight: 100,
        role: "OWN_OR_LOCAL",
        reason: "Azul Pelo Mundo / Internacional",
      },
      {
        program: "AZUL",
        weight: 88,
        role: "OWN_OR_LOCAL",
        reason: "TudoAzul voos próprios internacionais",
      },
    ],
  },
  {
    iataPrefixes: ["B6"],
    nameTokens: ["jetblue"],
    displayName: "JetBlue",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "AZUL_INTERLINE",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira Azul Pelo Mundo emite JetBlue (B6)",
      },
    ],
  },
  {
    iataPrefixes: ["AF", "KL", "UX"],
    nameTokens: ["air france", "klm", "air europa"],
    displayName: "Air France / KLM / Air Europa",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira GOL Smiles emite Air France / KLM / Air Europa",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 86,
        role: "PARTNER_CHEAP_MILES",
        reason: "Azul Pelo Mundo emite Air France / KLM",
      },
    ],
  },
  {
    iataPrefixes: ["AC", "AV"],
    nameTokens: ["air canada", "avianca"],
    displayName: "Air Canada / Avianca",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 98,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira GOL Smiles emite Air Canada / Avianca",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 94,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira Azul Pelo Mundo emite Air Canada / Avianca",
      },
      {
        program: "COPA",
        weight: 90,
        role: "ALLIANCE_FIXED_TABLE",
        reason: "Parceira Star Alliance ConnectMiles (sem YQ)",
      },
    ],
  },
  {
    iataPrefixes: ["LH", "LX", "OS"],
    nameTokens: ["lufthansa", "swiss", "austrian"],
    displayName: "Lufthansa / Swiss",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 95,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira GOL Smiles emite Lufthansa / Swiss",
      },
      {
        program: "LATAM",
        weight: 90,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira LATAM Pass emite Lufthansa / Swiss",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 86,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira Azul Pelo Mundo emite Star Alliance",
      },
      {
        program: "TAP_STAR_ALLIANCE",
        weight: 80,
        role: "ALLIANCE_FIXED_TABLE",
        reason: "Tabela Fixa Star Alliance TAP",
      },
    ],
  },
  {
    iataPrefixes: ["TK"],
    nameTokens: ["turkish"],
    displayName: "Turkish Airlines",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 98,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira GOL Smiles emite Turkish (TK)",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 90,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira Azul Pelo Mundo emite Turkish (TK)",
      },
      {
        program: "TAP_STAR_ALLIANCE",
        weight: 82,
        role: "ALLIANCE_FIXED_TABLE",
        reason: "Tabela Fixa Star Alliance TAP emite Turkish (TK)",
      },
    ],
  },
  {
    iataPrefixes: ["AM", "AR"],
    nameTokens: ["aeromexico", "aeroméxico", "aerolineas", "aerolíneas"],
    displayName: "Aeroméxico / Aerolíneas Argentinas",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira GOL Smiles emite Aeroméxico / Aerolíneas",
      },
      {
        program: "LATAM",
        weight: 84,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira LATAM Pass emite Aeroméxico",
      },
    ],
  },
  {
    iataPrefixes: ["EK", "ET", "SA", "AT"],
    nameTokens: ["emirates", "ethiopian", "south african", "royal air maroc"],
    displayName: "Parceiras Oriente Médio & África",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        reason: "Parceira GOL Smiles emite Emirates / Royal Air Maroc / Ethiopian / SAA",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 85,
        role: "PARTNER_CHEAP_MILES",
        reason: "Azul Pelo Mundo interline internacional",
      },
    ],
  },
];

export function isPureLowCostCarrier(prefix: string, airlineName: string): boolean {
  const upPrefix = String(prefix || "").trim().toUpperCase();
  const lowerName = String(airlineName || "").toLowerCase();
  if (upPrefix && PURE_LOW_COST_PREFIXES.has(upPrefix)) return true;
  if (!upPrefix && PURE_LOW_COST_NAME_TOKENS.some((tok) => lowerName.includes(tok))) {
    return true;
  }
  return false;
}

/**
 * Dado o prefixo IATA do voo (ex.: "QR", "AA", "UA", "IB", "G3") e/ou nome da companhia operadora,
 * retorna todos os programas de milhas recomendados (próprio + parceiras de milheiro barato + aliança).
 */
export function resolvePartnerProgramsForOperatingCarrier(params: {
  prefix: string;
  airlineName: string;
  isInternational: boolean;
}): PartnerProgramRecommendation[] {
  const upPrefix = String(params.prefix || "").trim().toUpperCase();
  const lowerName = String(params.airlineName || "").toLowerCase();

  if (isPureLowCostCarrier(upPrefix, lowerName)) {
    return [];
  }

  for (const profile of CARRIER_PARTNERSHIP_CATALOG) {
    const prefixMatch = upPrefix && profile.iataPrefixes.includes(upPrefix);
    const nameMatch =
      !prefixMatch &&
      lowerName &&
      profile.nameTokens.some((tok) => lowerName.includes(tok));
    if (prefixMatch || nameMatch) {
      return params.isInternational
        ? profile.internationalPrograms
        : profile.domesticPrograms;
    }
  }

  return [];
}
