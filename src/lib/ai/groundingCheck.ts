import { z } from "zod";
import type { StallFile } from "@/types";
import { stallFile } from "../static";
import { chatJson, isMock } from "./provider";
import { profileText, systemPrompt } from "./prompts";

// Second opinion on grounding: one cheap LLM call that only LISTS claims in the steps that the
// Stall Profile and the owner's instruction don't support ("a tray"). The numeric/Chinese
// heuristic in grounding.ts can't catch invented wording; this can. It never edits steps:
// each claim becomes an owner question, and the owner decides.
// One entry per step, evidence first: making the model look for the supporting sentence before it
// flags anything cut false positives on steps copied straight from the instruction (seen live).
const TASK = `You are a strict fact checker for a draft training lesson. Do NOT rewrite anything.
For EACH step: first look for the sentence in the owner's instruction or the Stall Profile that supports it,
and copy it into "evidence" (or null if there is none). Then, only if some specific detail of the step
(object, place, time, amount, person, rule, dish pairing) is supported by nothing, put that detail in
"unsupported" as a short noun phrase of at most 6 words, e.g. "a tray" or "the cup on the plate". Otherwise null.
Rewording a supported fact is fine. Plain actions the instruction or the profile's staff duties imply are fine.
Return JSON: {"steps": [{"stepNo": number, "evidence": string|null, "unsupported": string|null}]}`;

const Schema = z.object({
  steps: z
    .array(z.object({ stepNo: z.coerce.number().int(), evidence: z.string().nullish(), unsupported: z.string().nullish() }))
    .default([]),
});

export interface UnsupportedClaim {
  stepNo: number;
  claim: string;
}

// Returns [] in mock mode or when the check itself fails (logged): it must never block a lesson.
export async function findUnsupportedClaims(
  lesson: { title: string; steps: { text: string }[] },
  instruction: string,
  profile: StallFile = stallFile,
): Promise<UnsupportedClaim[]> {
  if (isMock()) return [];
  try {
    const out = await chatJson({
      label: "groundingCheck",
      system: systemPrompt(TASK, profile),
      user: JSON.stringify({
        owner_instruction: instruction || "(none: this lesson must use only the Stall Profile)",
        title: lesson.title,
        steps: lesson.steps.map((s, i) => ({ stepNo: i + 1, text: s.text })),
      }),
      schema: Schema,
    });
    const seen = new Set<string>();
    const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    return out.steps
      .filter((c) => c.stepNo >= 1 && c.stepNo <= lesson.steps.length && c.unsupported?.trim())
      .map((c) => ({ stepNo: c.stepNo, claim: c.unsupported!.trim().replace(/[.。]+$/, "") }))
      // An echo of the whole step isn't a claim: the model failed to isolate a detail.
      .filter((c) => norm(c.claim) !== norm(lesson.steps[c.stepNo - 1].text))
      .filter((c) => {
        const k = `${c.stepNo}:${c.claim.toLowerCase()}`;
        return !seen.has(k) && (seen.add(k), true);
      })
      .slice(0, 8);
  } catch (e) {
    console.warn(`[ai] groundingCheck skipped: ${e instanceof Error ? e.message : e}`);
    return [];
  }
}

const words = (t: string) => ` ${t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

// The checker sometimes flags wording the owner or the settings already gave (seen live: the dish
// name from the instruction). Asking the owner to confirm their own words is noise.
export const notAlreadyGiven = (claims: UnsupportedClaim[], instruction: string, profile: StallFile) => {
  const given = words(`${instruction}\n${profileText(profile)}`);
  return claims.filter((c) => !given.includes(words(c.claim)));
};

export const claimQuestion = (c: UnsupportedClaim) => `Step ${c.stepNo} mentions ${c.claim}. Is that right?`;

// Adds one owner question per unsupported claim. Steps, title and everything else are returned untouched.
export async function withSelfCheck<D extends { title: string; steps: { text: string }[]; questionsForOwner: string[] }>(
  draft: D,
  instruction: string,
  profile: StallFile = stallFile,
): Promise<D> {
  const claims = notAlreadyGiven(await findUnsupportedClaims(draft, instruction, profile), instruction, profile);
  if (!claims.length) return draft;
  const qs = claims.map(claimQuestion).filter((q) => !draft.questionsForOwner.includes(q));
  return { ...draft, questionsForOwner: [...draft.questionsForOwner, ...qs] };
}
