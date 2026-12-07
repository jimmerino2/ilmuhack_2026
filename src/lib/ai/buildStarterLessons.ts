import { z } from "zod";
import type { StallFile } from "@/types";
import { stallFile, starterLessons } from "../static";
import { dishNameProblems, fixDishNames, withGroundingQuestions } from "./buildLesson";
import { withSelfCheck } from "./groundingCheck";
import { chatJson, isMock } from "./provider";
import { systemPrompt } from "./prompts";
import { LessonDraftSchema, type LessonDraft } from "./schemas";

const TASK = (n: number) => `Write the new-worker starter track: up to ${n} short lessons, in the order a new worker
should learn them, covering only duties named in the Stall Profile (e.g. hygiene kit, serving system,
look-alike dishes, prep, cleaning, payment). One topic per lesson.
Look-alike ingredients (滑雞 vs 雞絲, 鮮蝦 vs 蝦雲吞) are not dishes: name them with the profile's words. When a
step compares dishes, compare menu dishes that differ only by that ingredient, e.g. 滑雞河粉 Chicken Hor Fun vs
雞絲河粉 Shredded Chicken Hor Fun.
Write title and text in English; title_zh and text_zh are the same in Traditional Chinese (as on the menu) for the owner.
When a step mentions a menu dish, write BOTH its names exactly as on the menu, e.g. "怡保滑雞飯 Ipoh Chicken Rice".
Return JSON: {"lessons": [{"title": string, "title_zh": string, "category": "hygiene"|"serving"|"prep"|"cleaning"|"pricing"|"other",
"steps": [{"text": string, "text_zh": string, "icon": one emoji}], "questions_for_owner": string[]}]}`;

// POST /api/onboarding/starter-lessons. Drafts only: the owner reviews and publishes each one.
export async function buildStarterLessons(profile: StallFile = stallFile, count = 6): Promise<LessonDraft[]> {
  if (isMock()) {
    // Mock: the hand-written starters, which use only Stall Profile facts.
    return starterLessons.slice(0, count).map((l) => ({
      title: l.title,
      category: l.category,
      steps: l.steps.map((s) => ({ text: s.text, icon: s.icon })),
      questionsForOwner: l.questionsForOwner,
    }));
  }
  const out = await chatJson({
    label: "buildStarterLessons",
    system: systemPrompt(TASK(count), profile),
    user: `Write up to ${count} starter lessons from the Stall Profile.`,
    schema: z.object({ lessons: z.array(LessonDraftSchema).min(1) }),
    check: (v) => v.lessons.map((l, i) => { const p = dishNameProblems(l); return p ? `lesson ${i + 1}: ${p}` : null; }).filter(Boolean).join(" ") || null,
    returnOnCheckFailure: true,
  });
  // One self-check call per lesson, in parallel; a failed check just adds no questions.
  return Promise.all(
    out.lessons.slice(0, count).map((d) => withSelfCheck(withGroundingQuestions(fixDishNames(d), "", profile), "", profile)),
  );
}
