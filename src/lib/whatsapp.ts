// Meta WhatsApp Cloud API wrapper. With no WA_TOKEN / WA_PHONE_NUMBER_ID it only logs (mock mode).
import { isDemo } from "./demo";
import { nowHM } from "./dates";
import { briefingReady } from "./waText";
import type { Briefing, Worker } from "@/types";

// Graph API version is configurable so it can follow Meta's latest without a code change.
const API_VERSION = () => process.env.WA_API_VERSION || "v23.0";
const GRAPH = () => `https://graph.facebook.com/${API_VERSION()}`;

export const isLive = () => !isDemo() && !!process.env.WA_TOKEN && !!process.env.WA_PHONE_NUMBER_ID;

// Template names must match what is approved in WhatsApp Manager. Env overrides let us switch to
// whichever version Meta approves first without a code change.
export const TEMPLATES = {
  briefing: () => process.env.WA_TEMPLATE_BRIEFING || "work_briefing_ready",
  invite: () => process.env.WA_TEMPLATE_INVITE || "staff_briefing_signup",
};
export const TEMPLATE_LANG = () => process.env.WA_TEMPLATE_LANG || "en";


// ---- timing rules (AGENTS.md WhatsApp rules) ----
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
// Proactive sends (cron templates, feedback) go from 15 minutes before the briefing time to 45 after.
export function briefingWindow(briefingTime = "06:45"): { from: number; to: number; label: string } {
  const at = toMin(briefingTime);
  const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
  return { from: at - 15, to: at + 45, label: `${hm(at - 15)}-${hm(at + 45)}` };
}

// Demo switch: skip the briefing-window and work-hours checks, even with real WhatsApp keys.
// Every send logs a warning while it is on (see post()), so it can't be left on unnoticed.
export const demoIgnoreWindow = (): boolean => ["true", "1"].includes((process.env.DEMO_IGNORE_WINDOW ?? "").trim().toLowerCase());

export function inBriefingWindow(now = new Date(), briefingTime?: string): boolean {
  if (demoIgnoreWindow()) return true;
  const m = toMin(nowHM(now));
  const { from, to } = briefingWindow(briefingTime);
  return m >= from && m <= to;
}
// Replies to a worker's own tap are fine until the stall closes.
export function inReplyHours(now = new Date(), briefingTime?: string, close = "15:00"): boolean {
  if (demoIgnoreWindow()) return true;
  const m = toMin(nowHM(now));
  return m >= briefingWindow(briefingTime).from && m <= toMin(close);
}

// Free-form messages are allowed only within 24 h after the worker tapped START.
export function freeformWindowOpen(briefings: Pick<Briefing, "workerId" | "startedAt">[], workerId: string, now = new Date()): boolean {
  return briefings.some(
    (b) => b.workerId === workerId && !!b.startedAt && now.getTime() - Date.parse(b.startedAt) < 24 * 3_600_000,
  );
}

// Free-form messages are allowed only within 24 h of the worker's last message to us.
export function inboundWindowOpen(lastInboundAt: string | undefined, now = new Date()): boolean {
  return !!lastInboundAt && now.getTime() - Date.parse(lastInboundAt) < 24 * 3_600_000;
}

// ---- transport ----
interface WaResult {
  mock: boolean;
  id?: string;
}

async function post(payload: Record<string, unknown>): Promise<WaResult> {
  if (demoIgnoreWindow()) {
    console.warn("[whatsapp] WARNING: DEMO_IGNORE_WINDOW is on, time-of-day rules are OFF. Turn it off after the demo.");
  }
  if (!isLive()) {
    console.log("[whatsapp:mock] would send", JSON.stringify(payload));
    return { mock: true };
  }
  const res = await fetch(`${GRAPH()}/${process.env.WA_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WA_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...payload }),
  });
  const body = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
  if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${body.error?.message ?? "unknown error"}`);
  return { mock: false, id: body.messages?.[0]?.id };
}

