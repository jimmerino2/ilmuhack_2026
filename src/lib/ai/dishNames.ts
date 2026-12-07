// Dish names must reach workers exactly as on the menu (e.g. "滑雞 Sliced Chicken"), because
// they match them to the menu board. Pure functions, used to post-check every translation.
import { stallFile } from "../static";
import type { MenuItem } from "@/types";

// A run of Chinese characters (optionally "A / B"), plus the Title-Case English words right after it.
const HAN_TERM = /[\p{Script=Han}]+(?:\s*\/\s*[\p{Script=Han}]+)*(?:\s+[A-Z][A-Za-z]*(?:\s+(?:[A-Z][A-Za-z]*|\+|&))*)?/gu;

// Terms in `source` that a translation must contain verbatim: Chinese dish names (with their
// English name when written "滑雞 Sliced Chicken") and menu English names that appear in the text.
export function protectedTerms(source: string, menu: Pick<MenuItem, "nameEn" | "nameZh">[] = stallFile.menu): string[] {
  const terms = new Set<string>();
  for (const m of source.matchAll(HAN_TERM)) terms.add(m[0].trim().replace(/\s+[+&]$/, ""));
  for (const item of menu) {
    if (source.includes(item.nameEn)) terms.add(item.nameEn);
    if (source.includes(item.nameZh)) terms.add(item.nameZh);
  }
  // Drop terms that are part of a longer kept term (e.g. "滑雞" inside "滑雞 Sliced Chicken").
  return [...terms].filter((t) => ![...terms].some((o) => o !== t && o.includes(t)));
}

export function missingTerms(source: string, translated: string, menu?: Pick<MenuItem, "nameEn" | "nameZh">[]): string[] {
  return protectedTerms(source, menu).filter((t) => !translated.includes(t));
}
