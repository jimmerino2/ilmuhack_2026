import { z } from "zod";

import { findDishMentions } from "./dishNames";

// A menu dish name ("怡保芽菜滑雞飯 Ipoh Bean Sprouts Chicken Rice") counts as ONE word, so the
// required full names don't push a step over the 10-word limit.
const words = (s: string) => {
  let t = s;
  for (const m of findDishMentions(s).reverse()) t = `${t.slice(0, m.start)} DISH ${t.slice(m.end)}`;
  return t.replace(/DISH(\s+DISH)+/g, "DISH").trim().split(/\s+/).filter(Boolean).length;
};

export const CategorySchema = z.enum(["hygiene", "serving", "prep", "cleaning", "pricing", "other"]);

// "Steps: max 10 words" is enforced here too, so a long step triggers the retry.
export const StepTextSchema = z
  .string()
  .min(1)
  .refine((s) => words(s) <= 10, "step has more than 10 words");

// Lesson text is always English (the translation source); `*_zh` is the owner's Chinese copy.
const StepDraftSchema = z.object({ text: StepTextSchema, icon: z.string().optional(), text_zh: z.string().min(1).optional() });
const LessonDraftBase = z.object({
  title: z.string().min(1),
  title_zh: z.string().min(1).optional(),
  category: CategorySchema,
  steps: z.array(StepDraftSchema).min(1).max(12),
  questions_for_owner: z.array(z.string()).default([]),
  source_lang: z.string().optional(), // language of the owner's instruction, as the model saw it
});

const toDraft = ({ title_zh, steps, questions_for_owner, source_lang, ...rest }: z.infer<typeof LessonDraftBase>) => ({
  ...rest,
  ...(title_zh && { titleZh: title_zh }),
  steps: steps.map(({ text_zh, ...s }) => ({ ...s, ...(text_zh && { textZh: text_zh }) })),
  questionsForOwner: questions_for_owner,
  ...(source_lang && { sourceLang: source_lang }),
});

export const LessonDraftSchema = LessonDraftBase.transform(toDraft);
export type LessonDraft = Omit<z.infer<typeof LessonDraftSchema>, "sourceLang"> & { sourceLang?: string };

// buildLesson: the Chinese copy is required.
export const BuildLessonSchema = LessonDraftBase.extend({
  title_zh: z.string().min(1),
  steps: z.array(StepDraftSchema.extend({ text_zh: z.string().min(1) })).min(1).max(12),
}).transform(toDraft);

export const MistakeDraftSchema = z.object({
  workerId: z.string().nullable(),
  mistakeTypeId: z.string().nullable(),
  note: z.string().default(""),
});
export type MistakeDraft = z.infer<typeof MistakeDraftSchema>;

export const MenuItemsSchema = z.object({
  items: z.array(
    z.object({
      no: z.number(),
      nameEn: z.string(),
      nameZh: z.string(),
      price: z.number().optional(),
      sizes: z.record(z.string(), z.number()).optional(),
      range: z.object({ min: z.number(), max: z.number() }).optional(),
    }),
  ),
});
export type MenuItemsDraft = z.infer<typeof MenuItemsSchema>["items"];

export const FeedbackSchema = z.object({ textSrc: z.string().min(1) });
