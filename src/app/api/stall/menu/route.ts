import { z } from "zod";
import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { MenuItemsSchema } from "@/lib/ai/schemas";
import { saveMenu } from "@/lib/stall";

const body = z.object({ items: MenuItemsSchema.shape.items.min(1).max(60) });

export const PUT = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  return ok(await saveMenu((await parseBody(req, body)).items));
});
