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

// Numbers (by value; times as text) and Chinese runs in `text` that don't appear in `sources`.
export function ungroundedTerms(text: string, sources: string): { term: string; kind: "number" | "chinese" }[] {
  const norm = (n: string) => (n.includes(":") ? n : String(parseFloat(n)));
  const sourceNumbers = new Set((sources.match(NUMBER) ?? []).map(norm));
  const out: { term: string; kind: "number" | "chinese" }[] = [];
  for (const m of text.match(NUMBER) ?? []) if (!sourceNumbers.has(norm(m))) out.push({ term: m, kind: "number" });
  for (const m of text.match(HAN) ?? []) if (!sources.includes(m)) out.push({ term: m, kind: "chinese" });
  return out;
}

export function groundingFlags(
  lesson: { title: string; steps: { text: string }[] },
  instruction: string,
  profile?: StallFile,
): GroundingFlag[] {
  // Numbers compare by value, so "RM 8.50" matches 8.5 in stall.json. Chinese is a substring
  // match, so "滑雞" is grounded by "怡保滑雞飯" on the menu.
  const sources = `${instruction}\n${profileText(profile)}`;
  const parts: [string, string][] = [["title", lesson.title], ...lesson.steps.map((s, i): [string, string] => [`step ${i + 1}`, s.text])];
  return parts.flatMap(([where, text]) => ungroundedTerms(text, sources).map((t) => ({ where, ...t })));
}

// Turned into owner questions on the draft, so nothing ungrounded is published unnoticed.
export const flagsAsQuestions = (flags: GroundingFlag[]): string[] =>
  flags.map((f) => `Check ${f.where}: "${f.term}" is not in the Stall Profile or your instruction. Is it correct?`);
