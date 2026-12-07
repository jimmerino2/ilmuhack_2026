import { z } from "zod";
import { ok, parseQuery, requireOwner, route } from "@/lib/api";
import { listLessons } from "@/lib/lessons";

export const GET = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { status } = parseQuery(req, z.object({ status: z.enum(["draft", "published"]).optional() }));
  return ok(await listLessons(status));
});
