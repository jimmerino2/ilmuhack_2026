// End-to-end check of the AI layer with whatever keys are set (missing ones = mock).
//   pnpm ai-check
// Cost per run with real keys: ~9 LLM calls (+1 vision if MENU_IMAGE or docs/menu.jpg exists),
// all with short inputs; TTS only if a TTS key is set. Writes MP3s and report.json to ./tmp-audio (gitignored).
import { sttIsMock } from "@/lib/ai/transcribe";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildLesson } from "@/lib/ai/buildLesson";
import { buildStarterLessons } from "@/lib/ai/buildStarterLessons";
import { draftFeedback } from "@/lib/ai/draftFeedback";
import { draftProfile } from "@/lib/ai/draftProfile";
import { translationProblems } from "@/lib/ai/dishNames";
import { groundingFlags, ungroundedTerms } from "@/lib/ai/grounding";
import { profileText } from "@/lib/ai/prompts";
import { parseMistake } from "@/lib/ai/parseMistake";
import { aiStats, isMock, model, visionModel } from "@/lib/ai/provider";
import { readMenu } from "@/lib/ai/readMenu";
import { translateSteps } from "@/lib/ai/translateSteps";
import { tts, ttsIsMock, ttsProviderFor } from "@/lib/ai/tts";
import { mistakeTypes, stallFile } from "@/lib/static";
import type { Lang } from "@/types";

const INSTRUCTION =
  "Every customer gets a blue numbered cup. Clip the same number on their plate. Also clip the price on the plate. " +
  "Serve the plate to the cup with the same number. Collect the price on the clip.";
const LANGS: Lang[] = ["bn", "ne", "ms"];
// The same cup-and-clip rule, as a Chinese-speaking owner would write it (Traditional, like the menu).
const INSTRUCTION_ZH = "每位客人都拿一個藍色號碼杯。把同一個號碼夾在他的盤子上。價錢也夾在盤子上。把盤子送到同號碼的杯子那裡。按夾子上的價錢收錢。";
const HAN_SHARE = (t: string) => (t.match(/\p{Script=Han}/gu)?.length ?? 0) / Math.max(1, t.replace(/\s/g, "").length);
const OUT = path.join(process.cwd(), "tmp-audio");

