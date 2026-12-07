// What the WhatsApp webhook does (API_SPEC §4.10). Business logic lives here and in
// briefings.ts / mistakes.ts so the HTTP routes and the webhook share it.
import { z } from "zod";
import { ApiError } from "./api";
import { today } from "./dates";
import { generateBriefings, markUnderstood, startBriefing, todaysBriefingFor } from "./briefings";
import { ensureTranslations, localizeLesson, requireLesson } from "./lessons";
import { confirmMistake, deleteMistake, parseAndDraftMistake, saveClosingCheck } from "./mistakes";
import { mistakeTypes } from "./static";
import * as store from "./store";
import { getTimes } from "./stall";
import {
  downloadMedia, freeformWindowOpen,
  sendAudio, sendButtons, sendImage, sendText,
} from "./whatsapp";
import { sendableVideoPath } from "./lessonVideo";
import { absoluteUrl, audioLink, briefingLink } from "./urls";
import { transcribe } from "@/lib/ai/transcribe";
import { ttsSupports } from "@/lib/ai/tts";
import { briefingMessage, isOptInReply, joinConfirmedText } from "./waText";
import type { Worker } from "@/types";

// ---- payload shape (only the parts we use; Meta sends a lot more) ----
const messageSchema = z.object({
  from: z.string(),
  type: z.string(),
  text: z.object({ body: z.string() }).optional(),
  button: z.object({ payload: z.string().optional(), text: z.string().optional() }).optional(),
  interactive: z.object({ button_reply: z.object({ id: z.string() }).optional() }).optional(),
  audio: z.object({ id: z.string() }).optional(),
});
const payloadSchema = z.object({
  entry: z.array(z.object({
    changes: z.array(z.object({ value: z.object({ messages: z.array(messageSchema).optional() }) })),
  })),
});
type Message = z.infer<typeof messageSchema>;

const BTN = {
  understood: { en: "Understand ✓", ms: "Faham ✓", zh: "明白 ✓", bn: "বুঝেছি ✓", ne: "बुझें ✓", my: "နားလည်ပြီ ✓", id: "Paham ✓" },
  dont: { en: "Don't understand ?", ms: "Tak faham ?", zh: "不明白 ?", bn: "বুঝিনি ?", ne: "बुझिनँ ?", my: "နားမလည်ဘူး ?", id: "Tidak paham ?" },
} as const;
const pick = (m: Record<string, string>, lang: string) => m[lang] ?? m.en;

export async function handleWebhookPayload(raw: unknown): Promise<void> {
  const parsed = payloadSchema.safeParse(raw);
  if (!parsed.success) return; // status updates etc.: nothing to do
  const messages = parsed.data.entry.flatMap((e) => e.changes.flatMap((c) => c.value.messages ?? []));
  for (const msg of messages) {
    try {
      await handleMessage(msg);
    } catch (e) {
      console.error("[webhook] message failed", e); // never throw: Meta would retry
    }
  }
}

// The user's reply, as either free text or a button id.
function actionOf(msg: Message): string {
  return (msg.interactive?.button_reply?.id ?? msg.button?.payload ?? msg.button?.text ?? msg.text?.body ?? "").trim();
}

async function handleMessage(msg: Message): Promise<void> {
  const from = msg.from.replace(/\D/g, "");
  if (process.env.OWNER_PHONE && from === process.env.OWNER_PHONE) return handleOwner(from, msg);
  const worker = (await store.find("workers", (w) => w.phone === from))[0];
  if (!worker) return; // unknown number: ignore
  // Any inbound message reopens the 24 h window; template fallbacks depend on it.
  await store.update("workers", worker.id, { lastInboundAt: new Date().toISOString() });
  const raw = actionOf(msg);
  return handleWorker(worker, isOptInReply(raw) ? "YES" : raw.toUpperCase());
}

// ---- workers ----
async function handleWorker(worker: Worker, action: string): Promise<void> {
  if (!worker.active) return;
  if (action === "YES") {
    await store.update("workers", worker.id, { optedIn: true });
    // Any inbound message opens WhatsApp's 24 h window, so a free-form reply is allowed here.
    await sendText(worker.phone, joinConfirmedText(worker.language, (await getTimes()).briefingTime));
    return;
  }
  if (!worker.optedIn) return; // never message anyone who hasn't opted in
  if (action === "START") return sendBriefingPack(worker);
  if (action === "UNDERSTOOD" || action === "DONT_UNDERSTAND") {
    const b = await todaysBriefingFor(worker.id);
    if (!b) return;
    const { message } = await markUnderstood(b.token, action === "UNDERSTOOD");
    const open = freeformWindowOpen(await store.getAll("briefings"), worker.id);
    if (open) await sendText(worker.phone, message);
  }
}

