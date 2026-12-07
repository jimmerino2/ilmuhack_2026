import { z } from "zod";

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export const CategorySchema = z.enum(["hygiene", "serving", "prep", "cleaning", "pricing", "other"]);

// "Steps: max 10 words" is enforced here too, so a long step triggers the retry.
export const StepTextSchema = z
  .string()
  .min(1)
  .refine((s) => words(s) <= 10, "step has more than 10 words");

export const LessonDraftSchema = z
  .object({
    title: z.string().min(1),
    category: CategorySchema,
    steps: z.array(z.object({ text: StepTextSchema, icon: z.string().optional() })).min(1).max(12),
    questions_for_owner: z.array(z.string()).default([]),
  })
  .transform(({ questions_for_owner, ...rest }) => ({ ...rest, questionsForOwner: questions_for_owner }));
export type LessonDraft = z.infer<typeof LessonDraftSchema>;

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

export const ProfileDraftSchema = z.object({
  profile: z.record(z.string(), z.unknown()),
  questions_for_owner: z.array(z.string()).default([]),
});

export const FeedbackSchema = z.object({ textSrc: z.string().min(1) });
