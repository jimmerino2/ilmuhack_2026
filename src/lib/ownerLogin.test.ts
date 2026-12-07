import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizePhone, ownerLoginMatches } from "./ownerLogin";

afterEach(() => vi.unstubAllEnvs());

describe("normalizePhone", () => {
  it("treats local and international forms as the same number", () => {
    expect(normalizePhone("010-000 0000")).toBe("60100000000");
    expect(normalizePhone("+60 10 000 0000")).toBe("60100000000");
  });
});

describe("ownerLoginMatches", () => {
  it("needs both the owner phone and the key", () => {
    vi.stubEnv("OWNER_PHONE", "60100000000");
    vi.stubEnv("OWNER_TOKEN", "secret");
    expect(ownerLoginMatches("0100000000", "secret")).toBe(true);
    expect(ownerLoginMatches("0100000001", "secret")).toBe(false);
    expect(ownerLoginMatches("0100000000", "wrong")).toBe(false);
  });

  it("rejects everything when OWNER_PHONE is unset", () => {
    vi.stubEnv("OWNER_PHONE", "");
    vi.stubEnv("OWNER_TOKEN", "secret");
    expect(ownerLoginMatches("", "secret")).toBe(false);
  });
});
