import { z } from "zod";
import { profileSchema } from "../schemas";
import { stallFile } from "../static";
import type { MenuItem, StallProfile } from "@/types";
import { chatJson, isMock } from "./provider";
import { systemPrompt } from "./prompts";

const TASK = `Build a Stall Profile JSON from the owner's answers and menu, using the same keys as the example profile
(name, tagline, location, mealsServed, hours, services, payment, contact, ownerLanguages, operations, trainingHotspots, openQuestions).
Use exactly this shape for "profile":
{"name": {"en", "zh"}, "tagline": {"zh", "en"}, "location": string, "mealsServed": string[],
 "hours": {"needsConfirm": boolean, "options": [{"open": "HH:MM", "close": "HH:MM", "source": string}]},
 "services": string[], "payment": string, "contact": string, "ownerLanguages": string[],
 "operations": string[], "trainingHotspots": string[], "openQuestions": string[]}
Fill every field from the owner's answers first, then the menu, then the existing Stall Profile above.
Use "" or [] only when none of them has the fact.
questions_for_owner: ask ONLY about (a) fields that are still empty after that, or (b) facts marked ⚠ / needsConfirm
in the existing profile (e.g. opening hours, prices to confirm). NEVER ask about a field that already has a value
in the existing profile or the answers. One question per fact; don't repeat a question.
Return JSON: {"profile": {...}, "questions_for_owner": string[]}.`;

// Validated with the same schema PUT /api/stall/profile uses, so a draft can always be saved.
const DraftSchema = z.object({ profile: profileSchema, questions_for_owner: z.array(z.string()).default([]) });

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
    schema: DraftSchema,
  });
  return { profile: out.profile as StallProfile, questionsForOwner: out.questions_for_owner };
}
