import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as store from "./store";

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "stallmate-store-"));
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  vi.stubEnv("STORE_DRIVER", "file");
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const pin = (id: string, createdAt?: string) => ({ id, lessonId: "l", dateFrom: "2026-12-01", dateTo: "2026-12-02", ...(createdAt && { createdAt }) });

describe("file driver", () => {
  it("sets createdAt on insert and sorts getAll by it", async () => {
    await store.insert("pins", pin("p_b", "2026-12-02T00:00:00Z"));
    await store.insert("pins", pin("p_a", "2026-12-03T00:00:00Z"));
    await store.insert("pins", pin("p_c", "2026-12-01T00:00:00Z"));
    const fresh = await store.insert("pins", pin("p_z"));
    expect(fresh.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect((await store.getAll("pins")).map((p) => p.id)).toEqual(["p_c", "p_b", "p_a", "p_z"]);
  });

  it("insert rejects an existing id with StoreConflictError", async () => {
    await expect(store.insert("pins", pin("p_a"))).rejects.toBeInstanceOf(store.StoreConflictError);
  });

  it("insertIfAbsent returns the existing record instead", async () => {
    const r = await store.insertIfAbsent("pins", { ...pin("p_a"), lessonId: "other" });
    expect(r.created).toBe(false);
    expect(r.item.lessonId).toBe("l");
  });

  it("concurrent updates of different fields all stick", async () => {
    await store.insert("briefings", { id: "w:2026-12-07", token: "t", workerId: "w", date: "2026-12-07", lessonId: "l", reason: "rotation" });
    await Promise.all([
      store.update("briefings", "w:2026-12-07", { sentAt: "s" }),
      store.update("briefings", "w:2026-12-07", { startedAt: "a" }),
      store.update("briefings", "w:2026-12-07", { hygiene: { mask: true } }, { mergeKeys: ["hygiene"] }),
      store.update("briefings", "w:2026-12-07", { hygiene: { gloves: true } }, { mergeKeys: ["hygiene"] }),
      store.update("briefings", "w:2026-12-07", { understood: true, id: "hijack" } as never),
    ]);
    expect(await store.getById("briefings", "w:2026-12-07")).toMatchObject({
      id: "w:2026-12-07", sentAt: "s", startedAt: "a", understood: true, hygiene: { mask: true, gloves: true },
    });
  });

  it("update returns undefined for a missing record; remove reports whether it deleted", async () => {
    expect(await store.update("pins", "nope", { lessonId: "x" })).toBeUndefined();
    expect(await store.remove("pins", "p_z")).toBe(true);
    expect(await store.remove("pins", "p_z")).toBe(false);
  });

  it("upsert replaces a closing check by date", async () => {
    await store.upsert("closing-checks", { date: "2026-12-07", allGood: true, at: "1" });
    await store.upsert("closing-checks", { date: "2026-12-07", allGood: false, at: "2" });
    expect(await store.getAll("closing-checks")).toEqual([{ date: "2026-12-07", allGood: false, at: "2" }]);
  });
});
