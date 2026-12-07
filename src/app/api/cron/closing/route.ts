import { ok, requireCron, route } from "@/lib/api";
import { runClosing } from "@/lib/cron";

// AI / TTS / WhatsApp calls can take tens of seconds; the default Vercel limit is too short.
export const maxDuration = 60;

const handler = route(async (req) => {
  const denied = requireCron(req);
  if (denied) return denied;
  return ok(await runClosing());
});
export const POST = handler;
export const GET = handler;
