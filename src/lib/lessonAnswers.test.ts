import { describe, expect, it } from "vitest";
import { answeredOnly, mergeAnsweredLesson } from "./lessonAnswers";
import type { Lesson } from "@/types";

const lesson: Lesson = {
  id: "l_veg", title: "Vegetable prep", titleTranslations: { ms: "Penyediaan sayur" }, category: "prep",
  sourceText: "Wash and cut the vegetables.", status: "published", isStarter: true, starterOrder: 4, mistakeTypeId: "prep",
  steps: [
    { stepNo: 1, text: "Wash the vegetables.", icon: "🥬", translations: { ms: "Basuh sayur." } },
    { stepNo: 2, text: "Cut the vegetables.", icon: "🔪", translations: { ms: "Potong sayur." } },
  ],
  questionsForOwner: ["Which vegetables does staff prep?", "How many times should they be washed?", "Where do cut vegetables go?"],
  createdAt: "2026-12-03T00:00:00Z",
};
const draft = {
  title: "Vegetable prep",
  category: "other" as const,
  steps: [
    { text: "Wash the vegetables.", icon: "🥬" },
    { text: "Wash bean sprouts 3 times.", icon: "💧" },
    { text: "Cut the vegetables.", icon: "🔪" },
  ],
  questionsForOwner: ["Where do cut vegetables go?", "How long can cut vegetables be kept?"],
};
const answers = [
  { question: "which vegetables does staff prep? ", answer: "Bean sprouts and choy sum" },
  { question: "How many times should they be washed?", answer: "3 times" },
  { question: "Where do cut vegetables go?", answer: "  " }, // blank: still open
];

describe("mergeAnsweredLesson", () => {
  const patch = mergeAnsweredLesson(lesson, answers, draft, "2026-12-07T10:00:00Z");

  it("clears answered questions (case/space-insensitive), keeps open and new ones once", () => {
    expect(patch.questionsForOwner).toEqual(["Where do cut vegetables go?", "How long can cut vegetables be kept?"]);
  });
  it("uses the regenerated steps, renumbered", () => {
    expect(patch.steps!.map((s) => [s.stepNo, s.text])).toEqual([
      [1, "Wash the vegetables."], [2, "Wash bean sprouts 3 times."], [3, "Cut the vegetables."],
    ]);
  });
  it("keeps a translation only where the step text is unchanged at the same position", () => {
    expect(patch.steps!.map((s) => s.translations)).toEqual([{ ms: "Basuh sayur." }, {}, {}]);
  });
  it("keeps the title translation when the title didn't change", () => {
    expect(patch.titleTranslations).toEqual({ ms: "Penyediaan sayur" });
    expect(mergeAnsweredLesson(lesson, answers, { ...draft, title: "Veg prep" }, "t").titleTranslations).toEqual({});
  });
  it("appends the answers to the source text and makes the lesson a draft", () => {
    expect(patch.sourceText).toContain("Owner answers:\n- which vegetables does staff prep? → Bean sprouts and choy sum\n- How many times should they be washed? → 3 times");
    expect(patch.sourceText).not.toContain("Where do cut vegetables go?");
    expect(patch.status).toBe("draft");
    expect(patch.updatedAt).toBe("2026-12-07T10:00:00Z");
  });
  it("never touches owner-set fields", () => {
    for (const k of ["category", "mistakeTypeId", "isStarter", "starterOrder", "id", "createdAt"]) expect(k in patch).toBe(false);
  });
});

describe("answeredOnly", () => {
  it("drops blank answers and trims", () => {
    expect(answeredOnly(answers)).toHaveLength(2);
    expect(answeredOnly(answers)[0].question).toBe("which vegetables does staff prep?");
  });
});

describe("mergeAnsweredLesson with one free-form reply", () => {
  it("keeps only the questions the new draft still lists", () => {
    const reply = [{ question: "Reply to: all", answer: "Bean sprouts, 3 times" }];
    const patch = mergeAnsweredLesson(lesson, reply, draft, "2026-12-07T10:00:00Z", { openFromDraft: true });
    expect(patch.questionsForOwner).toEqual(draft.questionsForOwner);
    expect(patch.status).toBe("draft");
  });
});
