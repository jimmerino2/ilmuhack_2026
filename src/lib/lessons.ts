import { nanoid } from "nanoid";
import { ApiError, notFound, validation } from "./api";
import { nowIso } from "./dates";
import * as store from "./store";
import { isDemo } from "./demo";
import { getStallFile } from "./stall";
import { mistakeTypes, starterLessons } from "./static";
import { buildLesson } from "@/lib/ai/buildLesson";
import { translateSteps } from "@/lib/ai/translateSteps";
import { isMock } from "@/lib/ai/provider";
import { SOURCE_LANG } from "./speech";
import { buildStarterLessons } from "@/lib/ai/buildStarterLessons";
import { reviseLesson, type OwnerAnswer } from "@/lib/ai/reviseLesson";
import { answeredOnly, mergeAnsweredLesson } from "./lessonAnswers";
import type { Lang, Lesson, LessonCategory } from "@/types";

// Starter lessons live in data/static (read-only) but must be editable and visible to the
// scheduler, so they are copied into the store ONCE: only when the lessons collection is
// empty. After that a deleted starter stays deleted.
const seeding = new Map<boolean, Promise<void>>(); // keyed by isDemo()
export function seedStarters(): Promise<void> {
  const demo = isDemo();
  const running = seeding.get(demo);
  if (running) return running;
  const run = (async () => {
    if ((await store.getAll("lessons")).length > 0) return;
    // insertIfAbsent: two instances seeding at once must not fail on each other's rows.
    for (const l of starterLessons) await store.insertIfAbsent("lessons", l);
  })().finally(() => {
    seeding.delete(demo);
  });
  seeding.set(demo, run);
  return run;
}

