import { z } from "zod";
import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { createFeedbackDraft } from "@/lib/feedback";

export const POST = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { workerId } = await parseBody(req, z.object({ workerId: z.string().min(1) }));
  return ok(await createFeedbackDraft(workerId), { status: 201 });
});
