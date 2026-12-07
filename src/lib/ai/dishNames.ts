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

// ---- Menu dishes: the (nameZh, nameEn) pair exactly as in stall.json ----
// A step that mentions a menu dish (by either name) must carry BOTH names exactly, so a worker can
// match it to the menu board. Canonical form: "<nameZh> <nameEn>", e.g. "怡保滑雞飯 Ipoh Chicken Rice".
// Component words that aren't menu items (滑雞, 雞絲 …) are handled by protectedTerms above.
type Dish = Pick<MenuItem, "nameZh" | "nameEn">;
export const canonicalDish = (d: Dish) => `${d.nameZh} ${d.nameEn}`;

interface Mention {
  start: number;
  end: number;
  dish: Dish;
  form: "zh" | "en";
  exact: boolean; // en: same case as the menu
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

// All dish mentions, longest names first, never overlapping: "Shredded Chicken Hor Fun" is dish 8,
// not dish 6 ("Chicken Hor Fun") inside it. English matches ignore case and need word boundaries.
export function findDishMentions(text: string, menu: Dish[] = stallFile.menu): Mention[] {
  const forms = menu
    .flatMap((dish) => [
      { dish, form: "zh" as const, re: new RegExp(escapeRe(dish.nameZh), "gu"), len: dish.nameZh.length },
      { dish, form: "en" as const, re: new RegExp(`(?<![A-Za-z])${escapeRe(dish.nameEn)}(?![A-Za-z])`, "giu"), len: dish.nameEn.length },
    ])
    .sort((a, b) => b.len - a.len);
  const taken = new Array<boolean>(text.length).fill(false);
  const out: Mention[] = [];
  for (const f of forms) {
    for (const m of text.matchAll(f.re)) {
      const start = m.index!, end = start + m[0].length;
      if (taken.slice(start, end).some(Boolean)) continue;
      taken.fill(true, start, end);
      out.push({ start, end, dish: f.dish, form: f.form, exact: f.form === "zh" || m[0] === f.dish.nameEn });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

const dishesIn = (mentions: Mention[]) => [...new Set(mentions.map((m) => m.dish))];
const complete = (mentions: Mention[], d: Dish) =>
  mentions.some((m) => m.dish === d && m.form === "zh") && mentions.some((m) => m.dish === d && m.form === "en" && m.exact);

// Dishes mentioned in `text` without both exact names, as canonical strings (for retry messages).
export function dishProblems(text: string, menu: Dish[] = stallFile.menu): string[] {
  const ms = findDishMentions(text, menu);
  return dishesIn(ms).filter((d) => !complete(ms, d)).map(canonicalDish);
}

const tidy = (s: string) =>
  s.replace(/\(\s*\)|（\s*）/g, "").replace(/\s+([.,!?;:。，！？])/g, "$1").replace(/\s{2,}/g, " ").trim();

// Deterministic rewrite of an English step: each incomplete dish mention becomes the canonical pair
// at its first position, and its other partial mentions are removed. Complete dishes are untouched.
export function canonicalizeDishes(text: string, menu: Dish[] = stallFile.menu): string {
  const ms = findDishMentions(text, menu);
  const fix = new Set(dishesIn(ms).filter((d) => !complete(ms, d)));
  if (!fix.size) return text;
  let out = "";
  let pos = 0;
  const done = new Set<Dish>();
  for (const m of ms) {
    if (!fix.has(m.dish)) continue;
    out += text.slice(pos, m.start) + (done.has(m.dish) ? "" : canonicalDish(m.dish));
    done.add(m.dish);
    pos = m.end;
  }
  return tidy(out + text.slice(pos));
}

// Deterministic repair of a translation of `source`: every dish in the source gets both exact names
// (the missing name is added next to the one that's there, or the pair is appended in parentheses),
// and every other protected term (e.g. "滑雞 Sliced Chicken") is restored the same way.
export function repairTranslation(source: string, translated: string, menu: Dish[] = stallFile.menu): string {
  let out = translated;
  for (const d of dishesIn(findDishMentions(source, menu))) {
    const ms = findDishMentions(out, menu).filter((m) => m.dish === d);
    if (complete(ms, d)) continue;
    const zh = ms.find((m) => m.form === "zh");
    const en = ms.find((m) => m.form === "en");
    if (zh && !en) out = out.slice(0, zh.end) + ` ${d.nameEn}` + out.slice(zh.end);
    else if (en) out = out.slice(0, en.start) + canonicalDish(d) + out.slice(en.end);
    else out = `${out} (${canonicalDish(d)})`;
  }
  for (const term of missingTerms(source, out, menu)) {
    const zhPart = term.match(/^[\p{Script=Han}\s/]+/u)?.[0].trim();
    const enPart = zhPart ? term.slice(term.indexOf(zhPart) + zhPart.length).trim() : "";
    if (zhPart && enPart && out.includes(zhPart)) out = out.replace(zhPart, `${zhPart} ${enPart}`);
    else out = `${out} (${term})`;
  }
  return tidy(out);
}

// Problems a translation of `source` has: missing protected terms or incomplete dishes.
export function translationProblems(source: string, translated: string, menu: Dish[] = stallFile.menu): string[] {
  const needDishes = dishesIn(findDishMentions(source, menu));
  const ms = findDishMentions(translated, menu);
  return [...new Set([...missingTerms(source, translated, menu), ...needDishes.filter((d) => !complete(ms, d)).map(canonicalDish)])];
}
