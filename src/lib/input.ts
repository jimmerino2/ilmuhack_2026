import { validation } from "./api";
import { transcribe } from "@/lib/ai/transcribe";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export const isMultipart = (req: Request) =>
  (req.headers.get("content-type") ?? "").includes("multipart/form-data");

// Reads the `audio` file part of a multipart request.
export async function audioFrom(form: FormData): Promise<File> {
  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) throw validation("Multipart field 'audio' is required");
  if (audio.size > MAX_AUDIO_BYTES) throw validation("Audio is larger than 10 MB");
  return audio;
}

export async function transcribeFrom(form: FormData): Promise<string> {
  return transcribe(await audioFrom(form));
}

// Multipart string fields (category, mistakeTypeId...) as a plain object.
export function fieldsOf(form: FormData, names: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of names) {
    const v = form.get(n);
    if (typeof v === "string" && v) out[n] = v;
  }
  return out;
}
