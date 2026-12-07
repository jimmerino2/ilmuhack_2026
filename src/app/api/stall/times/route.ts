import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { stallTimesSchema } from "@/lib/schemas";
import { saveTimes } from "@/lib/stall";

export const PUT = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  return ok(await saveTimes(await parseBody(req, stallTimesSchema)));
});
