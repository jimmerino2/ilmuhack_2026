import { ok, requireOwner, route, validation } from "@/lib/api";
import { isMultipart, transcribeFrom } from "@/lib/input";
import { sttIsMock } from "@/lib/ai/transcribe";

// AI calls can take tens of seconds; the default Vercel limit is too short.
export const maxDuration = 60;

export const POST = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  if (!isMultipart(req)) throw validation("Send multipart/form-data with an 'audio' file");
  return ok({ text: await transcribeFrom(await req.formData()), mock: sttIsMock() });
});
