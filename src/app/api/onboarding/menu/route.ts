import { ok, requireOwner, route, validation } from "@/lib/api";
import { readMenu } from "@/lib/ai/readMenu";

// AI / TTS / WhatsApp calls can take tens of seconds; the default Vercel limit is too short.
export const maxDuration = 60;

const MAX_BYTES = 8 * 1024 * 1024;

export const POST = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const form = await req.formData().catch(() => null);
  const image = form?.get("image");
  if (!(image instanceof File) || image.size === 0) throw validation("Multipart field 'image' is required");
  if (image.size > MAX_BYTES) throw validation("Image is larger than 8 MB");
  const base64 = Buffer.from(await image.arrayBuffer()).toString("base64");
  return ok({ items: await readMenu(base64, image.type || "image/jpeg") });
});
