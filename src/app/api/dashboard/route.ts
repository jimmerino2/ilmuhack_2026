import { z } from "zod";
import { ok, parseQuery, requireOwner, route } from "@/lib/api";
import { getDashboard } from "@/lib/dashboard";
import { dateStr } from "@/lib/schemas";

export const GET = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { date } = parseQuery(req, z.object({ date: dateStr.optional() }));
  return ok(await getDashboard(date));
});
