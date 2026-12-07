import { z } from "zod";
import { ok, parseBody, requireOwnerOrCron, route } from "@/lib/api";
import { generateBriefings } from "@/lib/briefings";
import { dateStr } from "@/lib/schemas";

export const POST = route(async (req) => {
  const denied = requireOwnerOrCron(req);
  if (denied) return denied;
  const { date } = await parseBody(req, z.object({ date: dateStr.optional() }));
  return ok(await generateBriefings(date));
});
