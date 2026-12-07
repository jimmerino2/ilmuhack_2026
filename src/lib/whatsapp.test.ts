import { afterEach, describe, expect, it, vi } from "vitest";
import {
  demoIgnoreWindow, FALLBACK, inboundWindowOpen, inBriefingWindow, inReplyHours, sendBriefingPrompt, sendTemplateOrFallback,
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

describe("sendBriefingPrompt", () => {
  const worker = { phone: "60123456789", name: "Ali", language: "ms" as const };
  async function sent(lastInboundAt?: string) {
    const bodies: string[] = [];
    vi.stubEnv("WA_TOKEN", "t");
    vi.stubEnv("WA_PHONE_NUMBER_ID", "1");
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
      bodies.push(init.body);
      return new Response(JSON.stringify({ messages: [{ id: "m1" }] }), { status: 200 });
    }));
    await sendBriefingPrompt({ ...worker, lastInboundAt }, "https://x/b/t");
    return bodies.join();
  }

  it("asks in the worker's language, without the link, inside the 24 h window", async () => {
    const body = await sent(new Date().toISOString());
    expect(body).toContain("Selamat pagi Ali");
    expect(body).not.toContain("https://x/b/t");
  });
  it("uses the approved template outside it", async () => {
    expect(await sent()).toContain("work_briefing_ready");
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
    template: "staff_briefing_signup",
    params: ["Ali"],
    windowOpen,
    fallback: FALLBACK.invite("Ali"),
  });

  it("sends the hardcoded text with a YES button when the window is open", async () => {
    const bodies = stubMeta();
    const res = await sendTemplateOrFallback(opts(true));
    expect(res.fallback).toBe(true);
    expect(bodies[1].type).toBe("interactive");
    expect(JSON.stringify(bodies[1])).toContain('"id":"YES"');
  });
  it("rethrows when the window is closed", async () => {
    stubMeta();
    await expect(sendTemplateOrFallback(opts(false))).rejects.toThrow(/template not approved/);
  });
});
