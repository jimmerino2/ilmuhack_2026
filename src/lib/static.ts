// Read-only config from data/static/*.json, bundled at build time (works on Vercel).
import stallJson from "../../data/static/stall.json";
import languagesJson from "../../data/static/languages.json";
import hygieneJson from "../../data/static/hygiene.json";
import mistakeTypesJson from "../../data/static/mistake-types.json";
import starterJson from "../../data/static/starter-lessons.json";
import type { HygieneItem, LanguageInfo, Lesson, MistakeType, StallFile } from "@/types";

export const stallFile = stallJson as unknown as StallFile;
export const languages = languagesJson as LanguageInfo[];
export const hygieneItems = hygieneJson as unknown as HygieneItem[];
export const mistakeTypes = mistakeTypesJson as MistakeType[];
export const starterLessons = starterJson as unknown as Lesson[];
