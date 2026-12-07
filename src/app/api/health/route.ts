import { ok, route } from "@/lib/api";
import { health } from "@/lib/health";

// Public, for uptime checks and the frontend's "demo mode" badge. 503 if the store doesn't answer.
export const GET = route(async () => {
  const data = await health();
  return ok(data, { status: data.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
});
