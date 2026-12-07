import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createPerfectCorpVideo, getPerfectCorpVideo, perfectCorpVideoEnabled } from "@/lib/ai/perfectCorpVideo";
import { stallFile, starterLessons } from "@/lib/static";

const OUTPUT = process.env.VIDEO_SAMPLE_OUT || "/private/tmp/stallmate-briefing-video-sample.mp4";
const WAIT_MS = 10_000;
const MAX_POLLS = 60;
const RESUME_TASK_ID = process.env.VIDEO_SAMPLE_TASK_ID?.trim();

async function main() {
  if (!perfectCorpVideoEnabled()) {
    throw new Error("Set PERFECTCORP_API_KEY in .env.local to generate the real video sample.");
  }
  const lesson = starterLessons.find((item) => item.id === "l_cup_clip");
  if (!lesson) throw new Error("Sample lesson l_cup_clip was not found.");

  const taskId = RESUME_TASK_ID || await createPerfectCorpVideo(lesson, stallFile);
  console.log(`Perfect Corp task started: ${taskId}`);
  for (let attempt = 0; attempt < MAX_POLLS; attempt++) {
    const task = await getPerfectCorpVideo(taskId);
    if (task.status === "error") throw new Error("Perfect Corp reported that video generation failed.");
    if (task.status === "success" && task.videoUrl) {
      const response = await fetch(task.videoUrl, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`Could not download the generated video (${response.status}).`);
      const bytes = Buffer.from(await response.arrayBuffer());
      await mkdir(path.dirname(OUTPUT), { recursive: true });
      await writeFile(OUTPUT, bytes);
      console.log(`Sample video saved to ${OUTPUT} (${bytes.byteLength} bytes).`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  }
  throw new Error("Video generation is still running after 10 minutes. Resume without another generation charge using VIDEO_SAMPLE_TASK_ID=<task-id> pnpm create-video-sample.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
