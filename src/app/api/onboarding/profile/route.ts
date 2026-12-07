import { z } from "zod";
import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { draftProfile } from "@/lib/ai/draftProfile";

// AI / TTS / WhatsApp calls can take tens of seconds; the default Vercel limit is too short.
export const maxDuration = 60;

const schema = z.object({
  answers: z.array(z.object({ q: z.string(), a: z.string() })),
  menu: z.array(z.unknown()),
});

export const POST = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { answers, menu } = await parseBody(req, schema);
  return ok(await draftProfile(answers, menu));
});
