import { describe, expect, it } from "vitest";
import { briefingMessage, briefingReady, isOptInReply, joinConfirmedText } from "./waText";

describe("briefingMessage", () => {
  it("is just the steps: no title, no hygiene checklist", () => {
    expect(briefingMessage([{ stepNo: 1, text: "Wear it.", icon: "😷" }])).toBe("Steps:\n😷 1. Wear it.");
  });
  it("labels the steps in the worker's language", () => {
    expect(briefingMessage([{ stepNo: 1, text: "戴上。" }], "zh")).toBe("步驟：\n▪️ 1. 戴上。");
  });
});

describe("briefingReady", () => {
  it("asks in the worker's language, with no link and a START button WhatsApp accepts", () => {
    for (const lang of ["en", "ms", "zh", "bn", "ne", "my", "id"] as const) {
      const m = briefingReady(lang, "Ali");
      expect(m.body).toContain("Ali");
      expect(m.body).not.toContain("http");
      expect(m.button.id).toBe("START");
      expect(m.button.title.length).toBeLessThanOrEqual(20);
    }
    expect(briefingReady("ms", "Ali").body).toContain("Selamat pagi");
  });
});

describe("joinConfirmedText with the owner's briefing time", () => {
  it("writes it in the language's own digits", () => {
    expect(joinConfirmedText("en", "07:15")).toContain("around 7:15 am");
    expect(joinConfirmedText("bn", "07:15")).toContain("৭:১৫");
  });
});

describe("isOptInReply", () => {
  it.each(["YES", "yes", "Yes", " ya ", "YA", "Ya"])("accepts %j", (s) => expect(isOptInReply(s)).toBe(true));
  it.each(["no", "yess", "yes please", "", "start"])("rejects %j", (s) => expect(isOptInReply(s)).toBe(false));
});

describe("joinConfirmedText", () => {
  it("is English by default and localised per worker language", () => {
    expect(joinConfirmedText("en")).toBe("You're in! Your briefing arrives every morning around 6:45 am.");
    expect(joinConfirmedText("bn")).not.toBe(joinConfirmedText("en"));
  });
});
