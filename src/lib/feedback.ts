import { nanoid } from "nanoid";
import { notFound } from "./api";
import { today } from "./dates";
import * as store from "./store";
import { getStallFile } from "./stall";
import { mistakeTypes } from "./static";
import { computeStreak } from "./streak";
import { requireWorker } from "./workers";
import { draftFeedback } from "@/lib/ai/draftFeedback";
import { translateSteps } from "@/lib/ai/translateSteps";
import type { FeedbackDraft } from "@/types";

// A draft only. Nothing is sent until the owner approves (AGENTS.md).
export async function createFeedbackDraft(workerId: string): Promise<FeedbackDraft> {
  const worker = await requireWorker(workerId);
  const [mistakes, checks] = await Promise.all([
    store.find("mistakes", (m) => m.workerId === workerId && m.confirmed),
    store.getAll("closing-checks"),
  ]);
  const streak = computeStreak(worker, mistakes, checks, today());
  const { textSrc } = await draftFeedback(worker, mistakes.slice(-5), streak, mistakeTypes);
  const [textTranslated] = await translateSteps([textSrc], worker.language, await getStallFile());
  return store.insert("feedback", { id: `f_${nanoid(8)}`, workerId, textSrc, textTranslated, status: "pending" });
}

export async function requireFeedback(id: string): Promise<FeedbackDraft> {
  const f = await store.getById("feedback", id);
  if (!f) throw notFound("Feedback");
  return f;
}
