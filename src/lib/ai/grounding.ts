// Grounding test (food handling: never invent facts). A cheap heuristic, not a proof:
// numbers (times, temperatures, amounts, prices) and Chinese text in a lesson must appear in the
// owner's instruction or the Stall Profile. Wording ("wipe", "tongs") is not checked; the owner
// still reviews every draft.
import { profileText } from "./prompts";
import type { StallFile } from "@/types";

export interface GroundingFlag {
  where: string; // "title" | "step 2"
  term: string;
  kind: "number" | "chinese";
}

const NUMBER = /\d+(?:[.:]\d+)?/g;
const HAN = /[\p{Script=Han}]+/gu;

export function groundingFlags(
  lesson: { title: string; steps: { text: string }[] },
  instruction: string,
  profile?: StallFile,
): GroundingFlag[] {
  const sources = `${instruction}\n${profileText(profile)}`;
  // Compare numbers by value, so "RM 8.50" in a step matches 8.5 in stall.json. Times stay as text.
  const norm = (n: string) => (n.includes(":") ? n : String(parseFloat(n)));
  const sourceNumbers = new Set((sources.match(NUMBER) ?? []).map(norm));
  const flags: GroundingFlag[] = [];
  const parts: [string, string][] = [["title", lesson.title], ...lesson.steps.map((s, i): [string, string] => [`step ${i + 1}`, s.text])];
  for (const [where, text] of parts) {
    for (const m of text.match(NUMBER) ?? []) if (!sourceNumbers.has(norm(m))) flags.push({ where, term: m, kind: "number" });
    // Substring match, so "滑雞" is grounded by "怡保滑雞飯" on the menu.
    for (const m of text.match(HAN) ?? []) if (!sources.includes(m)) flags.push({ where, term: m, kind: "chinese" });
  }
  return flags;
}

// Turned into owner questions on the draft, so nothing ungrounded is published unnoticed.
export const flagsAsQuestions = (flags: GroundingFlag[]): string[] =>
  flags.map((f) => `Check ${f.where}: "${f.term}" is not in the Stall Profile or your instruction. Is it correct?`);
