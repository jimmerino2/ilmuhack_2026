import { generateBriefings } from "./briefings";
import { today } from "./dates";
import * as store from "./store";

// Made-up people with numbers that can't receive anything.
const WORKERS = [
  { id: "w_demo_1", name: "Demo Worker 1", phone: "60000000001", language: "en" },
  { id: "w_demo_2", name: "Demo Worker 2", phone: "60000000002", language: "ms" },
] as const;

// Call inside runAsDemo(). Gives a judge workers and today's briefings straight after sign-in.
export async function seedDemo(): Promise<void> {
  if ((await store.getAll("workers")).length === 0) {
    for (const w of WORKERS) {
      await store.insertIfAbsent("workers", { ...w, startDate: today(), optedIn: true, active: true });
    }
  }
  await generateBriefings();
}
