import { validation } from "../api";
import { client, isMock, timed } from "./provider";

// Whisper-style APIs pick the decoder from the FILE NAME, so every upload is renamed to a
// known extension. Browsers record "audio/webm;codecs=opus" as a nameless "blob"; WhatsApp
// voice notes are "audio/ogg; codecs=opus"; iPhones upload m4a ("audio/mp4" / "audio/x-m4a").
const BY_MIME: Record<string, string> = {
  "audio/webm": "webm",
  "video/webm": "webm",
  "audio/ogg": "ogg",
  "audio/opus": "ogg", // .opus is not accepted, but opus-in-ogg is
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/m4a": "m4a",
  "audio/aac": "m4a",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
};
const BY_EXT: Record<string, string> = { webm: "webm", ogg: "ogg", oga: "ogg", opus: "ogg", m4a: "m4a", mp4: "m4a", mp3: "mp3", mpeg: "mp3", wav: "wav" };

// Returns the audio as a File the STT API accepts, or throws VALIDATION for other formats.
export function normalizeAudioFile(file: File): File {
  const mime = (file.type || "").split(";")[0].trim().toLowerCase();
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  const kind = BY_MIME[mime] ?? BY_EXT[ext];
  if (!kind) throw validation(`Unsupported audio format (${mime || ext || "unknown"}). Use webm, ogg, m4a or mp3.`);
  return new File([file], `audio.${kind}`, { type: mime || `audio/${kind}` });
}

// Speech-to-text for owner voice notes.
export async function transcribe(audio: File): Promise<string> {
  const file = normalizeAudioFile(audio); // checked in mock mode too, so the frontend sees format errors early
  if (isMock("STT_API_KEY")) {
    // Mock text is a fact from the Stall Profile (§4 Serving system), so it never invents rules.
    return "Put the clip on the plate so staff know which cup number gets which dish.";
  }
  const res = await timed("transcribe", () =>
    client("STT_API_KEY").audio.transcriptions.create({ model: process.env.STT_MODEL || "whisper-1", file }),
  );
  const text = res.text.trim();
  if (!text) throw validation("No speech found in the recording");
  return text;
}
