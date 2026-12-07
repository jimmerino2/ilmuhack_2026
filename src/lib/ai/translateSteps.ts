import { z } from "zod";
import type { Lang, StallFile } from "@/types";
import { languages, stallFile, starterLessons } from "../static";
import { chatJson, isMock } from "./provider";
import { systemPrompt } from "./prompts";

const TASK = (langName: string) => `Translate each text into ${langName} for kitchen staff who read it on a phone.
Keep dish names in Chinese + English exactly as on the menu (e.g. "滑雞 Sliced Chicken"); never translate them away.
Keep numbers and RM prices unchanged. Keep each item under 10 words, same order, same count.
Return JSON: {"translations": string[]}`;

// Translates a list of texts (publish passes [title, ...step texts]) into `lang`.
export async function translateSteps(
  texts: string[],
  lang: Lang,
  profile: StallFile = stallFile,
): Promise<string[]> {
  if (texts.length === 0) return [];
  if (isMock()) return mockTranslate(texts, lang);
  const langName = languages.find((l) => l.code === lang)?.label ?? lang;
  const schema = z.object({ translations: z.array(z.string().min(1)).length(texts.length) });
  const out = await chatJson({
    system: systemPrompt(TASK(langName), profile),
    user: JSON.stringify(texts),
    schema,
  });
  return out.translations;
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
