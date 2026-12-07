// Owner-triggered WhatsApp sends. Every path returns a wa.me link as well, so the owner can
// always send by hand (mock mode, outside hours, or before the worker has opted in).
import { notFound, validation } from "./api";
import { today } from "./dates";
import { briefingStatus } from "./briefings";
import * as store from "./store";
import { inviteText, waMeLink, waShareLink } from "./share";
import { stallFile } from "./static";
import { briefingLink } from "./urls";
import {
  briefingWindow, FALLBACK, inboundWindowOpen, inBriefingWindow, inReplyHours, isLive, sendBriefingPrompt, sendTemplateOrFallback, TEMPLATES,
} from "./whatsapp";
import { getTimes } from "./stall";
import { requireWorker } from "./workers";

export interface SendOutcome {
  sent: boolean;
  mock: boolean;
  reason?: string;
  fallback?: boolean; // sent as plain text because the template send failed
}

// POST /api/workers/:id/invite. The invite is a template, so the worker needn't have messaged us.
// Live sends only in work hours (6:30–15:00 MYT, or any time with DEMO_IGNORE_WINDOW).
export async function inviteWorker(id: string): Promise<SendOutcome & { waLink: string }> {
  const w = await requireWorker(id);
  const waLink = waMeLink(w.phone, inviteText(w.language, w.name, stallFile.profile.name.en, process.env.WA_BOT_PHONE));
  if (!isLive()) return { sent: false, mock: true, reason: "mock mode: WhatsApp keys not set", waLink };
  if (!w.active) return { sent: false, mock: false, reason: "worker is inactive", waLink };
  if (w.optedIn) return { sent: false, mock: false, reason: "worker already opted in", waLink };
  const { briefingTime, close } = await getTimes();
  if (!inReplyHours(new Date(), briefingTime, close)) return { sent: false, mock: false, reason: "outside work hours", waLink };
  const { fallback } = await sendTemplateOrFallback({
    to: w.phone,
    template: TEMPLATES.invite(),
    params: [w.name],
    windowOpen: inboundWindowOpen(w.lastInboundAt),
    fallback: FALLBACK.invite(w.name),
  });
  return { sent: true, mock: false, ...(fallback && { fallback }), waLink };
}

// POST /api/briefings/:id/resend: back to unread, then send again. The reset stands even when the
// send fails. A resend is the owner's deliberate tap, so the briefing window does not apply.
export async function resendBriefing(briefingId: string) {
  const b = await store.getById("briefings", briefingId);
  if (!b) throw notFound("Briefing");
  if (b.date !== today()) throw validation("Only today's briefing can be resent");
  // upsert replaces the record: update() cannot remove fields.
  const { startedAt, completedAt, understood, hygiene, ...unread } = b;
  void [startedAt, completedAt, understood, hygiene];
  await store.upsert("briefings", unread);
  return sendBriefingNow(briefingId, { anyTime: true });
}

// POST /api/briefings/:id/send: the morning template to one worker, now.
export async function sendBriefingNow(briefingId: string, { anyTime = false } = {}) {
  const b = await store.getById("briefings", briefingId);
  if (!b) throw notFound("Briefing");
  const w = await requireWorker(b.workerId);
  const link = briefingLink(b.token);
  const base = { waShareLink: waShareLink(w, link), link };
  const result = (outcome: SendOutcome, briefing = b) => ({ ...outcome, ...base, briefing: { ...briefing, status: briefingStatus(briefing) } });

  if (!isLive()) return result({ sent: false, mock: true, reason: "mock mode: WhatsApp keys not set" });
  if (!w.active || !w.optedIn) return result({ sent: false, mock: false, reason: "worker has not opted in" });
  const { briefingTime } = await getTimes();
  if (!anyTime && !inBriefingWindow(new Date(), briefingTime)) {
    return result({ sent: false, mock: false, reason: `outside the briefing window (${briefingWindow(briefingTime).label} MYT)` });
  }
  await sendBriefingPrompt(w, link);
  const updated = (await store.update("briefings", b.id, { sentAt: new Date().toISOString() }))!;
  return result({ sent: true, mock: false }, updated);
}
