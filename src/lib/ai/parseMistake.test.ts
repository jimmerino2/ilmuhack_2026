import { describe, expect, it } from "vitest";
import { parseMistake } from "./parseMistake";
import { mistakeTypes } from "../static";

const workers = [{ id: "w_ali", name: "Ali" }, { id: "w_ram", name: "Ram" }];

// Runs in mock mode: no LLM_API_KEY in the test environment.
describe("parseMistake (mock)", () => {
  it("can choose wrong_dish", async () => {
    const r = await parseMistake("Ali served shredded chicken instead of sliced chicken", workers, mistakeTypes);
    expect(r).toMatchObject({ workerId: "w_ali", mistakeTypeId: "wrong_dish" });
  });
  it("still picks wrong_customer", async () => {
    const r = await parseMistake("Ram gave it to the wrong customer", workers, mistakeTypes);
    expect(r.mistakeTypeId).toBe("wrong_customer");
  });
});

describe("parseMistake (mock) in Malay", () => {
  it("reads 'Ali bagi cup 12 punya nasi kat meja salah' as Ali, wrong_customer", async () => {
    const r = await parseMistake("Ali bagi cup 12 punya nasi kat meja salah", workers, mistakeTypes);
    expect(r).toMatchObject({ workerId: "w_ali", mistakeTypeId: "wrong_customer" });
  });
});
