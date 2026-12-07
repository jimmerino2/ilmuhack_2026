import { ok, requireCron, route } from "@/lib/api";
import { runClosing } from "@/lib/cron";

const handler = route(async (req) => {
  const denied = requireCron(req);
  if (denied) return denied;
  return ok(await runClosing());
});
export const POST = handler;
export const GET = handler;
