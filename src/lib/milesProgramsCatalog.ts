import type { EconomilhaProgram } from "@/lib/economilhaService";

export type SelectableMilesProgramCode = Extract<
  EconomilhaProgram,
  | "LATAM"
  | "SMILES"
  | "AZUL"
  | "AZUL_INTERLINE"
  | "TAP"
  | "TAP_STAR_ALLIANCE"
  | "AADVANTAGE"
  | "IBERIA"
  | "BRITISH"
  | "COPA"
  | "AIRCANADA"
  | "QATAR"
  | "TURKISH"
  | "DELTA"
  | "VIRGIN_ATLANTIC"
  | "ALASKA"
  | "AEROMEXICO"
  | "ETIHAD"
  | "FINNAIR"
  | "QANTAS"
  | "JETBLUE"
>;

export interface MilesProgramCatalogEntry {
  code: SelectableMilesProgramCode;
  label: string;
  shortLabel: string;
  airlinesHint: string;
  group: "BRASIL" | "INTERNACIONAL";
}

export const MILES_PROGRAMS_CATALOG: readonly MilesProgramCatalogEntry[] = [
  // Programas Nacionais & Interline Brasil
  {
    code: "LATAM",
    label: "LATAM Pass",
    shortLabel: "LATAM Pass",
    airlinesHint: "LATAM & Parceiras",
    group: "BRASIL",
  },
  {
    code: "SMILES",
    label: "Smiles (GOL & Parceiras)",
    shortLabel: "Smiles",
    airlinesHint: "GOL, American, Air France, KLM, TAP, Copa, Avianca...",
    group: "BRASIL",
  },
  {
    code: "AZUL",
    label: "Azul Fidelidade (Nacional)",
    shortLabel: "Azul Fidelidade",
    airlinesHint: "Voos Azul",
    group: "BRASIL",
  },
  {
    code: "AZUL_INTERLINE",
    label: "Azul Pelo Mundo (Interline)",
    shortLabel: "Azul Pelo Mundo",
    airlinesHint: "United, TAP, Copa, Air Europa, Turkish...",
    group: "BRASIL",
  },

  // Programas Internacionais & Alianças
  {
    code: "TAP",
    label: "TAP Miles&Go",
    shortLabel: "TAP Miles&Go",
    airlinesHint: "TAP Air Portugal",
    group: "INTERNACIONAL",
  },
  {
    code: "TAP_STAR_ALLIANCE",
    label: "TAP Star Alliance",
    shortLabel: "TAP Star Alliance",
    airlinesHint: "Lufthansa, Swiss, United, Copa, Avianca, Azul...",
    group: "INTERNACIONAL",
  },
  {
    code: "AADVANTAGE",
    label: "AAdvantage (American Airlines)",
    shortLabel: "AAdvantage",
    airlinesHint: "American, GOL, British, Iberia, Qatar (Oneworld)",
    group: "INTERNACIONAL",
  },
  {
    code: "IBERIA",
    label: "Iberia Plus (Avios)",
    shortLabel: "Iberia Plus",
    airlinesHint: "Iberia, LATAM, American, British (Oneworld)",
    group: "INTERNACIONAL",
  },
  {
    code: "BRITISH",
    label: "British Executive Club (Avios)",
    shortLabel: "British Avios",
    airlinesHint: "British, Iberia, LATAM, American, Qatar",
    group: "INTERNACIONAL",
  },
  {
    code: "COPA",
    label: "Copa ConnectMiles",
    shortLabel: "ConnectMiles",
    airlinesHint: "Copa Airlines & Star Alliance",
    group: "INTERNACIONAL",
  },
  {
    code: "AIRCANADA",
    label: "Air Canada Aeroplan",
    shortLabel: "Aeroplan",
    airlinesHint: "Air Canada, Azul, TAP, United, Lufthansa (Star Alliance)",
    group: "INTERNACIONAL",
  },
  {
    code: "QATAR",
    label: "Qatar Privilege Club (Avios)",
    shortLabel: "Qatar Avios",
    airlinesHint: "Qatar Airways, LATAM, Oneworld",
    group: "INTERNACIONAL",
  },
  {
    code: "TURKISH",
    label: "Turkish Miles&Smiles",
    shortLabel: "Turkish M&S",
    airlinesHint: "Turkish Airlines & Star Alliance",
    group: "INTERNACIONAL",
  },
  {
    code: "DELTA",
    label: "Delta SkyMiles",
    shortLabel: "Delta SkyMiles",
    airlinesHint: "Delta, LATAM, Air France, KLM (SkyTeam)",
    group: "INTERNACIONAL",
  },
  {
    code: "VIRGIN_ATLANTIC",
    label: "Virgin Atlantic Flying Club",
    shortLabel: "Virgin Atlantic",
    airlinesHint: "Virgin, LATAM, Air France, KLM, Delta",
    group: "INTERNACIONAL",
  },
  {
    code: "ALASKA",
    label: "Alaska Mileage Plan",
    shortLabel: "Alaska",
    airlinesHint: "Alaska, American, LATAM, Oneworld",
    group: "INTERNACIONAL",
  },
  {
    code: "AEROMEXICO",
    label: "Aeroméxico Rewards",
    shortLabel: "Aeroméxico",
    airlinesHint: "Aeroméxico, GOL, SkyTeam",
    group: "INTERNACIONAL",
  },
  {
    code: "ETIHAD",
    label: "Etihad Guest",
    shortLabel: "Etihad Guest",
    airlinesHint: "Etihad & Parceiras",
    group: "INTERNACIONAL",
  },
  {
    code: "FINNAIR",
    label: "Finnair Plus (Avios)",
    shortLabel: "Finnair Avios",
    airlinesHint: "Finnair & Oneworld",
    group: "INTERNACIONAL",
  },
  {
    code: "QANTAS",
    label: "Qantas Frequent Flyer",
    shortLabel: "Qantas",
    airlinesHint: "Qantas, LATAM, Oneworld",
    group: "INTERNACIONAL",
  },
  {
    code: "JETBLUE",
    label: "JetBlue TrueBlue",
    shortLabel: "JetBlue",
    airlinesHint: "JetBlue & Parceiras",
    group: "INTERNACIONAL",
  },
] as const;

