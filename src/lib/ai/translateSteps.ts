import { z } from "zod";
import type { Lang, StallFile } from "@/types";
import { languages, stallFile, starterLessons } from "../static";
import { chatJson, isMock } from "./provider";
import { systemPrompt } from "./prompts";
import { canonicalDish, findDishMentions, protectedTerms, repairTranslation, translationProblems } from "./dishNames";

const TASK = (langName: string) => `Translate each text into ${langName} for kitchen staff who read it on a phone.
Keep dish names in Chinese + English exactly as on the menu; never translate them away. A menu dish is written
with BOTH its names, e.g. "怡保滑雞飯 Ipoh Chicken Rice"; words like "滑雞 Sliced Chicken" are kept as written.
Keep numbers and RM prices unchanged. Keep each item under 10 words, same order, same count.
Translate a title as a title: don't add verbs or words that aren't in it.
Return JSON: {"translations": string[]}`;

// Translates a list of texts (publish passes [title, ...step texts]) into `lang`.
// Post-check: every dish in a source text must appear in its translation with both menu names
// exactly ("怡保滑雞飯 Ipoh Chicken Rice"), and every other protected term verbatim. One failed check
// triggers chatJson's single retry (with the names spelled out). If a name is still wrong after
// that, the translation is repaired deterministically from stall.json (the missing name is added
// next to the other one, or the pair appended), so the worker keeps their language.
export async function translateSteps(
  texts: string[],
  lang: Lang,
  profile: StallFile = stallFile,
): Promise<string[]> {
  if (texts.length === 0) return [];
  if (isMock()) return mockTranslate(texts, lang);
  const langName = languages.find((l) => l.code === lang)?.label ?? lang;
  const mustKeep = [
    ...new Set(texts.flatMap((t) => [...protectedTerms(t, profile.menu), ...findDishMentions(t, profile.menu).map((m) => canonicalDish(m.dish))])),
  ];
  const keepLine = mustKeep.length ? `\nThese must appear exactly as written: ${mustKeep.map((t) => `"${t}"`).join(", ")}` : "";
  const schema = z.object({ translations: z.array(z.string().min(1)).length(texts.length) });
  const problems = (out: string[]) =>
    texts.map((t, i) => ({ i, missing: translationProblems(t, out[i], profile.menu) })).filter((p) => p.missing.length);

  const out = (
      await chatJson({
        label: "translateSteps",
        system: systemPrompt(TASK(langName), profile),
        user: JSON.stringify(texts) + keepLine,
        schema,
        check: (v) => {
          const bad = problems(v.translations);
          return bad.length
            ? `Dish names changed. Keep exactly: ${bad.map((b) => `item ${b.i + 1}: ${b.missing.join(", ")}`).join("; ")}`
            : null;
        },
        returnOnCheckFailure: true,
      })
    ).translations;
  const bad = problems(out);
  if (bad.length) {
    console.warn(`[ai] translateSteps(${lang}): dish names still wrong after retry; repairing items ${bad.map((b) => b.i + 1).join(", ")} from the menu`);
    for (const b of bad) out[b.i] = repairTranslation(texts[b.i], out[b.i], profile.menu);
  }
  return out;
}

// Mock: reuse hand-written starter translations when the text matches; otherwise tag the
// text with the language so the frontend can see which language was requested.
const known = new Map<string, Partial<Record<Lang, string>>>();
for (const l of starterLessons) {
  known.set(l.title, l.titleTranslations);
  for (const s of l.steps) known.set(s.text, s.translations);
}

function mockTranslate(texts: string[], lang: Lang): string[] {
  return texts.map((t) => known.get(t)?.[lang] ?? (lang === "en" ? t : `[${lang}] ${t}`));
}
