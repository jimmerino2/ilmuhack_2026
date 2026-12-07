import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { saveClosingCheck } from "@/lib/mistakes";
import { closingCheckSchema } from "@/lib/schemas";

export const POST = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { date, allGood } = await parseBody(req, closingCheckSchema);
  return ok(await saveClosingCheck(allGood, date));
});
