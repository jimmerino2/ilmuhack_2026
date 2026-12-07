// Pure merge for POST /api/lessons/:id/answer: regenerated draft + the owner's answers → lesson patch.
import type { LessonDraft } from "@/lib/ai/schemas";
import { instructionWithAnswers, type OwnerAnswer } from "@/lib/ai/reviseLesson";
import type { Lesson } from "@/types";

const qKey = (q: string) => q.trim().toLowerCase().replace(/\s+/g, " ");

// Blank answers don't count: the question stays open.
export const answeredOnly = (answers: OwnerAnswer[]) =>
  answers.filter((a) => a.question.trim() && a.answer.trim()).map((a) => ({ question: a.question.trim(), answer: a.answer.trim() }));

// openFromDraft: a free-form reply closes all the earlier questions; only what the new draft
// flags is left.
export function mergeAnsweredLesson(
  lesson: Lesson,
  answers: OwnerAnswer[],
  draft: LessonDraft,
  now: string,
  { openFromDraft = false } = {},
): Partial<Lesson> {
  const answered = answeredOnly(answers);
  const done = new Set(answered.map((a) => qKey(a.question)));
  const seen = new Set<string>();
  // Open questions = old unanswered ones + any new ones, minus everything just answered, no duplicates.
  const asked = openFromDraft ? draft.questionsForOwner : [...lesson.questionsForOwner, ...draft.questionsForOwner];
  const questionsForOwner = asked.filter((q) => {
    const k = qKey(q);
    if (done.has(k) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const titleChanged = draft.title !== lesson.title;
  return {
    title: draft.title,
    titleTranslations: titleChanged ? (draft.titleZh ? { zh: draft.titleZh } : {}) : lesson.titleTranslations,
    // A translation survives only for a step whose text is unchanged at the same position.
    steps: draft.steps.map((s, i) => ({
      stepNo: i + 1,
      text: s.text,
      icon: s.icon,
      ...(lesson.steps[i]?.text === s.text && lesson.steps[i].imageUrl ? { imageUrl: lesson.steps[i].imageUrl } : {}),
      translations: lesson.steps[i]?.text === s.text ? lesson.steps[i].translations : s.textZh ? { zh: s.textZh } : {},
    })),
    questionsForOwner,
    // Keep the answers in the source, so a later regeneration still has these facts.
    sourceText: answered.length ? instructionWithAnswers(lesson.sourceText, answered) : lesson.sourceText,
    // AI-written content is a draft until the owner publishes it again (AGENTS.md).
    status: "draft",
    updatedAt: now,
    // category, mistakeTypeId, isStarter, starterOrder: owner-set, unchanged.
  };
}
