// Owner-triggered WhatsApp sends. Every path returns a wa.me link as well, so the owner can
// always send by hand (mock mode, outside hours, or before the worker has opted in).
import { notFound } from "./api";
import { briefingStatus } from "./briefings";
import * as store from "./store";
import { inviteText, waMeLink, waShareLink } from "./share";
import { stallFile } from "./static";
import { briefingLink } from "./urls";
import { inBriefingWindow, inReplyHours, isLive, sendTemplate } from "./whatsapp";
import { requireWorker } from "./workers";

const TEMPLATE_LANG = () => process.env.WA_TEMPLATE_LANG || "en";

export interface SendOutcome {
  sent: boolean;
  mock: boolean;
  reason?: string;
}

// POST /api/workers/:id/invite. join_invite is a template, so the worker needn't have messaged us.
// Live sends only in work hours (6:30–15:00 MYT, or any time with DEMO_IGNORE_WINDOW).
export async function inviteWorker(id: string): Promise<SendOutcome & { waLink: string }> {
  const w = await requireWorker(id);
  const waLink = waMeLink(w.phone, inviteText(w.language, w.name, stallFile.profile.name.en, process.env.WA_BOT_PHONE));
  if (!isLive()) return { sent: false, mock: true, reason: "mock mode: WhatsApp keys not set", waLink };
  if (!w.active) return { sent: false, mock: false, reason: "worker is inactive", waLink };
  if (w.optedIn) return { sent: false, mock: false, reason: "worker already opted in", waLink };
  if (!inReplyHours()) return { sent: false, mock: false, reason: "outside work hours (6:30-15:00 MYT)", waLink };
  await sendTemplate(w.phone, "join_invite", TEMPLATE_LANG(), [w.name]);
  return { sent: true, mock: false, waLink };
}

// POST /api/briefings/:id/send: the morning template to one worker, now.
export async function sendBriefingNow(briefingId: string) {
  const b = await store.getById("briefings", briefingId);
  if (!b) throw notFound("Briefing");
  const w = await requireWorker(b.workerId);
  const link = briefingLink(b.token);
  const base = { waShareLink: waShareLink(w, link), link };
  const result = (outcome: SendOutcome, briefing = b) => ({ ...outcome, ...base, briefing: { ...briefing, status: briefingStatus(briefing) } });

  if (!isLive()) return result({ sent: false, mock: true, reason: "mock mode: WhatsApp keys not set" });
  if (!w.active || !w.optedIn) return result({ sent: false, mock: false, reason: "worker has not opted in" });
  if (!inBriefingWindow()) return result({ sent: false, mock: false, reason: "outside the briefing window (6:30-7:30 MYT)" });
  await sendTemplate(w.phone, "daily_briefing_ready", TEMPLATE_LANG(), [w.name, link]);
  const updated = (await store.update("briefings", b.id, { sentAt: new Date().toISOString() }))!;
  return result({ sent: true, mock: false }, updated);
}
