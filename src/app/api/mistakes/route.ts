import { ok, parseBody, parseQuery, requireOwner, route } from "@/lib/api";
import { createMistake, listMistakes } from "@/lib/mistakes";
import { mistakeCreateSchema, mistakeQuerySchema } from "@/lib/schemas";

export const GET = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  return ok(await listMistakes(parseQuery(req, mistakeQuerySchema)));
});

export const POST = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const input = await parseBody(req, mistakeCreateSchema);
  return ok(await createMistake(input, { confirmed: true, source: "app" }), { status: 201 });
});
