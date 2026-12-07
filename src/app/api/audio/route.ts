import { z } from "zod";
import { parseQuery, route, validation } from "@/lib/api";
import { requireLesson } from "@/lib/lessons";
import { langSchema } from "@/lib/schemas";
import { tts } from "@/lib/ai/tts";
import { isMock } from "@/lib/ai/provider";

const query = z.object({
  lesson: z.string().min(1),
  step: z.coerce.number().int().min(1),
  lang: langSchema,
  v: z.string().optional(), // lesson updatedAt: only here to bust caches
});

// Public: generates speech on demand from the step's translation (audio is never stored).
export const GET = route(async (req) => {
  const { lesson: id, step, lang } = parseQuery(req, query);
  const lesson = await requireLesson(id);
  const s = lesson.steps.find((x) => x.stepNo === step);
  if (!s) throw validation(`Lesson has no step ${step}`);
  const mp3 = await tts(s.translations[lang] ?? s.text, lang);
  return new Response(new Uint8Array(mp3), {
    headers: {
      "Content-Type": "audio/mpeg",
      // Mock audio is silence: don't let browsers pin it for a year once a real key is set.
      "Cache-Control": isMock("TTS_API_KEY")
        ? "public, max-age=60"
        : "public, max-age=31536000, immutable",
    },
  });
});
