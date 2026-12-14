import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import { buildSupabaseServerHeaders, SUPABASE_URL } from "@/lib/db";

interface GenerateImageBody {
  title?: string;
  artistOrTour?: string;
  venueName?: string;
  city?: string;
  categoryBadge?: string;
}

function buildEditorialPrompt(input: Required<GenerateImageBody>): string {
  const haystack = `${input.categoryBadge} ${input.title} ${input.artistOrTour} ${input.venueName}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  let scene = `cinematic wide-angle travel editorial photograph of a grand live event venue in ${input.city}`;
  if (/tenis|tennis|atp|wta|itf|cbt|open|slam|bowl|cup/.test(haystack)) {
    const surface = /saibro|clay|rio|roland|gerdau|banana/.test(haystack)
      ? "red terracotta clay"
      : "vibrant blue hard-court";
    scene = `cinematic wide-angle sports editorial photograph of a prestigious ${surface} tennis championship stadium at golden hour in ${input.city}, crisp white court lines, taut net, dramatic atmosphere`;
  } else if (/esport|maratona|corrida|ironman|futebol|campeonato|atleta/.test(haystack)) {
    scene = `cinematic wide-angle sports editorial photograph of a major athletic championship arena and stadium illuminated at twilight in ${input.city}, dynamic energy`;
  } else if (/show|festival|eletronic|musica|rock|pop|turne/.test(haystack)) {
    scene = `cinematic twilight wide-angle photograph of a massive outdoor music festival stage in ${input.city} with glowing royal blue, purple and magenta light beams and silhouetted crowd energy`;
  } else {
    scene = `sleek modern architectural event arena and convention destination at twilight in ${input.city}, warm luxury lighting and travel-tech aesthetic`;
  }

  return `${scene}. Venue inspiration: ${input.venueName || input.title}. Photorealistic 16:9 editorial photography, dramatic lighting, ultra-sharp details. STRICTLY NO text, NO words, NO brand logos, NO watermarks, NO identifiable faces.`;
}

function pickBestCuratedAiImage(input: Required<GenerateImageBody>): string {
  const h = `${input.categoryBadge} ${input.title} ${input.artistOrTour} ${input.venueName} ${input.city}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (/tenis|tennis|atp|wta|itf|cbt|cosat|open|slam|bowl|cup|roland/.test(h)) {
    if (/banana|saibro/.test(h)) return "/event-media/banana-bowl-clay.jpg";
    if (/juvenil|junior|gerdau|cbt|infanto/.test(h)) return "/event-media/tennis-junior-tournament.jpg";
    if (/rio|montanha/.test(h)) return "/event-media/rio-open-clay-hills.jpg";
    if (/roland|paris|europa/.test(h)) return "/event-media/tennis-clay-stadium.jpg";
    if (/miami|florida|orange/.test(h)) return "/event-media/miami-open-stadium.jpg";
    return "/event-media/tennis-hard-court-night.jpg";
  }

  if (/salvador|bahia|verao|praia|recife|fortaleza/.test(h)) {
    return "/event-media/salvador-summer-festival.jpg";
  }
  if (/ultra|miami/.test(h)) return "/event-media/ultra-miami-skyline.jpg";
  if (/coachella|deserto|california|los angeles/.test(h)) {
    return "/event-media/coachella-desert-sunset.jpg";
  }
  if (/austin|parque|park|indie/.test(h)) return "/event-media/austin-park-festival.jpg";
  if (/eletronic|tomorrowland|dj/.test(h)) return "/event-media/festival-electronic-stage.jpg";
  if (/europa|lisboa|barcelona|madri|londres/.test(h)) return "/event-media/rock-in-rio-lis.jpg";
  if (/sao paulo|interlagos|allianz|lolla/.test(h)) return "/event-media/the-town-gru.jpg";
  return "/event-media/rock-in-rio-gig.jpg";
}

