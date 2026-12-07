import { daysBetween } from "./dates";
import type { ClosingCheck, Mistake, Worker } from "@/types";

// API_SPEC §3. Computed on every read, never stored.
// Streak = number of closing-check dates after the worker's last confirmed
// mistake and on or after their startDate. Until the stall has any closing
// check at all (demo), fall back to calendar days since the last mistake
// (or since startDate).
export function computeStreak(
  worker: Pick<Worker, "id" | "startDate">,
  mistakes: Pick<Mistake, "workerId" | "date" | "confirmed">[],
  closingChecks: Pick<ClosingCheck, "date">[],
  today: string,
): number {
  const lastMistake = mistakes
    .filter((m) => m.workerId === worker.id && m.confirmed)
    .map((m) => m.date)
    .sort()
    .at(-1);

  if (closingChecks.length === 0) {
    return Math.max(0, daysBetween(lastMistake ?? worker.startDate, today));
  }

  const dates = new Set(
    closingChecks
      .map((c) => c.date)
      .filter((d) => d <= today && d >= worker.startDate && (!lastMistake || d > lastMistake)),
  );
  return dates.size;
}
