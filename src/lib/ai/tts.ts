import { createHash } from "node:crypto";
import type { Lang } from "@/types";
import { ApiError } from "../api";
import { client, timed } from "./provider";

// TTS_PROVIDER = openai | google | auto (default auto: every provider with a key, in that order,
// and the first that supports the language wins). No key at all = mock (silent MP3).
export type TtsProviderName = "openai" | "google";

// Language support per provider, from their docs (Dec 2026):
// - OpenAI TTS follows Whisper's list: has Malay, Chinese, Nepali, Indonesian; no Bengali, no Burmese.
// - Google Cloud TTS voices: ms-MY, cmn-TW, bn-IN, id-ID, en-US; no Nepali, no Burmese.
export const TTS_SUPPORT: Record<TtsProviderName, Partial<Record<Lang, string>>> = {
  openai: { en: "en", ms: "ms", zh: "zh", ne: "ne", id: "id" },
  // Traditional characters on the menu, so the Taiwan Mandarin voice.
  google: { en: "en-US", ms: "ms-MY", zh: "cmn-TW", bn: "bn-IN", id: "id-ID" },
};

const hasKey: Record<TtsProviderName, () => boolean> = {
  openai: () => !!process.env.TTS_API_KEY?.trim(),
  google: () => !!process.env.GOOGLE_TTS_API_KEY?.trim(),
};

export function ttsProviders(): TtsProviderName[] {
  const wanted = (process.env.TTS_PROVIDER || "auto").trim().toLowerCase();
  const order: TtsProviderName[] = wanted === "openai" || wanted === "google" ? [wanted] : ["openai", "google"];
  return order.filter((p) => hasKey[p]());
}

export const ttsIsMock = () => ttsProviders().length === 0;

export function ttsProviderFor(lang: Lang): TtsProviderName | null {
  return ttsProviders().find((p) => TTS_SUPPORT[p][lang]) ?? null;
}

// True only when a real provider speaks `lang`. False → the worker view sends audioUrl: null and
// the page speaks `speak` with the browser instead.
export const ttsSupports = (lang: Lang): boolean => ttsProviderFor(lang) !== null;

// A few MPEG-1 Layer III frames (44.1 kHz, 128 kbps, zeroed payload) = valid, silent MP3.
// Lets the frontend's <audio> element work in mock mode.
function silentMp3(): Buffer {
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  return Buffer.concat(Array.from({ length: 20 }, () => frame));
}

async function openaiTts(text: string): Promise<Buffer> {
  const res = await client("TTS_API_KEY").audio.speech.create({
    model: process.env.TTS_MODEL || "gpt-4o-mini-tts",
    voice: process.env.TTS_VOICE || "alloy",
    input: text,
    response_format: "mp3",
  });
  return Buffer.from(await res.arrayBuffer());
}

async function googleTts(text: string, languageCode: string): Promise<Buffer> {
  // Key in a header, not the URL, so it never shows up in logs.
  const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": process.env.GOOGLE_TTS_API_KEY ?? "" },
    body: JSON.stringify({ input: { text }, voice: { languageCode }, audioConfig: { audioEncoding: "MP3" } }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await res.json().catch(() => ({}))) as { audioContent?: string; error?: { message?: string } };
  if (!res.ok || !body.audioContent) throw new Error(`Google TTS ${res.status}: ${body.error?.message ?? "no audio"}`);
  return Buffer.from(body.audioContent, "base64");
}

// In-memory cache by (provider, lang, text hash). Per instance and lost on cold start;
// /api/audio also sends a 1-year Cache-Control, so the CDN holds most of the load.
const CACHE_MAX = 200;
const cache = new Map<string, Buffer>();
export const ttsCacheSize = () => cache.size;

export async function tts(text: string, lang: Lang): Promise<Buffer> {
  if (ttsIsMock()) return silentMp3();
  const provider = ttsProviderFor(lang);
  if (!provider) {
    throw new ApiError("UNSUPPORTED_LANGUAGE", `No configured TTS provider supports "${lang}"`, 422);
  }
  const key = `${provider}:${lang}:${createHash("sha256").update(text).digest("hex")}`;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key); // refresh LRU position
    cache.set(key, hit);
    return hit;
  }
  const mp3 = await timed(`tts:${provider}`, () =>
    provider === "openai" ? openaiTts(text) : googleTts(text, TTS_SUPPORT.google[lang]!),
  ).catch((e: unknown) => {
    console.error(`[ai] tts ${provider}/${lang} failed:`, e instanceof Error ? e.message : e);
    throw new ApiError("AI_ERROR", "Text-to-speech failed. Try again.", 502);
  });
  cache.set(key, mp3);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  return mp3;
}
