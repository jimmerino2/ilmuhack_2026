import { ok, requireOwner, route } from "@/lib/api";
import { deletePin } from "@/lib/pins";

export const DELETE = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await deletePin(id));
});
