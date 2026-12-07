import { ok, requireCron, route } from "@/lib/api";
import { runMorning } from "@/lib/cron";

// AI / TTS / WhatsApp calls can take tens of seconds; the default Vercel limit is too short.
export const maxDuration = 60;

// Vercel cron sends GET; manual triggers and cron-job.org can use POST. Both need the Bearer secret.
const handler = route(async (req) => {
  const denied = requireCron(req);
  if (denied) return denied;
  return ok(await runMorning());
});
export const POST = handler;
export const GET = handler;
