import { type FeaturedShowItem, SUPABASE_SERVER_KEY, SUPABASE_URL } from "@/lib/db";

export interface ShowWithSlug extends FeaturedShowItem {
  slug: string;
  nearbyHotels: Array<{
    name: string;
    distanceToVenue: string;
    nightlyEstimateBrl: number;
    highlight: string;
  }>;
}

export function slugifyShowTitle(title: string): string {
  return String(title || "show")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const HOTELS_BY_IATA: Record<
  string,
  ShowWithSlug["nearbyHotels"]
> = {
  GIG: [
    {
      name: "Hilton Barra Rio de Janeiro",
      distanceToVenue: "2,8 km da Cidade do Rock (~7 min)",
      nightlyEstimateBrl: 690,
      highlight: "Transfer oficial de festivais e piscina rooftop",
    },
    {
      name: "Courtyard by Marriott Barra",
      distanceToVenue: "1,5 km da Cidade do Rock (~4 min)",
      nightlyEstimateBrl: 560,
      highlight: "Acesso caminhável até o Parque Olímpico",
    },
  ],
  GRU: [
    {
      name: "Ibis Styles Barra Funda / Allianz",
      distanceToVenue: "1,1 km do Allianz Parque (~5 min)",
      nightlyEstimateBrl: 420,
      highlight: "Ideal para shows no Allianz Parque e Espaço Unimed",
    },
    {
      name: "Intercity Interlagos / Morumbi",
      distanceToVenue: "12 min de Interlagos",
      nightlyEstimateBrl: 490,
      highlight: "Excelente logística para The Town e Lollapalooza",
    },
  ],
  LIS: [
    {
      name: "Meliá Lisboa Oriente",
      distanceToVenue: "1,4 km do Parque Tejo (~5 min)",
      nightlyEstimateBrl: 920,
      highlight: "Ao lado da Estação Oriente e fácil acesso ao aeroporto LIS",
    },
    {
      name: "Tivoli Oriente Lisboa Hotel",
      distanceToVenue: "1,6 km do Parque Tejo (~6 min)",
      nightlyEstimateBrl: 1050,
      highlight: "Vista para o Rio Tejo e café da manhã incluso",
    },
  ],
  MIA: [
    {
      name: "YOTEL Miami Downtown",
      distanceToVenue: "800 m da Kaseya Center (~10 min a pé)",
      nightlyEstimateBrl: 980,
      highlight: "No coração de Downtown Miami, ao lado das arenas",
    },
    {
      name: "Seminole Hard Rock Area Partner",
      distanceToVenue: "10 min do Hard Rock Stadium",
      nightlyEstimateBrl: 1180,
      highlight: "Perfeito para turnês mundiais e grandes shows",
    },
  ],
};

export const DEFAULT_FEATURED_SHOWS: FeaturedShowItem[] = [
  {
    id: "show-1",
    title: "Rock in Rio — Edição Especial",
    artistOrTour: "Palco Mundo & Sunset",
    venueName: "Cidade do Rock (Barra)",
    city: "Rio de Janeiro",
    destinationIata: "GIG",
    eventDateLabel: "Setembro • Fim de Semana Principal",
    suggestedDepartureDate: "2026-09-18",
    suggestedReturnDate: "2026-09-21",
    categoryBadge: "Mega Festival",
    active: true,
  },
  {
    id: "show-2",
    title: "The Town & Grandes Turnês SP",
    artistOrTour: "Allianz Parque & Autódromo de Interlagos",
    venueName: "Interlagos / Allianz Parque",
    city: "São Paulo",
    destinationIata: "GRU",
    eventDateLabel: "Temporada de Shows 2026/2027",
    suggestedDepartureDate: "2026-11-20",
    suggestedReturnDate: "2026-11-23",
    categoryBadge: "Shows Internacionais",
    active: true,
  },
  {
    id: "show-3",
    title: "Rock in Rio Lisboa & Turnês Europa",
    artistOrTour: "Parque Tejo — Lisboa",
    venueName: "Parque Tejo",
    city: "Lisboa",
    destinationIata: "LIS",
    eventDateLabel: "Verão Europeu",
    suggestedDepartureDate: "2027-06-18",
    suggestedReturnDate: "2027-06-25",
    categoryBadge: "Festival Internacional",
    active: true,
  },
  {
    id: "show-4",
    title: "Grandes Shows & Arenas USA",
    artistOrTour: "Hard Rock Stadium & Kaseya Center",
    venueName: "Miami Arena District",
    city: "Miami",
    destinationIata: "MIA",
    eventDateLabel: "Temporada Internacional EUA",
    suggestedDepartureDate: "2027-03-12",
    suggestedReturnDate: "2027-03-18",
    categoryBadge: "Turnê Mundial",
    active: true,
  },
];

function enrichShow(item: FeaturedShowItem): ShowWithSlug {
  const iata = (item.destinationIata || "GIG").toUpperCase();
  return {
    ...item,
    slug: slugifyShowTitle(item.title),
    nearbyHotels: HOTELS_BY_IATA[iata] || [
      {
        name: `Hotel Parceiro Arena ${item.city}`,
        distanceToVenue: `Próximo a ${item.venueName}`,
        nightlyEstimateBrl: 520,
        highlight: "Curadoria Sing Viagens com localização estratégica para o evento",
      },
    ],
  };
}

export async function fetchFeaturedShowsServer(): Promise<ShowWithSlug[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/featured_shows?select=*&order=created_at.asc`,
      {
        headers: {
          apikey: SUPABASE_SERVER_KEY,
          Authorization: `Bearer ${SUPABASE_SERVER_KEY}`,
        },
        next: { revalidate: 300 },
      }
    );
    if (!res.ok) {
      return DEFAULT_FEATURED_SHOWS.map(enrichShow);
    }
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) {
      return DEFAULT_FEATURED_SHOWS.map(enrichShow);
    }
    return rows
      .filter((s: any) => s.active !== false)
      .map((s: any) =>
        enrichShow({
          id: s.id,
          title: s.title,
          artistOrTour: s.artist_or_tour,
          venueName: s.venue_name,
          city: s.city,
          destinationIata: s.destination_iata,
          eventDateLabel: s.event_date_label,
          suggestedDepartureDate: s.suggested_departure_date,
          suggestedReturnDate: s.suggested_return_date,
          categoryBadge: s.category_badge || "Show & Evento",
          active: s.active !== false,
          createdAt: s.created_at,
        })
      );
  } catch {
    return DEFAULT_FEATURED_SHOWS.map(enrichShow);
  }
}

export async function findShowBySlug(slug: string): Promise<ShowWithSlug | null> {
  const all = await fetchFeaturedShowsServer();
  const clean = slug.trim().toLowerCase();
  return (
    all.find((s) => s.slug === clean || s.id.toLowerCase() === clean) || null
  );
}