export const BRAZIL_MILES_PROGRAM_CODES: SelectableMilesProgramCode[] = [
  "LATAM",
  "SMILES",
  "AZUL",
  "AZUL_INTERLINE",
];

const VALID_PROGRAM_SET = new Set<string>(
  MILES_PROGRAMS_CATALOG.map((entry) => entry.code)
);

const PROGRAM_LABEL_MAP = new Map<string, string>([
  ...MILES_PROGRAMS_CATALOG.map(
    (entry) => [entry.code.toUpperCase(), entry.shortLabel] as [string, string]
  ),
  ["SMILES_CONCIERGE", "Smiles"],
  ["LATAM_PASS", "LATAM Pass"],
  ["TUDOAZUL", "Azul Fidelidade"],
]);

/**
 * Valida, normaliza e remove duplicatas da lista de programas de milhas selecionados pelo atendente.
 */
export function normalizeSelectedMilesPrograms(
  input: unknown
): SelectableMilesProgramCode[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<SelectableMilesProgramCode>();
  const normalized: SelectableMilesProgramCode[] = [];
  for (const raw of input) {
    const code = String(raw || "")
      .trim()
      .toUpperCase();
    if (!code || !VALID_PROGRAM_SET.has(code)) continue;
    const typed = code as SelectableMilesProgramCode;
    if (!seen.has(typed)) {
      seen.add(typed);
      normalized.push(typed);
    }
  }
  return normalized;
}

/**
 * Fallback exclusivo em milhas para APIVIAGENS (nunca inclui "tarifado")
 * usado apenas caso `ECONOMILHA_API_KEY` não esteja configurada no ambiente.
 */
export function mapMilesProgramsToApiViagensFallback(
  selected: readonly EconomilhaProgram[]
): Array<"latam" | "smiles" | "azul"> {
  const mapped = new Set<"latam" | "smiles" | "azul">();
  for (const code of selected) {
    if (code === "LATAM") mapped.add("latam");
    if (code === "SMILES" || code === "SMILES_CONCIERGE" || code === "GOL") {
      mapped.add("smiles");
    }
    if (code === "AZUL" || code === "AZUL_INTERLINE") mapped.add("azul");
  }
  if (mapped.size === 0) {
    return ["latam", "smiles", "azul"];
  }
  return Array.from(mapped);
}

/**
 * Retorna o nome amigável do programa de fidelidade para exibição nos cartões de voo.
 */
export function getMilesProgramLabel(rawProgram?: string): string {
  const clean = String(rawProgram || "").trim();
  if (!clean) return "Milhas";
  const upper = clean.toUpperCase();
  if (upper === "TARIFADO") return "Tarifado";
  return PROGRAM_LABEL_MAP.get(upper) || clean;
}

/**
 * Filtra estritamente ofertas emissíveis com milhas (`totalMilesRequired > 0` e não `tarifado`)
 * e ordena pelo MENOR consumo de milhas (desempate: menor taxa de embarque e menor valor final).
 */
export function filterAndSortMilesOnlyOffers<
  T extends {
    loyaltyProgram?: string;
    pricingBreakdown?: {
      totalMilesRequired?: number;
      boardingTaxesTotal?: number;
      singFinalSalePriceTotal?: number;
    };
  },
>(offers: readonly T[]): T[] {
  return offers
    .filter((offer) => {
      const miles = Number(offer.pricingBreakdown?.totalMilesRequired || 0);
      const program = String(offer.loyaltyProgram || "")
        .trim()
        .toLowerCase();
      return miles > 0 && program !== "tarifado";
    })
    .sort((a, b) => {
      const milesA = Number(a.pricingBreakdown?.totalMilesRequired || 0);
      const milesB = Number(b.pricingBreakdown?.totalMilesRequired || 0);
      if (milesA !== milesB) return milesA - milesB;

      const taxA = Number(a.pricingBreakdown?.boardingTaxesTotal || 0);
      const taxB = Number(b.pricingBreakdown?.boardingTaxesTotal || 0);
      if (taxA !== taxB) return taxA - taxB;

      const singA = Number(a.pricingBreakdown?.singFinalSalePriceTotal || 0);
      const singB = Number(b.pricingBreakdown?.singFinalSalePriceTotal || 0);
      return singA - singB;
    });
}
