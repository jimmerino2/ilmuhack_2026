import { nanoid } from "nanoid";
import { notFound, validation } from "./api";
import { today } from "./dates";
import * as store from "./store";
import { getStallFile } from "./stall";
import { mistakeTypes } from "./static";
import { computeStreak } from "./streak";
import { requireWorker } from "./workers";
import { draftFeedback } from "@/lib/ai/draftFeedback";
import { translateSteps } from "@/lib/ai/translateSteps";
import { freeformWindowOpen, inBriefingWindow, isLive, sendText } from "./whatsapp";
import { getTimes } from "./stall";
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

export async function deleteFeedback(id: string): Promise<{ deleted: true }> {
  if (!(await store.remove("feedback", id))) throw notFound("Feedback");
  return { deleted: true };
}

export async function requireFeedback(id: string): Promise<FeedbackDraft> {
  const f = await store.getById("feedback", id);
  if (!f) throw notFound("Feedback");
  return f;
}

// Approval is the owner's consent. Send on WhatsApp only when every rule allows it
// (live credentials, inside the briefing window, worker's 24 h window open);
// otherwise hand back a wa.me link so the owner can send it from their own phone.
export async function approveFeedback(
  id: string,
  text?: string,
): Promise<FeedbackDraft & { waLink?: string }> {
  const draft = await requireFeedback(id);
  if (draft.status === "sent") throw validation("Feedback was already sent");
  const worker = await requireWorker(draft.workerId);

  let { textSrc, textTranslated } = draft;
  if (text && text !== textSrc) {
    textSrc = text; // owner edited it: translate again
    [textTranslated] = await translateSteps([text], worker.language, await getStallFile());
  }
  const briefings = await store.getAll("briefings");
  const { briefingTime } = await getTimes();
  const canSend = isLive() && worker.optedIn && inBriefingWindow(new Date(), briefingTime) && freeformWindowOpen(briefings, worker.id);

  let waLink: string | undefined;
  if (canSend) await sendText(worker.phone, textTranslated);
  else waLink = `https://wa.me/${worker.phone}?text=${encodeURIComponent(textTranslated)}`;

  const saved = (await store.update("feedback", id, { textSrc, textTranslated, status: "sent" }))!;
  return { ...saved, ...(waLink && { waLink }) };
}

export async function listFeedback(status?: FeedbackDraft["status"]) {
  const [items, workers] = await Promise.all([store.getAll("feedback"), store.getAll("workers")]);
  return items
    .filter((f) => !status || f.status === status)
    .map((f) => ({ ...f, workerName: workers.find((w) => w.id === f.workerId)?.name ?? "(removed)" }));
}
