/**
 * Extrator Automático de Confirmação / Recibo / Localizador de Companhias Aéreas (v4.8.0)
 * Suporta textos colados de e-mails/PDFs/WhatsApp de LATAM, GOL/Smiles, Azul/TudoAzul,
 * TAP, Iberia, American Airlines, Air France, Copa, Avianca e Aerolíneas.
 */

export interface ParsedTicketConfirmation {
  pnr: string;
  airline: string;
  outboundFlightCode: string;
  returnFlightCode: string;
  outboundDepartureTime: string;
  outboundArrivalTime: string;
  returnDepartureTime: string;
  returnArrivalTime: string;
  baggageSummary: string;
  outboundStopsLabel: string;
  returnStopsLabel: string;
  originIata: string;
  destinationIata: string;
  detectedFields: string[];
}

const AIRLINE_PREFIX_MAP: Record<string, string> = {
  LA: "LATAM Airlines",
  JJ: "LATAM Airlines",
  G3: "GOL Linhas Aéreas",
  AD: "Azul Linhas Aéreas",
  TP: "TAP Air Portugal",
  IB: "Iberia",
  AA: "American Airlines",
  AF: "Air France",
  KL: "KLM",
  CM: "Copa Airlines",
  AV: "Avianca",
  AR: "Aerolíneas Argentinas",
  UA: "United Airlines",
  DL: "Delta Air Lines",
  LH: "Lufthansa",
  BA: "British Airways",
  UX: "Air Europa",
};

const PNR_BLOCKLIST = new Set([
  "BRASIL",
  "FLIGHT",
  "DIRECT",
  "DIRETO",
  "SMILES",
  "LATAM1",
  "TICKET",
  "STATUS",
  "CODIGO",
  "BOOKED",
  "CLASSE",
  "ECONOM",
  "ORIGIN",
  "RETURN",
  "DEPART",
  "ARRIVE",
  "AIRBUS",
  "BOEING",
  "ONLINE",
  "PORTAO",
  "ASSENT",
  "TARIFA",
  "PAGADO",
  "CONFIRM",
  "PASSAG",
  "SAIDAS",
  "VOLTAS",
]);

