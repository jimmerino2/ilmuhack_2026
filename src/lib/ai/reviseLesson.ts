import type { Lesson, StallFile } from "@/types";
import { stallFile } from "../static";
import { dishNameProblems, fixDishNames, withGroundingQuestions } from "./buildLesson";
import { chatJson, isMock } from "./provider";
import { systemPrompt } from "./prompts";
import { LessonDraftSchema, type LessonDraft } from "./schemas";

export interface OwnerAnswer {
  question: string;
  answer: string;
}

const TASK = `You wrote a draft lesson and asked the owner questions. Rewrite the lesson using the owner's answers.
Use the answers as facts. Keep everything else that is still correct.
One reply may answer several questions at once, and may ask to change or remove steps: do as it says.
Do not ask anything more: return an empty questions_for_owner. If a fact is still missing, leave it out of the steps.
Write title and text in English; title_zh and text_zh are the same in Traditional Chinese (as on the menu) for the owner.
When a step mentions a menu dish, write BOTH its names exactly as on the menu, e.g. "怡保滑雞飯 Ipoh Chicken Rice".
Return JSON: {"title": string, "title_zh": string, "category": "hygiene"|"serving"|"prep"|"cleaning"|"pricing"|"other",
"steps": [{"text": string, "text_zh": string, "icon": one emoji}], "questions_for_owner": string[]}`;

// The facts the regenerated lesson may use: the original instruction plus the answers.
export const instructionWithAnswers = (sourceText: string, answers: OwnerAnswer[]): string =>
  `${sourceText}\n\nOwner answers:\n${answers.map((a) => `- ${a.question} → ${a.answer}`).join("\n")}`;

export async function reviseLesson(lesson: Lesson, answers: OwnerAnswer[], profile: StallFile = stallFile): Promise<LessonDraft> {
  if (isMock()) {
    // Mock: keep the steps and add one step per answer (max 10 words). Nothing invented.
    const extra = answers.map((a) => ({ text: a.answer.trim().split(/\s+/).slice(0, 10).join(" "), icon: "📝" }));
    return {
      title: lesson.title,
      category: lesson.category,
      steps: [...lesson.steps.map((s) => ({ text: s.text, icon: s.icon })), ...extra].slice(0, 12),
      questionsForOwner: [],
    };
  }
  const draft = await chatJson({
    label: "reviseLesson",
    system: systemPrompt(TASK, profile),
    user: JSON.stringify({
      owner_instruction: lesson.sourceText,
      draft: {
        title: lesson.title,
        category: lesson.category,
        steps: lesson.steps.map((s) => ({ text: s.text, icon: s.icon })),
        questions_for_owner: lesson.questionsForOwner,
      },
      answers,
    }),
    schema: LessonDraftSchema,
    check: dishNameProblems,
    returnOnCheckFailure: true,
  });
  // Questions are asked only when a template is first made. The one exception is a number or Chinese
  // term the AI added that nobody gave it: that must not be published unnoticed.
  const quiet = { ...fixDishNames(draft), questionsForOwner: [] };
  return withGroundingQuestions(quiet, instructionWithAnswers(lesson.sourceText, answers), profile);
}
