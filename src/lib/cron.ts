import { today } from "./dates";
import { generateBriefings } from "./briefings";
import * as store from "./store";
import { briefingLink } from "./urls";
import {
  inBriefingWindow, isLive, sendButtons, sendTemplate,
} from "./whatsapp";

export interface SendResult {
  workerId: string;
  sent: boolean;
  reason?: string;
}

// Template names must match what is approved in WhatsApp Manager.
const TEMPLATE_LANG = () => process.env.WA_TEMPLATE_LANG || "en";

// 6:45 MYT: generate briefings, then send the `daily_briefing_ready` template to each worker.
// Template body (assumed): "Good morning {{1}}! Your 1-minute briefing is ready. Reply START. Link: {{2}}"
export async function runMorning(): Promise<SendResult[]> {
  const briefings = await generateBriefings(today());
  // Only enforced for real sends: in mock mode nothing leaves the server, so demos can trigger it anytime.
  const blocked = isLive() && !inBriefingWindow();
  const results: SendResult[] = [];
  for (const b of briefings) {
    const worker = await store.getById("workers", b.workerId);
    if (!worker?.optedIn || !worker.active) {
      results.push({ workerId: b.workerId, sent: false, reason: "not opted in" });
    } else if (b.sentAt) {
      results.push({ workerId: worker.id, sent: false, reason: "already sent" });
    } else if (blocked) {
      results.push({ workerId: worker.id, sent: false, reason: "outside the briefing window (6:30-7:30 MYT)" });
    } else {
      try {
        await sendTemplate(worker.phone, "daily_briefing_ready", TEMPLATE_LANG(), [worker.name, briefingLink(b.token)]);
        await store.update("briefings", b.id, { sentAt: new Date().toISOString() });
        results.push({ workerId: worker.id, sent: true });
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
