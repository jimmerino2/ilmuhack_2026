import { z } from "zod";
import { ok, parseBody, parseQuery, requireOwner, route } from "@/lib/api";
import { deleteLesson, localizeLesson, patchLesson, requireLesson } from "@/lib/lessons";
import { langSchema, lessonPatchSchema } from "@/lib/schemas";

export const GET = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  const { lang } = parseQuery(req, z.object({ lang: langSchema.optional() }));
  const lesson = await requireLesson(id);
  return ok(lang ? localizeLesson(lesson, lang) : lesson);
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
