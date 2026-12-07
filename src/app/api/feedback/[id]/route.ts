import { ok, requireOwner, route } from "@/lib/api";
import { deleteFeedback } from "@/lib/feedback";

// The owner throws a draft away instead of approving it.
export const DELETE = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await deleteFeedback(id));
});
