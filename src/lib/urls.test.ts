import { describe, expect, it } from "vitest";
import { absoluteUrl, audioLink, audioPath, baseUrl, briefingLink } from "./urls";

describe("baseUrl", () => {
  it("prefers APP_URL and drops trailing slashes", () => {
    expect(baseUrl({ APP_URL: "https://stallmate.app/", VERCEL_URL: "x.vercel.app" })).toBe("https://stallmate.app");
  });
  it("falls back to https://VERCEL_URL", () => {
    expect(baseUrl({ VERCEL_URL: "stallmate-abc.vercel.app" })).toBe("https://stallmate-abc.vercel.app");
    expect(baseUrl({ APP_URL: "  ", VERCEL_URL: "stallmate-abc.vercel.app" })).toBe("https://stallmate-abc.vercel.app");
  });
  it("falls back to localhost in dev", () => {
    expect(baseUrl({})).toBe("http://localhost:3000");
  });
});

describe("links", () => {
  const env = { VERCEL_URL: "d.vercel.app" };
  it("builds briefing and audio links on the base URL", () => {
    expect(briefingLink("tok", env)).toBe("https://d.vercel.app/b/tok");
    expect(audioLink("l_cup", "all", "bn", "2026-12-07T00:00:00Z", env)).toBe(
      "https://d.vercel.app/api/audio?lesson=l_cup&step=all&lang=bn&v=2026-12-07T00%3A00%3A00Z",
    );
    expect(audioPath("l_cup", 1, "ms")).toBe("/api/audio?lesson=l_cup&step=1&lang=ms");
  });
  it("leaves absolute URLs alone", () => {
    expect(absoluteUrl("https://cdn.example/x.png", env)).toBe("https://cdn.example/x.png");
    expect(absoluteUrl("/icons/cup.svg", env)).toBe("https://d.vercel.app/icons/cup.svg");
  });
});
