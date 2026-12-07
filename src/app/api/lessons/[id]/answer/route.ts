import { z } from "zod";
import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { answerLesson } from "@/lib/lessons";

// AI: regenerates the lesson.
export const maxDuration = 60;

const schema = z.object({
  answers: z.array(z.object({ question: z.string().trim().min(1), answer: z.string() })).min(1).max(20),
});

export const POST = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  const { answers } = await parseBody(req, schema);
  return ok(await answerLesson(id, answers));
});
