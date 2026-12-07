import { z } from "zod";
import { ok, parseBody, route } from "@/lib/api";
import { markUnderstood } from "@/lib/briefings";

export const POST = route(async (req, ctx) => {
  const { token } = await ctx.params;
  const { understood } = await parseBody(req, z.object({ understood: z.boolean() }));
  return ok(await markUnderstood(token, understood));
});
