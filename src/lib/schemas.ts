import { z } from "zod";
import { DATE_RE, isDate } from "./dates";
import { languages } from "./static";
import type { Lang } from "@/types";

export const dateStr = z.string().regex(DATE_RE, "Use YYYY-MM-DD").refine(isDate, "Invalid date");

// Languages are extendable in languages.json, so validate against that file.
export const langSchema = z.custom<Lang>(
  (v) => typeof v === "string" && languages.some((l) => l.code === v),
  "Unsupported language",
);

export const categorySchema = z.enum(["hygiene", "serving", "prep", "cleaning", "pricing", "other"]);

const phone = z.string().regex(/^\d{8,15}$/, "Phone must be digits only, E.164 without '+' (e.g. 60123456789)");

export const workerCreateSchema = z.object({
  name: z.string().trim().min(1),
  phone,
  language: langSchema,
  startDate: dateStr.optional(),
});

export const workerPatchSchema = z
  .object({
    name: z.string().trim().min(1),
    phone,
    language: langSchema,
    startDate: dateStr,
    optedIn: z.boolean(),
    active: z.boolean(),
  })
  .partial()
  .strict();

export const stepInputSchema = z.object({
  text: z.string().trim().min(1),
  icon: z.string().optional(),
  imageUrl: z.string().optional(),
});

export const lessonPatchSchema = z
  .object({
    title: z.string().trim().min(1),
    steps: z.array(stepInputSchema).min(1),
    category: categorySchema,
    mistakeTypeId: z.string(),
  })
  .partial()
  .strict();

export const generateSchema = z.object({
  text: z.string().trim().min(1),
  category: categorySchema.optional(),
  mistakeTypeId: z.string().optional(),
});

export const pinSchema = z
  .object({ lessonId: z.string().min(1), dateFrom: dateStr, dateTo: dateStr })
  .refine((p) => p.dateFrom <= p.dateTo, "dateFrom must be on or before dateTo");

export const mistakeCreateSchema = z.object({
  workerId: z.string().min(1),
  mistakeTypeId: z.string().min(1),
  note: z.string().optional(),
});

export const mistakeQuerySchema = z.object({
  from: dateStr.optional(),
  to: dateStr.optional(),
  workerId: z.string().optional(),
});

export const closingCheckSchema = z.object({ date: dateStr.optional(), allGood: z.boolean() });

export const briefingVideoSchema = z.object({ force: z.boolean().optional() }).strict();

export const profileSchema = z.object({
  name: z.object({ en: z.string(), zh: z.string() }),
  tagline: z.object({ zh: z.string(), en: z.string() }),
  location: z.string(),
  mealsServed: z.array(z.string()),
  hours: z.object({
    needsConfirm: z.boolean(),
    options: z.array(z.object({ open: z.string(), close: z.string(), source: z.string() })),
  }),
  services: z.array(z.string()),
  payment: z.string(),
  contact: z.string(),
  ownerLanguages: z.array(z.string()),
  operations: z.array(z.string()),
  trainingHotspots: z.array(z.string()),
  openQuestions: z.array(z.string()),
});