async function uploadToSupabaseStorage(
  buffer: Buffer,
  contentType: string,
  fileSlug: string
): Promise<string | null> {
  if (!SUPABASE_URL) return null;
  const bucket = "event-images";
  const headers = buildSupabaseServerHeaders();

  // Garante existência do bucket público (idempotente)
  await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ id: bucket, name: bucket, public: true }),
  }).catch(() => {});

  const ext = contentType.includes("png") ? "png" : "jpg";
  const objectPath = `ai-${fileSlug}-${Date.now()}.${ext}`;
  const uploadRes = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${bucket}/${objectPath}`,
    {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": contentType,
        "x-upsert": "true",
      },
      body: new Uint8Array(buffer),
    }
  );
  if (!uploadRes.ok) return null;
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${objectPath}`;
}

export async function POST(request: Request) {
  const { errorResponse } = requireAnyAdminModule(request, ["gerenciamento"]);
  if (errorResponse) return errorResponse;

  try {
    const body = (await request.json()) as GenerateImageBody;
    const input: Required<GenerateImageBody> = {
      title: String(body?.title || "").trim(),
      artistOrTour: String(body?.artistOrTour || "").trim(),
      venueName: String(body?.venueName || "").trim(),
      city: String(body?.city || "").trim(),
      categoryBadge: String(body?.categoryBadge || "").trim(),
    };

    if (!input.title || !input.city || !input.categoryBadge) {
      return NextResponse.json(
        {
          error:
            "Preencha Título do Evento, Cidade e Categoria antes de solicitar a imagem por IA.",
        },
        { status: 400 }
      );
    }

    const prompt = buildEditorialPrompt(input);
    const slug = input.title
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "evento";

    // 1. Tenta Google Gemini / Imagen 3 (se GEMINI_API_KEY ou GOOGLE_AI_API_KEY estiver configurada)
    const geminiKey =
      process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_AI_API_KEY?.trim();
    if (geminiKey) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(
            geminiKey
          )}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              instances: [{ prompt }],
              parameters: { sampleCount: 1, aspectRatio: "16:9" },
            }),
          }
        );
        if (res.ok) {
          const data = await res.json();
          const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
          const mime = data?.predictions?.[0]?.mimeType || "image/jpeg";
          if (b64) {
            const uploadedUrl = await uploadToSupabaseStorage(
              Buffer.from(b64, "base64"),
              mime,
              slug
            );
            if (uploadedUrl) {
              return NextResponse.json({
                ok: true,
                mode: "GEMINI_IMAGEN_LIVE",
                imageUrl: uploadedUrl,
                message: "Imagem inédita gerada por IA (Google Imagen) e salva no Storage!",
              });
            }
          }
        }
      } catch (err) {
        console.warn("[GenerateEventImage] Gemini fallback:", err);
      }
    }

    // 2. Tenta OpenAI Images (se OPENAI_API_KEY estiver configurada)
    const openaiKey = process.env.OPENAI_API_KEY?.trim();
    if (openaiKey) {
      try {
        const res = await fetch("https://api.openai.com/v1/images/generations", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${openaiKey}`,
          },
          body: JSON.stringify({
            model: "gpt-image-1",
            prompt,
            size: "1536x1024",
            quality: "medium",
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const b64 = data?.data?.[0]?.b64_json;
          if (b64) {
            const uploadedUrl = await uploadToSupabaseStorage(
              Buffer.from(b64, "base64"),
              "image/png",
              slug
            );
            if (uploadedUrl) {
              return NextResponse.json({
                ok: true,
                mode: "OPENAI_IMAGE_LIVE",
                imageUrl: uploadedUrl,
                message: "Imagem inédita gerada por IA (OpenAI) e salva no Storage!",
              });
            }
          }
        }
      } catch (err) {
        console.warn("[GenerateEventImage] OpenAI fallback:", err);
      }
    }

    // 3. Fallback inteligente: escolhe a arte exclusiva mais aderente da nossa biblioteca de IA
    const curatedUrl = pickBestCuratedAiImage(input);
    return NextResponse.json({
      ok: true,
      mode: "CURATED_AI_LIBRARY",
      imageUrl: curatedUrl,
      message:
        "Arte exclusiva de IA selecionada automaticamente para o perfil do evento! (Para gerar artes 100% inéditas sob demanda, basta adicionar GEMINI_API_KEY ou OPENAI_API_KEY na Vercel.)",
    });
  } catch (err) {
    console.error("[GenerateEventImage] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao gerar imagem para o evento." },
      { status: 500 }
    );
  }
}
