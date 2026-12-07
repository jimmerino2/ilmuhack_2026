import { describe, expect, it } from "vitest";
import { mergeMenu } from "./stall";
import type { MenuItem } from "@/types";

const current: MenuItem[] = [
  { no: 1, category: "main", nameEn: "A", nameZh: "甲", price: 8 },
  { no: 12, category: "addon", nameEn: "Sprouts", nameZh: "芽菜", range: { min: 1, max: 2 }, needsConfirm: true },
];

describe("mergeMenu", () => {
  it("updates by number, keeps dishes not in the photo, and adds new ones", () => {
    const out = mergeMenu(current, [
      { no: 12, nameEn: "Sprouts", nameZh: "芽菜", price: 3 },
      { no: 15, nameEn: "New", nameZh: "新", price: 5 },
    ]);
    expect(out).toEqual([
      current[0],
      { no: 12, category: "addon", nameEn: "Sprouts", nameZh: "芽菜", price: 3 },
      { no: 15, category: "main", nameEn: "New", nameZh: "新", price: 5 },
    ]);
  });
  it("keeps the old price when the photo shows none", () => {
    const [, sprouts] = mergeMenu(current, [{ no: 12, nameEn: "Bean Sprouts", nameZh: "芽菜" }]);
    expect(sprouts).toMatchObject({ nameEn: "Bean Sprouts", range: { min: 1, max: 2 }, needsConfirm: true });
  });
});
