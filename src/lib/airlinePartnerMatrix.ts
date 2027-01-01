import type { EconomilhaProgram } from "@/lib/economilhaService";
import type { AwardRouteZone } from "@/lib/fixedAwardTable";

export type MileageSharingType =
  | "OWN_PROGRAM"
  | "SHARED_CURRENCY_1_TO_1"
  | "BILATERAL_AGREEMENT"
  | "GLOBAL_ALLIANCE";

export interface PartnerProgramRecommendation {
  program: EconomilhaProgram;
  /** Peso base combinando força da parceria + disponibilidade histórica via API */
  weight: number;
  /** Papel estratégico do programa nesta escolha */
  role: "OWN_OR_LOCAL" | "PARTNER_CHEAP_MILES" | "ALLIANCE_FIXED_TABLE";
  /** Tipo de compartilhamento no universo das milhas */
  sharingType?: MileageSharingType;
  /** Explicação curta para transparência no painel do atendente */
  reason: string;
}

export interface CarrierPartnershipProfile {
  iataPrefixes: string[];
  nameTokens: string[];
  displayName: string;
  alliance?: "ONEWORLD" | "STAR_ALLIANCE" | "SKYTEAM" | "INDEPENDENT";
  sharedCurrencyId?: "AVIOS" | "FLYING_BLUE" | "MILES_AND_MORE" | "LIFEMILES" | "ETIHAD_GUEST";
  domesticPrograms: PartnerProgramRecommendation[];
  internationalPrograms: PartnerProgramRecommendation[];
}

export interface SharedMileageCurrencyEcosystem {
  id: "AVIOS" | "FLYING_BLUE" | "MILES_AND_MORE" | "LIFEMILES" | "ETIHAD_GUEST";
  currencyName: string;
  transferRatio: "1:1_FREE" | "UNIFIED_SINGLE_ACCOUNT";
  economilhaPrograms: EconomilhaProgram[];
  memberCarriersIata: string[];
  memberCarriersLabel: string;
  brazilTransferSourcesHint: string;
}

/**
 * 1. Ecossistemas que compartilham EXATAMENTE a mesma moeda (transferência 1:1 gratuita entre contas
 *    como Avios) ou conta unificada multi-companhias (Flying Blue, Miles & More, LifeMiles, Etihad Guest).
 */
export const SHARED_CURRENCY_ECOSYSTEMS: readonly SharedMileageCurrencyEcosystem[] = [
  {
    id: "AVIOS",
    currencyName: "Avios (Transferência 1:1 Gratuita)",
    transferRatio: "1:1_FREE",
    economilhaPrograms: ["IBERIA", "BRITISH", "QATAR", "FINNAIR"],
    memberCarriersIata: ["IB", "I2", "BA", "QR", "AY", "VY", "EI", "LM"],
    memberCarriersLabel:
      "Iberia, British Airways, Qatar Airways, Finnair, Vueling, Aer Lingus e Loganair",
    brazilTransferSourcesHint: "Esfera, Livelo (British/Iberia) ou Revolut -> move 1:1 grátis p/ qualquer cia Avios",
  },
  {
    id: "FLYING_BLUE",
    currencyName: "Flying Blue (Conta Única)",
    transferRatio: "UNIFIED_SINGLE_ACCOUNT",
    economilhaPrograms: [],
    memberCarriersIata: ["AF", "KL", "HV", "TO", "SB", "KQ", "RO"],
    memberCarriersLabel:
      "Air France, KLM, Transavia, Aircalin, Kenya Airways e TAROM",
    brazilTransferSourcesHint: "Livelo / Esfera (ou emissão parceira via GOL Smiles, Virgin Atlantic e Delta)",
  },
  {
    id: "MILES_AND_MORE",
    currencyName: "Miles & More (Grupo Lufthansa + ITA)",
    transferRatio: "UNIFIED_SINGLE_ACCOUNT",
    economilhaPrograms: [],
    memberCarriersIata: ["LH", "LX", "OS", "SN", "EW", "LO", "OU", "LG", "AZ"],
    memberCarriersLabel:
      "Lufthansa, SWISS, Austrian, Brussels, Eurowings, LOT Polish, Croatia, Luxair e ITA Airways",
    brazilTransferSourcesHint: "Emissão no Brasil via LATAM Pass (LH/LX/OS), Smiles, TAP Star Alliance, Aeroplan ou Copa",
  },
  {
    id: "LIFEMILES",
    currencyName: "LifeMiles (Grupo Avianca)",
    transferRatio: "UNIFIED_SINGLE_ACCOUNT",
    economilhaPrograms: [],
    memberCarriersIata: ["AV", "TA", "LR", "2K"],
    memberCarriersLabel: "Avianca e subsidiárias regionais das Américas",
    brazilTransferSourcesHint: "Livelo (ou emissão parceira via GOL Smiles, Copa ConnectMiles, TAP e Azul Pelo Mundo)",
  },
  {
    id: "ETIHAD_GUEST",
    currencyName: "Etihad Guest",
    transferRatio: "UNIFIED_SINGLE_ACCOUNT",
    economilhaPrograms: ["ETIHAD"],
    memberCarriersIata: ["EY", "JU", "HM"],
    memberCarriersLabel: "Etihad Airways, Air Serbia e Air Seychelles",
    brazilTransferSourcesHint: "Livelo / parceiros internacionais",
  },
] as const;