// Starters first in track order (starterOrder ascending), then everything else by createdAt
// ascending, then id so ties are stable.
export function compareLessons(a: Lesson, b: Lesson): number {
  const oa = a.starterOrder ?? Number.POSITIVE_INFINITY;
  const ob = b.starterOrder ?? Number.POSITIVE_INFINITY;
  if (oa !== ob) return oa < ob ? -1 : 1;
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

export async function listLessons(status?: Lesson["status"]): Promise<Lesson[]> {
  await seedStarters();
  const all = await store.getAll("lessons");
  return (status ? all.filter((l) => l.status === status) : all).sort(compareLessons);
}

export async function requireLesson(id: string): Promise<Lesson> {
  await seedStarters();
  const lesson = await store.getById("lessons", id);
  if (!lesson) throw notFound("Lesson");
  return lesson;
}

// The lesson with title and step text swapped to `lang` (falls back to the source text).
export function localizeLesson(lesson: Lesson, lang: Lang): Lesson {
  return {
    ...lesson,
    title: lesson.titleTranslations[lang] ?? lesson.title,
    steps: lesson.steps.map((s) => ({ ...s, text: s.translations[lang] ?? s.text })),
  };
}

function checkMistakeType(id: string | undefined) {
  if (id && !mistakeTypes.some((t) => t.id === id)) throw validation(`Unknown mistakeTypeId: ${id}`);
}

// Always a draft: the owner must publish (AGENTS.md AI rules).
export async function generateLesson(
  text: string,
  opts: { category?: LessonCategory; mistakeTypeId?: string } = {},
): Promise<Lesson> {
  checkMistakeType(opts.mistakeTypeId);
  await seedStarters(); // a first-ever draft must not make the collection non-empty before seeding
  const draft = await buildLesson(text, await getStallFile(), { category: opts.category });
  const now = nowIso();
  return store.insert("lessons", {
    id: `l_${nanoid(10)}`,
    title: draft.title,
    // English title/steps + the owner's Chinese copy from the same call.
    titleTranslations: draft.titleZh ? { zh: draft.titleZh } : {},
    category: draft.category,
    sourceText: text,
    sourceLang: draft.sourceLang,
    status: "draft",
    isStarter: false,
    mistakeTypeId: opts.mistakeTypeId,
    steps: draft.steps.map((s, i) => ({ stepNo: i + 1, text: s.text, icon: s.icon, translations: s.textZh ? { zh: s.textZh } : {} })),
    questionsForOwner: draft.questionsForOwner,
    createdAt: now,
    updatedAt: now,
  });
}

export async function patchLesson(
  id: string,
  patch: {
    title?: string;
    steps?: { text: string; icon?: string; imageUrl?: string }[];
    category?: LessonCategory;
    mistakeTypeId?: string;
  },
): Promise<Lesson> {
  const lesson = await requireLesson(id);
  checkMistakeType(patch.mistakeTypeId);
  const textChanged = patch.title !== undefined || patch.steps !== undefined;

  const next: Partial<Lesson> = { updatedAt: nowIso() };
  if (patch.category) next.category = patch.category;
  if (patch.mistakeTypeId) next.mistakeTypeId = patch.mistakeTypeId;
  if (patch.title !== undefined) {
    next.title = patch.title;
    next.titleTranslations = {};
  }
  if (patch.steps) {
    // Keep a translation only for steps whose text is unchanged at the same position.
    next.steps = patch.steps.map((s, i) => ({
      stepNo: i + 1,
      text: s.text,
      icon: s.icon,
      imageUrl: s.imageUrl,
      translations: lesson.steps[i]?.text === s.text ? lesson.steps[i].translations : {},
    }));
  }
  let saved = (await store.update("lessons", id, next))!;
  // Published lessons must not show stale translations to workers.
  if (textChanged && saved.status === "published") saved = await translateLesson(saved);
  return saved;
}

export async function activeWorkerLanguages(): Promise<Lang[]> {
  const workers = await store.find("workers", (w) => w.active);
  return [...new Set(workers.map((w) => w.language))];
}

// Mock translations look like "[bn] Wear your mask." Treat them as missing, so lessons
// translated before an LLM key existed get a real translation as soon as one is set.
const isMockTranslation = (t: string | undefined, lang: Lang) => !!t && t.startsWith(`[${lang}] `);
const has = (t: string | undefined, lang: Lang) => !!t && !isMockTranslation(t, lang);

// True when the title or any step lacks a (real) translation in `lang`. English is the source.
export function needsTranslation(lesson: Lesson, lang: Lang): boolean {
  if (lang === SOURCE_LANG) return false;
  return !has(lesson.titleTranslations[lang], lang) || lesson.steps.some((s) => !has(s.translations[lang], lang));
}

// Translates title + steps into one language and saves it in one atomic update. Each step's
// translation is guarded by its text ($if), and the whole patch by the title, so a translation is
// never written onto text the owner changed meanwhile. Concurrent translations into other
// languages don't overwrite each other (deep merge). Returns the saved lesson.
async function translateInto(lesson: Lesson, lang: Lang): Promise<Lesson> {
  const out = await translateSteps([lesson.title, ...lesson.steps.map((s) => s.text)], lang, await getStallFile());
  const saved = await store.update(
    "lessons",
    lesson.id,
    {
      $if: { title: lesson.title },
      titleTranslations: { [lang]: out[0] },
      steps: lesson.steps.map((s, i) => ({ $if: { text: s.text }, translations: { [lang]: out[i + 1] } })),
    } as unknown as Partial<Lesson>,
    { mergeKeys: ["titleTranslations", "steps"] },
  );
  if (!saved) throw notFound("Lesson");
  // The $if guard skipped the save because the owner changed the title meanwhile.
  if (saved.title !== lesson.title) throw new Error("lesson changed during translation; not saved");
  return saved;
}

export interface TranslateResult {
  lesson: Lesson;
  translated: Lang[];
  skipped: Lang[]; // already translated (or English, the source)
  failed: { lang: Lang; error: string }[];
}

// Translates into each language in parallel. With force, re-translates languages that already
// have one; otherwise only the missing ones. Failures are collected, not thrown.
export async function translateLessonTo(id: string, langs: Lang[], opts: { force?: boolean } = {}): Promise<TranslateResult> {
  const lesson = await requireLesson(id);
  const todo = langs.filter((l) => l !== SOURCE_LANG && (opts.force || needsTranslation(lesson, l)));
  const skipped = langs.filter((l) => !todo.includes(l));
  const results = await Promise.allSettled(todo.map((l) => translateInto(lesson, l)));
  const failed: TranslateResult["failed"] = [];
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      failed.push({ lang: todo[i], error: r.reason instanceof Error ? r.reason.message : String(r.reason) });
      console.error(`[translate] ${id} -> ${todo[i]} failed:`, r.reason);
    }
  });
  return {
    lesson: todo.length ? await requireLesson(id) : lesson,
    translated: todo.filter((_, i) => results[i].status === "fulfilled"),
    skipped,
    failed,
  };
}

