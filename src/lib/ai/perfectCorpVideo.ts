import { z } from "zod";
import { ApiError, validation } from "@/lib/api";
import type { Lesson, StallFile } from "@/types";

const BASE_URL = "https://yce-api-01.makeupar.com";
const CREATE_PATH = "/s2s/v2.0/task/text-to-video/youcam";
const MODEL = "youcam-video-v2";

const createResponseSchema = z.object({
  status: z.number().optional(),
  data: z.object({ task_id: z.string().min(1) }).passthrough(),
}).passthrough();

const resultUrlSchema = z.string().url().refine((value) => value.startsWith("https://"));
const resultSchema = z.union([
  z.object({ url: resultUrlSchema }).passthrough(),
  z.array(z.object({ url: resultUrlSchema }).passthrough()).min(1),
  resultUrlSchema,
]).nullable().optional();
const providerTaskStatusSchema = z.enum(["running", "success", "error"]);
const statusResponseSchema = z.object({
  status: z.number().optional(),
  task_status: providerTaskStatusSchema.optional(),
  error: z.string().nullable().optional(),
  error_message: z.string().optional(),
  url: resultUrlSchema.optional(),
  results: resultSchema,
  data: z.object({
    task_status: providerTaskStatusSchema.optional(),
    error: z.string().nullable().optional(),
    error_message: z.string().optional(),
    url: resultUrlSchema.optional(),
    results: resultSchema,
  }).passthrough().optional(),
}).passthrough();

export type ProviderVideoStatus = "running" | "success" | "error";

export function perfectCorpVideoEnabled(): boolean {
  return !!process.env.PERFECTCORP_API_KEY?.trim();
}

// The provider accepts one prompt, so include the full fact source and the required grounding
// rules in the same request as the visual direction.
export function buildBriefingVideoPrompt(lesson: Lesson, stall: StallFile): string {
  const steps = [...lesson.steps]
    .sort((a, b) => a.stepNo - b.stepNo)
    .map((step) => `${step.stepNo}. ${step.text}`)
    .join("\n");
  const prompt = [
    `Owner's instruction:\n${lesson.sourceText}`,
    `Today's briefing:\nTitle: ${lesson.title}\nSteps:\n${steps}`,
    `Full Stall Profile:\n${JSON.stringify(stall)}`,
    "Use ONLY facts from the Stall Profile and the owner's instruction.",
    'If a needed fact is missing (time, temperature, amount, price), do NOT guess. Return it under "questions_for_owner".',
    "Steps: max 10 words, one action each, simple verbs.",
    "Keep dish names in Chinese + English as on the menu. Output JSON.",
    "Create a silent, vertical, realistic training visual for Miao Miao Chicken Rice. Show only an action explicitly described in today's briefing. No captions, written text, prices, quantities, temperatures, schedules, logos, or extra food-handling actions. Use a clean hawker-stall setting and simple camera movement.",
  ].join("\n\n");
  if (prompt.length > 5000) {
    throw validation("The full Stall Profile and briefing exceed Perfect Corp's 5000-character prompt limit");
  }
  return prompt;
}

function apiKey(): string {
  const key = process.env.PERFECTCORP_API_KEY?.trim();
  if (!key) throw new ApiError("AI_ERROR", "PERFECTCORP_API_KEY is not configured", 503);
  return key;
}

async function requestJson<T>(path: string, schema: z.ZodType<T>, init: RequestInit): Promise<T> {
  const key = apiKey();
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...init.headers,
      },
      signal: AbortSignal.timeout(45_000),
      cache: "no-store",
    });
  } catch {
    throw new ApiError("AI_ERROR", "Could not reach Perfect Corp video generation", 502);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError("AI_ERROR", "Perfect Corp returned an invalid response", 502);
  }
  if (!response.ok) {
    const providerError = z.object({ error: z.string().optional(), error_code: z.string().optional() }).passthrough().safeParse(payload);
    console.error("[ai] perfectCorpVideo request failed", response.status, providerError.success ? providerError.data.error_code : "invalid error payload");
    throw new ApiError("AI_ERROR", "Perfect Corp video generation failed. Check the API key, credits, and prompt.", 502);
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    console.error("[ai] perfectCorpVideo returned invalid JSON shape");
    throw new ApiError("AI_ERROR", "Perfect Corp returned an invalid video task response", 502);
  }
  return parsed.data;
}

export async function createPerfectCorpVideo(lesson: Lesson, stall: StallFile): Promise<string> {
  const prompt = buildBriefingVideoPrompt(lesson, stall);
  const response = await requestJson(CREATE_PATH, createResponseSchema, {
    method: "POST",
    body: JSON.stringify({
      model: MODEL,
      prompt,
      resolution: "720P",
      ratio: "9:16",
      dst_duration: 5,
      prompt_extend: false,
    }),
  });
  return response.data.task_id;
}

function resultUrl(value: z.infer<typeof resultSchema>): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0]?.url;
  return value?.url;
}

export async function getPerfectCorpVideo(taskId: string): Promise<{
  status: ProviderVideoStatus;
  videoUrl?: string;
}> {
  const response = await requestJson(
    `${CREATE_PATH}/${encodeURIComponent(taskId)}`,
    statusResponseSchema,
    { method: "GET" },
  );
  const videoUrl = response.data?.url ?? response.url ?? resultUrl(response.data?.results) ?? resultUrl(response.results);
  const status = response.data?.task_status ?? response.task_status ?? (videoUrl ? "success" : "running");
  if (status === "success" && !videoUrl) {
    throw new ApiError("AI_ERROR", "Perfect Corp completed the task without a video URL", 502);
  }
  return { status, videoUrl: status === "success" ? videoUrl : undefined };
}
