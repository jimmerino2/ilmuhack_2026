import { afterEach, describe, expect, it, vi } from "vitest";
import { tts, ttsIsMock, ttsProviderFor, ttsProviders, ttsSupports } from "./tts";

afterEach(() => vi.unstubAllEnvs());

describe("tts provider selection", () => {
  it("with no keys supports nothing and throws NO_TTS_PROVIDER (422): no silent audio", async () => {
    vi.stubEnv("TTS_API_KEY", "");
    vi.stubEnv("GOOGLE_TTS_API_KEY", "");
    expect(ttsIsMock()).toBe(true);
    expect(ttsSupports("en")).toBe(false); // the page uses browser speech instead
    await expect(tts("x", "bn")).rejects.toMatchObject({ code: "NO_TTS_PROVIDER", status: 422 });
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
