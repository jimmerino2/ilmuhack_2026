import { z } from "zod";
import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { isMultipart, transcribeFrom } from "@/lib/input";
import { parseAndDraftMistake } from "@/lib/mistakes";

// AI / TTS / WhatsApp calls can take tens of seconds; the default Vercel limit is too short.
export const maxDuration = 60;

export const POST = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const text = isMultipart(req)
    ? await transcribeFrom(await req.formData())
    : (await parseBody(req, z.object({ text: z.string().trim().min(1) }))).text;
  return ok(await parseAndDraftMistake(text), { status: 201 });
});
