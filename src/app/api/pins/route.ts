import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { createPin, listPins } from "@/lib/pins";
import { pinSchema } from "@/lib/schemas";

export const GET = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  return ok(await listPins());
});

export const POST = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  return ok(await createPin(await parseBody(req, pinSchema)), { status: 201 });
});
