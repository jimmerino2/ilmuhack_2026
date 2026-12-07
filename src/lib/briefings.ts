import { nanoid } from "nanoid";
import { notFound, validation } from "./api";
import { today } from "./dates";
import { ensureTranslations, listLessons, requireLesson } from "./lessons";
import { speakableLesson } from "./speech";
import { pickLesson } from "./scheduler";
import * as store from "./store";
import { hygieneItems, mistakeTypes } from "./static";
import { computeStreak } from "./streak";
import { audioPath, briefingLink } from "./urls";
import { DEMO_TOKEN_PREFIX, isDemo } from "./demo";
import { waShareLink } from "./share";
import { ttsSupports } from "@/lib/ai/tts";
import type { Briefing, Worker } from "@/types";

export type BriefingStatus = "completed" | "started" | "sent" | "not_sent";

export function briefingStatus(b: Briefing | undefined): BriefingStatus {
  if (b?.completedAt) return "completed";
  if (b?.startedAt) return "started";
  if (b?.sentAt) return "sent";
  return "not_sent";
}

// The same briefing with the worker's answer and ticks removed. Save with store.upsert: update()
// cannot remove fields.
export function asUnread(b: Briefing): Briefing {
  const { startedAt, completedAt, understood, hygiene, ...unread } = b;
  void [startedAt, completedAt, understood, hygiene];
  return unread;
}

// PATCH /api/briefings/:id: the owner swaps today's lesson. A new lesson is unread by definition.
export async function changeBriefingLesson(briefingId: string, lessonId: string): Promise<Briefing> {
  const b = await store.getById("briefings", briefingId);
  if (!b) throw notFound("Briefing");
  if (b.date !== today()) throw validation("Only today's briefing can be changed");
  const lesson = await requireLesson(lessonId);
  if (lesson.status !== "published") throw validation("Publish the lesson first");
  if (b.lessonId === lessonId) return b;
  const worker = await store.getById("workers", b.workerId);
  if (worker) await ensureTranslations([{ lessonId, lang: worker.language }]);
  return store.upsert("briefings", { ...asUnread(b), lessonId, reason: "pin" });
}

// Serialises generate calls within one instance. Across instances, the natural briefing id
// (`${workerId}:${date}`) + insertIfAbsent keeps it to one briefing per worker per date.
let generateLock: Promise<unknown> = Promise.resolve();

// Idempotent: one briefing per active, opted-in worker per date. Existing ones are untouched.
export function generateBriefings(date: string = today()): Promise<Briefing[]> {
  const run = generateLock.then(() => doGenerate(date));
  generateLock = run.catch(() => undefined);
  return run;
}

async function doGenerate(date: string): Promise<Briefing[]> {
  const lessons = await listLessons(); // also seeds the starter lessons
  const [workers, pins, mistakes, briefings] = await Promise.all([
    store.getAll("workers"),
    store.getAll("pins"),
    store.getAll("mistakes"),
    store.getAll("briefings"),
  ]);
  for (const w of workers.filter((w) => w.active && w.optedIn)) {
    if (briefings.some((b) => b.workerId === w.id && b.date === date)) continue;
    const pick = pickLesson(w, { today: date, lessons, pins, mistakes, briefings, mistakeTypes });
    if (!pick) continue; // no published lesson yet
    // Natural key: if another instance generated this worker's briefing first, we get theirs.
    const { item } = await store.insertIfAbsent("briefings", {
      id: `${w.id}:${date}`,
      token: `${isDemo() ? DEMO_TOKEN_PREFIX : ""}${nanoid(24)}`,
      workerId: w.id,
      date,
      lessonId: pick.lessonId,
      reason: pick.reason,
    });
    briefings.push(item);
  }
  const today = briefings.filter((b) => b.date === date);
  // Lazy translation: each picked lesson gets the worker's language now if it lacks it.
  // Never fails the generate; a failed language falls back to English for that briefing.
  const langOf = new Map(workers.map((w) => [w.id, w.language]));
  await ensureTranslations(today.flatMap((b) => (langOf.has(b.workerId) ? [{ lessonId: b.lessonId, lang: langOf.get(b.workerId)! }] : [])));
  return today;
}

export async function listBriefings(date: string = today()) {
  const [briefings, workers, lessons] = await Promise.all([
    store.find("briefings", (b) => b.date === date),
    store.getAll("workers"),
    store.getAll("lessons"),
  ]);
  return briefings.map((b) => {
    const worker = workers.find((w) => w.id === b.workerId);
    const link = briefingLink(b.token);
    return {
    ...b,
    workerName: worker?.name ?? "(removed)",
    link,
    waShareLink: worker ? waShareLink(worker, link) : null,
    lessonTitle: lessons.find((l) => l.id === b.lessonId)?.title ?? "(removed)",
    status: briefingStatus(b),
    };
  });
}

async function requireByToken(token: string): Promise<{ briefing: Briefing; worker: Worker }> {
  const briefing = (await store.find("briefings", (b) => b.token === token))[0];
  const worker = briefing && (await store.getById("workers", briefing.workerId));
  if (!briefing || !worker) throw notFound("Briefing");
  return { briefing, worker };
}


