// Loads the real stall setup through the API (never touches the store directly):
// creates workers, generates lessons from the owner's instructions, publishes the ones with no
// open questions, generates tomorrow's briefings, and prints each worker's link + wa.me link.
//
//   cp data/real-setup.example.json data/real-setup.json   # then edit (gitignored: real phones)
//   BASE_URL=https://your-app.vercel.app OWNER_TOKEN=... pnpm load-real
//
// Idempotent: workers whose phone already exists and lessons whose instruction matches an
// existing lesson's sourceText are not created again, so re-run it after answering questions.
//
// Per lesson, optionally:
//   "answers": [{ "question", "answer" }]  → sent to POST /api/lessons/:id/answer before publishing
//      (copy the question text the script printed on an earlier run). Each answer is sent once:
//      answers already recorded in the lesson's sourceText are skipped on re-runs.
//   "forcePublish": true → publish even with open questions. Only when the owner approved the lesson
//      in person; the open questions are printed as a warning.
// Cost with a real LLM: 1 call per new lesson + 1 per language when a lesson is published.
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { addDays, today } from "@/lib/dates";
import { languages } from "@/lib/static";
import type { Lang, Lesson, Worker } from "@/types";

const BASE = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const TOKEN = process.env.OWNER_TOKEN ?? "";
const FILE = path.join(process.cwd(), process.env.SETUP_FILE || "data/real-setup.json");

const langCodes = languages.map((l) => l.code) as [Lang, ...Lang[]];
const setupSchema = z.object({
  workers: z.array(
    z.object({
      name: z.string().trim().min(1),
      phone: z.string().regex(/^\d{8,15}$/, "digits only, with country code, no +"),
      language: z.enum(langCodes),
      // true = the worker agreed in person to get briefings; otherwise they must reply YES on WhatsApp first.
      optedIn: z.boolean().default(false),
    }),
  ),
  lessons: z.array(
    z.object({
      instruction: z.string().trim().min(1),
      category: z.enum(["hygiene", "serving", "prep", "cleaning", "pricing", "other"]).optional(),
      mistakeTypeId: z.string().optional(),
      answers: z.array(z.object({ question: z.string().trim().min(1), answer: z.string().trim().min(1) })).default([]),
      forcePublish: z.boolean().default(false),
    }),
  ),
});

type BriefingRow = { id: string; workerId: string; lessonTitle: string; reason: string; link: string; waShareLink: string | null };

