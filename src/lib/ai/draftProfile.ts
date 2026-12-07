import { z } from "zod";
import { stallFile } from "../static";
import type { MenuItem, StallProfile } from "@/types";
import { chatJson, isMock } from "./provider";
import { systemPrompt } from "./prompts";
import { ProfileDraftSchema } from "./schemas";

const TASK = `Build a Stall Profile JSON from the owner's answers and menu, using the same keys as the example profile
(name, tagline, location, mealsServed, hours, services, payment, contact, ownerLanguages, operations, trainingHotspots, openQuestions).
Return JSON: {"profile": {...}, "questions_for_owner": string[]}. Missing facts go in questions_for_owner.`;

// P2: POST /api/onboarding/profile. §5 has no named function for it, so it lives in its own file.
export async function draftProfile(
  answers: { q: string; a: string }[],
  menu: unknown,
): Promise<{ profile: StallProfile; questionsForOwner: string[] }> {
  if (isMock()) {
    return {
      profile: stallFile.profile,
      questionsForOwner: ["(Mock mode, no AI key) Showing the existing profile. Please review every field."],
    };
  }
  const out = await chatJson({
    label: "draftProfile",
    system: systemPrompt(TASK),
    user: `Answers: ${JSON.stringify(answers)}\nMenu: ${JSON.stringify(menu as MenuItem[])}`,
    schema: ProfileDraftSchema,
  });
  const profile = z.custom<StallProfile>((v) => typeof v === "object" && v !== null).parse(out.profile);
  return { profile, questionsForOwner: out.questions_for_owner };
}