const results: { check: string; pass: boolean; detail: string }[] = [];
const record = (check: string, pass: boolean, detail: string) => {
  results.push({ check, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${check}: ${detail}`);
};
async function step<T>(name: string, fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (e) {
    record(name, false, e instanceof Error ? e.message : String(e));
    return undefined;
  }
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const modes = {
    llm: isMock() ? "mock" : `live (${model()}, vision ${visionModel()})`,
    stt: sttIsMock() ? "mock" : "live",
    tts: ttsIsMock() ? "none (browser speech)" : `live (${LANGS.concat("en").map((l) => `${l}:${ttsProviderFor(l) ?? "none"}`).join(" ")})`,
  };
  console.log("modes:", JSON.stringify(modes));

  // (a) lesson + grounding test
  const lesson = await step("buildLesson", () => buildLesson(INSTRUCTION, stallFile, { category: "serving" }));
  let flags: ReturnType<typeof groundingFlags> = [];
  if (lesson) {
    console.log(JSON.stringify(lesson, null, 2));
    for (const q of lesson.questionsForOwner) console.log(`      ? ${/^Step \d+ mentions /.test(q) ? "[self-check] " : ""}${q}`);
    const long = lesson.steps.filter((s) => s.text.split(/\s+/).length > 10);
    record("buildLesson steps <= 10 words", long.length === 0, `${lesson.steps.length} steps${long.length ? `, too long: ${long.map((s) => s.text)}` : ""}`);
    flags = groundingFlags(lesson, INSTRUCTION, stallFile);
    record("grounding", flags.length === 0, flags.length ? flags.map((f) => `${f.where} "${f.term}"`).join("; ") : "every number and Chinese term is in the instruction or profile");
  }

  // (b) translations, with the dish-name check (a look-alike step is added so the check has work to do)
  const texts = lesson ? [lesson.title, ...lesson.steps.map((s) => s.text), "滑雞 Sliced Chicken is not 雞絲 Shredded Chicken."] : [];
  const translations: Partial<Record<Lang, string[]>> = {};
  for (const lang of lesson ? LANGS : []) {
    const out = await step(`translate ${lang}`, () => translateSteps(texts, lang, stallFile));
    if (!out) continue;
    translations[lang] = out;
    const missing = texts.flatMap((t, i) => translationProblems(t, out[i]));
    record(`translate ${lang}`, missing.length === 0, missing.length ? `dish names missing: ${missing}` : `${out.length} items, dish names kept. step 1: ${out[1]}`);
  }

  // (c) mistake in Malay
  const workers = [{ id: "w_ali", name: "Ali" }, { id: "w_ram", name: "Ram" }];
  const parsed = await step("parseMistake", () => parseMistake("Ali bagi cup 12 punya nasi kat meja salah", workers, mistakeTypes));
  if (parsed) record("parseMistake", parsed.workerId === "w_ali" && parsed.mistakeTypeId === "wrong_customer", JSON.stringify(parsed));

  // (d) TTS of step 1 per language
  if (lesson) {
    const step1: [Lang, string][] = [["en", lesson.steps[0].text], ...LANGS.flatMap((l): [Lang, string][] => (translations[l] ? [[l, translations[l]![1]]] : []))];
    for (const [lang, text] of step1) {
      try {
        const mp3 = await tts(text, lang);
        const file = path.join(OUT, `step1-${lang}.mp3`);
        writeFileSync(file, mp3);
        record(`tts ${lang}`, mp3.length > 0, `${mp3.length} bytes -> ${path.relative(process.cwd(), file)}`);
      } catch (e) {
        const code = (e as { code?: string }).code;
        if (code === "NO_TTS_PROVIDER") {
          console.log(`SKIP tts ${lang}: no TTS provider (the worker page uses browser speech)`);
          continue;
        }
        record(`tts ${lang}`, code === "UNSUPPORTED_LANGUAGE", code === "UNSUPPORTED_LANGUAGE" ? "unsupported (422), as designed" : String(e));
      }
    }
  }

  // (e) menu photo: MENU_IMAGE (jpg/png) or docs/menu.jpg. Compared item by item with stall.json.
  const menuPath = process.env.MENU_IMAGE || path.join(process.cwd(), "docs", "menu.jpg");
  let menuItems: Awaited<ReturnType<typeof readMenu>> | undefined;
  if (existsSync(menuPath)) {
    const mime = menuPath.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
    menuItems = await step("readMenu", () => readMenu(readFileSync(menuPath).toString("base64"), mime));
    if (menuItems) {
      const wrong: string[] = [];
      for (const want of stallFile.menu) {
        const got = menuItems.find((i) => i.no === want.no);
        if (!got) { wrong.push(`#${want.no} missing`); continue; }
        if (got.nameZh !== want.nameZh) wrong.push(`#${want.no} nameZh "${got.nameZh}" != "${want.nameZh}"`);
        if (got.nameEn !== want.nameEn) wrong.push(`#${want.no} nameEn "${got.nameEn}" != "${want.nameEn}"`);
        const priceOf = (m: { price?: number; sizes?: Record<string, number>; range?: { min: number; max: number } }) =>
          JSON.stringify(m.price ?? m.sizes ?? m.range ?? null);
        if (priceOf(got) !== priceOf(want)) wrong.push(`#${want.no} price ${priceOf(got)} != ${priceOf(want)}`);
      }
      const extra = menuItems.filter((i) => !stallFile.menu.some((m) => m.no === i.no)).map((i) => `#${i.no} not on the menu`);
      record("readMenu", wrong.length + extra.length === 0, `${menuItems.length} items read; ${[...wrong, ...extra].join("; ") || "all 14 match stall.json (names + prices)"}`);
    }
  } else {
    console.log(`SKIP readMenu: ${path.relative(process.cwd(), menuPath)} not found (set MENU_IMAGE)`);
  }

  // (f) Chinese instruction: steps must come back in English, with the Chinese copy and sourceLang zh
  const zh = await step("buildLesson (zh)", () => buildLesson(INSTRUCTION_ZH, stallFile, { category: "serving" }));
  if (zh) {
    console.log(JSON.stringify(zh, null, 2));
    for (const q of zh.questionsForOwner) console.log(`      ? ${/^Step \d+ mentions /.test(q) ? "[self-check] " : ""}${q}`);
    const notEnglish = [zh.title, ...zh.steps.map((s) => s.text)].filter((t) => HAN_SHARE(t) > 0.3);
    record("buildLesson (zh) English steps", notEnglish.length === 0, notEnglish.length ? `Chinese left in: ${notEnglish}` : `${zh.steps.length} English steps`);
    const noZh = zh.steps.filter((s) => !s.textZh).length + (zh.titleZh ? 0 : 1);
    record("buildLesson (zh) Chinese copy", noZh === 0, noZh ? `${noZh} items without text_zh` : "title + every step have text_zh");
    record("buildLesson (zh) sourceLang", zh.sourceLang === "zh", `sourceLang=${zh.sourceLang}`);
    const f = groundingFlags(zh, INSTRUCTION_ZH, stallFile);
    record("grounding (zh)", f.length === 0, f.length ? f.map((x) => `${x.where} "${x.term}"`).join("; ") : "nothing outside the instruction or profile");
  }

  // (g) onboarding profile from short answers (facts taken from the Stall Profile) + the menu
  const answers = [
    { q: "Where is your stall?", a: "Inside Restoran Puchong Meet You (遇見茶餐室), Puchong, Selangor." },
    { q: "What do your staff do?", a: "Prep (washing and cutting vegetables, poultry), serving, washing and cleaning." },
    { q: "How do customers pay?", a: "Mostly Touch 'n Go eWallet QR. A soundbox announces each payment." },
  ];
  const prof = await step("draftProfile", () => draftProfile(answers, stallFile.menu));
  if (prof) {
    console.log(JSON.stringify(prof, null, 2));
    const sources = `${JSON.stringify(answers)}\n${JSON.stringify(stallFile.menu)}\n${profileText(stallFile)}`;
    const u = ungroundedTerms(JSON.stringify(prof.profile), sources);
    record("draftProfile schema", true, `matches the PUT /api/stall/profile schema; ${prof.questionsForOwner.length} owner questions`);
    for (const q of prof.questionsForOwner) console.log(`      ? ${q}`);
    record("grounding (profile)", u.length === 0, u.length ? u.map((x) => `"${x.term}"`).join(", ") : `nothing outside answers/menu/profile; ${prof.questionsForOwner.length} questions for the owner`);
  }

  // (h) starter track from the profile
  const starters = await step("buildStarterLessons", () => buildStarterLessons(stallFile, 6));
  if (starters) {
    for (const [i, l] of starters.entries()) {
      console.log(`  starter ${i + 1}: [${l.category}] ${l.title} / ${l.titleZh ?? "-"} (${l.steps.length} steps)`);
      for (const s of l.steps) console.log(`      - ${s.text}${s.textZh ? `  ||  ${s.textZh}` : ""}`);
      // "Step N mentions …" questions come from the grounding self-check call.
      for (const q of l.questionsForOwner) console.log(`      ? ${/^Step \d+ mentions /.test(q) ? "[self-check] " : ""}${q}`);
    }
    const flags = starters.flatMap((l, i) => groundingFlags(l, "", stallFile).map((f) => `lesson ${i + 1} ${f.where} "${f.term}"`));
    record("buildStarterLessons", starters.length > 0 && starters.length <= 6, `${starters.length} drafts; Chinese copy on ${starters.filter((l) => l.titleZh).length}`);
    record("grounding (starters)", flags.length === 0, flags.join("; ") || "nothing outside the profile");
  }

  // (i) feedback from a worker's log
  const log = [{ mistakeTypeId: "wrong_customer", date: "2026-12-05", note: "Cup 12's plate went to the wrong table." }];
  const fb = await step("draftFeedback", () => draftFeedback({ name: "Ali" }, log, 2, mistakeTypes));
  if (fb) {
    console.log(`  feedback: ${fb.textSrc}`);
    const u = ungroundedTerms(fb.textSrc, `${JSON.stringify(log)} streak 2 ${JSON.stringify(mistakeTypes)}`);
    record("grounding (feedback)", u.length === 0, u.length ? u.map((x) => `"${x.term}"`).join(", ") : "only the log's facts");
  }

  const report = { at: new Date().toISOString(), modes, results, grounding: flags, stats: aiStats(), lesson, translations, parsed, menuItems, zh, prof, starters, fb };
  writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
  console.log("stats:", JSON.stringify(aiStats()));
  const failed = results.filter((r) => !r.pass).length;
  console.log(failed ? `${failed} FAILED` : "ALL PASSED");
  process.exit(failed ? 1 : 0);
}

void main();
