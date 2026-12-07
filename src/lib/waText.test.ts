import { describe, expect, it } from "vitest";
import { isOptInReply, joinConfirmedText } from "./waText";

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
