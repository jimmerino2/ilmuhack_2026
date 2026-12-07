import { z } from "zod";
import { ok, parseBody, requireOwnerOrCron, route } from "@/lib/api";
import { generateBriefings } from "@/lib/briefings";
import { dateStr } from "@/lib/schemas";

// Lazy translation may call the LLM once per (lesson, language) that is missing.
export const maxDuration = 60;

export const POST = route(async (req) => {
  const denied = requireOwnerOrCron(req);
  if (denied) return denied;
  const { date } = await parseBody(req, z.object({ date: dateStr.optional() }));
  return ok(await generateBriefings(date));
});
