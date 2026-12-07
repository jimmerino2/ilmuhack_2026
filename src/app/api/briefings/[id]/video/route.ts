import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { createBriefingVideo, pollBriefingVideo } from "@/lib/briefingVideo";
import { briefingVideoSchema } from "@/lib/schemas";

export const maxDuration = 60;

export const POST = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  const { force } = await parseBody(req, briefingVideoSchema);
  return ok(await createBriefingVideo(id, force));
});

export const GET = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await pollBriefingVideo(id));
});
