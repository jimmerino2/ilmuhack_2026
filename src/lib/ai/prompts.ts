import { stallFile } from "../static";
import type { StallFile } from "@/types";

// API_SPEC §5. Must be in EVERY generation prompt (food handling).
export const GROUNDING_RULES = `Use ONLY facts from the Stall Profile and the owner's instruction.
If a needed fact is missing (time, temperature, amount, price), do NOT guess.
Return it under "questions_for_owner".
Steps: max 10 words, one action each, simple verbs.
Keep dish names in Chinese + English as on the menu.
Output JSON.`;

// The full profile (facts + menu) as JSON, so nothing the model needs is left out.
export function profileText(profile: StallFile = stallFile): string {
  return JSON.stringify(profile, null, 2);
}

// Every AI call builds its system prompt here so the rules can't be forgotten.
export function systemPrompt(task: string, profile: StallFile = stallFile): string {
  return `${task}

RULES:
${GROUNDING_RULES}

STALL PROFILE (the only source of stall facts):
${profileText(profile)}`;
}
