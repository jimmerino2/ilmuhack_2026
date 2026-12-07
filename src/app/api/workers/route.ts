import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { workerCreateSchema } from "@/lib/schemas";
import { createWorker, listWorkers } from "@/lib/workers";

export const GET = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  return ok(await listWorkers());
});

export const POST = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  return ok(await createWorker(await parseBody(req, workerCreateSchema)), { status: 201 });
});
