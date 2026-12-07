import { z } from "zod";
import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { changeBriefingLesson } from "@/lib/briefings";

export const maxDuration = 60; // may translate the new lesson

const body = z.object({ lessonId: z.string().min(1) });

// Briefing ids are `${workerId}:${date}`; accept them raw or percent-encoded.
export const PATCH = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  const { lessonId } = await parseBody(req, body);
  return ok(await changeBriefingLesson(id.includes("%") ? decodeURIComponent(id) : id, lessonId));
});
