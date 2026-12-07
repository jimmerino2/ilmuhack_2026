import { describe, expect, it } from "vitest";
import { computeStreak } from "./streak";

const w = { id: "w1", startDate: "2026-12-01" };
const m = (date: string, confirmed = true, workerId = "w1") => ({ workerId, date, confirmed });

describe("computeStreak", () => {
  it("falls back to calendar days since startDate when there are no closing checks", () => {
    expect(computeStreak(w, [], [], "2026-12-08")).toBe(7);
  });
  it("falls back to calendar days since the last confirmed mistake", () => {
    expect(computeStreak(w, [m("2026-12-05")], [], "2026-12-08")).toBe(3);
  });
  it("ignores unconfirmed mistakes and other workers' mistakes", () => {
    expect(computeStreak(w, [m("2026-12-05", false), m("2026-12-06", true, "w2")], [], "2026-12-08")).toBe(7);
  });
  it("counts closing-check dates after the last confirmed mistake", () => {
    const checks = ["2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"].map((date) => ({ date }));
    expect(computeStreak(w, [m("2026-12-04")], checks, "2026-12-08")).toBe(2);
  });
  it("counts only checks on or after startDate", () => {
    const checks = [{ date: "2026-11-30" }, { date: "2026-12-01" }, { date: "2026-12-02" }];
    expect(computeStreak(w, [], checks, "2026-12-08")).toBe(2);
  });
  it("resets to 0 when the mistake is on the latest check day", () => {
    expect(computeStreak(w, [m("2026-12-02")], [{ date: "2026-12-02" }], "2026-12-02")).toBe(0);
  });
});
