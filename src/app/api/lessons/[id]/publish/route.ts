import { ok, requireOwner, route } from "@/lib/api";
import { publishLesson } from "@/lib/lessons";

// AI / TTS / WhatsApp calls can take tens of seconds; the default Vercel limit is too short.
export const maxDuration = 60;

export const POST = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await publishLesson(id));
});
