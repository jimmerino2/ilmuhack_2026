import type { Mistake, MistakeType, Worker } from "@/types";
import { chatJson, isMock } from "./provider";
import { systemPrompt } from "./prompts";
import { FeedbackSchema } from "./schemas";

const TASK = `Write feedback for one worker in the owner's voice: exactly 1 encouraging line and 1 gentle tip.
Use only the data given. Do not invent stall rules. Return JSON: {"textSrc": string}`;

// P2. Always a draft: the owner approves before anything is sent.
export async function draftFeedback(
  worker: Pick<Worker, "name">,
  mistakes: Pick<Mistake, "mistakeTypeId" | "date" | "note">[],
  streak: number,
  mistakeTypes: Pick<MistakeType, "id" | "label">[],
): Promise<{ textSrc: string }> {
  const labelOf = (id: string) => mistakeTypes.find((t) => t.id === id)?.label ?? id;
  if (isMock()) {
    const latest = [...mistakes].sort((a, b) => b.date.localeCompare(a.date))[0];
    const praise = streak > 0
      ? `Good job, ${worker.name}! ${streak} day${streak === 1 ? "" : "s"} without a mistake.`
      : `Thank you for your hard work, ${worker.name}.`;
    const tip = latest ? ` Tip: take extra care with "${labelOf(latest.mistakeTypeId).toLowerCase()}".` : "";
    return { textSrc: praise + tip };
  }
  return chatJson({
    label: "draftFeedback",
    system: systemPrompt(TASK),
    user: JSON.stringify({
      worker: worker.name,
      streakDays: streak,
      recentMistakes: mistakes.map((m) => ({ type: labelOf(m.mistakeTypeId), date: m.date, note: m.note })),
    }),
    schema: FeedbackSchema,
  });
}
