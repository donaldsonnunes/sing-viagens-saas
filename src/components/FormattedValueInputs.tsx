"use client";

import React, { useEffect, useState } from "react";

/**
 * Converte qualquer entrada digitada/colada em pt-BR ou número puro
 * (ex.: "R$ 11.263,14", "11263.14", "6800", "-450,50") em número e string canônica ("11263.14").
 */
export function parseFlexibleBrlInput(
  raw: string,
  allowNegative = false
): { canonical: string; numeric: number; displayTyping: string } {
  if (!raw) return { canonical: "", numeric: 0, displayTyping: "" };
  const trimmed = raw.trim();
  const isNeg = allowNegative && trimmed.startsWith("-");

  // Remove R$, espaços e letras
  let cleaned = trimmed.replace(/[^\d.,]/g, "");
  if (!cleaned) {
    return {
      canonical: isNeg ? "-" : "",
      numeric: 0,
      displayTyping: isNeg ? "-R$ " : "",
    };
  }

  let intPart = "";
  let decPart: string | null = null;

  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");

  if (lastComma !== -1 && lastComma > lastDot) {
    // Formato brasileiro: pontos são milhar, última vírgula é decimal (ex.: "11.263,14" ou "6800,5")
    intPart = cleaned.slice(0, lastComma).replace(/\D/g, "");
    decPart = cleaned.slice(lastComma + 1).replace(/\D/g, "").slice(0, 2);
  } else if (lastDot !== -1 && lastComma === -1) {
    // Apenas ponto(s): se houver 1 único ponto com 1 ou 2 dígitos após E usuário não digitou milhar (ex. colou "11263.14")
    const dotCount = (cleaned.match(/\./g) || []).length;
    const afterDot = cleaned.slice(lastDot + 1);
    if (dotCount === 1 && afterDot.length <= 2) {
      intPart = cleaned.slice(0, lastDot).replace(/\D/g, "");
      decPart = afterDot.replace(/\D/g, "").slice(0, 2);
    } else {
      // Pontos de milhar (ex.: "6.800")
      intPart = cleaned.replace(/\D/g, "");
    }
  } else if (lastDot > lastComma && lastComma !== -1) {
    // Formato US colado (ex.: "11,263.14")
    intPart = cleaned.slice(0, lastDot).replace(/\D/g, "");
    decPart = cleaned.slice(lastDot + 1).replace(/\D/g, "").slice(0, 2);
  } else {
    intPart = cleaned.replace(/\D/g, "");
  }

  // Remove zeros à esquerda mantendo "0" se necessário
  intPart = intPart.replace(/^0+(?=\d)/, "");
  if (!intPart && decPart !== null) intPart = "0";

  if (!intPart && decPart === null) {
    return {
      canonical: "",
      numeric: 0,
      displayTyping: isNeg ? "-" : "",
    };
  }

  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const sign = isNeg ? "-" : "";
  const canonical =
    decPart !== null && decPart.length > 0
      ? `${sign}${intPart}.${decPart}`
      : `${sign}${intPart}`;
  const numeric = Number(canonical) || 0;
  const displayBody =
    decPart !== null ? `${formattedInt},${decPart}` : formattedInt;

  return {
    canonical,
    numeric,
    displayTyping: `${sign}${displayBody}`,
  };
}

export function formatBrlDisplay(
  value: string | number | null | undefined,
  showPrefix = true,
  emptyWhenZero = false
): string {
  if (value === null || value === undefined || value === "") return "";
  const str = String(value).trim();
  if (!str) return "";
  const num = Number(str.replace(",", "."));
  if (!Number.isFinite(num)) return "";
  if (emptyWhenZero && num === 0) return "";
  const absFormatted = Math.abs(num).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sign = num < 0 ? "-" : "";
  return showPrefix ? `${sign}R$ ${absFormatted}` : `${sign}${absFormatted}`;
}

export interface CurrencyBrlInputProps {
  value: string | number;
  onChangeValue: (canonicalStr: string, numericValue: number) => void;
  showPrefix?: boolean;
  allowNegative?: boolean;
  emptyWhenZero?: boolean;
  placeholder?: string;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  title?: string;
}

