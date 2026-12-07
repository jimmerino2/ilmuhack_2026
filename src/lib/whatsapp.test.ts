import { afterEach, describe, expect, it, vi } from "vitest";
import { demoIgnoreWindow, inBriefingWindow, inReplyHours } from "./whatsapp";

// Instants chosen in UTC; MYT is UTC+8.
const at0645 = new Date("2026-12-07T22:45:00Z"); // 06:45 MYT on 8 Dec
const at0900 = new Date("2026-12-08T01:00:00Z"); // 09:00 MYT
const at1600 = new Date("2026-12-08T08:00:00Z"); // 16:00 MYT

afterEach(() => vi.unstubAllEnvs());

describe("time rules", () => {
  it("briefing window is 6:30-7:30 MYT", () => {
    expect(inBriefingWindow(at0645)).toBe(true);
    expect(inBriefingWindow(at0900)).toBe(false);
  });
  it("reply hours run from 6:30 to the 15:00 close", () => {
    expect(inReplyHours(at0900)).toBe(true);
    expect(inReplyHours(at1600)).toBe(false);
  });
});

describe("DEMO_IGNORE_WINDOW", () => {
  it("is off by default", () => {
    expect(demoIgnoreWindow()).toBe(false);
  });
  it("skips both checks when true", () => {
    vi.stubEnv("DEMO_IGNORE_WINDOW", "true");
    expect(demoIgnoreWindow()).toBe(true);
    expect(inBriefingWindow(at1600)).toBe(true);
    expect(inReplyHours(at1600)).toBe(true);
  });
  it("treats other values as off", () => {
    vi.stubEnv("DEMO_IGNORE_WINDOW", "false");
    expect(inBriefingWindow(at1600)).toBe(false);
  });
});
