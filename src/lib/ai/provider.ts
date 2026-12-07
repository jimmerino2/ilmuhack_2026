import OpenAI from "openai";
import type { ZodType } from "zod";
import { ApiError } from "../api";

// Mock mode (AGENTS.md rule 8): no key means every AI function returns mock data.
export const isMock = (key: "LLM_API_KEY" | "STT_API_KEY" | "TTS_API_KEY" = "LLM_API_KEY") =>
  !process.env[key];

export const model = () => process.env.LLM_MODEL || "gpt-4o-mini";

// One client per key, because STT and TTS keys can differ from the LLM key.
export function client(key: "LLM_API_KEY" | "STT_API_KEY" | "TTS_API_KEY" = "LLM_API_KEY"): OpenAI {
  return new OpenAI({
    apiKey: process.env[key],
    baseURL: process.env.LLM_BASE_URL || undefined,
  });
}

// Models sometimes wrap JSON in ``` fences or add a sentence around it.
function extractJson(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1] ?? raw;
  const start = fenced.search(/[{[]/);
  const end = Math.max(fenced.lastIndexOf("}"), fenced.lastIndexOf("]"));
  return JSON.parse(start >= 0 && end > start ? fenced.slice(start, end + 1) : fenced);
}

interface ChatJsonOptions<T> {
  system: string;
  user: string;
  schema: ZodType<T>;
  imageDataUrl?: string; // for the menu photo
}

// Calls the model, validates with zod, and retries ONCE (telling the model what was wrong).
export async function chatJson<T>({ system, user, schema, imageDataUrl }: ChatJsonOptions<T>): Promise<T> {
  const userContent: OpenAI.Chat.ChatCompletionUserMessageParam["content"] = imageDataUrl
    ? [
        { type: "text", text: user },
        { type: "image_url", image_url: { url: imageDataUrl } },
      ]
    : user;
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: system },
    { role: "user", content: userContent },
  ];

  let lastError = "unknown";
  for (let attempt = 0; attempt < 2; attempt++) {
    let raw = "";
    try {
      const res = await client().chat.completions.create({
        model: model(),
        messages,
        temperature: 0.2,
      });
      raw = res.choices[0]?.message?.content ?? "";
      return schema.parse(extractJson(raw));
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      if (!raw) break; // request itself failed (network/auth): retrying the same call won't help
      messages.push(
        { role: "assistant", content: raw },
        { role: "user", content: `Invalid output: ${lastError.slice(0, 500)}\nReturn ONLY corrected JSON.` },
      );
    }
  }
  console.error("[ai] failed:", lastError);
  throw new ApiError("AI_ERROR", "AI returned invalid output. Try again.", 502);
}
