import { z } from "zod";
import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { approveFeedback } from "@/lib/feedback";

export const POST = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  const { text } = await parseBody(req, z.object({ text: z.string().trim().min(1).optional() }));
  return ok(await approveFeedback(id, text));
});
