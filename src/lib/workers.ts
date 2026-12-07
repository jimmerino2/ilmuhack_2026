import { nanoid } from "nanoid";
import { notFound, validation } from "./api";
import { today } from "./dates";
import * as store from "./store";
import { briefingStatus, type BriefingStatus } from "./briefings";
import { computeStreak } from "./streak";
import type { Lang, Worker } from "@/types";

export interface WorkerWithStatus extends Worker {
  streak: number;
  todayBriefing: { id: string; token: string; lessonId: string; status: BriefingStatus } | null;
}

export async function listWorkers(): Promise<WorkerWithStatus[]> {
  const [workers, mistakes, checks, briefings] = await Promise.all([
    store.getAll("workers"),
    store.getAll("mistakes"),
    store.getAll("closing-checks"),
    store.getAll("briefings"),
  ]);
  const d = today();
  return workers.map((w) => {
    const b = briefings.find((x) => x.workerId === w.id && x.date === d);
    return {
      ...w,
      streak: computeStreak(w, mistakes, checks, d),
      todayBriefing: b ? { id: b.id, token: b.token, lessonId: b.lessonId, status: briefingStatus(b) } : null,
    };
  });
}

export async function requireWorker(id: string): Promise<Worker> {
  const w = await store.getById("workers", id);
  if (!w) throw notFound("Worker");
  return w;
}

export async function createWorker(input: {
  name: string;
  phone: string;
  language: Lang;
  startDate?: string;
}): Promise<Worker> {
  const existing = await store.find("workers", (w) => w.phone === input.phone);
  if (existing.length) throw validation("A worker with this phone number already exists");
  return store.insert("workers", {
    id: `w_${nanoid(8)}`,
    name: input.name,
    phone: input.phone,
    language: input.language,
    startDate: input.startDate ?? today(),
    // Must reply YES on WhatsApp first (AGENTS.md WhatsApp rules).
    optedIn: false,
    active: true,
  });
}

export async function patchWorker(id: string, patch: Partial<Omit<Worker, "id">>): Promise<Worker> {
  if (patch.phone) {
    const clash = await store.find("workers", (w) => w.phone === patch.phone && w.id !== id);
    if (clash.length) throw validation("A worker with this phone number already exists");
  }
  const updated = await store.update("workers", id, patch);
  if (!updated) throw notFound("Worker");
  return updated;
}

// Hard delete, with the worker's briefings, mistakes and feedback, so the dashboard
// never shows rows for someone who no longer exists. Their /b/<token> links stop working.
// For a worker who has left but whose history should stay, PATCH { active: false } instead.
export async function deleteWorker(id: string): Promise<{ deleted: true }> {
  await requireWorker(id);
  for (const c of ["briefings", "mistakes", "feedback"] as const) {
    for (const item of await store.find(c, (x) => x.workerId === id)) await store.remove(c, item.id);
  }
  await store.remove("workers", id);
  return { deleted: true };
}