async function api<T>(method: string, route: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}/api${route}`, {
    method,
    headers: { "x-owner-token": TOKEN, ...(body !== undefined && { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as { ok: boolean; data?: T; error?: { code: string; message: string } } | null;
  if (!json?.ok) throw new Error(`${method} ${route} -> ${res.status} ${json?.error ? `${json.error.code}: ${json.error.message}` : "(no JSON body)"}`);
  return json.data as T;
}

// answerLesson appends "\n\nOwner answers:…" to sourceText, so a lesson matches its instruction
// before and after the owner answered its questions.
const norm = (s: string) => s.trim().replace(/\s+/g, " ");
const sourceMatches = (sourceText: string, instruction: string) =>
  norm(sourceText.split("\n\nOwner answers:")[0]) === norm(instruction);
// The answer endpoint records each answer in sourceText as "- question → answer".
const alreadyAnswered = (sourceText: string, a: { question: string; answer: string }) =>
  norm(sourceText).includes(norm(`- ${a.question} → ${a.answer}`));

async function main() {
  if (!TOKEN) throw new Error("Set OWNER_TOKEN (same value as the server)");
  const setup = setupSchema.parse(JSON.parse(readFileSync(FILE, "utf8")));
  await api("GET", "/auth/check");
  console.log(`Target: ${BASE}\nSetup:  ${path.relative(process.cwd(), FILE)} (${setup.workers.length} workers, ${setup.lessons.length} lessons)\n`);

  // ---- workers ----
  console.log("== Workers");
  const existing = await api<Worker[]>("GET", "/workers");
  const byPhone = new Map(existing.map((w) => [w.phone, w]));
  for (const w of setup.workers) {
    let worker = byPhone.get(w.phone);
    if (worker) {
      console.log(`  skip    ${w.name} (${w.phone} already exists as ${worker.id})`);
    } else {
      worker = await api<Worker>("POST", "/workers", { name: w.name, phone: w.phone, language: w.language });
      byPhone.set(w.phone, worker);
      console.log(`  created ${worker.name} (${worker.id}, ${worker.language})`);
    }
    if (w.optedIn && !worker.optedIn) {
      worker = await api<Worker>("PATCH", `/workers/${worker.id}`, { optedIn: true });
      byPhone.set(w.phone, worker);
      console.log(`          opted in (agreed in person)`);
    }
  }

  // ---- lessons ----
  console.log("\n== Lessons");
  const lessons = await api<Lesson[]>("GET", "/lessons");
  let open = 0;
  for (const [i, l] of setup.lessons.entries()) {
    let lesson = lessons.find((x) => sourceMatches(x.sourceText, l.instruction));
    if (lesson) {
      console.log(`  ${i + 1}. skip generate: matches ${lesson.id} "${lesson.title}" (${lesson.status})`);
    } else {
      lesson = await api<Lesson>("POST", "/lessons/generate", { text: l.instruction, ...(l.category && { category: l.category }), ...(l.mistakeTypeId && { mistakeTypeId: l.mistakeTypeId }) });
      lessons.push(lesson);
      console.log(`  ${i + 1}. generated ${lesson.id} "${lesson.title}" (${lesson.steps.length} steps)`);
    }
    // Answers first (even for a published lesson: answering adds facts, and the lesson becomes a
    // draft again until it's re-published below). Each answer is sent only once across re-runs.
    const pending = l.answers.filter((a) => !alreadyAnswered(lesson!.sourceText, a));
    if (pending.length) {
      lesson = await api<Lesson>("POST", `/lessons/${lesson.id}/answer`, { answers: pending });
      lessons[lessons.findIndex((x) => x.id === lesson!.id)] = lesson;
      console.log(`     answered ${pending.length} question(s); regenerated as a draft (${lesson.steps.length} steps)`);
    } else if (l.answers.length) {
      console.log(`     answers already applied`);
    }
    if (lesson.status === "published") continue;
    const openQs = lesson.questionsForOwner;
    if (openQs.length && !l.forcePublish) {
      open++;
      console.log(`     NOT published, ${openQs.length} open question(s) for the owner:`);
      for (const q of openQs) console.log(`       - ${q}`);
      console.log(`     Add "answers" for them in ${path.basename(FILE)} (or answer in the app), then re-run this script.`);
      continue;
    }
    if (openQs.length) {
      console.warn(`     WARNING: forcePublish with ${openQs.length} open question(s), owner approved in person:`);
      for (const q of openQs) console.warn(`       ! ${q}`);
    }
    await api<Lesson>("POST", `/lessons/${lesson.id}/publish`);
    console.log(`     published${openQs.length ? " (forced)" : ""}`);
  }

  // ---- tomorrow's briefings ----
  const date = addDays(today(), 1);
  console.log(`\n== Briefings for ${date} (MYT)`);
  await api("POST", "/briefings/generate", { date });
  const rows = await api<BriefingRow[]>("GET", `/briefings?date=${date}`);
  for (const w of setup.workers) {
    const worker = byPhone.get(w.phone)!;
    const b = rows.find((r) => r.workerId === worker.id);
    if (!b) {
      console.log(`  ${worker.name}: no briefing. ${worker.optedIn ? "No published lesson yet?" : "Not opted in yet (reply YES on WhatsApp, or set optedIn: true if they agreed in person)."}`);
      continue;
    }
    console.log(`  ${worker.name} (${worker.language}): "${b.lessonTitle}" [${b.reason}]`);
    console.log(`    link:        ${b.link}`);
    console.log(`    waShareLink: ${b.waShareLink}`);
  }
  if (open) console.log(`\n${open} lesson(s) wait for the owner's answers; they are not published yet.`);
}

main().catch((e: unknown) => {
  console.error(`FAILED: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
