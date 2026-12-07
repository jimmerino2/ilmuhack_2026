// Briefing video: a short cartoon clip of the lesson steps, made by the gateway's async
// /v1/videos API (Grafilab: create → poll → GET /content, which 302s to the MP4).
// Same key and base URL as the chat model (LLM_API_KEY / LLM_BASE_URL).
import { createHash } from "node:crypto";
import { z } from "zod";
import { ApiError } from "../api";
import { isMock, normalizeBaseUrl, timed } from "./provider";
import type { LessonStep } from "@/types";

// Cheapest model on the gateway, at 480p. VIDEO_MODEL / VIDEO_SIZE override.
export const videoModel = () => process.env.VIDEO_MODEL || "byteplus/seedance-2-0-mini";
const videoSize = () => process.env.VIDEO_SIZE || "864x496"; // 480p 16:9

// Seedance accepts 4–15 s. About 2 s per step keeps it short and cheap.
export const videoSeconds = (steps: number) => Math.min(15, Math.max(5, steps * 2));

// Changes whenever step text changes, so the card can say whether the video still matches.
export const stepsHash = (steps: Pick<LessonStep, "text">[]) =>
  createHash("sha256").update(steps.map((s) => s.text).join("\n")).digest("hex").slice(0, 16);

// Video models garble on-screen text, so the prompt forbids it: the steps are acted out, not written.
// Only the owner's published steps go in. Nothing is added about times, amounts or prices.
export function videoPrompt(title: string, steps: Pick<LessonStep, "text">[]): string {
  const acts = steps.map((s, i) => `${i + 1}. ${s.text}`).join("\n");
  return [
    `A short, cheerful training video for staff at a Malaysian chicken rice hawker stall (Hainanese chicken rice: poached and roasted chicken, rice, stainless-steel counter, chopping board).`,
    `Style: cute 3D cartoon avatar, a friendly worker with a big round head, simple dot eyes, rounded body, smooth toy-like shading, bright clean colours, plain friendly background. Wearing an apron and cap.`,
    `The avatar acts out each step in order, clearly and slowly, one action per shot:`,
    acts,
    `Lesson: ${title}.`,
    `No on-screen text, no captions, no logos. Do not add any action that is not in the steps.`,
  ].join("\n");
}

const job = z.object({
  id: z.string(),
  status: z.enum(["queued", "in_progress", "completed", "failed"]),
  progress: z.number().optional().nullable(),
  seconds: z.union([z.string(), z.number()]).optional().nullable(),
  error: z.unknown().optional(),
});
export type VideoJob = z.infer<typeof job>;

const base = () => normalizeBaseUrl(process.env.LLM_BASE_URL) ?? "https://api.openai.com/v1";

async function call(path: string, init?: RequestInit): Promise<Response> {
  if (isMock()) throw new ApiError("NO_VIDEO_PROVIDER", "Video needs LLM_API_KEY (a gateway with /v1/videos).", 422);
  const res = await fetch(`${base()}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.LLM_API_KEY}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(50_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`[ai] video ${path} HTTP ${res.status}: ${body.slice(0, 300)}`);
    throw new ApiError("AI_ERROR", `Video service error (HTTP ${res.status}).`, 502);
  }
  return res;
}

// Billed per second when the job is created; failed jobs are refunded by the gateway.
export function startVideo(prompt: string, seconds: number): Promise<VideoJob> {
  return timed("video.create", async () => {
    const res = await call("/videos", {
      method: "POST",
      body: JSON.stringify({ model: videoModel(), prompt, seconds: String(seconds), size: videoSize() }),
    });
    return job.parse(await res.json());
  });
}

export async function getVideoJob(id: string): Promise<VideoJob> {
  return job.parse(await (await call(`/videos/${encodeURIComponent(id)}`)).json());
}

// fetch follows the 302 and drops the Authorization header on the cross-origin hop.
export function downloadVideo(id: string): Promise<Buffer> {
  return timed("video.download", async () => {
    const res = await call(`/videos/${encodeURIComponent(id)}/content`);
    return Buffer.from(await res.arrayBuffer());
  });
}

export const jobError = (j: VideoJob): string => {
  const e = j.error as { message?: unknown } | string | null | undefined;
  if (typeof e === "string") return e;
  return typeof e?.message === "string" ? e.message : "Video generation failed.";
};
