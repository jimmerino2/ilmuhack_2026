import * as store from "./store";
import { nowIso } from "./dates";
import { hygieneItems, languages, mistakeTypes, stallFile } from "./static";
import type { MenuItemsDraft } from "@/lib/ai/schemas";
import type { MenuItem, StallFile, StallProfile } from "@/types";

// The owner-approved profile (runtime) wins over data/static/stall.json.
export async function getStallFile(): Promise<StallFile> {
  const saved = await store.getById("stall-profile", "profile");
  if (!saved) return stallFile;
  const { id: _id, menu, ...profile } = saved;
  void _id;
  return { profile, menu: menu ?? stallFile.menu };
}

export async function getStall() {
  const { profile, menu } = await getStallFile();
  return { profile, menu, mistakeTypes, hygieneItems, languages };
}

// What a menu photo says, applied by dish number. Dishes not in the photo are kept, so a photo of
// half the menu can't delete the rest.
export function mergeMenu(current: MenuItem[], read: MenuItemsDraft): MenuItem[] {
  const byNo = new Map(current.map((m) => [m.no, m]));
  for (const item of read) {
    const old = byNo.get(item.no);
    const priced = item.price !== undefined || item.sizes !== undefined || item.range !== undefined;
    const { price, sizes, range, needsConfirm, ...rest } = old ?? { category: "main" as const };
    // A new price replaces every old price form and settles "please confirm".
    byNo.set(item.no, priced ? { ...rest, ...item } : { ...rest, price, sizes, range, needsConfirm, ...item });
  }
  return [...byNo.values()].sort((a, b) => a.no - b.no);
}

export async function saveMenu(read: MenuItemsDraft): Promise<MenuItem[]> {
  const { profile, menu } = await getStallFile();
  const next = mergeMenu(menu, read);
  await store.upsert("stall-profile", { ...profile, menu: next, id: "profile" as const });
  return next;
}

export const DEFAULT_BRIEFING_TIME = "06:45";

export interface StallTimes {
  open: string;
  close: string;
  briefingTime: string;
}

export async function getTimes(): Promise<StallTimes> {
  const { profile } = await getStallFile();
  const hours = profile.hours.options[0];
  return {
    open: hours?.open ?? "07:30",
    close: hours?.close ?? "15:00",
    briefingTime: profile.briefingTime ?? DEFAULT_BRIEFING_TIME,
  };
}

// The owner's hours replace the conflicting ones from the poster and Facebook.
// Not a profile approval, so approvedAt is left as it was.
export async function saveTimes({ open, close, briefingTime }: StallTimes): Promise<StallTimes> {
  const { profile, menu } = await getStallFile();
  await store.upsert("stall-profile", {
    ...profile,
    menu,
    id: "profile" as const,
    hours: { needsConfirm: false, options: [{ open, close, source: "owner" }] },
    briefingTime,
  });
  return { open, close, briefingTime };
}

export async function saveProfile(profile: StallProfile): Promise<StallProfile> {
  // A profile drafted by the AI has no briefing time: keep the owner's.
  const current = await getStallFile();
  const briefingTime = profile.briefingTime ?? current.profile.briefingTime;
  const record = { ...profile, briefingTime, menu: current.menu, id: "profile" as const, approvedAt: nowIso() };
  const saved = await store.upsert("stall-profile", record); // whole profile, last write wins
  const { id: _id, menu: _menu, ...out } = saved;
  void _id;
  void _menu;
  return out;
}
