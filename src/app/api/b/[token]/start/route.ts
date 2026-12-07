import { ok, route } from "@/lib/api";
import { startBriefing } from "@/lib/briefings";

export const POST = route(async (_req, ctx) => {
  const { token } = await ctx.params;
  return ok(await startBriefing(token));
});