export function CurrencyBrlInput({
  value,
  onChangeValue,
  showPrefix = true,
  allowNegative = false,
  emptyWhenZero = false,
  placeholder = "R$ 0,00",
  className = "",
  required,
  disabled,
  id,
  title,
}: CurrencyBrlInputProps) {
  const [focused, setFocused] = useState(false);
  const [typingText, setTypingText] = useState("");

  useEffect(() => {
    if (!focused) {
      setTypingText(formatBrlDisplay(value, showPrefix, emptyWhenZero));
    }
  }, [value, focused, showPrefix, emptyWhenZero]);

  const handleFocus = () => {
    setFocused(true);
    if (value === "" || value === null || value === undefined) {
      setTypingText("");
      return;
    }
    const num = Number(String(value).replace(",", "."));
    if (!Number.isFinite(num) || (emptyWhenZero && num === 0)) {
      setTypingText("");
      return;
    }
    // Ao focar, exibe com separador de milhar (e centavos apenas se diferentes de .00) para facilitar edição rápida
    const hasCents = Math.round(Math.abs(num) * 100) % 100 !== 0;
    const formatted = Math.abs(num).toLocaleString("pt-BR", {
      minimumFractionDigits: hasCents ? 2 : 0,
      maximumFractionDigits: 2,
    });
    const sign = num < 0 ? "-" : "";
    setTypingText(showPrefix ? `${sign}R$ ${formatted}` : `${sign}${formatted}`);
  };

  const handleBlur = () => {
    setFocused(false);
    setTypingText(formatBrlDisplay(value, showPrefix, emptyWhenZero));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (!raw.trim() || raw.trim() === "R$" || raw.trim() === "R$") {
      setTypingText("");
      onChangeValue("", 0);
      return;
    }
    if (allowNegative && (raw.trim() === "-" || raw.trim() === "-R$")) {
      setTypingText("-");
      return;
    }
    const parsed = parseFlexibleBrlInput(raw, allowNegative);
    if (!parsed.displayTyping) {
      setTypingText("");
      onChangeValue("", 0);
      return;
    }
    const sign = parsed.displayTyping.startsWith("-") ? "-" : "";
    const unsignedBody = sign ? parsed.displayTyping.slice(1) : parsed.displayTyping;
    setTypingText(
      showPrefix ? `${sign}R$ ${unsignedBody}` : `${sign}${unsignedBody}`
    );
    onChangeValue(parsed.canonical, parsed.numeric);
  };

  const displayed = focused
    ? typingText
    : formatBrlDisplay(value, showPrefix, emptyWhenZero);

  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      value={displayed}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={handleChange}
      placeholder={placeholder}
      className={className}
      required={required}
      disabled={disabled}
      title={title}
    />
  );
}

export interface FormattedIntegerInputProps {
  value: string | number;
  onChangeValue: (rawDigits: string, numericValue: number) => void;
  emptyWhenZero?: boolean;
  placeholder?: string;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  title?: string;
}

export function FormattedIntegerInput({
  value,
  onChangeValue,
  emptyWhenZero = false,
  placeholder = "0",
  className = "",
  required,
  disabled,
  id,
  title,
}: FormattedIntegerInputProps) {
  const formatInt = (val: string | number): string => {
    if (val === "" || val === null || val === undefined) return "";
    const num = Math.round(Number(String(val).replace(/\D/g, "")) || 0);
    if (emptyWhenZero && num === 0 && String(val) !== "0") return "";
    if (String(val).trim() === "") return "";
    if (emptyWhenZero && num === 0) return "";
    return num.toLocaleString("pt-BR");
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
    if (!digits) {
      onChangeValue("", 0);
      return;
    }
    const num = Number(digits) || 0;
    onChangeValue(String(num), num);
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      value={formatInt(value)}
      onChange={handleChange}
      placeholder={placeholder}
      className={className}
      required={required}
      disabled={disabled}
      title={title}
    />
  );
}