/**
 * 2. Alianças Globais de Resgate (onde pontos de um programa emitem voos das parceiras sem misturar saldo).
 */
export const GLOBAL_ALLIANCE_CATALOG = {
  ONEWORLD: {
    name: "oneworld",
    memberPrefixes: [
      "AA", // American Airlines
      "BA", // British Airways
      "IB", // Iberia
      "I2", // Iberia Express
      "QR", // Qatar Airways
      "AY", // Finnair
      "JL", // Japan Airlines
      "CX", // Cathay Pacific
      "QF", // Qantas
      "AS", // Alaska Airlines
      "AT", // Royal Air Maroc
      "RJ", // Royal Jordanian
      "UL", // SriLankan
      "MH", // Malaysia Airlines
      "FJ", // Fiji Airways
    ],
    economilhaPrograms: [
      "AADVANTAGE",
      "IBERIA",
      "BRITISH",
      "QATAR",
      "FINNAIR",
      "ALASKA",
      "QANTAS",
    ] as EconomilhaProgram[],
  },
  STAR_ALLIANCE: {
    name: "Star Alliance",
    memberPrefixes: [
      "UA", // United
      "TP", // TAP Air Portugal
      "LH", // Lufthansa
      "LX", // SWISS
      "OS", // Austrian
      "SN", // Brussels
      "LO", // LOT Polish
      "OU", // Croatia
      "CM", // Copa Airlines
      "TK", // Turkish Airlines
      "AC", // Air Canada
      "SQ", // Singapore Airlines
      "AV", // Avianca
      "NH", // ANA
      "ET", // Ethiopian Airlines
      "A3", // Aegean
      "MS", // EgyptAir
      "BR", // EVA Air
      "OZ", // Asiana
      "NZ", // Air New Zealand
      "TG", // Thai Airways
      "CA", // Air China
      "AI", // Air India
      "SA", // South African Airways
    ],
    economilhaPrograms: [
      "TAP",
      "TAP_STAR_ALLIANCE",
      "COPA",
      "AIRCANADA",
      "TURKISH",
    ] as EconomilhaProgram[],
  },
  SKYTEAM: {
    name: "SkyTeam",
    memberPrefixes: [
      "AF", // Air France
      "KL", // KLM
      "DL", // Delta Air Lines
      "AR", // Aerolíneas Argentinas
      "AM", // Aeroméxico
      "VS", // Virgin Atlantic
      "KE", // Korean Air
      "SV", // Saudia
      "UX", // Air Europa
      "RO", // TAROM
      "KQ", // Kenya Airways
      "CI", // China Airlines
      "MU", // China Eastern
      "VN", // Vietnam Airlines
      "GA", // Garuda Indonesia
    ],
    economilhaPrograms: [
      "DELTA",
      "VIRGIN_ATLANTIC",
      "AEROMEXICO",
    ] as EconomilhaProgram[],
  },
} as const;

