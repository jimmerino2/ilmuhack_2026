import { z } from "zod";
import { fail, ok, parseBody, route } from "@/lib/api";
import { ownerLoginMatches } from "@/lib/ownerLogin";

const Body = z.object({ phone: z.string().min(1), key: z.string().min(1) });

export const POST = route(async (req) => {
  const { phone, key } = await parseBody(req, Body);
  if (!ownerLoginMatches(phone, key)) return fail("UNAUTHORIZED", "Unauthorized", 401);
  return ok({ owner: true });
});
