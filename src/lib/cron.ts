import { today } from "./dates";
import { generateBriefings } from "./briefings";
import * as store from "./store";
import { getTimes } from "./stall";
import { briefingLink } from "./urls";
import {
  briefingWindow, FALLBACK, inboundWindowOpen, inBriefingWindow, isLive, sendButtons, sendTemplateOrFallback, TEMPLATES,
} from "./whatsapp";

export interface SendResult {
  workerId: string;
  sent: boolean;
  reason?: string;
  fallback?: boolean; // sent as plain text because the template send failed
}


// At the briefing time: generate briefings, then send the briefing template to each worker.
// If the template is rejected (e.g. not approved yet), workers who messaged us in the last 24 h get FALLBACK text.
export async function runMorning(): Promise<SendResult[]> {
  const briefings = await generateBriefings(today());
  // Only enforced for real sends: in mock mode nothing leaves the server, so demos can trigger it anytime.
  const { briefingTime } = await getTimes();
  const blocked = isLive() && !inBriefingWindow(new Date(), briefingTime);
  const results: SendResult[] = [];
  for (const b of briefings) {
    const worker = await store.getById("workers", b.workerId);
    if (!worker?.optedIn || !worker.active) {
      results.push({ workerId: b.workerId, sent: false, reason: "not opted in" });
    } else if (b.sentAt) {
      results.push({ workerId: worker.id, sent: false, reason: "already sent" });
    } else if (blocked) {
      results.push({ workerId: worker.id, sent: false, reason: `outside the briefing window (${briefingWindow(briefingTime).label} MYT)` });
    } else {
      try {
        const link = briefingLink(b.token);
        const { fallback } = await sendTemplateOrFallback({
          to: worker.phone,
          template: TEMPLATES.briefing(),
          params: [worker.name, link],
          windowOpen: inboundWindowOpen(worker.lastInboundAt),
          fallback: FALLBACK.briefing(worker.name, link),
        });
        await store.update("briefings", b.id, { sentAt: new Date().toISOString() });
        results.push({ workerId: worker.id, sent: true, ...(fallback && { fallback }) });
      } catch (e) {
        console.error("[cron] send failed", e);
        results.push({ workerId: worker.id, sent: false, reason: "send failed" });
      }
    }
  }
  return results;
}

// 15:00 MYT: ask the owner "Any mistakes today?". The owner is the only person messaged at this hour.
export async function runClosing(): Promise<{ sent: boolean; reason?: string }> {
  const owner = process.env.OWNER_PHONE;
  if (!owner) return { sent: false, reason: "OWNER_PHONE not set" };
  if ((await store.getById("closing-checks", today()))) return { sent: false, reason: "closing check already done" };
  await sendButtons(owner, "Any mistakes today?", [
    { id: "ALL_GOOD", title: "All good" },
    { id: "LOG_ONE", title: "Log one" },
  ]);
  return { sent: true };
}
