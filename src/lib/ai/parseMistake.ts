import type { MistakeType, Worker } from "@/types";
import { ApiError } from "../api";
import { chatJson, isMock } from "./provider";
import { systemPrompt } from "./prompts";
import { MistakeDraftSchema } from "./schemas";

export interface ParsedMistake {
  workerId: string;
  mistakeTypeId: string;
  note: string;
}

const TASK = `The owner describes a mistake a worker made, in English, Malay or Chinese (often mixed). Pick the worker and the mistake type.
Mistake types (use the id exactly as given in the user message):
- wrong_customer: a dish went to the wrong customer or cup number.
- wrong_dish: the worker served a different dish than ordered (e.g. 滑雞 Sliced Chicken instead of 雞絲 Shredded Chicken, 鮮蝦 Prawn instead of 蝦雲吞 Prawn Wantan).
- wrong_price: the wrong amount was collected.
- hygiene, prep, cleaning: as named.
Return JSON: {"workerId": string|null, "mistakeTypeId": string|null, "note": short summary in English, keeping numbers (e.g. cup 12)}.
Use null when you cannot tell. Never guess a worker or type.`;

export async function parseMistake(
  text: string,
  workers: Pick<Worker, "id" | "name">[],
  mistakeTypes: Pick<MistakeType, "id" | "label">[],
): Promise<ParsedMistake> {
  const draft = isMock()
    ? mockParse(text, workers, mistakeTypes)
    : await chatJson({
        label: "parseMistake",
        system: systemPrompt(TASK),
        user: `Workers: ${JSON.stringify(workers)}\nMistake types: ${JSON.stringify(mistakeTypes)}\nOwner said: ${text}`,
        schema: MistakeDraftSchema,
      });

  // Validate against real ids: a model can invent ids.
  const worker = workers.find((w) => w.id === draft.workerId);
  const type = mistakeTypes.find((t) => t.id === draft.mistakeTypeId);
  if (!worker || !type) {
    throw new ApiError("AI_ERROR", "Could not tell which worker or mistake type. Please pick them manually.", 422);
  }
  return { workerId: worker.id, mistakeTypeId: type.id, note: draft.note || text };
}

const TYPE_WORDS: [string, RegExp][] = [
  ["wrong_dish", /wrong (dish|order|food)|different dish|instead of|shredded|sliced|wantan|prawn/i],
  ["wrong_customer", /customer|table|cup|wrong person|meja|pelanggan/i],
  ["wrong_price", /price|rm\s?\d|charge|change|amount|harga|duit/i],
  ["hygiene", /mask|glove|apron|cap|shoe|hygiene|phone/i],
  ["cleaning", /clean|wash|dirty/i],
  ["prep", /prep|cut|chop|vegetable|chicken/i],
];

function mockParse(text: string, workers: Pick<Worker, "id" | "name">[], types: Pick<MistakeType, "id">[]) {
  const worker = workers.find((w) => text.toLowerCase().includes(w.name.toLowerCase()));
  const typeId = TYPE_WORDS.find(([id, re]) => re.test(text) && types.some((t) => t.id === id))?.[0];
  return { workerId: worker?.id ?? null, mistakeTypeId: typeId ?? null, note: text.trim() };
}