function normalizeTimeToken(raw: string): string {
  const m = raw.match(/([01]?\d|2[0-3])[:hH]([0-5]\d)/);
  if (!m) return "";
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

function extractTimesInChunk(chunk: string): string[] {
  const matches = chunk.match(/\b([01]?\d|2[0-3])[:hH]([0-5]\d)\b/g) || [];
  const results: string[] = [];
  for (const token of matches) {
    const norm = normalizeTimeToken(token);
    if (norm) results.push(norm);
  }
  return results;
}

function extractStopsInChunk(chunk: string): string {
  const lower = chunk
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (/\b(voo\s+direto|direto|sem\s+escala|sem\s+parada|non-?stop)\b/.test(lower)) {
    return "Voo Direto";
  }

  const connWithAirport = chunk.match(
    /(?:(\d)\s*(?:conex[aã]o|conex[oõ]es|escala|escalas|parada|paradas)[^A-Z]{0,18}\b([A-Z]{3})\b)/i
  );
  if (connWithAirport) {
    const qty = Number(connWithAirport[1] || 1);
    const hub = connWithAirport[2].toUpperCase();
    return `${qty} ${qty === 1 ? "conexão" : "conexões"} (${hub})`;
  }

  const genericConn = lower.match(/\b([1-3])\s*(conexao|conexoes|escala|escalas|parada|paradas)\b/);
  if (genericConn) {
    const qty = Number(genericConn[1]);
    return `${qty} ${qty === 1 ? "conexão" : "conexões"}`;
  }

  return "";
}

function extractBaggage(text: string): string {
  const lower = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const twoChecked =
    /\b2\s*(?:malas?|bagagens?|volumes?|pc)\s*(?:despachad\w*|de\s*23\s*kg|23\s*kg)\b/.test(
      lower
    ) || /\b2\s*x\s*23\s*kg\b/.test(lower);
  if (twoChecked) {
    return "2 malas despachadas 23kg + mala de mão 10kg + item pessoal";
  }

  const oneChecked =
    /\b(?:1\s*(?:mala|bagagem|volume|pc)\s*(?:despachad\w*|de\s*23\s*kg|23\s*kg)|bagagem\s+despachada\s+inclusa|inclui\s+(?:1\s+)?(?:mala|bagagem)\s*(?:despachada|23\s*kg)|1\s*x\s*23\s*kg)\b/.test(
      lower
    );
  if (oneChecked) {
    return "1 mala despachada 23kg + mala de mão 10kg + item pessoal";
  }

  if (
    /\b(sem\s+bagagem\s+de\s+mao|apenas\s+(?:item\s+pessoal|mochila)|somente\s+(?:item\s+pessoal|bolsa|mochila)|tarifa\s+light\s+sem\s+mala\s+de\s+mao)\b/.test(
      lower
    )
  ) {
    return "Apenas item pessoal (bolsa/mochila sob o assento)";
  }

  if (
    /\b(mala\s+de\s+mao|bagagem\s+de\s+mao|10\s*kg|carry-?on|item\s+pessoal)\b/.test(
      lower
    )
  ) {
    return "Mala de mão 10kg + item pessoal";
  }

  return "";
}

function extractPnr(text: string): string {
  // 1. Padrões explícitos de rótulo (mais confiáveis)
  const labeledPatterns = [
    /(?:localizador(?:\s+oficial|\s+da\s+reserva|\s+cia)?|c[oó]digo\s+da\s+reserva|c[oó]digo\s+de\s+reserva|c[oó]digo\s+de\s+confirma[cç][aã]o|record\s+locator|booking\s+(?:code|reference|ref)|reserva\s*(?:n[°ºo]?|#)?|pnr)\s*[:#\-–]?\s*([A-Z0-9]{5,7})\b/i,
    /\bPNR\s+([A-Z0-9]{6})\b/i,
  ];

  for (const rx of labeledPatterns) {
    const m = text.match(rx);
    if (m && m[1]) {
      const candidate = m[1].trim().toUpperCase();
      if (!PNR_BLOCKLIST.has(candidate) && /[A-Z]/.test(candidate)) {
        return candidate;
      }
    }
  }

  // 2. Fallback: token isolado de 6 caracteres contendo letras e dígitos (evitando códigos de voo LA3418)
  const flightCodeSet = new Set(
    (text.match(/\b(?:LA|JJ|G3|AD|TP|IB|AA|AF|KL|CM|AV|AR|UA|DL|LH|BA|UX)\s*\d{2,4}\b/gi) || [])
      .map((s) => s.replace(/\s+/g, "").toUpperCase())
  );
  const tokens = text.match(/\b[A-Z0-9]{6}\b/g) || [];
  for (const tok of tokens) {
    const up = tok.toUpperCase();
    if (
      !PNR_BLOCKLIST.has(up) &&
      !flightCodeSet.has(up) &&
      /[A-Z]/.test(up) &&
      /\d/.test(up)
    ) {
      return up;
    }
  }

  return "";
}

export function parseAirlineConfirmationText(rawText: string): ParsedTicketConfirmation {
  const text = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!text) {
    return {
      pnr: "",
      airline: "",
      outboundFlightCode: "",
      returnFlightCode: "",
      outboundDepartureTime: "",
      outboundArrivalTime: "",
      returnDepartureTime: "",
      returnArrivalTime: "",
      baggageSummary: "",
      outboundStopsLabel: "",
      returnStopsLabel: "",
      originIata: "",
      destinationIata: "",
      detectedFields: [],
    };
  }

  const pnr = extractPnr(text);

  // Extrai códigos de voo (ex.: LA3418, LA 3418, G3 1420, AD4512, TP82)
  const rawFlights =
    text.match(/\b(LA|JJ|G3|AD|TP|IB|AA|AF|KL|CM|AV|AR|UA|DL|LH|BA|UX)\s*[-]?\s*(\d{2,4})\b/gi) ||
    [];
  const uniqueFlights: string[] = [];
  for (const f of rawFlights) {
    const clean = f.replace(/[\s-]+/g, "").toUpperCase();
    if (!uniqueFlights.includes(clean)) uniqueFlights.push(clean);
  }

  // Divide texto em trecho de Ida e trecho de Volta se houver marcador explícito
  const returnSplitMatch = text.match(
    /(?:^|\n|\s)(?:voo\s+de\s+volta|volta|retorno|regresso|return\s+flight|inbound)\b[\s:–-]*/i
  );
  let outboundChunk = text;
  let returnChunk = "";
  if (returnSplitMatch && typeof returnSplitMatch.index === "number" && returnSplitMatch.index > 0) {
    outboundChunk = text.slice(0, returnSplitMatch.index);
    returnChunk = text.slice(returnSplitMatch.index);
  }

  let outboundFlightCode = "";
  let returnFlightCode = "";
  if (returnChunk) {
    const outF = outboundChunk.match(
      /\b(LA|JJ|G3|AD|TP|IB|AA|AF|KL|CM|AV|AR|UA|DL|LH|BA|UX)\s*[-]?\s*(\d{2,4})\b/i
    );
    const retF = returnChunk.match(
      /\b(LA|JJ|G3|AD|TP|IB|AA|AF|KL|CM|AV|AR|UA|DL|LH|BA|UX)\s*[-]?\s*(\d{2,4})\b/i
    );
    outboundFlightCode = outF ? `${outF[1]}${outF[2]}`.toUpperCase() : uniqueFlights[0] || "";
    returnFlightCode = retF ? `${retF[1]}${retF[2]}`.toUpperCase() : "";
  } else {
    outboundFlightCode = uniqueFlights[0] || "";
    returnFlightCode = uniqueFlights[1] || "";
  }

  // Companhia aérea
  let airline = "";
  if (outboundFlightCode) {
    const prefix = outboundFlightCode.slice(0, 2).toUpperCase();
    airline = AIRLINE_PREFIX_MAP[prefix] || "";
  }
  if (!airline) {
    const lower = text.toLowerCase();
    if (lower.includes("latam")) airline = "LATAM Airlines";
    else if (lower.includes("smiles") || /\bgol\b/.test(lower)) airline = "GOL Linhas Aéreas";
    else if (lower.includes("azul") || lower.includes("tudoazul")) airline = "Azul Linhas Aéreas";
    else if (lower.includes("tap")) airline = "TAP Air Portugal";
    else if (lower.includes("iberia")) airline = "Iberia";
    else if (lower.includes("american")) airline = "American Airlines";
    else if (lower.includes("air france")) airline = "Air France";
  }

  // Horários Ida e Volta
  let outboundDepartureTime = "";
  let outboundArrivalTime = "";
  let returnDepartureTime = "";
  let returnArrivalTime = "";

  if (returnChunk) {
    const outTimes = extractTimesInChunk(outboundChunk);
    const retTimes = extractTimesInChunk(returnChunk);
    if (outTimes.length >= 2) {
      outboundDepartureTime = outTimes[0];
      outboundArrivalTime = outTimes[outTimes.length - 1];
    } else if (outTimes.length === 1) {
      outboundDepartureTime = outTimes[0];
    }
    if (retTimes.length >= 2) {
      returnDepartureTime = retTimes[0];
      returnArrivalTime = retTimes[retTimes.length - 1];
    } else if (retTimes.length === 1) {
      returnDepartureTime = retTimes[0];
    }
  } else {
    const allTimes = extractTimesInChunk(text);
    if (allTimes.length >= 2) {
      outboundDepartureTime = allTimes[0];
      outboundArrivalTime = allTimes[1];
    }
    if (allTimes.length >= 4) {
      returnDepartureTime = allTimes[2];
      returnArrivalTime = allTimes[3];
    }
  }

  // Escalas / Conexões
  const outboundStopsLabel = extractStopsInChunk(outboundChunk);
  const returnStopsLabel = returnChunk
    ? extractStopsInChunk(returnChunk)
    : outboundStopsLabel && returnDepartureTime
    ? outboundStopsLabel
    : "";

  // Bagagem
  const baggageSummary = extractBaggage(text);

  // Rota IATA (ex.: GRU -> GIG, GRU - MIA, (GRU) para (GIG))
  let originIata = "";
  let destinationIata = "";
  const routeMatch = outboundChunk.match(
    /\b([A-Z]{3})\s*(?:→|->|—|–|-|\bpara\b|\bto\b)\s*([A-Z]{3})\b/
  );
  if (routeMatch) {
    originIata = routeMatch[1];
    destinationIata = routeMatch[2];
  } else {
    const parenIatas = outboundChunk.match(/\(([A-Z]{3})\)/g) || [];
    const firstIata = parenIatas[0];
    const secondIata = parenIatas[1];
    if (firstIata && secondIata) {
      originIata = firstIata.replace(/[()]/g, "");
      destinationIata = secondIata.replace(/[()]/g, "");
    }
  }

  const detectedFields: string[] = [];
  if (pnr) detectedFields.push(`PNR ${pnr}`);
  if (outboundFlightCode) detectedFields.push(`Voo Ida ${outboundFlightCode}`);
  if (returnFlightCode) detectedFields.push(`Voo Volta ${returnFlightCode}`);
  if (outboundDepartureTime || outboundArrivalTime) {
    detectedFields.push(`Ida ${outboundDepartureTime || "?"} → ${outboundArrivalTime || "?"}`);
  }
  if (returnDepartureTime || returnArrivalTime) {
    detectedFields.push(`Volta ${returnDepartureTime || "?"} → ${returnArrivalTime || "?"}`);
  }
  if (baggageSummary) detectedFields.push("Bagagem");
  if (outboundStopsLabel) detectedFields.push(`Ida: ${outboundStopsLabel}`);
  if (returnStopsLabel) detectedFields.push(`Volta: ${returnStopsLabel}`);

  return {
    pnr,
    airline,
    outboundFlightCode,
    returnFlightCode,
    outboundDepartureTime,
    outboundArrivalTime,
    returnDepartureTime,
    returnArrivalTime,
    baggageSummary,
    outboundStopsLabel,
    returnStopsLabel,
    originIata,
    destinationIata,
    detectedFields,
  };
}
