import { z } from "zod";
import type { Lang, StallFile } from "@/types";
import { languages, stallFile, starterLessons } from "../static";
import { chatJson, isMock } from "./provider";
import { systemPrompt } from "./prompts";
import { missingTerms, protectedTerms } from "./dishNames";

const TASK = (langName: string) => `Translate each text into ${langName} for kitchen staff who read it on a phone.
Keep dish names in Chinese + English exactly as on the menu (e.g. "滑雞 Sliced Chicken"); never translate them away.
Keep numbers and RM prices unchanged. Keep each item under 10 words, same order, same count.
Translate a title as a title: don't add verbs or words that aren't in it.
Return JSON: {"translations": string[]}`;

// Translates a list of texts (publish passes [title, ...step texts]) into `lang`.
// Post-check: every dish name in a source text must appear verbatim in its translation.
// One failed check triggers chatJson's single retry (with the missing names spelled out).
// If a name is still missing after that, that item falls back to the source text: a worker
// sees the original wording rather than a wrong dish name.
export async function translateSteps(
  texts: string[],
  lang: Lang,
  profile: StallFile = stallFile,
): Promise<string[]> {
  if (texts.length === 0) return [];
  if (isMock()) return mockTranslate(texts, lang);
  const langName = languages.find((l) => l.code === lang)?.label ?? lang;
  const mustKeep = [...new Set(texts.flatMap((t) => protectedTerms(t, profile.menu)))];
  const keepLine = mustKeep.length ? `\nThese must appear exactly as written: ${mustKeep.map((t) => `"${t}"`).join(", ")}` : "";
  const schema = z.object({ translations: z.array(z.string().min(1)).length(texts.length) });
  const problems = (out: string[]) =>
    texts.map((t, i) => ({ i, missing: missingTerms(t, out[i], profile.menu) })).filter((p) => p.missing.length);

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
    console.warn(`[ai] translateSteps(${lang}): dish names still missing after retry; using source text for items ${bad.map((b) => b.i + 1).join(", ")}`);
    for (const b of bad) out[b.i] = texts[b.i];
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
