// Browser speech (window.speechSynthesis) needs the text and a BCP-47 language tag.
// We have no paid TTS, so every lesson title and step carries `speak`; real TTS (audioUrl) is optional.
import type { Lang, Lesson, LessonStep } from "@/types";

export const SPEECH_LANG: Record<Lang, string> = {
  en: "en-US",
  ms: "ms-MY",
  zh: "zh-CN",
  bn: "bn-BD",
  ne: "ne-NP",
  my: "my-MM",
  id: "id-ID",
};

// Lessons are written (and stored untranslated) in English: starters are English, and the AI
// writes steps from English prompts. A missing translation falls back to this text.
export const SOURCE_LANG: Lang = "en";

export interface Speak {
  text: string;
  lang: string; // BCP-47
}

export const speakAs = (text: string, lang: Lang): Speak => ({ text, lang: SPEECH_LANG[lang] ?? SPEECH_LANG.en });

export type SpeakableStep = LessonStep & { speak: Speak };
export type SpeakableLesson = Omit<Lesson, "steps"> & { speak: Speak; steps: SpeakableStep[] };

// The lesson as shown in `lang` (source text where a translation is missing), with `speak` on the
// title and every step. `speak.lang` follows the text actually shown, so a fallback to English is
// spoken with an English voice, not a Bengali one.
export function speakableLesson(lesson: Lesson, lang: Lang = SOURCE_LANG): SpeakableLesson {
  const pick = (translated: string | undefined, source: string): [string, Lang] =>
    translated ? [translated, lang] : [source, SOURCE_LANG];
  const [title, titleLang] = pick(lesson.titleTranslations[lang], lesson.title);
  return {
    ...lesson,
    title,
    speak: speakAs(title, titleLang),
    steps: lesson.steps.map((s) => {
      const [text, textLang] = pick(s.translations[lang], s.text);
      return { ...s, text, speak: speakAs(text, textLang) };
    }),
  };
}
