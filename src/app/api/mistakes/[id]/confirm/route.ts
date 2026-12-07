import { ok, requireOwner, route } from "@/lib/api";
import { confirmMistake } from "@/lib/mistakes";

export const POST = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await confirmMistake(id));
});
