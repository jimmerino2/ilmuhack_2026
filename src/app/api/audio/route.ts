import { z } from "zod";
import { parseQuery, route, validation } from "@/lib/api";
import { requireLesson } from "@/lib/lessons";
import { langSchema } from "@/lib/schemas";
import { tts } from "@/lib/ai/tts";

// AI / TTS / WhatsApp calls can take tens of seconds; the default Vercel limit is too short.
export const maxDuration = 60;

const query = z.object({
  lesson: z.string().min(1),
  // "all" reads the whole lesson as one clip (used for the single WhatsApp audio message).
  step: z.union([z.literal("all"), z.coerce.number().int().min(1)]),
  lang: langSchema,
  v: z.string().optional(), // lesson updatedAt: only here to bust caches
});

// Public: generates speech on demand from the step's translation (audio is never stored).
// 422 NO_TTS_PROVIDER when no TTS key is set (the page uses browser speech), 422 UNSUPPORTED_LANGUAGE
// when the configured providers don't speak `lang`.
export const GET = route(async (req) => {
  const { lesson: id, step, lang } = parseQuery(req, query);
  const lesson = await requireLesson(id);
  const textOf = (s: { text: string; translations: Partial<Record<string, string>> }) => s.translations[lang] ?? s.text;
  let text: string;
  if (step === "all") {
    text = lesson.steps.map(textOf).join(". ");
  } else {
    const s = lesson.steps.find((x) => x.stepNo === step);
    if (!s) throw validation(`Lesson has no step ${step}`);
    text = textOf(s);
  }
  const mp3 = await tts(text, lang);
  return new Response(new Uint8Array(mp3), {
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
});
