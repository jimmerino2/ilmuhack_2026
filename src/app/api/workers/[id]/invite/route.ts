import { ok, requireOwner, route } from "@/lib/api";
import { inviteWorker } from "@/lib/outbound";

export const maxDuration = 60;

export const POST = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await inviteWorker(id));
});