// A hardcoded copy of the invite template, sent as free-form text with a reply button when the
// template send fails (e.g. Meta hasn't approved it yet). Button ids match what whatsappFlow expects.
export const FALLBACK = {
  invite: (name: string) => ({
    body: `Hi ${name}! Miao Miao Chicken Rice sends a 1-minute training briefing every morning on WhatsApp. Tap YES to join.`,
    button: { id: "YES", title: "YES" },
  }),
};

// Template first; if Meta rejects it and the 24 h window is open, send the fallback text instead.
// Outside the window Meta would reject free-form too, so the template error is rethrown.
export async function sendTemplateOrFallback(opts: {
  to: string;
  template: string;
  params: string[];
  windowOpen: boolean;
  fallback: { body: string; button: { id: string; title: string } };
}): Promise<WaResult & { fallback: boolean }> {
  try {
    return { ...(await sendTemplate(opts.to, opts.template, TEMPLATE_LANG(), opts.params)), fallback: false };
  } catch (e) {
    if (!opts.windowOpen) throw e;
    console.warn(`[whatsapp] template ${opts.template} failed, sending text fallback:`, e instanceof Error ? e.message : e);
    return { ...(await sendButtons(opts.to, opts.fallback.body, [opts.fallback.button])), fallback: true };
  }
}

// The morning message. Inside the 24 h window we can write it ourselves, in the worker's language.
// Outside it Meta only allows the approved template, whose wording and language are set there.
export async function sendBriefingPrompt(
  worker: Pick<Worker, "phone" | "name" | "language" | "lastInboundAt">,
  link: string,
): Promise<WaResult> {
  if (!inboundWindowOpen(worker.lastInboundAt)) {
    return sendTemplate(worker.phone, TEMPLATES.briefing(), TEMPLATE_LANG(), [worker.name, link]);
  }
  const { body, button } = briefingReady(worker.language, worker.name);
  return sendButtons(worker.phone, body, [button]);
}

// Template messages work outside the 24 h window. `bodyParams` fill {{1}}, {{2}}...
export function sendTemplate(to: string, name: string, languageCode: string, bodyParams: string[] = []) {
  return post({
    to,
    type: "template",
    template: {
      name,
      language: { code: languageCode },
      components: bodyParams.length
        ? [{ type: "body", parameters: bodyParams.map((text) => ({ type: "text", text })) }]
        : [],
    },
  });
}

export const sendText = (to: string, body: string) =>
  post({ to, type: "text", text: { body, preview_url: true } });

export const sendImage = (to: string, link: string, caption?: string) =>
  post({ to, type: "image", image: { link, ...(caption && { caption }) } });

// MP3 by public link is accepted by WhatsApp.
export const sendAudio = (to: string, link: string) => post({ to, type: "audio", audio: { link } });

// Reply buttons: max 3, title max 20 chars. An optional video header (public MP4 link) shows the
// video above the body in the same message.
export function sendButtons(to: string, body: string, buttons: { id: string; title: string }[], videoLink?: string) {
  return post({
    to,
    type: "interactive",
    interactive: {
      type: "button",
      ...(videoLink && { header: { type: "video", video: { link: videoLink } } }),
      body: { text: body },
      action: {
        buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })),
      },
    },
  });
}

// Voice notes arrive as a media id: look up its URL, then download with the same token.
export async function downloadMedia(mediaId: string): Promise<File | null> {
  if (!isLive()) return null;
  const auth = { Authorization: `Bearer ${process.env.WA_TOKEN}` };
  const meta = (await (await fetch(`${GRAPH()}/${mediaId}`, { headers: auth })).json()) as { url?: string; mime_type?: string };
  if (!meta.url) return null;
  const file = await fetch(meta.url, { headers: auth });
  if (!file.ok) return null;
  const type = meta.mime_type ?? "audio/ogg";
  return new File([await file.arrayBuffer()], `voice.${type.includes("ogg") ? "ogg" : "mp3"}`, { type });
}
