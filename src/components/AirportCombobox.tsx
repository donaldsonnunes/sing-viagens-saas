"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  type Airport,
  findAirportByIata,
  isSameCityAirports,
  searchAirports,
} from "@/data/airports";
import { Building2, MapPin, Plane, Search, Sparkles, X } from "lucide-react";

export interface AirportComboboxProps {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (
    iata: string,
    airport?: Airport | null,
    typedQuery?: string
  ) => void;
  excludeSameCityAs?: string;
  includeMetroGroups?: boolean;
  variant?: "hero" | "radar" | "admin" | "dark" | "compact";
  icon?: React.ReactNode;
  disabled?: boolean;
  /** Mensagem personalizada exibida quando a cidade digitada pertence à mesma cidade do campo oposto */
  sameCityBlockHint?: string;
}

export function AirportCombobox({
  label,
  placeholder = "Cidade, aeroporto, destino ou código IATA...",
  value,
  onChange,
  excludeSameCityAs = "",
  includeMetroGroups = true,
  variant = "hero",
  icon,
  disabled = false,
  sameCityBlockHint = "A cidade digitada é a mesma do campo oposto (mesmo em outro aeroporto). Escolha outra cidade.",
}: AirportComboboxProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const normalizedValue = (value || "").trim().toUpperCase();
  const [resolvedExternalAirport, setResolvedExternalAirport] = useState<Airport | null>(
    null
  );
  const localAirport = useMemo(
    () => (normalizedValue ? findAirportByIata(normalizedValue) : null),
    [normalizedValue]
  );
  const selectedAirport = localAirport || resolvedExternalAirport;

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [remoteResults, setRemoteResults] = useState<Airport[] | null>(null);
  const [remoteBlockedSameCity, setRemoteBlockedSameCity] = useState(false);
  const [totalCatalogCount, setTotalCatalogCount] = useState<number>(5500);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  // Caso o valor inicial seja um IATA da base mundial fora da lista local (ex.: JTC, LEC, CAC),
  // busca o nome da cidade no servidor para exibir bonitinho no campo.
  useEffect(() => {
    if (!normalizedValue || localAirport) {
      setResolvedExternalAirport(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/airports/search?iata=${encodeURIComponent(normalizedValue)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.airport) {
          setResolvedExternalAirport(data.airport as Airport);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [normalizedValue, localAirport]);

  // Fechar dropdown ao clicar fora
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isOpen]);

  // Resultados instantâneos locais (0ms) enquanto busca a base mundial (5.500+)
  const localResults = useMemo(
    () =>
      searchAirports(query, {
        excludeSameCityAsIata: excludeSameCityAs || undefined,
        limit: 25,
        includeMetroGroups,
      }),
    [query, excludeSameCityAs, includeMetroGroups]
  );

  const localBlockedSameCity = useMemo(() => {
    const q = query.trim();
    if (!q || !excludeSameCityAs || localResults.length > 0) return false;
    const unfiltered = searchAirports(q, { limit: 10, includeMetroGroups });
    return (
      unfiltered.length > 0 &&
      unfiltered.every((a) => isSameCityAirports(a.iata, excludeSameCityAs))
    );
  }, [query, excludeSameCityAs, localResults.length, includeMetroGroups]);

  // Busca remota na base mundial completa (5.515 aeroportos comerciais) com debounce suave
  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setRemoteResults(null);
      setRemoteBlockedSameCity(false);
      setLoadingRemote(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoadingRemote(true);
      try {
        const params = new URLSearchParams({
          q: trimmed,
          limit: "25",
          includeMetro: includeMetroGroups ? "true" : "false",
        });
        if (excludeSameCityAs) params.set("excludeSameCityAs", excludeSameCityAs);

        const res = await fetch(`/api/airports/search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.results)) {
          setRemoteResults(data.results);
          setRemoteBlockedSameCity(Boolean(data.blockedBySameCity));
          if (typeof data.totalCatalogCount === "number" && data.totalCatalogCount > 0) {
            setTotalCatalogCount(data.totalCatalogCount);
          }
        }
      } catch {
        // abort ou rede — mantém resultados locais normalmente
      } finally {
        setLoadingRemote(false);
      }
    }, 110);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, query, excludeSameCityAs, includeMetroGroups]);

  const displayedResults = useMemo(() => {
    if (query.trim() && remoteResults !== null) {
      return remoteResults;
    }
    return localResults;
  }, [query, remoteResults, localResults]);

  const isBlockedSameCity =
    query.trim() && remoteResults !== null ? remoteBlockedSameCity : localBlockedSameCity;

  const customIataCandidate = useMemo(() => {
    const code = query.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) return "";
    if (displayedResults.some((a) => a.iata === code)) return "";
    if (excludeSameCityAs && isSameCityAirports(code, excludeSameCityAs)) return "";
    return code;
  }, [query, displayedResults, excludeSameCityAs]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [displayedResults.length, query, isOpen]);

  const handleSelect = (airport: Airport) => {
    const rawTyped = query.trim();
    setResolvedExternalAirport(airport);
    onChange(airport.iata, airport, rawTyped);
    setIsOpen(false);
    setQuery("");
  };

  const handleSelectCustomCode = (code: string) => {
    const rawTyped = query.trim();
    const customAirport: Airport = {
      iata: code,
      city: `Aeroporto ${code}`,
      name: `Código IATA ${code}`,
      stateOrCountry: "Aeroporto personalizado",
      country: "Outros",
      isInternational: true,
    };
    setResolvedExternalAirport(customAirport);
    onChange(code, customAirport, rawTyped);
    setIsOpen(false);
    setQuery("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      if (e.key === "ArrowDown" || e.key === "Enter") {
        setIsOpen(true);
      }
      return;
    }
    const totalItems = displayedResults.length + (customIataCandidate ? 1 : 0);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (totalItems > 0) setHighlightedIdx((prev) => (prev + 1) % totalItems);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (totalItems > 0)
        setHighlightedIdx((prev) => (prev - 1 + totalItems) % totalItems);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (highlightedIdx < displayedResults.length) {
        handleSelect(displayedResults[highlightedIdx]);
      } else if (customIataCandidate) {
        handleSelectCustomCode(customIataCandidate);
      }
    } else if (e.key === "Escape") {
      setIsOpen(false);
      setQuery("");
      inputRef.current?.blur();
    }
  };

  // Detecta se um item é membro indentado logo abaixo do seu grupo metropolitano na lista atual
  const metroGroupsInList = useMemo(() => {
    const set = new Set<string>();
    for (const item of displayedResults) {
      if (item.isMetroGroup && item.cityGroup) set.add(item.cityGroup.toUpperCase());
    }
    return set;
  }, [displayedResults]);

  const displayClosedLabel = useMemo(() => {
    if (!normalizedValue) return "";
    if (selectedAirport) {
      return selectedAirport.isMetroGroup
        ? `${selectedAirport.city} (Todos os aeroportos)`
        : selectedAirport.city;
    }
    return `Aeroporto ${normalizedValue}`;
  }, [normalizedValue, selectedAirport]);

  const wrapperStyles: Record<NonNullable<AirportComboboxProps["variant"]>, string> = {
    hero: "rounded-2xl bg-[#F8FAFC] border border-slate-200 hover:border-[#2563EB]/60 focus-within:border-[#2563EB] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#2563EB]/15 px-3.5 py-2.5 transition-all duration-200",
    radar:
      "rounded-2xl bg-[#F8FAFC] border border-slate-200 hover:border-[#2563EB]/60 focus-within:border-[#2563EB] focus-within:bg-white px-4 py-2.5 transition",
    admin:
      "rounded-xl bg-white border border-gray-300 hover:border-[#2563EB] focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-[#2563EB]/20 px-3 py-1.5 transition",
    dark: "rounded-xl bg-[#0B0F19] border border-white/15 hover:border-[#60A5FA]/70 focus-within:border-[#2563EB] px-3.5 py-2 transition",
    compact:
      "rounded-xl bg-[#F8FAFC] border border-slate-200 hover:border-[#2563EB]/60 focus-within:border-[#2563EB] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#2563EB]/15 px-3.5 py-2.5 transition-all",
  };

  const isDark = variant === "dark";
  const isAdmin = variant === "admin";
  const isCompact = variant === "compact";

  return (
    <div ref={containerRef} className="relative min-w-0">
      {isAdmin || isDark ? (
        <label
          className={`block text-[11px] font-bold mb-1 ${
            isDark ? "text-slate-200" : "text-gray-700"
          }`}
        >
          {label}
        </label>
      ) : null}

      <div
        onClick={() => {
          if (disabled) return;
          setIsOpen(true);
          setTimeout(() => inputRef.current?.focus(), 0);
        }}
        className={`cursor-text ${wrapperStyles[variant]} ${
          disabled ? "opacity-60 pointer-events-none" : ""
        }`}
      >
        {!isAdmin && !isDark && !isCompact && (
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 leading-tight">
            {icon && <span className="text-[#2563EB] shrink-0">{icon}</span>}
            <span>{label}</span>
          </div>
        )}

        <div className={`flex items-center justify-between gap-2 ${isCompact ? "" : "mt-1"}`}>
          {isCompact && icon && <span className="text-[#2563EB] shrink-0">{icon}</span>}
          <input
            ref={inputRef}
            type="text"
            disabled={disabled}
            value={isOpen ? query : displayClosedLabel}
            onFocus={() => {
              setIsOpen(true);
            }}
            onChange={(e) => {
              if (!isOpen) setIsOpen(true);
              setQuery(e.target.value);
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              isOpen
                ? placeholder
                : normalizedValue
                ? displayClosedLabel
                : placeholder
            }
            autoComplete="off"
            spellCheck={false}
            className={`w-full min-w-0 bg-transparent focus:outline-none truncate ${
              isDark
                ? "text-xs font-semibold text-white placeholder:text-slate-500"
                : isAdmin
                ? "text-xs font-bold text-[#0F172A] placeholder:text-slate-400"
                : isCompact
                ? "text-xs sm:text-sm font-semibold text-[#0F172A] placeholder:text-slate-400"
                : "font-display text-sm sm:text-base font-bold text-[#0F172A] placeholder:text-slate-400 placeholder:font-medium"
            }`}
          />

          <div className="flex items-center gap-1.5 shrink-0">
            {isOpen && query && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={(e) => {
                  e.stopPropagation();
                  setQuery("");
                  inputRef.current?.focus();
                }}
                className={`p-0.5 rounded-md transition ${
                  isDark
                    ? "text-slate-400 hover:text-white hover:bg-white/10"
                    : "text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
                }`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {normalizedValue && !isOpen && (
              <span
                className={`font-mono font-bold px-2 py-0.5 rounded-md ${
                  isAdmin || isCompact
                    ? "text-[11px] bg-[#0B0F19] text-white"
                    : isDark
                    ? "text-[11px] bg-[#2563EB] text-white"
                    : "text-xs bg-[#0B0F19] text-white"
                }`}
              >
                {normalizedValue}
              </span>
            )}

            {!normalizedValue && !isOpen && (
              <Search
                className={`w-3.5 h-3.5 ${isDark ? "text-slate-500" : "text-slate-400"}`}
              />
            )}
          </div>
        </div>
      </div>

      {isOpen && (
        <div
          className={`absolute left-0 right-0 top-full mt-2 z-50 bg-white border border-zinc-200 rounded-2xl shadow-2xl p-2.5 max-h-80 overflow-y-auto ${
            isAdmin ? "min-w-[290px]" : "min-w-[280px]"
          }`}
        >
          <div className="px-2 pb-1.5 mb-1.5 border-b border-zinc-100 flex items-center justify-between gap-2 text-[10px] text-zinc-500">
            <span className="truncate">
              {loadingRemote
                ? "Buscando na base global..."
                : query.trim()
                ? `${displayedResults.length} opção(ões) encontrada(s) • ${totalCatalogCount.toLocaleString("pt-BR")}+ aeroportos`
                : `Digite cidade, aeroporto, destino (ex.: Gramado, Disney) ou IATA`}
            </span>
            {excludeSameCityAs && (
              <span className="text-amber-700 font-semibold shrink-0">
                Mesma cidade oculta
              </span>
            )}
          </div>

          <div className="space-y-0.5">
            {displayedResults.map((airport, idx) => {
              const isIndentedChild =
                !airport.isMetroGroup &&
                Boolean(airport.cityGroup) &&
                metroGroupsInList.has(airport.cityGroup!.toUpperCase());
              const isHighlighted = idx === highlightedIdx;

              return (
                <button
                  key={`${airport.isMetroGroup ? "M" : "A"}-${airport.iata}`}
                  type="button"
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(airport);
                  }}
                  className={`w-full text-left rounded-xl transition flex items-center justify-between gap-2 ${
                    isIndentedChild ? "pl-7 pr-3 py-1.5" : "px-3 py-2"
                  } ${
                    isHighlighted
                      ? "bg-[#FAF8F5] ring-1 ring-[#BD9472]/50"
                      : "hover:bg-zinc-50"
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`mt-0.5 shrink-0 ${
                        airport.isMetroGroup
                          ? "text-[#BD9472]"
                          : isIndentedChild
                          ? "text-zinc-400"
                          : "text-[#172C3B]"
                      }`}
                    >
                      {airport.isMetroGroup ? (
                        <Building2 className="w-4 h-4" />
                      ) : (
                        <Plane className="w-3.5 h-3.5" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-xs truncate ${
                            airport.isMetroGroup
                              ? "font-extrabold text-[#172C3B]"
                              : "font-bold text-[#09090B]"
                          }`}
                        >
                          {airport.isMetroGroup
                            ? `${airport.city} — Todos os aeroportos`
                            : `${airport.city} — ${airport.stateOrCountry}`}
                        </span>
                        {airport.matchedAlias && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800">
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>{airport.matchedAlias}</span>
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 truncate">
                        {airport.name}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded shrink-0 ${
                      airport.isMetroGroup
                        ? "bg-[#BD9472]/20 text-[#172C3B] border border-[#BD9472]/50"
                        : "bg-[#09090B] text-white"
                    }`}
                  >
                    {airport.iata}
                  </span>
                </button>
              );
            })}

            {customIataCandidate && (
              <button
                type="button"
                onMouseEnter={() => setHighlightedIdx(displayedResults.length)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelectCustomCode(customIataCandidate);
                }}
                className={`w-full text-left px-3 py-2.5 rounded-xl border border-[#BD9472]/50 transition flex items-center justify-between gap-2 mt-1 ${
                  highlightedIdx === displayedResults.length
                    ? "bg-[#BD9472]/15"
                    : "bg-[#FAF8F5] hover:bg-[#BD9472]/15"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-4 h-4 text-[#BD9472] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#172C3B]">
                      Usar código IATA &quot;{customIataCandidate}&quot;
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Pesquisar diretamente por código IATA de 3 letras
                    </div>
                  </div>
                </div>
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#172C3B] text-white shrink-0">
                  {customIataCandidate}
                </span>
              </button>
            )}

            {displayedResults.length === 0 && !customIataCandidate && !loadingRemote && (
              <div className="px-3 py-3.5 rounded-xl bg-zinc-50 text-xs text-zinc-600 text-center">
                {isBlockedSameCity
                  ? sameCityBlockHint
                  : "Nenhum aeroporto encontrado. Tente digitar a cidade, destino turístico (ex.: Gramado, Disney, Búzios) ou código IATA de 3 letras."}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
