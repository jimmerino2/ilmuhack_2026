import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Lang } from "@/types";

// Fake translator: records every call; "FAIL" in the language list makes it throw for that language.
const calls: { lang: Lang; texts: string[] }[] = [];
const failFor = new Set<Lang>();
vi.mock("@/lib/ai/translateSteps", () => ({
  translateSteps: async (texts: string[], lang: Lang) => {
    calls.push({ lang, texts });
    if (failFor.has(lang)) throw new Error(`fake ${lang} outage`);
    return texts.map((t) => `${lang.toUpperCase()}: ${t}`);
  },
}));

const { generateBriefings, workerView } = await import("./briefings");
const { listLessons, translateLessonTo } = await import("./lessons");
const store = await import("./store");

const DAY = "2026-12-08";
let dir: string;
beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "stallmate-lazy-"));
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  vi.stubEnv("STORE_DRIVER", "file");
  vi.stubEnv("LLM_API_KEY", "fake-key"); // live mode, so lazy translation runs
  // The starters ship fully translated: keep only en + ms so there is something left to translate.
  const keep = (t: Partial<Record<Lang, string>>) => ({ en: t.en, ms: t.ms });
  for (const l of await listLessons()) {
    await store.upsert("lessons", { ...l, titleTranslations: keep(l.titleTranslations), steps: l.steps.map((s) => ({ ...s, translations: keep(s.translations) })) });
  }
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  calls.length = 0;
  failFor.clear();
});

const addWorker = (id: string, language: Lang) =>
  store.insert("workers", { id, name: id, phone: `6010${id.length}${Math.floor(Math.random() * 1e6)}`, language, startDate: DAY, optedIn: true, active: true });

describe("lazy translation in briefings/generate", () => {
  it("translates the picked lesson into the worker's language once, saves it, then makes no more calls", async () => {
    await addWorker("w_ali", "bn");
    const first = await generateBriefings(DAY);
    expect(first.map((b) => b.lessonId)).toEqual(["l_hygiene_kit"]);
    expect(calls).toHaveLength(1);
    expect(calls[0].lang).toBe("bn");
    expect(calls[0].texts[0]).toBe("Hygiene kit"); // title first, then every step

    const saved = (await store.getById("lessons", "l_hygiene_kit"))!;
    expect(saved.titleTranslations.bn).toBe("BN: Hygiene kit");
    expect(saved.steps.every((s) => s.translations.bn === `BN: ${s.text}`)).toBe(true);
    expect(saved.steps[0].translations.ms).toBe("Pakai pelitup muka anda."); // other languages untouched

    const view = await workerView(first[0].token);
    expect(view.lesson.steps[0].speak).toEqual({ text: "BN: Wear your mask.", lang: "bn-BD" });

    calls.length = 0;
    await generateBriefings(DAY);
    expect(calls).toHaveLength(0);
  });

  it("falls back to English for that briefing when translation fails, without failing generate", async () => {
    await addWorker("w_ram", "ne");
    failFor.add("ne");
    const out = await generateBriefings(DAY);
    expect(out.map((b) => b.workerId).sort()).toEqual(["w_ali", "w_ram"]);
    expect(calls.map((c) => c.lang)).toEqual(["ne"]); // bn is already there
    const ram = out.find((b) => b.workerId === "w_ram")!;
    const view = await workerView(ram.token);
    expect(view.lesson.steps[0].speak).toEqual({ text: "Wear your mask.", lang: "en-US" });
  });

  it("makes no calls in mock mode (no fake '[ne] …' text is saved)", async () => {
    vi.stubEnv("LLM_API_KEY", "");
    await generateBriefings(DAY);
    expect(calls).toHaveLength(0);
    vi.stubEnv("LLM_API_KEY", "fake-key");
  });
});

describe("translateLessonTo (POST /api/lessons/:id/translate)", () => {
  it("translates only missing languages, skips English and existing ones", async () => {
    const r = await translateLessonTo("l_hygiene_kit", ["en", "bn", "ne", "my"]);
    expect(r.translated.sort()).toEqual(["my", "ne"]);
    expect(r.skipped.sort()).toEqual(["bn", "en"]);
    expect(r.failed).toEqual([]);
    expect(r.lesson.titleTranslations).toMatchObject({ bn: "BN: Hygiene kit", ne: "NE: Hygiene kit", my: "MY: Hygiene kit" });
  });
  it("force re-translates, and reports failures per language", async () => {
    failFor.add("my");
    const r = await translateLessonTo("l_hygiene_kit", ["bn", "my"], { force: true });
    expect(r.translated).toEqual(["bn"]);
    expect(r.failed).toEqual([{ lang: "my", error: "fake my outage" }]);
  });
  it("treats mock '[xx] …' translations as missing", async () => {
    await store.update("lessons", "l_cleaning", { titleTranslations: { id: "[id] Cleaning" } });
    const r = await translateLessonTo("l_cleaning", ["id"]);
    expect(r.translated).toEqual(["id"]);
    expect(r.lesson.titleTranslations.id).toBe("ID: Cleaning");
  });
});