/**
 * 3. Acordos Bilaterais Oficiais das 3 Aéreas Brasileiras (Independentes das Alianças Globais):
 *    - LATAM Pass: Delta (JV), Qatar, Iberia, British, Finnair, Lufthansa, SWISS, Austrian, Aeroméxico,
 *      Qantas, Japan Airlines (JAL), Cathay Pacific, Royal Air Maroc, Virgin Atlantic, Alaska.
 *    - GOL Smiles: American, Air France, KLM, TAP, Avianca, Copa, Emirates, Turkish, Air Europa,
 *      Aerolíneas Argentinas, Aeroméxico, Air Canada, Iberia, British, Vueling, Aer Lingus,
 *      Lufthansa, SWISS, ITA Airways, Qatar, Ethiopian, South African, Royal Air Maroc, Korean Air.
 *    - Azul Fidelidade / Azul Pelo Mundo: United, TAP, Copa, Air Europa, Turkish, Air Canada,
 *      Avianca, JetBlue, Lufthansa, SWISS, Austrian, Air France, KLM, Iberia, Ethiopian.
 */
export const BRAZILIAN_BILATERAL_PARTNER_PREFIXES: Record<
  "LATAM" | "SMILES" | "AZUL_INTERLINE",
  readonly string[]
> = {
  LATAM: [
    "LA", "JJ", "4C", "LP", "XL",
    "DL", "QR", "IB", "I2", "BA", "AY",
    "LH", "LX", "OS", "AM", "QF", "JL",
    "CX", "AT", "VS", "AS",
  ],
  SMILES: [
    "G3",
    "AA", "AF", "KL", "TP", "AV", "CM",
    "EK", "TK", "UX", "AR", "AM", "AC",
    "IB", "BA", "VY", "EI", "LH", "LX",
    "AZ", "QR", "ET", "SA", "AT", "KE",
  ],
  AZUL_INTERLINE: [
    "AD",
    "UA", "TP", "CM", "UX", "TK", "AC",
    "AV", "B6", "LH", "LX", "OS", "AF",
    "KL", "IB", "ET",
  ],
} as const;

export function getSharedCurrencyEcosystemForProgram(
  programRaw?: string | null
): SharedMileageCurrencyEcosystem | null {
  const up = String(programRaw || "").trim().toUpperCase();
  if (!up) return null;
  for (const eco of SHARED_CURRENCY_ECOSYSTEMS) {
    if ((eco.economilhaPrograms as readonly string[]).includes(up)) {
      return eco;
    }
  }
  return null;
}

/**
 * Calcula ajuste dinâmico de custo-benefício baseado no VALOR REAL DO MILHEIRO (R$/1.000 mi)
 * vigente no painel `/admin`: quanto menor o custo de aquisição da milha no Brasil (ex.: Azul Pelo Mundo
 * ~R$ 13,50, Smiles ~R$ 16,10, LATAM ~R$ 25,33, TAP ~R$ 46,74, Avios 1:1 ~R$ 53,00 vs Outras R$ 80,00),
 * maior o incentivo para precificar o trecho naquele programa parceiro e verificar se bate a Cia em dinheiro!
 */
