import { describe, expect, it } from "vitest";
import { briefingShareText, inviteText, waMeLink, waShareLink } from "./share";
import { languages } from "./static";

const text = (url: string) => decodeURIComponent(new URL(url).searchParams.get("text")!);

describe("waShareLink", () => {
  it("builds wa.me/<digits>?text=<encoded> in the worker's language", () => {
    const url = waShareLink({ phone: "60123456789", language: "ms", name: "Ali" }, "https://x.app/b/tok");
    expect(url.startsWith("https://wa.me/60123456789?text=")).toBe(true);
    expect(text(url)).toBe("Selamat pagi Ali! ☀️ Taklimat 1 minit anda hari ini: https://x.app/b/tok");
  });
  it("strips '+', spaces and dashes from the phone", () => {
    expect(waMeLink("+60 12-345 6789", "hi")).toBe("https://wa.me/60123456789?text=hi");
  });
  it("encodes characters that would break the URL", () => {
    const url = waShareLink({ phone: "601", language: "en", name: "A&B #1" }, "https://x/b/t?x=1");
    expect(url).not.toContain("&B");
    expect(text(url)).toContain("A&B #1");
    expect(text(url)).toContain("https://x/b/t?x=1");
  });
  it("has a message for every supported language, each containing the link", () => {
    for (const { code } of languages) expect(briefingShareText(code, "Ali", "LINK")).toContain("LINK");
  });
});

describe("inviteText", () => {
  it("links to the bot with YES pre-filled when the bot number is known", () => {
    expect(inviteText("en", "Ali", "Miao Miao", "60100000000")).toContain("https://wa.me/60100000000?text=YES");
  });
  it("falls back to 'reply YES'", () => {
    expect(inviteText("en", "Ali", "Miao Miao")).toMatch(/reply YES\.$/);
  });
});
