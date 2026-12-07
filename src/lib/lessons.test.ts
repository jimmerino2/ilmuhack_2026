import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { compareLessons, deleteLesson, listLessons, seedStarters } from "./lessons";
import type { Lesson } from "@/types";
import { starterLessons } from "./static";

// The file store resolves data/runtime from process.cwd(), so point it at a temp dir.
let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "stallmate-"));
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  vi.stubEnv("STORE_DRIVER", "file");
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

describe("seedStarters", () => {
  it("seeds every starter into an empty collection", async () => {
    await seedStarters();
    expect(await listLessons()).toHaveLength(starterLessons.length);
  });
  it("does not bring a deleted starter back", async () => {
    await deleteLesson("l_cleaning");
    await seedStarters();
    const ids = (await listLessons()).map((l) => l.id);
    expect(ids).not.toContain("l_cleaning");
    expect(ids).toHaveLength(starterLessons.length - 1);
  });
});

describe("compareLessons", () => {
  const l = (id: string, createdAt: string, starterOrder?: number) =>
    ({ ...starterLessons[0], id, createdAt, starterOrder, isStarter: starterOrder !== undefined }) as Lesson;
  it("puts starters first by starterOrder, then the rest by createdAt", () => {
    const sorted = [
      l("new2", "2026-12-07T10:00:00Z"),
      l("s3", "2026-12-03T00:00:00Z", 3),
      l("new1", "2026-12-06T10:00:00Z"),
      l("s1", "2026-12-03T00:00:00Z", 1),
      l("s2", "2026-12-03T00:00:00Z", 2),
    ].sort(compareLessons);
    expect(sorted.map((x) => x.id)).toEqual(["s1", "s2", "s3", "new1", "new2"]);
  });
  it("listLessons returns the starter track in order", async () => {
    const ids = (await listLessons("published")).filter((x) => x.isStarter).map((x) => x.starterOrder);
    expect(ids).toEqual([...ids].sort((a, b) => a! - b!));
  });
});

describe("generateLesson stores the Chinese copy and sourceLang", () => {
  it("mock, Chinese instruction", async () => {
    const { generateLesson } = await import("./lessons");
    const l = await generateLesson("每位客人都拿一個藍色號碼杯。把同一個號碼夾在他的盤子上。");
    expect(l.sourceLang).toBe("zh");
    expect(l.steps[0].translations.zh).toBe("每位客人都拿一個藍色號碼杯");
    expect(l.titleTranslations.zh).toBe("每位客人都拿一個藍色號碼杯");
    expect(l.status).toBe("draft");
  });
  it("mock, English instruction", async () => {
    const { generateLesson } = await import("./lessons");
    const l = await generateLesson("Wipe the table. Put the cup back.");
    expect(l.sourceLang).toBe("en");
    expect(l.steps[0].text).toBe("Wipe the table");
  });
});
