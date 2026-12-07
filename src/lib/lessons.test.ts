import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { deleteLesson, listLessons, seedStarters } from "./lessons";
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
