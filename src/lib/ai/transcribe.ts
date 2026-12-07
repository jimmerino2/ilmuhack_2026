import { client, isMock } from "./provider";

// Speech-to-text for owner voice notes (Whisper-compatible endpoint).
export async function transcribe(audio: File): Promise<string> {
  if (isMock("STT_API_KEY")) {
    // Mock text is a fact from the Stall Profile (§4 Serving system), so it never invents rules.
    return "Put the clip on the plate so staff know which cup number gets which dish.";
  }
  const res = await client("STT_API_KEY").audio.transcriptions.create({
    model: process.env.STT_MODEL || "whisper-1",
    file: audio,
  });
  return res.text;
}
