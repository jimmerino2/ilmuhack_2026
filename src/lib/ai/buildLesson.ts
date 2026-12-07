import type { Lang, LessonCategory, StallFile } from "@/types";
import { languages, stallFile } from "../static";
import { isMock, chatJson } from "./provider";
import { systemPrompt } from "./prompts";
import { BuildLessonSchema, type LessonDraft } from "./schemas";
import { flagsAsQuestions, groundingFlags } from "./grounding";
import { withSelfCheck } from "./groundingCheck";
import { canonicalizeDishes, dishProblems, repairTranslation, translationProblems } from "./dishNames";

// Steps are always written in English: it's the source every worker translation is made from,
// and `speak` assumes untranslated text is English. The owner reads Chinese, so the model also
// returns a Traditional Chinese copy (stored as translations.zh). sourceLang records the language
// the owner actually wrote the instruction in.
const TASK = `You turn the owner's instruction into ONE short training lesson for foreign kitchen/serving staff.
The instruction may be in English, Chinese, Malay or a mix.
Write "title" and every step "text" in ENGLISH, whatever language the instruction is in.
Also write the same title and steps in Traditional Chinese (as on the menu) for the owner: "title_zh", "text_zh".
When a step mentions a menu dish, write BOTH its names exactly as on the menu, e.g. "怡保滑雞飯 Ipoh Chicken Rice".
"source_lang": the language the instruction is written in, one of: ${languages.map((l) => l.code).join(", ")}.
Return JSON: {"title": string, "title_zh": string, "category": "hygiene"|"serving"|"prep"|"cleaning"|"pricing"|"other",
"steps": [{"text": string, "text_zh": string, "icon": one emoji}], "questions_for_owner": string[], "source_lang": string}
Ask in questions_for_owner only about facts the lesson needs that are NOT already in the Stall Profile
or the instruction (e.g. the profile already says staff tell the owner cash or e-wallet: don't ask that).`;

const HAN = /\p{Script=Han}/gu;
const hanShare = (s: string) => (s.match(HAN)?.length ?? 0) / Math.max(1, s.replace(/\s/g, "").length);

// Cheap fallback when the model's source_lang is missing or not one of ours.
export function detectSourceLang(text: string): Lang {
  return hanShare(text) > 0.3 ? "zh" : "en";
}

const LANG_CODES = new Set<string>(languages.map((l) => l.code));
const asLang = (v: string | undefined, instruction: string): Lang =>
  v && LANG_CODES.has(v.toLowerCase()) ? (v.toLowerCase() as Lang) : detectSourceLang(instruction);

// Dish names in the English text: every menu dish mentioned needs both exact names.
export function dishNameProblems(d: LessonDraft): string | null {
  const bad = [d.title, ...d.steps.map((s) => s.text)].flatMap((t, i) =>
    dishProblems(t).map((dish) => `${i === 0 ? "title" : `step ${i}`}: write "${dish}"`),
  );
  return bad.length ? `Menu dishes need both names exactly as on the menu. ${bad.join("; ")}` : null;
}

// Problems that justify the one retry: Chinese left in the English text (beyond dish names),
// incomplete dish names in English, or a dish name lost in the Chinese copy.
export function lessonLanguageProblems(d: LessonDraft): string | null {
  const notEnglish = [d.title, ...d.steps.map((s) => s.text)].filter((t) => hanShare(t) > 0.3);
  if (notEnglish.length) return `"title" and "text" must be English: ${notEnglish.map((t) => `"${t}"`).join(", ")}`;
  const dishes = dishNameProblems(d);
  if (dishes) return dishes;
  const lost = d.steps.flatMap((s, i) => (s.textZh ? translationProblems(s.text, s.textZh).map((t) => `step ${i + 1}: ${t}`) : []));
  return lost.length ? `Keep dish names exactly in text_zh: ${lost.join("; ")}` : null;
}

// Deterministic last resort after the retry: rewrite dish mentions in the English from stall.json,
// then repair the Chinese copy against it. Steps are never dropped.
export function fixDishNames(d: LessonDraft): LessonDraft {
  const title = canonicalizeDishes(d.title);
  return {
    ...d,
    title,
    ...(d.titleZh && { titleZh: repairTranslation(title, d.titleZh) }),
    steps: d.steps.map((s) => {
      const text = canonicalizeDishes(s.text);
      return { ...s, text, ...(s.textZh && { textZh: repairTranslation(text, s.textZh) }) };
    }),
  };
}

