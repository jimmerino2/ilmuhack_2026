import { ok, requireOwner, route } from "@/lib/api";
import { sendBriefingNow } from "@/lib/outbound";

export const maxDuration = 60;

// Briefing ids are `${workerId}:${date}`; accept them raw or percent-encoded.
export const POST = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await sendBriefingNow(id.includes("%") ? decodeURIComponent(id) : id));
});
