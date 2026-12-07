import { describe, expect, it } from "vitest";
import { missingTerms, protectedTerms } from "./dishNames";

describe("protectedTerms", () => {
  it("keeps the Chinese name with its English name", () => {
    expect(protectedTerms("滑雞 Sliced Chicken: smooth sliced chicken.")).toEqual(["滑雞 Sliced Chicken"]);
  });
  it("finds several dish names and plain Chinese names", () => {
    expect(protectedTerms("滑雞 and 雞絲 are different dishes.").sort()).toEqual(["滑雞", "雞絲"]);
  });
  it("finds menu English names without Chinese", () => {
    expect(protectedTerms("Serve the Prawn Wantan Soup first")).toEqual(["Prawn Wantan Soup"]);
  });
  it("returns nothing for plain text", () => {
    expect(protectedTerms("Wash your hands.")).toEqual([]);
  });
});

describe("missingTerms", () => {
  it("passes when the dish name is kept verbatim", () => {
    expect(missingTerms("滑雞 Sliced Chicken: smooth sliced chicken.", "滑雞 Sliced Chicken: ayam hirisan yang licin.")).toEqual([]);
  });
  it("flags a translated-away dish name", () => {
    expect(missingTerms("滑雞 Sliced Chicken: smooth sliced chicken.", "Ayam hiris: ayam hirisan yang licin.")).toEqual(["滑雞 Sliced Chicken"]);
  });
  it("accepts every hand-written starter translation", async () => {
    const { starterLessons } = await import("../static");
    for (const l of starterLessons) for (const s of l.steps) for (const t of Object.values(s.translations)) {
      expect(missingTerms(s.text, t!)).toEqual([]);
    }
  });
});
