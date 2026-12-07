import { describe, expect, it } from "vitest";
import { isOptInReply, joinConfirmedText } from "./waText";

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
