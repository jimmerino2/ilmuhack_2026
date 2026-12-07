import { describe, expect, it } from "vitest";
import { stepsHash, videoPrompt, videoSeconds } from "./video";

describe("video helpers", () => {
  it("keeps the length inside the model's 4–15 s range", () => {
    expect(videoSeconds(1)).toBe(5);
    expect(videoSeconds(4)).toBe(8);
    expect(videoSeconds(20)).toBe(15);
  });

  it("hash changes only when step text changes", () => {
    const a = [{ text: "Wash hands" }, { text: "Wear apron" }];
    expect(stepsHash(a)).toBe(stepsHash([{ text: "Wash hands" }, { text: "Wear apron" }]));
    expect(stepsHash(a)).not.toBe(stepsHash([{ text: "Wash hands" }, { text: "Wear cap" }]));
  });

  it("prompt carries every step in order and forbids on-screen text", () => {
    const p = videoPrompt("Hygiene kit", [{ text: "Wash hands" }, { text: "Wear apron" }]);
    expect(p).toContain("1. Wash hands\n2. Wear apron");
    expect(p).toMatch(/chicken rice/i);
    expect(p).toMatch(/No on-screen text/);
  });
});
