import { addDays, daysBetween } from "./dates";
import type { Briefing, BriefingReason, Lesson, Mistake, MistakeType, Pin, Worker } from "@/types";

// Pure: no I/O. API_SPEC §4.5. Pass whole collections; the function filters per worker.
export interface SchedulerContext {
  today: string;
  lessons: Lesson[];
  pins: Pin[];
  mistakes: Mistake[];
  briefings: Briefing[]; // today's briefing for this worker (if any) is ignored
  mistakeTypes: Pick<MistakeType, "id" | "category" | "lessonId">[];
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
  const lastSeen = new Map<string, string>();
  for (const b of history) if (!lastSeen.has(b.lessonId)) lastSeen.set(b.lessonId, b.date);
  const need = pickByNeed(worker, ctx, published, history, lastSeen);

  // 1. Pins covering today. The owner may pin several lessons for one day: a worker whose own
  // need (rules 2–5) is one of them gets that one; otherwise the pinned lesson they saw longest
  // ago (never seen first). Ties go to the one fewer workers got today, so picks are shared out,
  // then to the newest pin.
  const pinned = [
    ...new Set(
      ctx.pins
        .filter((p) => p.dateFrom <= ctx.today && ctx.today <= p.dateTo && isUsable(p.lessonId))
        .sort((a, b) => b.dateFrom.localeCompare(a.dateFrom) || (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
        .map((p) => p.lessonId),
    ),
  ];
  if (pinned.length) {
    if (need && pinned.includes(need.lessonId)) return { lessonId: need.lessonId, reason: "pin" };
    const givenToday = (id: string) =>
      ctx.briefings.filter((x) => x.date === ctx.today && x.workerId !== worker.id && x.lessonId === id).length;
    const [first] = [...pinned].sort(
      (a, b) => (lastSeen.get(a) ?? "").localeCompare(lastSeen.get(b) ?? "") || givenToday(a) - givenToday(b),
    );
    return { lessonId: first, reason: "pin" };
  }
  return need;
}

// Rules 2–5: what this worker needs most, ignoring pins.
function pickByNeed(
  worker: Worker,
  ctx: SchedulerContext,
  published: Map<string, Lesson>,
  history: Briefing[],
  lastSeen: Map<string, string>,
): LessonPick | null {
  const isUsable = (id: string | undefined): id is string => !!id && published.has(id);
  const last = history[0];

  // 2. A confirmed mistake yesterday, or since their last briefing.
  const since = last?.date ?? addDays(ctx.today, -1);
  const mistake = ctx.mistakes
    .filter((m) => m.workerId === worker.id && m.confirmed && m.date >= since)
    .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))[0];
  if (mistake) {
    const type = ctx.mistakeTypes.find((t) => t.id === mistake.mistakeTypeId);
    // The owner's own rule beats the built-in lesson; the newest one if there are several.
    const own = [...published.values()]
      .filter((l) => !l.isStarter && l.category === type?.category)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const lessonId = own?.id ?? type?.lessonId;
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
  const rotation = [...published.values()].sort((a, b) => {
    const da = lastSeen.get(a.id) ?? "";
    const db = lastSeen.get(b.id) ?? "";
    return da.localeCompare(db) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
  })[0];
  return rotation ? { lessonId: rotation.id, reason: "rotation" } : null;
}
