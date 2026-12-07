import { describe, expect, it } from "vitest";
import { flagsAsQuestions, groundingFlags } from "./grounding";

const instruction = "Every customer gets a blue numbered cup. Clip the same number on their plate.";

describe("groundingFlags", () => {
  it("passes a lesson that only uses the instruction and profile", () => {
    const lesson = { title: "Blue cup + clip", steps: [{ text: "Give each customer a blue cup." }, { text: "Serve 滑雞 Sliced Chicken." }] };
    expect(groundingFlags(lesson, instruction)).toEqual([]);
  });
  it("flags invented numbers and Chinese text", () => {
    const lesson = { title: "Cups", steps: [{ text: "Wash cups at 75°C for 45 minutes." }, { text: "Use 消毒水." }] };
    expect(groundingFlags(lesson, instruction)).toEqual([
      { where: "step 1", term: "75", kind: "number" },
      { where: "step 1", term: "45", kind: "number" },
      { where: "step 2", term: "消毒水", kind: "chinese" },
    ]);
  });
  it("accepts menu prices and times that are in the profile", () => {
    expect(groundingFlags({ title: "x", steps: [{ text: "怡保滑雞飯 is RM 8.50" }, { text: "Open at 7:30" }] }, "")).toEqual([]);
  });
  it("words each flag as an owner question", () => {
    expect(flagsAsQuestions([{ where: "step 1", term: "75", kind: "number" }])[0]).toMatch(/step 1: "75" is not in the Stall Profile/);
  });
});
