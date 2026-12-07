import { ok, route } from "@/lib/api";
import { workerView } from "@/lib/briefings";

// No login: the random token in the URL is the credential (API_SPEC §1).
export const GET = route(async (_req, ctx) => {
  const { token } = await ctx.params;
  return ok(await workerView(token));
});
