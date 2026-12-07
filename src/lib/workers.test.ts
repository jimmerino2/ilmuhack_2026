import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as store from "./store";
import { createWorker, deleteWorker } from "./workers";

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

describe("deleteWorker", () => {
  it("removes the worker and only their briefings, mistakes and feedback", async () => {
    const a = await createWorker({ name: "A", phone: "60100000091", language: "en" });
    const b = await createWorker({ name: "B", phone: "60100000092", language: "en" });
    for (const w of [a, b]) {
      await store.insert("briefings", { token: `t_${w.id}`, workerId: w.id, date: "2026-12-07", lessonId: "l_x", reason: "rotation" });
      await store.insert("mistakes", { workerId: w.id, mistakeTypeId: "hygiene", note: "", source: "app", loggedAt: "x", date: "2026-12-07", confirmed: true });
      await store.insert("feedback", { workerId: w.id, textSrc: "x", textTranslated: "x", status: "pending" });
    }
    expect(await deleteWorker(a.id)).toEqual({ deleted: true });
    expect((await store.getAll("workers")).map((w) => w.id)).toEqual([b.id]);
    for (const c of ["briefings", "mistakes", "feedback"] as const) {
      expect((await store.getAll(c)).map((x) => x.workerId)).toEqual([b.id]);
    }
  });
  it("404s for an unknown worker", async () => {
    await expect(deleteWorker("nope")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
