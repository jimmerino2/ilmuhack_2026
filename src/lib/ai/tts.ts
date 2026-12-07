import type { Lang } from "@/types";
import { client, isMock } from "./provider";

// A few MPEG-1 Layer III frames (44.1 kHz, 128 kbps, zeroed payload) = valid, silent MP3.
// Lets the frontend's <audio> element work in mock mode.
function silentMp3(): Buffer {
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  return Buffer.concat(Array.from({ length: 20 }, () => frame));
}

// OpenAI-style TTS auto-detects the language from the text, so `lang` is only
// logged. Swap in a provider with explicit language voices if quality is poor.
export async function tts(text: string, lang: Lang): Promise<Buffer> {
  if (isMock("TTS_API_KEY")) return silentMp3();
  try {
    const res = await client("TTS_API_KEY").audio.speech.create({
      model: process.env.TTS_MODEL || "tts-1",
      voice: "alloy",
      input: text,
      response_format: "mp3",
    });
    return Buffer.from(await res.arrayBuffer());
  } catch (e) {
    console.error(`[ai] tts failed (${lang}):`, e);
    throw e;
  }
}
