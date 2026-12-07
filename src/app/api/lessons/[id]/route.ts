import { z } from "zod";
import { ok, parseBody, parseQuery, requireOwner, route } from "@/lib/api";
import { deleteLesson, patchLesson, requireLesson } from "@/lib/lessons";
import { speakableLesson } from "@/lib/speech";
import { langSchema, lessonPatchSchema } from "@/lib/schemas";

export const GET = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  const { lang } = parseQuery(req, z.object({ lang: langSchema.optional() }));
  const lesson = await requireLesson(id);
  // Always with `speak` (browser speech); title/steps in `lang` when given, else the source text.
  return ok(speakableLesson(lesson, lang));
});

export const PATCH = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await patchLesson(id, await parseBody(req, lessonPatchSchema)));
});

export const DELETE = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await deleteLesson(id));
});
