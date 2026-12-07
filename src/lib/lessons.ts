import { nanoid } from "nanoid";
import { notFound, validation } from "./api";
import { nowIso } from "./dates";
import * as store from "./store";
import { getStallFile } from "./stall";
import { mistakeTypes, starterLessons } from "./static";
import { buildLesson } from "@/lib/ai/buildLesson";
import { translateSteps } from "@/lib/ai/translateSteps";
import { buildStarterLessons } from "@/lib/ai/buildStarterLessons";
import { reviseLesson, type OwnerAnswer } from "@/lib/ai/reviseLesson";
import { answeredOnly, mergeAnsweredLesson } from "./lessonAnswers";
import type { Lang, Lesson, LessonCategory } from "@/types";

// Starter lessons live in data/static (read-only) but must be editable and visible to the
// scheduler, so they are copied into the store ONCE: only when the lessons collection is
// empty. After that a deleted starter stays deleted.
let seeding: Promise<void> | undefined;
export function seedStarters(): Promise<void> {
  seeding ??= (async () => {
    if ((await store.getAll("lessons")).length > 0) return;
    // insertIfAbsent: two instances seeding at once must not fail on each other's rows.
    for (const l of starterLessons) await store.insertIfAbsent("lessons", l);
  })().finally(() => {
    seeding = undefined;
  });
  return seeding;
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
    titleTranslations: {},
    category: draft.category,
    sourceText: text,
    status: "draft",
    isStarter: false,
    mistakeTypeId: opts.mistakeTypeId,
    steps: draft.steps.map((s, i) => ({ stepNo: i + 1, text: s.text, icon: s.icon, translations: {} })),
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

async function workerLanguages(): Promise<Lang[]> {
  const workers = await store.find("workers", (w) => w.active);
  return [...new Set<Lang>(["en", ...workers.map((w) => w.language)])];
}

// Translates the title and every step into each active worker's language (+ English).
async function translateLesson(lesson: Lesson): Promise<Lesson> {
  const profile = await getStallFile();
  const langs = await workerLanguages();
  const texts = [lesson.title, ...lesson.steps.map((s) => s.text)];
  const results = await Promise.all(
    langs.map(async (lang) => [lang, await translateSteps(texts, lang, profile)] as const),
  );
  const titleTranslations = { ...lesson.titleTranslations };
  const steps = lesson.steps.map((s) => ({ ...s, translations: { ...s.translations } }));
  for (const [lang, out] of results) {
    titleTranslations[lang] = out[0];
    steps.forEach((s, i) => {
      s.translations[lang] = out[i + 1];
    });
  }
  return (await store.update("lessons", lesson.id, { titleTranslations, steps }))!;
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
        titleTranslations: {},
        category: d.category,
        sourceText: "Generated from the Stall Profile (starter track).",
        status: "draft",
        isStarter: true,
        starterOrder: i + 1,
        steps: d.steps.map((s, n) => ({ stepNo: n + 1, text: s.text, icon: s.icon, translations: {} })),
        questionsForOwner: d.questionsForOwner,
        createdAt: now,
        updatedAt: now,
      }),
    );
  }
  return out;
}

// POST /api/lessons/:id/answer: regenerate with the owner's answers; the result is a draft again.
export async function answerLesson(id: string, answers: OwnerAnswer[]): Promise<Lesson> {
  const lesson = await requireLesson(id);
  const answered = answeredOnly(answers);
  if (answered.length === 0) throw validation("Give at least one non-empty answer");
  const draft = await reviseLesson(lesson, answered, await getStallFile());
  return (await store.update("lessons", id, mergeAnsweredLesson(lesson, answered, draft, nowIso())))!;
}
