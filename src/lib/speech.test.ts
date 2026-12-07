import { describe, expect, it } from "vitest";
import { SPEECH_LANG, speakableLesson } from "./speech";
import { languages, starterLessons } from "./static";

const cup = starterLessons.find((l) => l.id === "l_cup_clip")!;

describe("speakableLesson", () => {
  it("maps every supported language to a BCP-47 tag", () => {
    for (const { code } of languages) expect(SPEECH_LANG[code]).toMatch(/^[a-z]{2}-[A-Z]{2}$/);
    expect(SPEECH_LANG).toMatchObject({ en: "en-US", ms: "ms-MY", zh: "zh-CN", bn: "bn-BD", ne: "ne-NP", my: "my-MM", id: "id-ID" });
  });
  it("speaks the translated title and steps in the worker's language", () => {
    const l = speakableLesson(cup, "ms");
    expect(l.speak).toEqual({ text: "Hidangan cawan biru + klip", lang: "ms-MY" });
    expect(l.steps[0].speak).toEqual({ text: l.steps[0].text, lang: "ms-MY" });
    expect(l.steps[0].text).toBe(cup.steps[0].translations.ms);
  });
  it("falls back to the English text with an English voice when a translation is missing", () => {
    const untranslated = { ...cup, titleTranslations: {}, steps: cup.steps.map((s) => ({ ...s, translations: {} })) };
    const l = speakableLesson(untranslated, "bn");
    expect(l.speak).toEqual({ text: cup.title, lang: "en-US" });
    expect(l.steps[1].speak.lang).toBe("en-US");
  });
  it("defaults to the source language", () => {
    expect(speakableLesson(cup).steps[0].speak).toEqual({ text: cup.steps[0].text, lang: "en-US" });
  });
});
