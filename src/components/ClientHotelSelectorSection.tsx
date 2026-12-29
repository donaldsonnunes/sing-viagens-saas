"use client";

import React, { useState, useEffect, useCallback } from "react";
import type {
  GoogleHotelsSortBy,
  LiveHotelOffer,
} from "@/lib/googleHotelsSerpService";
import type { AssistedQuoteHotelInclusion } from "@/lib/assistedQuotes";

function computeHotelNightsCount(
  checkInDate: string,
  checkOutDate: string
): number {
  const inMs = new Date(`${checkInDate}T12:00:00Z`).getTime();
  const outMs = new Date(`${checkOutDate}T12:00:00Z`).getTime();
  if (Number.isNaN(inMs) || Number.isNaN(outMs) || outMs <= inMs) {
    return 1;
  }
  return Math.max(1, Math.round((outMs - inMs) / 86400000));
}
import {
  Building2,
  Search,
  Star,
  MapPin,
  CheckCircle2,
  Coffee,
  ShieldCheck,
  Calendar,
  BedDouble,
  Sparkles,
  X,
  RefreshCw,
} from "lucide-react";

interface ClientHotelSelectorSectionProps {
  destinationIata: string;
  destinationCityLabel: string;
  defaultCheckInDate: string;
  defaultCheckOutDate: string;
  adults: number;
  childrenAges: number[];
  onlyHotelMode: boolean;
  isLoggedIn: boolean;
  autoSearchTrigger: number;
  initialLocationHint?: string;
  selectedHotel: AssistedQuoteHotelInclusion | null;
  onSelectHotel: (hotel: AssistedQuoteHotelInclusion | null) => void;
  onRequireAuth: () => void;
}

