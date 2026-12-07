import { nanoid } from "nanoid";
import { notFound } from "./api";
import { requireLesson } from "./lessons";
import * as store from "./store";
import type { Pin } from "@/types";

export const listPins = () => store.getAll("pins");

export async function createPin(input: Omit<Pin, "id">): Promise<Pin> {
  await requireLesson(input.lessonId);
  return store.insert("pins", { id: `p_${nanoid(8)}`, ...input });
}

export async function deletePin(id: string): Promise<{ deleted: true }> {
  if (!(await store.remove("pins", id))) throw notFound("Pin");
  return { deleted: true };
}