export async function buildLesson(
  instruction: string,
  profile: StallFile = stallFile,
  hint?: { category?: LessonCategory },
): Promise<LessonDraft & { sourceLang: Lang }> {
  if (isMock()) return mockLesson(instruction, hint?.category);
  const hintLine = hint?.category ? `\nCategory (set by owner): ${hint.category}` : "";
  const raw = await chatJson({
    label: "buildLesson",
    system: systemPrompt(TASK, profile),
    user: `Owner's instruction:\n${instruction}${hintLine}`,
    schema: BuildLessonSchema,
    check: lessonLanguageProblems,
    returnOnCheckFailure: true, // dish names are then fixed deterministically; the owner reviews the draft anyway
  });
  const fixed = fixDishNames(hint?.category ? { ...raw, category: hint.category } : raw);
  // Menu upkeep is not part of a lesson; the prompt says so, but the model still asks.
  const draft = { ...fixed, questionsForOwner: fixed.questionsForOwner.filter((q) => !/\bmenu\b/i.test(q)) };
  const grounded = await withSelfCheck(withGroundingQuestions(draft, instruction, profile), instruction, profile);
  return { ...grounded, sourceLang: asLang(raw.sourceLang, instruction) };
}

// Anything the model wrote that is not in the instruction or profile becomes an owner question.
// Only the English text is checked: the Chinese copy is a translation of it.
export function withGroundingQuestions<D extends LessonDraft>(draft: D, instruction: string, profile: StallFile): D {
  const extra = flagsAsQuestions(groundingFlags(draft, instruction, profile));
  return extra.length ? { ...draft, questionsForOwner: [...draft.questionsForOwner, ...extra] } : draft;
}

const CATEGORY_WORDS: [LessonCategory, RegExp][] = [
  ["hygiene", /mask|glove|apron|cap|hygiene|phone|口罩|手套|圍裙|帽/i],
  ["pricing", /price|rm\s?\d|pay|cash|wallet|價|錢/i],
  ["serving", /serve|cup|clip|plate|customer|dish|杯|夾|盤|客/i],
  ["prep", /prep|cut|chop|wash.*(veg|chicken)|vegetable|chicken|切|洗菜/i],
  ["cleaning", /clean|wash|dish|清潔|洗/i],
];

// Mock: split the owner's text into short steps. It adds no facts of its own, and always asks the
// owner to check. It can't translate, so a Chinese instruction gives "[en] …" placeholder English
// with the original as the Chinese copy (and vice versa), the same "[xx]" tag mock translations use.
function mockLesson(instruction: string, category?: LessonCategory): LessonDraft & { sourceLang: Lang } {
  const sourceLang = detectSourceLang(instruction);
  const pieces = instruction
    .split(/[.!?。！？\n;；]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
  const steps = (pieces.length ? pieces : [instruction.trim() || "New lesson"]).map((p) => {
    const short = sourceLang === "zh" ? p : p.split(/\s+/).slice(0, 10).join(" ");
    return sourceLang === "zh"
      ? { text: `[en] ${short}`, textZh: short, icon: "📌" }
      : { text: short, textZh: `[zh] ${short}`, icon: "📌" };
  });
  const questionsForOwner = ["(Mock mode, no AI key) Please check the steps and add any missing time, temperature, amount or price."];
  if (/\d/.test(instruction) === false && /(hot|cold|temperature|minute|hour|how (long|much))/i.test(instruction)) {
    questionsForOwner.push("What exact time, temperature or amount should staff use?");
  }
  const title = sourceLang === "zh" ? steps[0].text : steps[0].text.split(/\s+/).slice(0, 5).join(" ");
  return {
    title,
    titleZh: sourceLang === "zh" ? steps[0].textZh : `[zh] ${title}`,
    category: category ?? CATEGORY_WORDS.find(([, re]) => re.test(instruction))?.[0] ?? "other",
    steps,
    questionsForOwner,
    sourceLang,
  };
}
