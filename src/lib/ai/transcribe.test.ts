import { describe, expect, it } from "vitest";
import { normalizeAudioFile } from "./transcribe";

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