// START: the whole briefing in one message with the two buttons. Pictures and audio can't be part
// of a text message, so they follow only when the lesson has them. The how-to video rides on the
// buttons message itself, as its header, with the briefing's web link as the text under it.
async function sendBriefingPack(worker: Worker): Promise<void> {
  let briefing = await todaysBriefingFor(worker.id);
  if (!briefing) {
    await generateBriefings(today());
    briefing = await todaysBriefingFor(worker.id);
  }
  if (!briefing) return;
  await startBriefing(briefing.token); // opens the 24 h window
  await sendLessonPack(worker, briefing.lessonId, briefingLink(briefing.token));
}

// One lesson as the worker's briefing pack: text, pictures, video, audio, then the two buttons.
// Call only inside the worker's 24 h window: every message here is free-form.
// `link` = the worker's /b/<token> page, shown under the video.
export async function sendLessonPack(worker: Pick<Worker, "phone" | "language">, lessonId: string, link?: string): Promise<void> {
  const lang = worker.language;
  // The worker's language may have changed since the briefing was generated.
  await ensureTranslations([{ lessonId, lang }]);
  const source = await requireLesson(lessonId);
  const lesson = localizeLesson(source, lang);
  // Checked on the source steps: localized text would never match the hash the video was made from.
  const video = sendableVideoPath(source);
  const to = worker.phone;

  const text = briefingMessage(lesson.steps, lang);
  const buttons = [
    { id: "UNDERSTOOD", title: pick(BTN.understood, lang) },
    { id: "DONT_UNDERSTAND", title: pick(BTN.dont, lang) },
  ];
  const extras = lesson.steps.filter((s) => s.imageUrl);
  const audio = ttsSupports(lang);
  // A button message holds 1024 characters. Buttons go last, after any pictures and audio.
  const oneMessage = text.length <= 1024 && !extras.length && !audio && !video;
  if (!oneMessage) {
    await sendText(to, text);
    for (const s of extras) await sendImage(to, absoluteUrl(s.imageUrl!), `${s.stepNo}. ${s.text}`);
    if (audio) await sendAudio(to, audioLink(lesson.id, "all", lang, lesson.updatedAt ?? lesson.createdAt));
  }
  // No lesson title anywhere in the WhatsApp briefing (owner's choice): the buttons sit under the link.
  if (!video) return void (await sendButtons(to, oneMessage ? text : (link ?? "☀️"), buttons));
  // Just the link under the video. WhatsApp requires body text, so with no link it's the clapper alone.
  const caption = link ?? "🎬";
  try {
    await sendButtons(to, caption, buttons, absoluteUrl(video));
  } catch (e) {
    // The worker must always get the buttons, video or not.
    console.warn("[whatsapp] video header rejected, sending buttons without it:", e);
    await sendButtons(to, caption, buttons);
  }
}

// ---- owner ----
async function handleOwner(owner: string, msg: Message): Promise<void> {
  const action = actionOf(msg);
  const [verb, id] = action.split(":");

  if (verb === "ALL_GOOD") {
    await saveClosingCheck(true);
    return void (await sendText(owner, "✅ Saved: no mistakes today."));
  }
  if (verb === "LOG_ONE") {
    await saveClosingCheck(false);
    return void (await sendText(owner, "OK. Send a voice note or text, e.g. “Ali gave the wrong customer”."));
  }
  if (verb === "CONFIRM" && id) {
    await confirmMistake(id);
    return void (await sendText(owner, "✅ Logged."));
  }
  if (verb === "CANCEL" && id) {
    await deleteMistake(id).catch(() => undefined);
    return void (await sendText(owner, "Cancelled."));
  }

  // Anything else is a mistake report: voice note or text.
  let text = msg.text?.body;
  if (msg.type === "audio" && msg.audio) {
    const file = await downloadMedia(msg.audio.id);
    text = file ? await transcribe(file) : undefined;
  }
  if (!text?.trim()) return;
  try {
    const m = await parseAndDraftMistake(text, "whatsapp");
    const worker = await store.getById("workers", m.workerId);
    const label = mistakeTypes.find((t) => t.id === m.mistakeTypeId)?.label ?? m.mistakeTypeId;
    await sendButtons(owner, `Log: ${worker?.name}, ${label.toLowerCase()}?`, [
      { id: `CONFIRM:${m.id}`, title: "Confirm" },
      { id: `CANCEL:${m.id}`, title: "Cancel" },
    ]);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    await sendText(owner, "I couldn't tell which worker or mistake. Please log it in the app.");
  }
}
