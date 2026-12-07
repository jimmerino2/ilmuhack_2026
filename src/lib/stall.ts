import * as store from "./store";
import { nowIso } from "./dates";
import { hygieneItems, languages, mistakeTypes, stallFile } from "./static";
import type { StallFile, StallProfile } from "@/types";

// The owner-approved profile (runtime) wins over data/static/stall.json.
export async function getStallFile(): Promise<StallFile> {
  const saved = await store.getById("stall-profile", "profile");
  if (!saved) return stallFile;
  const { id: _id, ...profile } = saved;
  void _id;
  return { profile, menu: stallFile.menu };
}

export async function getStall() {
  const { profile, menu } = await getStallFile();
  return { profile, menu, mistakeTypes, hygieneItems, languages };
}

export async function saveProfile(profile: StallProfile): Promise<StallProfile> {
  const record = { ...profile, id: "profile" as const, approvedAt: nowIso() };
  const saved = (await store.getById("stall-profile", "profile"))
    ? await store.update("stall-profile", "profile", record)
    : await store.insert("stall-profile", record);
  const { id: _id, ...out } = saved!;
  void _id;
  return out;
}
