import { z } from "zod";
import { ApiError, ok, parseBody, requireOwner, route } from "@/lib/api";
import { activeWorkerLanguages, translateLessonTo } from "@/lib/lessons";
import { langSchema } from "@/lib/schemas";

// AI: one call per language, in parallel.
export const maxDuration = 60;

const schema = z.object({
  langs: z.array(langSchema).min(1).max(7).optional(), // default: every active worker's language
  force: z.boolean().default(false), // re-translate languages that already have a translation
});

export const POST = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  const { langs, force } = await parseBody(req, schema);
  const result = await translateLessonTo(id, langs ?? (await activeWorkerLanguages()), { force });
  // Every requested language failed: an error the owner can retry. Partial failure: 200 + `failed`.
  if (result.failed.length && result.translated.length === 0) {
    throw new ApiError("AI_ERROR", `Translation failed for ${result.failed.map((f) => f.lang).join(", ")}. Try again.`, 502);
  }
  return ok(result);
});
