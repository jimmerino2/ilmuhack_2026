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

describe("menu dishes: both names exactly as in stall.json", () => {
  it("finds the longest dish name, never one inside another", async () => {
    const { findDishMentions } = await import("./dishNames");
    const ms = findDishMentions("Serve Shredded Chicken Hor Fun and 鮮蝦雞絲河粉.");
    expect(ms.map((m) => `${m.dish.nameZh}/${m.form}`)).toEqual(["雞絲河粉/en", "鮮蝦雞絲河粉/zh"]);
  });
  it("accepts a step with the canonical pair", async () => {
    const { dishProblems } = await import("./dishNames");
    expect(dishProblems("Serve 怡保滑雞飯 Ipoh Chicken Rice to cup 3.")).toEqual([]);
  });
  it("flags a dish with only one name, or the wrong case", async () => {
    const { dishProblems } = await import("./dishNames");
    expect(dishProblems("Serve the ipoh chicken rice.")).toEqual(["怡保滑雞飯 Ipoh Chicken Rice"]);
    expect(dishProblems("Serve 雞絲河粉 quickly.")).toEqual(["雞絲河粉 Shredded Chicken Hor Fun"]);
  });
  it("canonicalizes deterministically, removing duplicate partial mentions", async () => {
    const { canonicalizeDishes } = await import("./dishNames");
    expect(canonicalizeDishes("Serve the chicken hor fun.")).toBe("Serve the 滑雞河粉 Chicken Hor Fun.");
    // dish 8 already has both exact names (left as written); dish 6 has only English
    expect(canonicalizeDishes("Shredded Chicken Hor Fun (雞絲河粉) is not Chicken Hor Fun.")).toBe(
      "Shredded Chicken Hor Fun (雞絲河粉) is not 滑雞河粉 Chicken Hor Fun.",
    );
    expect(canonicalizeDishes("shredded chicken hor fun (雞絲河粉) first.")).toBe("雞絲河粉 Shredded Chicken Hor Fun first.");
    expect(canonicalizeDishes("Wash the bean sprouts.")).toBe("Wash the 豆芽 Bean Sprouts.");
    expect(canonicalizeDishes("Wear your mask.")).toBe("Wear your mask.");
  });
  it("repairs a translation instead of dropping it", async () => {
    const { repairTranslation, translationProblems } = await import("./dishNames");
    const src = "Serve 滑雞河粉 Chicken Hor Fun to cup 3.";
    expect(translationProblems(src, "কাপ ৩-এ মুরগির হোর ফান দিন।")).toEqual(["滑雞河粉 Chicken Hor Fun"]);
    expect(repairTranslation(src, "কাপ ৩-এ মুরগির হোর ফান দিন।")).toBe("কাপ ৩-এ মুরগির হোর ফান দিন। (滑雞河粉 Chicken Hor Fun)");
    expect(repairTranslation(src, "কাপ ৩-এ 滑雞河粉 দিন।")).toBe("কাপ ৩-এ 滑雞河粉 Chicken Hor Fun দিন।");
    expect(repairTranslation(src, "Hidang chicken hor fun ke cawan 3.")).toBe("Hidang 滑雞河粉 Chicken Hor Fun ke cawan 3.");
    expect(repairTranslation("滑雞 Sliced Chicken: smooth.", "滑雞: licin.")).toBe("滑雞 Sliced Chicken: licin.");
  });
});

describe("step word limit with dish names", () => {
  it("counts a full menu dish name as one word", async () => {
    const { StepTextSchema } = await import("./schemas");
    expect(StepTextSchema.safeParse("Serve 怡保芽菜滑雞飯 Ipoh Bean Sprouts Chicken Rice to the right cup now.").success).toBe(true);
    expect(StepTextSchema.safeParse("one two three four five six seven eight nine ten eleven").success).toBe(false);
  });
});
