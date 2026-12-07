import { z } from "zod";
import type { StallFile } from "@/types";
import { stallFile } from "../static";
import { chatJson, isMock } from "./provider";
import { systemPrompt } from "./prompts";

// Second opinion on grounding: one cheap LLM call that only LISTS claims in the steps that the
// Stall Profile and the owner's instruction don't support ("a tray"). The numeric/Chinese
// heuristic in grounding.ts can't catch invented wording; this can. It never edits steps:
// each claim becomes an owner question, and the owner decides.
const TASK = `You are a strict fact checker for a draft training lesson. Do NOT rewrite anything.
For each step, list specific claims (objects, places, times, amounts, people, rules, dish details) that are
NOT supported by the Stall Profile or the owner's instruction. Rewording a supported fact is fine. Plain actions
the instruction implies are fine. If everything is supported, return an empty list.
Return JSON: {"unsupported": [{"stepNo": number, "claim": short noun phrase, as in "Step 2 mentions a tray"}]}`;

const Schema = z.object({
  unsupported: z.array(z.object({ stepNo: z.coerce.number().int(), claim: z.string().trim().min(1) })).default([]),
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
    return out.unsupported
      .filter((c) => c.stepNo >= 1 && c.stepNo <= lesson.steps.length)
      .map((c) => ({ stepNo: c.stepNo, claim: c.claim.replace(/[.。]+$/, "") }))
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

export const claimQuestion = (c: UnsupportedClaim) => `Step ${c.stepNo} mentions ${c.claim}. Is that right?`;

// Adds one owner question per unsupported claim. Steps, title and everything else are returned untouched.
export async function withSelfCheck<D extends { title: string; steps: { text: string }[]; questionsForOwner: string[] }>(
  draft: D,
  instruction: string,
  profile: StallFile = stallFile,
): Promise<D> {
  const claims = await findUnsupportedClaims(draft, instruction, profile);
  if (!claims.length) return draft;
  const qs = claims.map(claimQuestion).filter((q) => !draft.questionsForOwner.includes(q));
  return { ...draft, questionsForOwner: [...draft.questionsForOwner, ...qs] };
}
