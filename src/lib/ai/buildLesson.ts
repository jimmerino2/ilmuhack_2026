import type { LessonCategory, StallFile } from "@/types";
import { stallFile } from "../static";
import { isMock, chatJson } from "./provider";
import { systemPrompt } from "./prompts";
import { LessonDraftSchema, type LessonDraft } from "./schemas";
import { flagsAsQuestions, groundingFlags } from "./grounding";

const TASK = `You turn the owner's instruction into ONE short training lesson for foreign kitchen/serving staff.
Return JSON: {"title": string, "category": "hygiene"|"serving"|"prep"|"cleaning"|"pricing"|"other",
"steps": [{"text": string, "icon": one emoji}], "questions_for_owner": string[]}
Ask in questions_for_owner only about facts the lesson needs that are NOT already in the Stall Profile
or the instruction (e.g. the profile already says staff tell the owner cash or e-wallet: don't ask that).`;

export async function buildLesson(
  instruction: string,
  profile: StallFile = stallFile,
  hint?: { category?: LessonCategory },
): Promise<LessonDraft> {
  if (isMock()) return mockLesson(instruction, hint?.category);
  const hintLine = hint?.category ? `\nCategory (set by owner): ${hint.category}` : "";
  const raw = await chatJson({
    label: "buildLesson",
    system: systemPrompt(TASK, profile),
    user: `Owner's instruction:\n${instruction}${hintLine}`,
    schema: LessonDraftSchema,
  });
  const draft = hint?.category ? { ...raw, category: hint.category } : raw;
  return withGroundingQuestions(draft, instruction, profile);
}

// Anything the model wrote that is not in the instruction or profile becomes an owner question.
export function withGroundingQuestions(draft: LessonDraft, instruction: string, profile: StallFile): LessonDraft {
  const extra = flagsAsQuestions(groundingFlags(draft, instruction, profile));
  return extra.length ? { ...draft, questionsForOwner: [...draft.questionsForOwner, ...extra] } : draft;
}

const CATEGORY_WORDS: [LessonCategory, RegExp][] = [
  ["hygiene", /mask|glove|apron|cap|hygiene|phone/i],
  ["pricing", /price|rm\s?\d|pay|cash|wallet/i],
  ["serving", /serve|cup|clip|plate|customer|dish/i],
  ["prep", /prep|cut|chop|wash.*(veg|chicken)|vegetable|chicken/i],
  ["cleaning", /clean|wash|dish/i],
];

// Mock: split the owner's text into short steps. It adds no facts of its own, and
// always asks the owner to check, because a real model would flag missing numbers.
function mockLesson(instruction: string, category?: LessonCategory): LessonDraft {
  const pieces = instruction
    .split(/[.!?。\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
  const steps = (pieces.length ? pieces : [instruction.trim() || "New lesson"]).map((p) => ({
    text: p.split(/\s+/).slice(0, 10).join(" "),
    icon: "📌",
  }));
  const questionsForOwner = ["(Mock mode, no AI key) Please check the steps and add any missing time, temperature, amount or price."];
  if (/\d/.test(instruction) === false && /(hot|cold|temperature|minute|hour|how (long|much))/i.test(instruction)) {
    questionsForOwner.push("What exact time, temperature or amount should staff use?");
  }
  return {
    title: steps[0].text.split(/\s+/).slice(0, 5).join(" "),
    category: category ?? CATEGORY_WORDS.find(([, re]) => re.test(instruction))?.[0] ?? "other",
    steps,
    questionsForOwner,
  };
}