export function computeMilheiroCostBenefitAdjustment(
  mileCostPerThousandBrl: number
): number {
  const cost = Number(mileCostPerThousandBrl || 0);
  if (cost <= 0) return 0;
  if (cost <= 20) return 26; // Faixa ultra competitiva no Brasil (Smiles / Azul / Azul Pelo Mundo)
  if (cost <= 32) return 18; // Faixa muito competitiva (LATAM Pass)
  if (cost <= 55) return 8; // Faixa intermediária forte (TAP Miles&Go / Moeda Avios 1:1)
  if (cost <= 70) return 4; // Faixa tabela fixa sweet spot (AAdvantage)
  return -6; // Programas internacionais sem compra barata no Brasil (~R$ 80/mil)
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
 * (ex.: Iberia/Avios e TAP para Europa; AAdvantage e Copa para EUA/Américas).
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
      partnerPrefixes: ["IB", "I2", "BA", "AY", "VY", "EI", "LA", "JJ", "QR", "AA"],
      label: "Moeda Avios 1:1 Europa (Iberia/British/Qatar/Finnair)",
    },
    {
      program: "TAP",
      partnerPrefixes: ["TP", "LH", "LX", "OS", "SN", "LO", "TK", "UA", "AD"],
      label: "Cia local Europa (TAP Miles&Go + Star Alliance)",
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
      partnerPrefixes: ["QR", "TK", "EK", "ET", "SA", "AT", "AF", "KL", "KE"],
      label: "Hub Parceiras Globais (GOL Smiles)",
    },
    {
      program: "LATAM",
      partnerPrefixes: ["LA", "JJ", "QR", "DL", "LH", "LX", "OS", "BA", "IB", "QF", "JL", "CX", "AT"],
      label: "Parceiras Bilaterais Globais (LATAM Pass)",
    },
  ],
};

/**
 * Matriz Oficial Completa de Parcerias Aéreas (Cia Operadora no Voo -> Programas Emissores em Milhas):
 * Cobre:
 *  1) Acordos Bilaterais das 3 Aéreas Brasileiras (LATAM Pass, GOL Smiles, Azul Pelo Mundo) com milheiro competitivo;
 *  2) Moedas Compartilhadas 1:1 (Avios: Iberia <-> British <-> Qatar <-> Finnair; Flying Blue; Miles & More; Etihad Guest);
 *  3) Alianças Globais (oneworld, Star Alliance, SkyTeam) e Tabelas Fixas.
 */
