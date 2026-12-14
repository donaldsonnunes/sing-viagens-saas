/**
 * Gerador oficial de PIX Copia e Cola (BR Code — padrão EMVCo / BACEN) com CRC-16/CCITT-FALSE.
 *
 * Produz um código 100% válido aceito por qualquer banco brasileiro (Nubank, Itaú, BB, Bradesco,
 * Inter, Santander, Caixa, etc.) já preenchido com a Chave PIX, valor exato e identificador (txid).
 */

function stripAccentsAndClean(raw: string, maxLen: number): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 .\-]/g, "")
    .trim()
    .slice(0, maxLen);
}

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, "0");
  return `${id}${len}${value}`;
}

/**
 * Calcula CRC-16/CCITT-FALSE (polinômio 0x1021, inicial 0xFFFF) exigido pelo BACEN.
 */
export function computePixCrc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function normalizeBacenPixKey(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  // E-mail, telefone internacional (+55...) ou chave aleatória UUID (36 chars com hífens) permanecem intactos
  if (trimmed.includes("@") || trimmed.startsWith("+") || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) {
    return trimmed;
  }
  // CNPJ (14 dígitos) ou CPF (11 dígitos) formatados com . / - devem ir apenas com dígitos puros no BR Code BACEN
  const digits = trimmed.replace(/\D/g, "");
  if (/^[\d.\-/\s]+$/.test(trimmed) && (digits.length === 14 || digits.length === 11)) {
    return digits;
  }
  return trimmed;
}

export function generateBacenPixPayload(input: {
  pixKey: string;
  merchantName?: string;
  merchantCity?: string;
  amount: number;
  txid?: string;
  description?: string;
}): string {
  const key = normalizeBacenPixKey(input.pixKey);
  if (!key) {
    throw new Error("Chave PIX obrigatória para gerar o código Copia e Cola.");
  }

  const merchantName =
    stripAccentsAndClean(input.merchantName || "SING VIAGENS", 25).toUpperCase() ||
    "SING VIAGENS";
  const merchantCity =
    stripAccentsAndClean(input.merchantCity || "SAO PAULO", 15).toUpperCase() ||
    "SAO PAULO";
  const txid =
    String(input.txid || "SINGVIAGENS")
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 25) || "SINGVIAGENS";
  const desc = input.description
    ? stripAccentsAndClean(input.description, 40)
    : "";

  const merchantAccountInfo =
    tlv("00", "br.gov.bcb.pix") +
    tlv("01", key) +
    (desc ? tlv("02", desc) : "");

  const amountStr =
    Number(input.amount) > 0 ? Number(input.amount).toFixed(2) : "";

  const payloadWithoutCrc =
    tlv("00", "01") + // Payload Format Indicator
    tlv("26", merchantAccountInfo) + // Merchant Account Information (PIX)
    tlv("52", "0000") + // Merchant Category Code
    tlv("53", "986") + // Currency BRL
    (amountStr ? tlv("54", amountStr) : "") + // Transaction Amount
    tlv("58", "BR") + // Country Code
    tlv("59", merchantName) + // Merchant Name
    tlv("60", merchantCity) + // Merchant City
    tlv("62", tlv("05", txid)) + // Additional Data Field Template (txid)
    "6304"; // CRC16 header

  const crc = computePixCrc16(payloadWithoutCrc);
  return `${payloadWithoutCrc}${crc}`;
}
