import { ok, requireOwner, route } from "@/lib/api";

// Lets the frontend validate a pasted owner token: 200 or 401.
export const GET = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  return ok({ owner: true });
});
