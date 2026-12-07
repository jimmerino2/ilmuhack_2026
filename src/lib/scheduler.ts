import { addDays, daysBetween } from "./dates";
import type { Briefing, BriefingReason, Lesson, Mistake, MistakeType, Pin, Worker } from "@/types";

// Pure: no I/O. API_SPEC §4.5. Pass whole collections; the function filters per worker.
export interface SchedulerContext {
  today: string;
  lessons: Lesson[];
  pins: Pin[];
  mistakes: Mistake[];
  briefings: Briefing[]; // today's briefing for this worker (if any) is ignored
  mistakeTypes: Pick<MistakeType, "id" | "lessonId">[];
}

export interface LessonPick {
  lessonId: string;
  reason: BriefingReason;
}

const STARTER_DAYS = 7;

// Returns null only when there is no published lesson at all.
export function pickLesson(worker: Worker, ctx: SchedulerContext): LessonPick | null {
  const published = new Map(
    ctx.lessons.filter((l) => l.status === "published").map((l) => [l.id, l]),
  );
  const isUsable = (id: string | undefined): id is string => !!id && published.has(id);

  // Newest first, so "last briefing" is element 0. Today's own briefing is excluded.
  const history = ctx.briefings
    .filter((b) => b.workerId === worker.id && b.date < ctx.today)
    .sort((a, b) => b.date.localeCompare(a.date));
  const last = history[0];

  // 1. A pin covering today.
  const pin = ctx.pins
    .filter((p) => p.dateFrom <= ctx.today && ctx.today <= p.dateTo && isUsable(p.lessonId))
    .sort((a, b) => b.dateFrom.localeCompare(a.dateFrom))[0];
  if (pin) return { lessonId: pin.lessonId, reason: "pin" };

  // 2. A confirmed mistake yesterday, or since their last briefing.
  const since = last?.date ?? addDays(ctx.today, -1);
  const mistake = ctx.mistakes
    .filter((m) => m.workerId === worker.id && m.confirmed && m.date >= since)
    .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))[0];
  if (mistake) {
    const lessonId = ctx.mistakeTypes.find((t) => t.id === mistake.mistakeTypeId)?.lessonId;
    if (isUsable(lessonId)) return { lessonId, reason: "mistake" };
  }

  // 3. They marked the last lesson "Don't understand": repeat it.
  if (last?.understood === false && isUsable(last.lessonId)) {
    return { lessonId: last.lessonId, reason: "dont_understand" };
  }

  // 4. First week: next starter lesson not yet completed.
  if (daysBetween(worker.startDate, ctx.today) < STARTER_DAYS) {
    const done = new Set(history.filter((b) => b.completedAt).map((b) => b.lessonId));
    const next = [...published.values()]
      .filter((l) => l.isStarter && !done.has(l.id))
      .sort((a, b) => (a.starterOrder ?? 99) - (b.starterOrder ?? 99))[0];
    if (next) return { lessonId: next.id, reason: "starter" };
  }

  // 5. Rotation: the published lesson this worker saw longest ago (never seen first).
  const lastSeen = new Map<string, string>();
  for (const b of history) if (!lastSeen.has(b.lessonId)) lastSeen.set(b.lessonId, b.date);
  const rotation = [...published.values()].sort((a, b) => {
    const da = lastSeen.get(a.id) ?? "";
    const db = lastSeen.get(b.id) ?? "";
    return da.localeCompare(db) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
  })[0];
  return rotation ? { lessonId: rotation.id, reason: "rotation" } : null;
}