// Publish and edits of published lessons: (re)translate into every active worker language.
// A failure here still fails the request, because the owner is waiting and can retry.
async function translateLesson(lesson: Lesson): Promise<Lesson> {
  const r = await translateLessonTo(lesson.id, await activeWorkerLanguages(), { force: true });
  if (r.failed.length) throw new ApiError("AI_ERROR", `Translation failed for ${r.failed.map((f) => f.lang).join(", ")}. Try again.`, 502);
  return r.lesson;
}

// briefings/generate: translate only what's missing, and only with a real LLM. In mock mode
// nothing is written, so fake "[bn] …" text never lands on a lesson. Never throws: on failure the
// worker sees the English source for that briefing.
export async function ensureTranslations(pairs: { lessonId: string; lang: Lang }[]): Promise<void> {
  if (isMock()) return;
  const byLesson = new Map<string, Set<Lang>>();
  for (const p of pairs) if (p.lang !== SOURCE_LANG) byLesson.set(p.lessonId, (byLesson.get(p.lessonId) ?? new Set()).add(p.lang));
  await Promise.all(
    [...byLesson].map(async ([lessonId, langs]) => {
      try {
        const r = await translateLessonTo(lessonId, [...langs]);
        for (const f of r.failed) console.warn(`[generate] ${lessonId}: no ${f.lang} translation (${f.error}); briefing falls back to English`);
      } catch (e) {
        console.warn(`[generate] ${lessonId}: translation skipped (${e instanceof Error ? e.message : e}); English fallback`);
      }
    }),
  );
}

export async function publishLesson(id: string): Promise<Lesson> {
  const lesson = await requireLesson(id);
  const translated = await translateLesson(lesson);
  return (await store.update("lessons", id, { status: "published", updatedAt: nowIso() }))
    ?? translated;
}

export async function deleteLesson(id: string): Promise<{ deleted: true }> {
  await requireLesson(id);
  await store.remove("lessons", id);
  // A pin to a deleted lesson would break the scheduler.
  for (const p of await store.find("pins", (p) => p.lessonId === id)) await store.remove("pins", p.id);
  return { deleted: true };
}


// POST /api/onboarding/starter-lessons: up to `count` starter lessons from the saved profile, as
// DRAFTS (they don't reach workers until published). Each call adds new drafts.
export async function generateStarterDrafts(count = 6): Promise<Lesson[]> {
  await seedStarters();
  const drafts = await buildStarterLessons(await getStallFile(), count);
  const now = nowIso();
  const out: Lesson[] = [];
  for (const [i, d] of drafts.entries()) {
    out.push(
      await store.insert("lessons", {
        id: `l_${nanoid(10)}`,
        title: d.title,
        titleTranslations: d.titleZh ? { zh: d.titleZh } : {},
        category: d.category,
        sourceText: "Generated from the Stall Profile (starter track).",
        sourceLang: "en",
        status: "draft",
        isStarter: true,
        starterOrder: i + 1,
        steps: d.steps.map((s, n) => ({ stepNo: n + 1, text: s.text, icon: s.icon, translations: s.textZh ? { zh: s.textZh } : {} })),
        questionsForOwner: d.questionsForOwner,
        createdAt: now,
        updatedAt: now,
      }),
    );
  }
  return out;
}

// POST /api/lessons/:id/answer: regenerate with the owner's answers; the result is a draft again.
// `reply` is one spoken or typed message that answers any of the questions or asks for changes.
export async function answerLesson(id: string, input: { answers: OwnerAnswer[] } | { reply: string }): Promise<Lesson> {
  const lesson = await requireLesson(id);
  const free = "reply" in input;
  // The label stays generic: it is saved in sourceText, and numbers quoted from old questions
  // would then count as facts the owner gave.
  const answered = answeredOnly(free ? [{ question: "Owner's reply", answer: input.reply }] : input.answers);
  if (answered.length === 0) throw validation("Give at least one non-empty answer");
  const draft = await reviseLesson(lesson, answered, await getStallFile());
  const patch = mergeAnsweredLesson(lesson, answered, draft, nowIso(), { openFromDraft: free });
  return (await store.update("lessons", id, patch))!;
}