// Only this briefing's worker and lesson are returned: a token must never expose anyone else's data.
export async function workerView(token: string) {
  const { briefing, worker } = await requireByToken(token);
  const lesson = speakableLesson(await requireLesson(briefing.lessonId), worker.language);
  const [mistakes, checks] = await Promise.all([store.getAll("mistakes"), store.getAll("closing-checks")]);
  const v = lesson.updatedAt ?? lesson.createdAt;
  return {
    worker: { name: worker.name, language: worker.language },
    date: briefing.date,
    hygiene: hygieneItems.map((h) => ({
      id: h.id,
      label: h.labels[worker.language] ?? h.labels.en,
      icon: h.icon,
      ticked: briefing.hygiene?.[h.id] ?? false,
    })),
    lesson: {
      id: lesson.id,
      title: lesson.title,
      speak: lesson.speak,
      steps: lesson.steps.map((s) => ({
        stepNo: s.stepNo,
        text: s.text,
        icon: s.icon ?? null,
        imageUrl: s.imageUrl ?? null,
        // Real TTS clip, or null when no provider speaks this language: then the page uses `speak`
        // with the browser's speechSynthesis.
        audioUrl: ttsSupports(worker.language) ? audioPath(lesson.id, s.stepNo, worker.language, v) : null,
        speak: s.speak,
      })),
    },
    streak: computeStreak(worker, mistakes, checks, today()),
    status: {
      startedAt: briefing.startedAt ?? null,
      completedAt: briefing.completedAt ?? null,
      understood: briefing.understood ?? null,
    },
  };
}

export async function startBriefing(token: string): Promise<Briefing> {
  const { briefing } = await requireByToken(token);
  if (briefing.startedAt) return briefing; // idempotent: the first tap wins
  return (await store.update("briefings", briefing.id, { startedAt: new Date().toISOString() }))!;
}

export async function setHygiene(token: string, items: Record<string, boolean>): Promise<Briefing> {
  const { briefing } = await requireByToken(token);
  const known = new Set(hygieneItems.map((h) => h.id));
  const bad = Object.keys(items).filter((k) => !known.has(k));
  if (bad.length) throw validation(`Unknown hygiene item: ${bad.join(", ")}`);
  // Merged inside the store's atomic update, so fast ticks hitting different instances all stick.
  return (await store.update("briefings", briefing.id, { hygiene: items }, { mergeKeys: ["hygiene"] }))!;
}

// Short UI strings for the reply after Understand / Don't understand.
const STREAK_MSG: Record<string, (n: number) => string> = {
  en: (n) => `🔥 ${n} day${n === 1 ? "" : "s"} without a mistake!`,
  ms: (n) => `🔥 ${n} hari tanpa kesilapan!`,
  zh: (n) => `🔥 已連續 ${n} 天沒有錯誤！`,
  bn: (n) => `🔥 ${n} দিন কোনো ভুল নেই!`,
  ne: (n) => `🔥 ${n} दिन कुनै गल्ती भएन!`,
  my: (n) => `🔥 အမှားမရှိတာ ${n} ရက်ရှိပြီ!`,
  id: (n) => `🔥 ${n} hari tanpa kesalahan!`,
};
const REPEAT_MSG: Record<string, string> = {
  en: "OK, we will go over this lesson again tomorrow. 👍",
  ms: "Baik, kita ulang pelajaran ini esok. 👍",
  zh: "好的，明天我們再練習一次。👍",
  bn: "ঠিক আছে, কাল আমরা আবার এই পাঠটি দেখব। 👍",
  ne: "ठिक छ, भोलि फेरि यो पाठ दोहोर्याउँछौं। 👍",
  my: "ကောင်းပါပြီ၊ မနက်ဖြန် ဒီသင်ခန်းစာကို ထပ်လေ့လာမယ်။ 👍",
  id: "Baik, kita ulangi pelajaran ini besok. 👍",
};

// The ONE "understood" function. Called by POST /api/b/:token/understood and the WhatsApp webhook.
export async function markUnderstood(
  token: string,
  understood: boolean,
): Promise<{ streak: number; message: string }> {
  const { briefing, worker } = await requireByToken(token);
  const now = new Date().toISOString();
  await store.update("briefings", briefing.id, {
    understood,
    completedAt: briefing.completedAt ?? now,
    startedAt: briefing.startedAt ?? now,
  });
  const [mistakes, checks] = await Promise.all([store.getAll("mistakes"), store.getAll("closing-checks")]);
  const streak = computeStreak(worker, mistakes, checks, today());
  const message = understood
    ? (STREAK_MSG[worker.language] ?? STREAK_MSG.en)(streak)
    : (REPEAT_MSG[worker.language] ?? REPEAT_MSG.en);
  return { streak, message };
}

// The briefing the webhook acts on when a worker taps a button.
export async function todaysBriefingFor(workerId: string, date: string = today()): Promise<Briefing | undefined> {
  return (await store.find("briefings", (b) => b.workerId === workerId && b.date === date))[0];
}
