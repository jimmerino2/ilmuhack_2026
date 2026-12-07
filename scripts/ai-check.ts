// End-to-end check of the AI layer with whatever keys are set (missing ones = mock).
//   pnpm ai-check
// Cost per run with real keys: ~5 LLM calls (+1 vision if docs/menu.jpg exists) and up to 4 TTS
// clips, all with short inputs. Writes MP3s and report.json to ./tmp-audio (gitignored).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildLesson } from "@/lib/ai/buildLesson";
import { missingTerms } from "@/lib/ai/dishNames";
import { groundingFlags } from "@/lib/ai/grounding";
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
    stt: isMock("STT_API_KEY") ? "mock" : "live",
    tts: ttsIsMock() ? "none (browser speech)" : `live (${LANGS.concat("en").map((l) => `${l}:${ttsProviderFor(l) ?? "none"}`).join(" ")})`,
  };
  console.log("modes:", JSON.stringify(modes));

  // (a) lesson + grounding test
  const lesson = await step("buildLesson", () => buildLesson(INSTRUCTION, stallFile, { category: "serving" }));
  let flags: ReturnType<typeof groundingFlags> = [];
  if (lesson) {
    console.log(JSON.stringify(lesson, null, 2));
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
    const missing = texts.flatMap((t, i) => missingTerms(t, out[i]));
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

  // (e) menu photo
  const menuPath = path.join(process.cwd(), "docs", "menu.jpg");
  if (existsSync(menuPath)) {
    const items = await step("readMenu", () => readMenu(readFileSync(menuPath).toString("base64"), "image/jpeg"));
    if (items) record("readMenu", items.length > 0, `${items.length} items, first: ${JSON.stringify(items[0])}`);
  } else {
    console.log("SKIP readMenu: docs/menu.jpg not found");
  }

  const report = { at: new Date().toISOString(), modes, results, grounding: flags, stats: aiStats(), lesson, translations, parsed };
  writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
  console.log("stats:", JSON.stringify(aiStats()));
  const failed = results.filter((r) => !r.pass).length;
  console.log(failed ? `${failed} FAILED` : "ALL PASSED");
  process.exit(failed ? 1 : 0);
}

void main();
