import { z } from "zod";
import { ok, parseQuery, requireOwner, route } from "@/lib/api";
import { listFeedback } from "@/lib/feedback";

export const GET = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { status } = parseQuery(req, z.object({ status: z.enum(["pending", "approved", "sent"]).optional() }));
  return ok(await listFeedback(status));
});
