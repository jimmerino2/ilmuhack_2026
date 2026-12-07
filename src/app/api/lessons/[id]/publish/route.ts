import { ok, requireOwner, route } from "@/lib/api";
import { publishLesson } from "@/lib/lessons";

export const POST = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await publishLesson(id));
});
