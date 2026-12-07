import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { workerPatchSchema } from "@/lib/schemas";
import { deleteWorker, patchWorker } from "@/lib/workers";

export const PATCH = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await patchWorker(id, await parseBody(req, workerPatchSchema)));
});

export const DELETE = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await deleteWorker(id));
});
