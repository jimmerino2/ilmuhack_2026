import { ok, route } from "@/lib/api";
import { DEMO_KEY, runAsDemo } from "@/lib/demo";
import { seedDemo } from "@/lib/demoSeed";

// Public: one-click sign-in to the sandbox. Seeding can translate through the LLM.
export const maxDuration = 60;

export const POST = route(async () => {
  await runAsDemo(seedDemo);
  return ok({ key: DEMO_KEY });
});
