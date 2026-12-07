import { ok, requireOwner, route } from "@/lib/api";
import { deleteMistake } from "@/lib/mistakes";

export const DELETE = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await deleteMistake(id));
});
