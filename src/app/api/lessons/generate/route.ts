import { ok, parseBody, requireOwner, route } from "@/lib/api";
import { fieldsOf, isMultipart, transcribeFrom } from "@/lib/input";
import { generateLesson } from "@/lib/lessons";
import { generateSchema } from "@/lib/schemas";

// AI / TTS / WhatsApp calls can take tens of seconds; the default Vercel limit is too short.
export const maxDuration = 60;

// JSON {text, category?, mistakeTypeId?} or multipart (audio + the same optional fields).
export const POST = route(async (req) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  let input;
  if (isMultipart(req)) {
    const form = await req.formData();
    input = generateSchema.parse({
      ...fieldsOf(form, ["category", "mistakeTypeId"]),
      text: await transcribeFrom(form),
    });
  } else {
    input = await parseBody(req, generateSchema);
  }
  return ok(await generateLesson(input.text, input), { status: 201 });
});
