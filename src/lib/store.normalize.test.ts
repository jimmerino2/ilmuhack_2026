import { describe, expect, it } from "vitest";
import { mergeRecord, normalizeRecord } from "./store";

// What Redis's Lua cjson hands back after the update script re-encodes a record:
// empty arrays come out as {} and JSON null stays null. (Upstash's cjson does the reverse
// for empty tables, writing [] for {}; covered below.)
const cjsonLesson = JSON.parse(`{
  "id": "l_x", "title": "T", "titleTranslations": {}, "category": "other", "sourceText": "",
  "status": "draft", "isStarter": false, "mistakeTypeId": null, "starterOrder": null,
  "steps": [{ "stepNo": 1, "text": "Wash", "icon": null, "translations": {} }],
  "questionsForOwner": {}, "createdAt": "2026-12-07T00:00:00Z"
}`);

describe("normalizeRecord", () => {
  it("turns a cjson-encoded empty array ({}) back into []", () => {
    const l = normalizeRecord("lessons", cjsonLesson);
    expect(l.questionsForOwner).toEqual([]);
    expect(Array.isArray(l.questionsForOwner)).toBe(true);
    expect(normalizeRecord("lessons", { ...cjsonLesson, steps: {} }).steps).toEqual([]);
  });

  it("turns an Upstash-cjson empty object ([]) back into {}", () => {
    const l = normalizeRecord("lessons", { ...cjsonLesson, titleTranslations: [], steps: [{ stepNo: 1, text: "x", translations: [] }] });
    expect(l.titleTranslations).toEqual({});
    expect(l.steps[0].translations).toEqual({});
    expect(normalizeRecord("briefings", { id: "b", hygiene: [] }).hygiene).toEqual({});
  });

  it("keeps empty objects as objects (translations maps)", () => {
    const l = normalizeRecord("lessons", cjsonLesson);
    expect(l.titleTranslations).toEqual({});
    expect(l.steps[0].translations).toEqual({});
  });

  it("drops null fields at any depth instead of returning null", () => {
    const l = normalizeRecord("lessons", cjsonLesson);
    expect("mistakeTypeId" in l).toBe(false);
    expect("starterOrder" in l).toBe(false);
    expect("icon" in l.steps[0]).toBe(false);
  });

  it("round-trips a record with empty arrays through JSON + cjson unchanged", () => {
    const original = {
      id: "l_y", title: "T", titleTranslations: { en: "T" }, category: "other" as const, sourceText: "s",
      status: "published" as const, isStarter: false, steps: [], questionsForOwner: [], createdAt: "2026-12-07T00:00:00Z",
    };
    // Simulate the cjson re-encode: every [] becomes {}.
    const viaCjson = JSON.parse(JSON.stringify(original).replace(/\[\]/g, "{}"));
    expect(viaCjson.steps).toEqual({});
    expect(normalizeRecord("lessons", viaCjson)).toEqual(original);
  });

  it("fixes nested arrays in the stall profile", () => {
    const p = normalizeRecord("stall-profile", { id: "profile", services: {}, hours: { needsConfirm: true, options: {} } });
    expect(p.services).toEqual([]);
    expect(p.hours.options).toEqual([]);
  });

  it("leaves records without known array fields alone (apart from nulls)", () => {
    expect(normalizeRecord("workers", { id: "w", name: "Ali", phone: null })).toEqual({ id: "w", name: "Ali" });
  });
});

describe("mergeRecord (mirrored by the redis Lua script)", () => {
  it("shallow-merges top-level keys and never changes the key", () => {
    expect(mergeRecord({ id: "a", x: 1, y: { p: 1 } }, { x: 2, y: { q: 2 }, id: "b" }, "id", "a"))
      .toEqual({ id: "a", x: 2, y: { q: 2 } });
  });
  it("merges mergeKeys one level deep", () => {
    expect(mergeRecord({ id: "a", hygiene: { mask: true } }, { hygiene: { gloves: true } }, "id", "a", ["hygiene"]))
      .toEqual({ id: "a", hygiene: { mask: true, gloves: true } });
  });
});

describe("deep merge with $if guards (mergeKeys)", () => {
  const lesson = {
    id: "l", title: "T",
    titleTranslations: { ms: "T-ms" },
    steps: [{ text: "a", translations: { ms: "a-ms" } }, { text: "b", translations: {} }],
  };
  it("merges arrays by index and objects by key", () => {
    const next = mergeRecord(lesson, {
      titleTranslations: { bn: "T-bn" },
      steps: [{ translations: { bn: "a-bn" } }, { translations: { bn: "b-bn" } }],
    }, "id", "l", ["titleTranslations", "steps"]);
    expect(next.titleTranslations).toEqual({ ms: "T-ms", bn: "T-bn" });
    expect(next.steps).toEqual([{ text: "a", translations: { ms: "a-ms", bn: "a-bn" } }, { text: "b", translations: { bn: "b-bn" } }]);
  });
  it("skips an element whose guard doesn't match (text changed meanwhile)", () => {
    const next = mergeRecord(lesson, {
      steps: [{ $if: { text: "a" }, translations: { bn: "a-bn" } }, { $if: { text: "OLD b" }, translations: { bn: "stale" } }],
    }, "id", "l", ["steps"]);
    expect((next.steps as typeof lesson.steps)[1].translations).toEqual({});
    expect((next.steps as typeof lesson.steps)[0].translations).toEqual({ ms: "a-ms", bn: "a-bn" });
  });
  it("a failing top-level guard skips the whole update", () => {
    expect(mergeRecord(lesson, { $if: { title: "OLD" }, titleTranslations: { bn: "x" } }, "id", "l", ["titleTranslations"])).toBe(lesson);
  });
  it("keys without mergeKeys are still replaced", () => {
    expect(mergeRecord(lesson, { titleTranslations: { bn: "x" } }, "id", "l").titleTranslations).toEqual({ bn: "x" });
  });
});
