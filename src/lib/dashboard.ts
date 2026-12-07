import { today, weekStart } from "./dates";
import { briefingStatus } from "./briefings";
import * as store from "./store";
import { mistakeTypes } from "./static";
import { computeStreak } from "./streak";

export async function getDashboard(date: string = today()) {
  const [workers, briefings, lessons, mistakes, checks] = await Promise.all([
    store.getAll("workers"),
    store.getAll("briefings"),
    store.getAll("lessons"),
    store.getAll("mistakes"),
    store.getAll("closing-checks"),
  ]);
  const active = workers.filter((w) => w.active);
  const from = weekStart(date);

  const counts = new Map<string, number>();
  for (const m of mistakes) {
    if (m.confirmed && m.date >= from && m.date <= date) counts.set(m.mistakeTypeId, (counts.get(m.mistakeTypeId) ?? 0) + 1);
  }

  return {
    date,
    completion: active.map((w) => {
      const b = briefings.find((x) => x.workerId === w.id && x.date === date);
      return {
        workerId: w.id,
        name: w.name,
        status: briefingStatus(b),
        lessonTitle: lessons.find((l) => l.id === b?.lessonId)?.title ?? null,
        reason: b?.reason ?? null,
      };
    }),
    streaks: active.map((w) => ({ workerId: w.id, name: w.name, streak: computeStreak(w, mistakes, checks, date) })),
    mistakesThisWeek: mistakeTypes
      .filter((t) => counts.has(t.id))
      .map((t) => ({ mistakeTypeId: t.id, label: t.label, count: counts.get(t.id)! })),
    // Last 7 days of "Don't understand" taps, so the owner can follow up.
    dontUnderstand: briefings
      .filter((b) => b.understood === false && b.date >= from && b.date <= date)
      .map((b) => ({ workerId: b.workerId, lessonId: b.lessonId, date: b.date })),
    closingCheckDone: checks.some((c) => c.date === date),
  };
}