function addDaysIso(isoDate: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return "";
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function ClientHotelSelectorSection({
  destinationIata,
  destinationCityLabel,
  defaultCheckInDate,
  defaultCheckOutDate,
  adults,
  childrenAges,
  onlyHotelMode,
  isLoggedIn,
  autoSearchTrigger,
  initialLocationHint = "",
  selectedHotel,
  onSelectHotel,
  onRequireAuth,
}: ClientHotelSelectorSectionProps) {
  const [checkInDate, setCheckInDate] = useState(defaultCheckInDate);
  const [checkOutDate, setCheckOutDate] = useState(
    defaultCheckOutDate && defaultCheckOutDate > defaultCheckInDate
      ? defaultCheckOutDate
      : defaultCheckInDate
      ? addDaysIso(defaultCheckInDate, 3)
      : ""
  );
  const [roomsCount, setRoomsCount] = useState<number>(
    selectedHotel?.roomsCount || 1
  );
  const resolveBaseCityText = useCallback(() => {
    if (initialLocationHint.trim()) {
      return initialLocationHint.trim();
    }
    return destinationCityLabel
      .replace(/\s*\([A-Z]{3}\)\s*$/, "")
      .trim();
  }, [initialLocationHint, destinationCityLabel]);

  const [hotelCityInput, setHotelCityInput] = useState(() =>
    initialLocationHint.trim() ||
    destinationCityLabel.replace(/\s*\([A-Z]{3}\)\s*$/, "").trim()
  );
  const [locationHint, setLocationHint] = useState("");
  const [sortBy, setSortBy] = useState<GoogleHotelsSortBy>("RELEVANCE");
  const [minStars, setMinStars] = useState<number>(0);
  const [onlyFreeCancel, setOnlyFreeCancel] = useState<boolean>(false);

  const [loadingHotels, setLoadingHotels] = useState(false);
  const [hotelError, setHotelError] = useState("");
  const [searchMetaLabel, setSearchMetaLabel] = useState("");
  const [hotels, setHotels] = useState<LiveHotelOffer[]>([]);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Preferências opcionais do cliente para o hotel selecionado ou indicado manualmente
  const [roomPreference, setRoomPreference] = useState(
    selectedHotel?.roomType || "Casal / Duplo Standard"
  );
  const [hotelClientNotes, setHotelClientNotes] = useState(
    selectedHotel?.notes || ""
  );
  const [showCustomHotelForm, setShowCustomHotelForm] = useState(false);
  const [customHotelName, setCustomHotelName] = useState("");

  // Mantém datas sincronizadas quando o cliente altera as datas do voo no topo
  useEffect(() => {
    if (defaultCheckInDate && /^\d{4}-\d{2}-\d{2}$/.test(defaultCheckInDate)) {
      setCheckInDate(defaultCheckInDate);
      if (
        defaultCheckOutDate &&
        /^\d{4}-\d{2}-\d{2}$/.test(defaultCheckOutDate) &&
        defaultCheckOutDate > defaultCheckInDate
      ) {
        setCheckOutDate(defaultCheckOutDate);
      } else {
        setCheckOutDate((prev) =>
          prev && prev > defaultCheckInDate
            ? prev
            : addDaysIso(defaultCheckInDate, 3)
        );
      }
    }
  }, [defaultCheckInDate, defaultCheckOutDate]);

  useEffect(() => {
    setHotelCityInput(resolveBaseCityText());
    setLocationHint("");
    setHotels([]);
    setSearchMetaLabel("");
    setHotelError("");
  }, [destinationIata, initialLocationHint, resolveBaseCityText]);

  const formatBRL = (val: number) =>
    Number(val || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });

  const executeHotelSearch = useCallback(async () => {
    const defaultCityText = resolveBaseCityText();
    const typedCity = hotelCityInput.trim();
    const userEditedCity =
      typedCity.length > 0 &&
      typedCity.toLowerCase() !== defaultCityText.toLowerCase();

    // Se o cliente editou livremente a cidade do hotel (ex.: "Monte Verde, MG", "Canela", "Cusco"),
    // envia essa cidade diretamente; se manteve o destino sugerido pela busca do voo, usa IATA + hint do destino.
    const effectiveDestination = userEditedCity
      ? typedCity
      : destinationIata.trim() || typedCity || destinationCityLabel.trim();
    const effectiveLocationHint = userEditedCity
      ? locationHint.trim()
      : [initialLocationHint.trim(), locationHint.trim()]
          .filter(Boolean)
          .join(", ");

    if (!effectiveDestination && !effectiveLocationHint) {
      setHotelError("Informe a cidade ou destino para pesquisar hotéis.");
      return;
    }
    if (!checkInDate || !/^\d{4}-\d{2}-\d{2}$/.test(checkInDate)) {
      setHotelError("Informe a data de check-in para pesquisar hotéis.");
      return;
    }
    let effectiveOut = checkOutDate;
    if (!effectiveOut || effectiveOut <= checkInDate) {
      effectiveOut = addDaysIso(checkInDate, 3);
      setCheckOutDate(effectiveOut);
    }

    if (!isLoggedIn) {
      onRequireAuth();
      return;
    }

    setLoadingHotels(true);
    setHotelError("");
    try {
      const res = await fetch("/api/hotels/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destination: effectiveDestination,
          locationHint: effectiveLocationHint,
          checkInDate,
          checkOutDate: effectiveOut,
          adults,
          childrenAges,
          roomsCount,
          sortBy,
          minStars: minStars >= 3 ? minStars : undefined,
          onlyFreeCancellation: onlyFreeCancel,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 && data?.requiresAuth) {
        onRequireAuth();
        return;
      }
      if (!res.ok || data?.ok === false) {
        setHotelError(
          data?.error ||
            data?.errorMessage ||
            "Não foi possível consultar hotéis neste momento."
        );
        return;
      }
      const list: LiveHotelOffer[] = Array.isArray(data.hotels)
        ? data.hotels
        : [];
      setHotels(list);
      if (list.length > 0) {
        setSearchMetaLabel(
          `${list.length} opções reais em ${
            data.resolvedCityLabel || typedCity || destinationCityLabel || effectiveDestination
          } • ${data.nightsCount} diária(s) • ${data.roomsCount} quarto(s)`
        );
      } else {
        setSearchMetaLabel("");
        setHotelError(
          "Nenhum hotel com tarifa online retornado para este filtro. Ajuste a região/datas ou indique abaixo o hotel de sua preferência para nossa equipe cotar."
        );
      }
    } catch {
      setHotelError("Erro de conexão ao pesquisar hotéis.");
    } finally {
      setLoadingHotels(false);
    }
  }, [
    resolveBaseCityText,
    hotelCityInput,
    initialLocationHint,
    destinationIata,
    destinationCityLabel,
    locationHint,
    checkInDate,
    checkOutDate,
    isLoggedIn,
    onRequireAuth,
    adults,
    childrenAges,
    roomsCount,
    sortBy,
    minStars,
    onlyFreeCancel,
  ]);

  useEffect(() => {
    if (autoSearchTrigger > 0) {
      executeHotelSearch();
    }
  }, [autoSearchTrigger]);

  const handlePickLiveHotel = (h: LiveHotelOffer) => {
    const isAlreadySelected =
      selectedHotel?.included &&
      selectedHotel.hotelName === h.name &&
      selectedHotel.checkInDate === checkInDate;

    if (isAlreadySelected) {
      onSelectHotel(null);
      return;
    }

    const effectiveOut =
      checkOutDate && checkOutDate > checkInDate
        ? checkOutDate
        : addDaysIso(checkInDate, Math.max(1, h.nightsCount || 1));

    const inclusion: AssistedQuoteHotelInclusion = {
      included: true,
      onlyHotel: onlyHotelMode,
      hotelName: h.name,
      stars: h.stars || 0,
      rating: h.overallRating || 0,
      locationLabel:
        h.neighborhood || destinationCityLabel || destinationIata || "",
      checkInDate,
      checkOutDate: effectiveOut,
      nightsCount: h.nightsCount || computeHotelNightsCount(checkInDate, effectiveOut),
      roomsCount: h.roomsCount || roomsCount,
      roomType: roomPreference.trim() || "Casal / Duplo Standard",
      breakfastIncluded: h.breakfastIncluded,
      freeCancellation: h.freeCancellation,
      marketReferenceTotalBrl: h.totalStayAllRoomsBrl,
      netCostBrl: h.totalStayAllRoomsBrl,
      singHotelSaleBrl: h.totalStayAllRoomsBrl,
      sourceProvider: h.sourceProvider || "Google Hotels",
      thumbnailUrl: h.thumbnailUrl || "",
      notes: hotelClientNotes.trim(),
    };
    onSelectHotel(inclusion);
  };

  const handleUpdateSelectedHotelMeta = (
    nextRoomPref: string,
    nextNotes: string
  ) => {
    setRoomPreference(nextRoomPref);
    setHotelClientNotes(nextNotes);
    if (selectedHotel?.included) {
      onSelectHotel({
        ...selectedHotel,
        onlyHotel: onlyHotelMode,
        roomType: nextRoomPref.trim() || "Casal / Duplo Standard",
        notes: nextNotes.trim(),
      });
    }
  };

  const handleApplyCustomHotelRequest = () => {
    const cleanName = customHotelName.trim();
    if (!cleanName) {
      setHotelError("Informe o nome do hotel ou bairro desejado.");
      return;
    }
    if (!checkInDate) {
      setHotelError("Informe a data de check-in desejada.");
      return;
    }
    const effectiveOut =
      checkOutDate && checkOutDate > checkInDate
        ? checkOutDate
        : addDaysIso(checkInDate, 3);
    const nights = computeHotelNightsCount(checkInDate, effectiveOut);

    onSelectHotel({
      included: true,
      onlyHotel: onlyHotelMode,
      hotelName: cleanName,
      stars: 0,
      rating: 0,
      locationLabel:
        locationHint.trim() || destinationCityLabel || destinationIata || "",
      checkInDate,
      checkOutDate: effectiveOut,
      nightsCount: nights,
      roomsCount,
      roomType: roomPreference.trim() || "Casal / Duplo Standard",
      breakfastIncluded: true,
      freeCancellation: false,
      marketReferenceTotalBrl: 0,
      netCostBrl: 0,
      singHotelSaleBrl: 0,
      sourceProvider: "Curadoria Sob Consulta Sing",
      thumbnailUrl: "",
      notes:
        hotelClientNotes.trim() ||
        "Hotel indicado pelo cliente para cotação personalizada com a equipe Sing.",
    });
    setShowCustomHotelForm(false);
    setHotelError("");
  };

  const computedNights = computeHotelNightsCount(
    checkInDate,
    checkOutDate && checkOutDate > checkInDate
      ? checkOutDate
      : addDaysIso(checkInDate, 1)
  );

  return (
    <section className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-5 sm:p-6 space-y-5 text-[#0F172A]">
      {/* Cabeçalho da Seção de Hotéis */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#172C3B] text-[#BD9472] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base sm:text-lg font-extrabold text-[#0F172A]">
                {onlyHotelMode
                  ? "Escolha sua Hospedagem"
                  : "Escolha seu Hotel para Incluir na Cotação"}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full bg-[#BD9472]/15 text-[#172C3B] border border-[#BD9472]/40 text-[11px] font-bold">
                Tarifas em Tempo Real
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Pesquise hotéis em{" "}
              <strong className="text-[#0F172A]">
                {destinationCityLabel || destinationIata || "seu destino"}
              </strong>
              , filtre perto do evento ou bairro preferido e adicione direto ao seu pacote Sing.
            </p>
          </div>
        </div>

        {selectedHotel?.included && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate max-w-[220px]">
              {selectedHotel.hotelName}
            </span>
            <button
              type="button"
              onClick={() => onSelectHotel(null)}
              className="text-emerald-700 hover:text-rose-600 ml-1"
              title="Remover hotel da cotação"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Filtros de Busca de Hotel */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-3">
          <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 mb-1">
            <Building2 className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Cidade / Destino do Hotel</span>
          </label>
          <input
            type="text"
            value={hotelCityInput}
            onChange={(e) => setHotelCityInput(e.target.value)}
            placeholder="Qualquer cidade ou destino..."
            className="w-full rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2 text-xs font-bold text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="lg:col-span-2">
          <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 mb-1">
            <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Check-in</span>
          </label>
          <input
            type="date"
            value={checkInDate}
            onChange={(e) => {
              const next = e.target.value;
              setCheckInDate(next);
              if (!checkOutDate || checkOutDate <= next) {
                setCheckOutDate(addDaysIso(next, 2));
              }
            }}
            className="w-full rounded-xl bg-[#F8FAFC] border border-slate-200 px-2.5 py-2 font-mono text-xs font-bold text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="lg:col-span-2">
          <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 mb-1">
            <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Check-out ({computedNights}d)</span>
          </label>
          <input
            type="date"
            min={checkInDate ? addDaysIso(checkInDate, 1) : undefined}
            value={checkOutDate}
            onChange={(e) => setCheckOutDate(e.target.value)}
            className="w-full rounded-xl bg-[#F8FAFC] border border-slate-200 px-2.5 py-2 font-mono text-xs font-bold text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="lg:col-span-1">
          <label className="flex items-center gap-1 text-[11px] font-bold text-slate-600 mb-1">
            <BedDouble className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Quartos</span>
          </label>
          <select
            value={roomsCount}
            onChange={(e) => setRoomsCount(Math.max(1, Number(e.target.value)))}
            className="w-full rounded-xl bg-[#F8FAFC] border border-slate-200 px-2 py-2 text-xs font-bold text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
              <option key={num} value={num}>
                {num}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 mb-1">
            <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Bairro / Hotel (opcional)</span>
          </label>
          <input
            type="text"
            value={locationHint}
            onChange={(e) => setLocationHint(e.target.value)}
            placeholder="Centro, Arena, Ibis..."
            className="w-full rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2 text-xs text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="lg:col-span-2">
          <button
            type="button"
            disabled={loadingHotels}
            onClick={executeHotelSearch}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-white text-xs font-extrabold transition shadow-sm disabled:opacity-60"
          >
            {loadingHotels ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#BD9472]" />
            ) : (
              <Search className="w-3.5 h-3.5 text-[#BD9472]" />
            )}
            <span>{loadingHotels ? "Buscando..." : "Buscar Hotéis"}</span>
          </button>
        </div>
      </div>

      {/* Subbarra de Ordenação, Estrelas e Indicação Manual */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as GoogleHotelsSortBy)}
            className="rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value="RELEVANCE">Ordenar: Melhor Custo-Benefício</option>
            <option value="LOWEST_PRICE">Ordenar: Menor Preço</option>
            <option value="HIGHEST_RATING">Ordenar: Melhor Avaliação</option>
          </select>

          <select
            value={minStars}
            onChange={(e) => setMinStars(Number(e.target.value))}
            className="rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value={0}>Todas as Categorias</option>
            <option value={3}>3 Estrelas ou mais</option>
            <option value={4}>4 Estrelas ou mais</option>
            <option value={5}>5 Estrelas</option>
          </select>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyFreeCancel}
              onChange={(e) => setOnlyFreeCancel(e.target.checked)}
              className="accent-[#172C3B]"
            />
            <span>Só cancelamento grátis</span>
          </label>
        </div>

        <button
          type="button"
          onClick={() => setShowCustomHotelForm((v) => !v)}
          className="text-xs font-bold text-[#172C3B] hover:text-[#BD9472] underline"
        >
          {showCustomHotelForm
            ? "Fechar indicação manual"
            : "Já tem um hotel específico em mente? Indicar para cotação"}
        </button>
      </div>

      {/* Formulário Opcional para Indicar Hotel Específico Manualmente */}
      {showCustomHotelForm && (
        <div className="rounded-2xl bg-[#FAF8F5] border border-[#BD9472]/50 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#172C3B]">
            <Sparkles className="w-4 h-4 text-[#BD9472]" />
            <span>
              Indique o Hotel ou Região Desejada (Nossa equipe busca na consolidadora B2B)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={customHotelName}
              onChange={(e) => setCustomHotelName(e.target.value)}
              placeholder="Nome do hotel ou região (ex.: Windsor Barra)"
              className="rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs text-[#0F172A]"
            />
            <input
              type="text"
              value={roomPreference}
              onChange={(e) => setRoomPreference(e.target.value)}
              placeholder="Tipo de quarto (ex.: Casal, 2 Camas Solteiro)"
              className="rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs text-[#0F172A]"
            />
            <input
              type="text"
              value={hotelClientNotes}
              onChange={(e) => setHotelClientNotes(e.target.value)}
              placeholder="Observações (ex.: com café da manhã, berço)"
              className="rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs text-[#0F172A]"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleApplyCustomHotelRequest}
              className="px-4 py-2 rounded-xl bg-[#BD9472] hover:bg-[#D4AF8E] text-[#0E1B24] text-xs font-extrabold transition"
            >
              Incluir Hotel Indicado na Minha Cotação
            </button>
          </div>
        </div>
      )}

      {hotelError && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
          {hotelError}
        </div>
      )}

      {searchMetaLabel && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span className="font-semibold text-[#172C3B]">{searchMetaLabel}</span>
          <span className="text-[11px] text-slate-500">
            Valores totais em Reais (R$) • Disponibilidade e tarifas B2B validadas pela equipe Sing antes da cobrança
          </span>
        </div>
      )}

      {/* Lista de Hotéis Encontrados */}
      {hotels.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-[560px] overflow-y-auto pr-1">
          {hotels.map((h) => {
            const isSelected = Boolean(
              selectedHotel?.included && selectedHotel.hotelName === h.name
            );
            const showThumb = Boolean(h.thumbnailUrl && !failedImages[h.id]);

            return (
              <div
                key={h.id}
                className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition ${
                  isSelected
                    ? "bg-emerald-50/70 border-2 border-emerald-500 shadow-md"
                    : "bg-slate-50/60 hover:bg-white border-slate-200 hover:border-[#BD9472] shadow-2xs"
                }`}
              >
                <div className="space-y-2.5">
                  {/* Foto + Badges */}
                  <div className="relative h-36 w-full rounded-xl overflow-hidden bg-slate-200 flex items-center justify-center">
                    {showThumb ? (
                      <img
                        src={h.thumbnailUrl}
                        alt={h.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [h.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Building2 className="w-10 h-10 text-slate-400" />
                    )}
                    {h.stars > 0 && (
                      <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#0B0F19]/85 text-[#BD9472] text-[11px] font-extrabold backdrop-blur-xs">
                        <Star className="w-3 h-3 fill-[#BD9472]" />
                        <span>{h.stars}★</span>
                      </span>
                    )}
                    {h.overallRating > 0 && (
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[11px] font-extrabold">
                        {h.overallRating.toFixed(1)}
                        {h.reviewsCount > 0 ? ` (${h.reviewsCount})` : ""}
                      </span>
                    )}
                  </div>

                  {/* Nome & Bairro */}
                  <div>
                    <h4 className="font-display text-sm font-extrabold text-[#0F172A] line-clamp-2 leading-snug">
                      {h.name}
                    </h4>
                    {h.neighborhood && (
                      <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                        <MapPin className="w-3 h-3 text-[#BD9472] shrink-0" />
                        <span className="truncate">{h.neighborhood}</span>
                      </div>
                    )}
                  </div>

                  {/* Benefícios Inclusos */}
                  <div className="flex flex-wrap gap-1.5">
                    {h.breakfastIncluded && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-bold">
                        <Coffee className="w-3 h-3" />
                        <span>Café incluso</span>
                      </span>
                    )}
                    {h.freeCancellation && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                        <ShieldCheck className="w-3 h-3" />
                        <span>Cancelamento grátis</span>
                      </span>
                    )}
                    {h.dealLabel && (
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-800 text-[10px] font-bold">
                        {h.dealLabel}
                      </span>
                    )}
                  </div>
                </div>

                {/* Preço + Botão Selecionar */}
                <div className="pt-2.5 border-t border-slate-200/80 space-y-2.5">
                  <div className="flex items-end justify-between gap-2">
                    <div className="text-[11px] text-slate-500">
                      <div>
                        {formatBRL(h.nightlyRatePerRoomBrl)}/noite por quarto
                      </div>
                      <div className="font-semibold text-slate-600">
                        {h.nightsCount} diária{h.nightsCount > 1 ? "s" : ""} •{" "}
                        {h.roomsCount} quarto{h.roomsCount > 1 ? "s" : ""}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] uppercase font-bold text-slate-400">
                        Total Estadia
                      </div>
                      <div className="font-mono text-base font-extrabold text-[#172C3B]">
                        {formatBRL(h.totalStayAllRoomsBrl)}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePickLiveHotel(h)}
                    className={`w-full py-2.5 px-3 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                      isSelected
                        ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                        : "bg-[#172C3B] hover:bg-[#BD9472] text-white hover:text-[#0E1B24]"
                    }`}
                  >
                    {isSelected ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Hotel Selecionado (Clique p/ Remover)</span>
                      </>
                    ) : (
                      <span>Incluir este Hotel na Cotação</span>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Personalização do Quarto quando um Hotel já está selecionado */}
      {selectedHotel?.included && (
        <div className="rounded-2xl bg-[#172C3B] text-[#E8E2D9] p-4 border border-[#BD9472]/50 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-xs sm:text-sm font-extrabold text-white">
                Hospedagem na Cotação: {selectedHotel.hotelName}
              </span>
            </div>
            <span className="font-mono text-sm font-extrabold text-[#BD9472]">
              {selectedHotel.singHotelSaleBrl > 0
                ? formatBRL(selectedHotel.singHotelSaleBrl)
                : "Sob cotação B2B Sing"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-bold text-[#BD9472] mb-1">
                Preferência de Cama / Quarto
              </label>
              <input
                type="text"
                value={roomPreference}
                onChange={(e) =>
                  handleUpdateSelectedHotelMeta(
                    e.target.value,
                    hotelClientNotes
                  )
                }
                placeholder="Ex.: 1 Cama Casal, 2 Camas Solteiro, Quarto Família..."
                className="w-full rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-xs text-white placeholder:text-white/50 focus:outline-none focus:border-[#BD9472]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#BD9472] mb-1">
                Observação sobre a Hospedagem (opcional)
              </label>
              <input
                type="text"
                value={hotelClientNotes}
                onChange={(e) =>
                  handleUpdateSelectedHotelMeta(roomPreference, e.target.value)
                }
                placeholder="Ex.: Andar alto, check-in tardio após o show..."
                className="w-full rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-xs text-white placeholder:text-white/50 focus:outline-none focus:border-[#BD9472]"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
