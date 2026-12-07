import { z } from "zod";
import { ok, parseBody, route } from "@/lib/api";
import { setHygiene } from "@/lib/briefings";

export const POST = route(async (req, ctx) => {
  const { token } = await ctx.params;
  const { items } = await parseBody(req, z.object({ items: z.record(z.string(), z.boolean()) }));
  return ok(await setHygiene(token, items));
});
