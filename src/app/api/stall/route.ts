import { ok, requireOwner, route } from "@/lib/api";
import { getStall } from "@/lib/stall";

export const GET = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  return ok(await getStall());
});
