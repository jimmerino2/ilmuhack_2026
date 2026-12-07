import { describe, expect, it } from "vitest";
import { notAlreadyGiven } from "./groundingCheck";
import { stallFile } from "../static";

describe("notAlreadyGiven", () => {
  it("drops claims the owner already said, keeps invented ones", () => {
    const claims = [
      { stepNo: 1, claim: "Claypot Chicken Rice" },
      { stepNo: 1, claim: "immediately" },
    ];
    expect(notAlreadyGiven(claims, "Charge RM10.50 for claypot chicken rice.", stallFile)).toEqual([claims[1]]);
  });
});
