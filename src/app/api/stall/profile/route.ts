import { z } from "zod";
import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { profileSchema } from "@/lib/schemas";
import { saveProfile } from "@/lib/stall";

export const PUT = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { profile } = await parseBody(req, z.object({ profile: profileSchema }));
  return ok(await saveProfile(profile));
});
