import { z } from "zod";
import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { generateStarterDrafts } from "@/lib/lessons";

// AI: one call writes all starter lessons.
export const maxDuration = 60;

export const POST = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { count } = await parseBody(req, z.object({ count: z.number().int().min(1).max(6).default(6) }));
  return ok(await generateStarterDrafts(count), { status: 201 });
});
