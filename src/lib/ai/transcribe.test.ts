import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeAudioFile, sttIsMock, transcribe } from "./transcribe";

const f = (name: string, type: string) => new File([new Uint8Array([1, 2, 3])], name, { type });

describe("normalizeAudioFile", () => {
  it.each([
    ["blob", "audio/webm;codecs=opus", "audio.webm"],
    ["voice.ogg", "audio/ogg; codecs=opus", "audio.ogg"],
    ["note.opus", "", "audio.ogg"],
    ["rec.m4a", "audio/x-m4a", "audio.m4a"],
    ["rec", "audio/mp4", "audio.m4a"],
    ["a.mp3", "audio/mpeg", "audio.mp3"],
  ])("%s (%s) -> %s", (name, type, out) => {
    const n = normalizeAudioFile(f(name, type));
    expect(n.name).toBe(out);
    expect(n.size).toBe(3);
  });
  it("rejects other formats", () => {
    expect(() => normalizeAudioFile(f("x.txt", "text/plain"))).toThrow(/Unsupported audio format/);
  });
});

describe("transcribe with ElevenLabs", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  const audio = () => f("blob", "audio/webm");

  it("sends the key and model, and returns the text", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "k");
    const send = vi.fn<typeof fetch>(async () => Response.json({ text: " Wear your mask. " }));
    vi.stubGlobal("fetch", send);
    expect(sttIsMock()).toBe(false);
    expect(await transcribe(audio())).toBe("Wear your mask.");
    const [url, init] = send.mock.calls[0];
    expect(url).toBe("https://api.elevenlabs.io/v1/speech-to-text");
    expect(init?.headers).toEqual({ "xi-api-key": "k" });
    expect((init?.body as FormData).get("model_id")).toBe("scribe_v2");
  });

  it("reports a provider failure as AI_ERROR", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "k");
    vi.stubGlobal("fetch", async () => new Response("no", { status: 401 }));
    await expect(transcribe(audio())).rejects.toMatchObject({ code: "AI_ERROR" });
  });
});
