import { afterEach, describe, expect, it, vi } from "vitest";
import { tts, ttsIsMock, ttsProviderFor, ttsProviders, ttsSupports } from "./tts";

afterEach(() => vi.unstubAllEnvs());

describe("tts provider selection", () => {
  it("is mock with no keys, and then supports every language", async () => {
    vi.stubEnv("TTS_API_KEY", "");
    vi.stubEnv("GOOGLE_TTS_API_KEY", "");
    expect(ttsIsMock()).toBe(true);
    expect(ttsSupports("my")).toBe(false); // no provider: browser speech instead
    expect((await tts("x", "bn")).subarray(0, 2)).toEqual(Buffer.from([0xff, 0xfb]));
  });
  it("auto uses openai first, then google for languages openai lacks", () => {
    vi.stubEnv("TTS_API_KEY", "k");
    vi.stubEnv("GOOGLE_TTS_API_KEY", "g");
    expect(ttsProviders()).toEqual(["openai", "google"]);
    expect(ttsProviderFor("ne")).toBe("openai");
    expect(ttsProviderFor("bn")).toBe("google");
    expect(ttsProviderFor("my")).toBeNull();
  });
  it("TTS_PROVIDER pins one provider", () => {
    vi.stubEnv("TTS_API_KEY", "k");
    vi.stubEnv("GOOGLE_TTS_API_KEY", "g");
    vi.stubEnv("TTS_PROVIDER", "google");
    expect(ttsProviders()).toEqual(["google"]);
    expect(ttsSupports("ne")).toBe(false);
  });
  it("throws UNSUPPORTED_LANGUAGE (422) without calling a provider", async () => {
    vi.stubEnv("TTS_API_KEY", "k");
    vi.stubEnv("GOOGLE_TTS_API_KEY", "");
    await expect(tts("hello", "bn")).rejects.toMatchObject({ code: "UNSUPPORTED_LANGUAGE", status: 422 });
  });
});
