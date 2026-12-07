import { ApiError, validation } from "../api";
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

const elevenKey = () => process.env.ELEVENLABS_API_KEY?.trim();

export const sttIsMock = () => !elevenKey() && isMock("STT_API_KEY");

// The language is auto-detected, because owners mix English, Malay and Chinese.
async function elevenLabs(file: File, key: string): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  form.append("model_id", "scribe_v2");
  form.append("tag_audio_events", "false"); // no "(laughter)" inside a food rule
  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": key },
    body: form,
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new ApiError("AI_ERROR", `Speech-to-text failed (HTTP ${res.status})`, 502);
  return ((await res.json()) as { text?: string }).text ?? "";
}

async function openAiCompatible(file: File): Promise<string> {
  const res = await client("STT_API_KEY").audio.transcriptions.create({ model: process.env.STT_MODEL || "whisper-1", file });
  return res.text;
}

// Speech-to-text for owner voice notes. ElevenLabs first: the LLM provider has no speech endpoint.
export async function transcribe(audio: File): Promise<string> {
  const file = normalizeAudioFile(audio); // checked in mock mode too, so the frontend sees format errors early
  if (sttIsMock()) {
    // Mock text is a fact from the Stall Profile (§4 Serving system), so it never invents rules.
    return "Put the clip on the plate so staff know which cup number gets which dish.";
  }
  const key = elevenKey();
  const text = (await timed("transcribe", () => (key ? elevenLabs(file, key) : openAiCompatible(file)))).trim();
  if (!text) throw validation("No speech found in the recording");
  return text;
}
