import { nanoid } from "nanoid";
import { notFound, validation } from "./api";
import { nowIso, today } from "./dates";
import * as store from "./store";
import { mistakeTypes } from "./static";
import { requireWorker } from "./workers";
import { parseMistake } from "@/lib/ai/parseMistake";
import type { ClosingCheck, Mistake } from "@/types";

export async function listMistakes(q: { from?: string; to?: string; workerId?: string }): Promise<Mistake[]> {
  return (await store.getAll("mistakes"))
    .filter((m) => (!q.from || m.date >= q.from) && (!q.to || m.date <= q.to) && (!q.workerId || m.workerId === q.workerId))
    .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
}

function checkType(id: string) {
  if (!mistakeTypes.some((t) => t.id === id)) throw validation(`Unknown mistakeTypeId: ${id}`);
}

export async function createMistake(
  input: { workerId: string; mistakeTypeId: string; note?: string },
  opts: { confirmed?: boolean; source?: Mistake["source"] } = {},
): Promise<Mistake> {
  await requireWorker(input.workerId);
  checkType(input.mistakeTypeId);
  return store.insert("mistakes", {
    id: `m_${nanoid(8)}`,
    workerId: input.workerId,
    mistakeTypeId: input.mistakeTypeId,
    note: input.note ?? "",
    source: opts.source ?? "app",
    loggedAt: nowIso(),
    date: today(),
    confirmed: opts.confirmed ?? true,
  });
}

// Owner's text or voice note -> an unconfirmed draft mistake.
export async function parseAndDraftMistake(text: string, source: Mistake["source"] = "app"): Promise<Mistake> {
  const workers = (await store.getAll("workers")).filter((w) => w.active);
  const parsed = await parseMistake(text, workers, mistakeTypes);
  return createMistake(parsed, { confirmed: false, source });
}

export async function confirmMistake(id: string): Promise<Mistake> {
  const m = await store.update("mistakes", id, { confirmed: true });
  if (!m) throw notFound("Mistake");
  return m;
}

export async function deleteMistake(id: string): Promise<{ deleted: true }> {
  if (!(await store.remove("mistakes", id))) throw notFound("Mistake");
  return { deleted: true };
}

// Upsert by date, so tapping twice (or changing your mind) never creates two checks.
export function saveClosingCheck(allGood: boolean, date: string = today()): Promise<ClosingCheck> {
  return store.upsert("closing-checks", { date, allGood, at: nowIso() });
}
