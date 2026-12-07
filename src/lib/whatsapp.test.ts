import { afterEach, describe, expect, it, vi } from "vitest";
import {
  demoIgnoreWindow, FALLBACK, inboundWindowOpen, inBriefingWindow, inReplyHours, sendTemplateOrFallback,
} from "./whatsapp";

// Instants chosen in UTC; MYT is UTC+8.
const at0645 = new Date("2026-12-07T22:45:00Z"); // 06:45 MYT on 8 Dec
const at0900 = new Date("2026-12-08T01:00:00Z"); // 09:00 MYT
const at1600 = new Date("2026-12-08T08:00:00Z"); // 16:00 MYT

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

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

describe("24 h inbound window", () => {
  const now = new Date("2026-12-08T10:00:00Z");
  it("is open for 24 h after the worker's last message", () => {
    expect(inboundWindowOpen("2026-12-07T11:00:00Z", now)).toBe(true);
    expect(inboundWindowOpen("2026-12-07T09:00:00Z", now)).toBe(false);
    expect(inboundWindowOpen(undefined, now)).toBe(false);
  });
});

describe("template fallback", () => {
  // First call (template) fails like an unapproved template; any later call succeeds.
  function stubMeta() {
    const bodies: Record<string, unknown>[] = [];
    vi.stubEnv("WA_TOKEN", "t");
    vi.stubEnv("WA_PHONE_NUMBER_ID", "1");
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body));
      return bodies.length === 1
        ? new Response(JSON.stringify({ error: { message: "template not approved" } }), { status: 404 })
        : new Response(JSON.stringify({ messages: [{ id: "m1" }] }), { status: 200 });
    }));
    return bodies;
  }
  const opts = (windowOpen: boolean) => ({
    to: "60123456789",
    template: "work_briefing_ready",
    params: ["Ali", "https://x/b/t"],
    windowOpen,
    fallback: FALLBACK.briefing("Ali", "https://x/b/t"),
  });

  it("sends the hardcoded text with a START button when the window is open", async () => {
    const bodies = stubMeta();
    const res = await sendTemplateOrFallback(opts(true));
    expect(res.fallback).toBe(true);
    expect(bodies[1].type).toBe("interactive");
    expect(JSON.stringify(bodies[1])).toContain("https://x/b/t");
    expect(JSON.stringify(bodies[1])).toContain('"id":"START"');
  });
  it("rethrows when the window is closed", async () => {
    stubMeta();
    await expect(sendTemplateOrFallback(opts(false))).rejects.toThrow(/template not approved/);
  });
});