export const CARRIER_PARTNERSHIP_CATALOG: CarrierPartnershipProfile[] = [
  {
    iataPrefixes: ["QR"],
    nameTokens: ["qatar"],
    displayName: "Qatar Airways",
    alliance: "ONEWORLD",
    sharedCurrencyId: "AVIOS",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Parceira bilateral GOL Smiles emite Qatar (QR)",
      },
      {
        program: "LATAM",
        weight: 95,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral LATAM Pass emite Qatar (QR)",
      },
      {
        program: "IBERIA",
        weight: 88,
        role: "OWN_OR_LOCAL",
        sharingType: "SHARED_CURRENCY_1_TO_1",
        reason: "Moeda Avios 1:1 gratuita (Iberia/Qatar/British)",
      },
      {
        program: "QATAR",
        weight: 86,
        role: "OWN_OR_LOCAL",
        sharingType: "SHARED_CURRENCY_1_TO_1",
        reason: "Qatar Privilege Club (Moeda Avios 1:1)",
      },
      {
        program: "AADVANTAGE",
        weight: 82,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Aliança oneworld AAdvantage emite Qatar (QR)",
      },
    ],
  },
  {
    iataPrefixes: ["AA", "AS"],
    nameTokens: ["american", "alaska"],
    displayName: "American Airlines / Alaska",
    alliance: "ONEWORLD",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "AADVANTAGE",
        weight: 100,
        role: "OWN_OR_LOCAL",
        sharingType: "OWN_PROGRAM",
        reason: "Cia local EUA (AAdvantage + Tabela Fixa)",
      },
      {
        program: "SMILES",
        weight: 96,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral GOL Smiles emite American (AA)",
      },
      {
        program: "IBERIA",
        weight: 84,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Aliança oneworld via Avios 1:1 (Iberia/British)",
      },
      {
        program: "BRITISH",
        weight: 82,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "British Avios 1:1 emite voos diretos AA/AS",
      },
    ],
  },
  {
    iataPrefixes: ["IB", "I2", "VY", "EI", "LM"],
    nameTokens: ["iberia", "vueling", "aer lingus", "loganair"],
    displayName: "Iberia / Grupo Avios",
    alliance: "ONEWORLD",
    sharedCurrencyId: "AVIOS",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "IBERIA",
        weight: 100,
        role: "OWN_OR_LOCAL",
        sharingType: "SHARED_CURRENCY_1_TO_1",
        reason: "Moeda Avios 1:1 Iberia Club (20k/24.25k Europa)",
      },
      {
        program: "SMILES",
        weight: 93,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral GOL Smiles emite Iberia/Vueling/Aer Lingus",
      },
      {
        program: "LATAM",
        weight: 92,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral LATAM Pass emite Iberia (IB)",
      },
      {
        program: "BRITISH",
        weight: 86,
        role: "OWN_OR_LOCAL",
        sharingType: "SHARED_CURRENCY_1_TO_1",
        reason: "Moeda Avios 1:1 compartilhada (British <-> Iberia)",
      },
      {
        program: "AADVANTAGE",
        weight: 80,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Aliança oneworld AAdvantage emite Iberia (IB)",
      },
    ],
  },
  {
    iataPrefixes: ["BA", "AY"],
    nameTokens: ["british", "finnair"],
    displayName: "British Airways / Finnair",
    alliance: "ONEWORLD",
    sharedCurrencyId: "AVIOS",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "IBERIA",
        weight: 96,
        role: "OWN_OR_LOCAL",
        sharingType: "SHARED_CURRENCY_1_TO_1",
        reason: "Moeda Avios 1:1 (Iberia <-> British <-> Finnair)",
      },
      {
        program: "BRITISH",
        weight: 94,
        role: "OWN_OR_LOCAL",
        sharingType: "SHARED_CURRENCY_1_TO_1",
        reason: "British Club (Moeda Avios 1:1 c/ Qatar e Iberia)",
      },
      {
        program: "LATAM",
        weight: 93,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral LATAM Pass emite British e Finnair",
      },
      {
        program: "SMILES",
        weight: 88,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral GOL Smiles emite British (BA)",
      },
      {
        program: "AADVANTAGE",
        weight: 82,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Tabela Fixa oneworld AAdvantage",
      },
    ],
  },
  {
    iataPrefixes: ["QF", "JL", "CX", "RJ", "UL", "MH", "FJ"],
    nameTokens: ["qantas", "japan airlines", "jal", "cathay", "royal jordanian", "malaysia", "srilankan", "fiji"],
    displayName: "Parceiras oneworld & Bilaterais LATAM (Qantas / JAL / Cathay)",
    alliance: "ONEWORLD",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "LATAM",
        weight: 98,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral LATAM Pass emite Qantas / JAL / Cathay c/ milheiro BR",
      },
      {
        program: "IBERIA",
        weight: 90,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "SHARED_CURRENCY_1_TO_1",
        reason: "Aliança oneworld via Moeda Avios 1:1 (Iberia/British/Qatar)",
      },
      {
        program: "BRITISH",
        weight: 88,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "SHARED_CURRENCY_1_TO_1",
        reason: "Aliança oneworld via British Avios 1:1",
      },
      {
        program: "AADVANTAGE",
        weight: 86,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Tabela Fixa oneworld AAdvantage (Qantas/JAL/Cathay)",
      },
    ],
  },
  {
    iataPrefixes: ["TP"],
    nameTokens: ["tap"],
    displayName: "TAP Air Portugal",
    alliance: "STAR_ALLIANCE",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "TAP",
        weight: 100,
        role: "OWN_OR_LOCAL",
        sharingType: "OWN_PROGRAM",
        reason: "Cia local Europa (TAP Miles&Go)",
      },
      {
        program: "SMILES",
        weight: 94,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral GOL Smiles emite TAP (TP)",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 90,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Portal Azul Pelo Mundo emite TAP (TP)",
      },
      {
        program: "COPA",
        weight: 82,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Aliança Star Alliance ConnectMiles emite TAP",
      },
    ],
  },
  {
    iataPrefixes: ["UA"],
    nameTokens: ["united"],
    displayName: "United Airlines",
    alliance: "STAR_ALLIANCE",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "AZUL_INTERLINE",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral Azul Pelo Mundo emite United (UA)",
      },
      {
        program: "COPA",
        weight: 96,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Aliança Star Alliance ConnectMiles emite United (sem YQ)",
      },
      {
        program: "TAP_STAR_ALLIANCE",
        weight: 84,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Tabela Fixa Star Alliance TAP emite United (UA)",
      },
    ],
  },
  {
    iataPrefixes: ["CM"],
    nameTokens: ["copa"],
    displayName: "Copa Airlines",
    alliance: "STAR_ALLIANCE",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "COPA",
        weight: 100,
        role: "OWN_OR_LOCAL",
        sharingType: "OWN_PROGRAM",
        reason: "Programa próprio ConnectMiles Copa (CM)",
      },
      {
        program: "SMILES",
        weight: 96,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral GOL Smiles emite Copa (CM)",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 90,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Portal Azul Pelo Mundo emite Copa (CM)",
      },
      {
        program: "TAP_STAR_ALLIANCE",
        weight: 82,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Tabela Star Alliance TAP emite Copa (CM)",
      },
    ],
  },
  {
    iataPrefixes: ["DL", "VS"],
    nameTokens: ["delta", "virgin atlantic"],
    displayName: "Delta Air Lines / Virgin Atlantic",
    alliance: "SKYTEAM",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "LATAM",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Joint Venture / Acordo bilateral LATAM Pass emite Delta e Virgin",
      },
      {
        program: "VIRGIN_ATLANTIC",
        weight: 84,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "SkyTeam Virgin Atlantic emite Delta/Virgin",
      },
      {
        program: "DELTA",
        weight: 80,
        role: "OWN_OR_LOCAL",
        sharingType: "OWN_PROGRAM",
        reason: "Delta SkyMiles (SkyTeam)",
      },
    ],
  },
  {
    iataPrefixes: ["LA", "JJ", "4C", "LP", "XL"],
    nameTokens: ["latam"],
    displayName: "LATAM Airlines",
    alliance: "INDEPENDENT",
    domesticPrograms: [
      {
        program: "LATAM",
        weight: 100,
        role: "OWN_OR_LOCAL",
        sharingType: "OWN_PROGRAM",
        reason: "Programa próprio LATAM Pass",
      },
    ],
    internationalPrograms: [
      {
        program: "LATAM",
        weight: 100,
        role: "OWN_OR_LOCAL",
        sharingType: "OWN_PROGRAM",
        reason: "Programa próprio LATAM Pass",
      },
      {
        program: "IBERIA",
        weight: 86,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "SHARED_CURRENCY_1_TO_1",
        reason: "Acordo bilateral Avios 1:1 (Iberia/British/Qatar) emite LATAM",
      },
      {
        program: "BRITISH",
        weight: 84,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "SHARED_CURRENCY_1_TO_1",
        reason: "British/Qatar Avios 1:1 emite voos LATAM",
      },
    ],
  },
  {
    iataPrefixes: ["G3"],
    nameTokens: ["gol"],
    displayName: "GOL Linhas Aéreas",
    alliance: "INDEPENDENT",
    domesticPrograms: [
      {
        program: "SMILES",
        weight: 100,
        role: "OWN_OR_LOCAL",
        sharingType: "OWN_PROGRAM",
        reason: "Programa próprio GOL Smiles",
      },
    ],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 100,
        role: "OWN_OR_LOCAL",
        sharingType: "OWN_PROGRAM",
        reason: "Programa próprio GOL Smiles",
      },
      {
        program: "AADVANTAGE",
        weight: 88,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral AAdvantage Tabela Fixa em voos GOL",
      },
    ],
  },
  {
    iataPrefixes: ["AD"],
    nameTokens: ["azul"],
    displayName: "Azul Linhas Aéreas",
    alliance: "INDEPENDENT",
    domesticPrograms: [
      {
        program: "AZUL",
        weight: 100,
        role: "OWN_OR_LOCAL",
        sharingType: "OWN_PROGRAM",
        reason: "Programa próprio Azul Fidelidade",
      },
    ],
    internationalPrograms: [
      {
        program: "AZUL_INTERLINE",
        weight: 100,
        role: "OWN_OR_LOCAL",
        sharingType: "OWN_PROGRAM",
        reason: "Azul Pelo Mundo / Internacional",
      },
      {
        program: "AZUL",
        weight: 90,
        role: "OWN_OR_LOCAL",
        sharingType: "OWN_PROGRAM",
        reason: "Azul Fidelidade voos próprios internacionais",
      },
      {
        program: "TAP",
        weight: 82,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Parceira bilateral TAP Miles&Go emite voos Azul",
      },
    ],
  },
  {
    iataPrefixes: ["B6"],
    nameTokens: ["jetblue"],
    displayName: "JetBlue",
    alliance: "INDEPENDENT",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "AZUL_INTERLINE",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral Azul Pelo Mundo emite JetBlue (B6)",
      },
      {
        program: "QATAR",
        weight: 84,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "SHARED_CURRENCY_1_TO_1",
        reason: "Parceria Qatar Avios 1:1 emite JetBlue (B6)",
      },
      {
        program: "JETBLUE",
        weight: 78,
        role: "OWN_OR_LOCAL",
        sharingType: "OWN_PROGRAM",
        reason: "JetBlue TrueBlue",
      },
    ],
  },
  {
    iataPrefixes: ["AF", "KL", "HV", "TO", "UX", "KQ", "RO", "KE", "SV"],
    nameTokens: [
      "air france",
      "klm",
      "transavia",
      "air europa",
      "kenya airways",
      "tarom",
      "korean air",
      "saudia",
    ],
    displayName: "Flying Blue (Air France / KLM) & SkyTeam",
    alliance: "SKYTEAM",
    sharedCurrencyId: "FLYING_BLUE",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral GOL Smiles emite Air France / KLM / Air Europa / Korean",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 88,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Portal Azul Pelo Mundo emite Air Europa / Air France / KLM",
      },
      {
        program: "VIRGIN_ATLANTIC",
        weight: 82,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Aliança SkyTeam Virgin Atlantic emite Air France / KLM",
      },
    ],
  },
  {
    iataPrefixes: ["AC", "AV", "TA", "LR"],
    nameTokens: ["air canada", "avianca"],
    displayName: "Air Canada / Avianca (LifeMiles & Star Alliance)",
    alliance: "STAR_ALLIANCE",
    sharedCurrencyId: "LIFEMILES",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 98,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral GOL Smiles emite Avianca e Air Canada",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 94,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Portal Azul Pelo Mundo emite Avianca e Air Canada",
      },
      {
        program: "COPA",
        weight: 90,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Aliança Star Alliance ConnectMiles (sem YQ)",
      },
      {
        program: "TAP_STAR_ALLIANCE",
        weight: 82,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Tabela Star Alliance TAP emite Avianca / Air Canada",
      },
    ],
  },
  {
    iataPrefixes: ["LH", "LX", "OS", "SN", "EW", "LO", "OU", "LG", "AZ"],
    nameTokens: [
      "lufthansa",
      "swiss",
      "austrian",
      "brussels",
      "eurowings",
      "lot polish",
      "croatia",
      "luxair",
      "ita airways",
    ],
    displayName: "Grupo Miles & More (Lufthansa / SWISS / Austrian / ITA)",
    alliance: "STAR_ALLIANCE",
    sharedCurrencyId: "MILES_AND_MORE",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "LATAM",
        weight: 96,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral LATAM Pass emite Lufthansa / SWISS / Austrian c/ milheiro BR",
      },
      {
        program: "SMILES",
        weight: 95,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral GOL Smiles emite Lufthansa / SWISS / ITA Airways",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 88,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Portal Azul Pelo Mundo emite Grupo Lufthansa",
      },
      {
        program: "TAP_STAR_ALLIANCE",
        weight: 84,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Tabela Fixa Star Alliance TAP emite Grupo Lufthansa",
      },
      {
        program: "COPA",
        weight: 82,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Star Alliance ConnectMiles emite Lufthansa / SWISS (sem YQ)",
      },
    ],
  },
  {
    iataPrefixes: ["TK", "SQ", "NH", "A3", "MS", "BR", "OZ", "NZ", "TG"],
    nameTokens: [
      "turkish",
      "singapore",
      "all nippon",
      "ana",
      "aegean",
      "egyptair",
      "eva air",
      "asiana",
      "air new zealand",
      "thai",
    ],
    displayName: "Turkish Airlines & Parceiras Globais Star Alliance",
    alliance: "STAR_ALLIANCE",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 98,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral GOL Smiles emite Turkish (TK)",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 92,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Portal Azul Pelo Mundo emite Turkish (TK) e Star Alliance",
      },
      {
        program: "TAP_STAR_ALLIANCE",
        weight: 86,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Tabela Fixa Star Alliance TAP",
      },
      {
        program: "COPA",
        weight: 84,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Aliança Star Alliance ConnectMiles",
      },
    ],
  },
  {
    iataPrefixes: ["AM", "AR"],
    nameTokens: ["aeromexico", "aeroméxico", "aerolineas", "aerolíneas"],
    displayName: "Aeroméxico / Aerolíneas Argentinas (SkyTeam)",
    alliance: "SKYTEAM",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral GOL Smiles emite Aeroméxico / Aerolíneas",
      },
      {
        program: "LATAM",
        weight: 90,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral LATAM Pass emite Aeroméxico (AM)",
      },
    ],
  },
  {
    iataPrefixes: ["AT"],
    nameTokens: ["royal air maroc"],
    displayName: "Royal Air Maroc (oneworld)",
    alliance: "ONEWORLD",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 98,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral GOL Smiles emite Royal Air Maroc (AT)",
      },
      {
        program: "LATAM",
        weight: 95,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral LATAM Pass emite Royal Air Maroc (AT)",
      },
      {
        program: "IBERIA",
        weight: 88,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "SHARED_CURRENCY_1_TO_1",
        reason: "Aliança oneworld via Moeda Avios 1:1 (Iberia/British/Qatar)",
      },
      {
        program: "AADVANTAGE",
        weight: 84,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Tabela Fixa oneworld AAdvantage emite Royal Air Maroc",
      },
    ],
  },
  {
    iataPrefixes: ["EK", "ET", "SA"],
    nameTokens: ["emirates", "ethiopian", "south african"],
    displayName: "Emirates / Ethiopian / South African",
    alliance: "STAR_ALLIANCE",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "SMILES",
        weight: 100,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral GOL Smiles emite Emirates / Ethiopian / SAA",
      },
      {
        program: "AZUL_INTERLINE",
        weight: 88,
        role: "PARTNER_CHEAP_MILES",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Portal Azul Pelo Mundo emite Ethiopian e interline",
      },
      {
        program: "TAP_STAR_ALLIANCE",
        weight: 82,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "GLOBAL_ALLIANCE",
        reason: "Tabela Star Alliance TAP emite Ethiopian / SAA",
      },
    ],
  },
  {
    iataPrefixes: ["EY", "JU", "HM"],
    nameTokens: ["etihad", "air serbia", "air seychelles"],
    displayName: "Grupo Etihad Guest (Etihad / Air Serbia / Air Seychelles)",
    alliance: "INDEPENDENT",
    sharedCurrencyId: "ETIHAD_GUEST",
    domesticPrograms: [],
    internationalPrograms: [
      {
        program: "AADVANTAGE",
        weight: 92,
        role: "ALLIANCE_FIXED_TABLE",
        sharingType: "BILATERAL_AGREEMENT",
        reason: "Acordo bilateral AAdvantage Tabela Fixa emite Etihad (EY)",
      },
      {
        program: "ETIHAD",
        weight: 86,
        role: "OWN_OR_LOCAL",
        sharingType: "OWN_PROGRAM",
        reason: "Conta unificada Etihad Guest (Etihad / Air Serbia)",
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
 * Dado o prefixo IATA do voo (ex.: "QR", "AA", "UA", "IB", "DL", "QF", "LH") e/ou nome da companhia operadora,
 * retorna todos os programas de milhas recomendados (próprio + bilaterais BR + moedas 1:1 Avios + alianças).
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
