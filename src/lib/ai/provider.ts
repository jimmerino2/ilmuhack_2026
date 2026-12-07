import OpenAI from "openai";
import type { ZodType } from "zod";
import { ApiError } from "../api";

type KeyName = "LLM_API_KEY" | "STT_API_KEY" | "TTS_API_KEY";

// Mock mode (AGENTS.md rule 8): no key means the AI function returns mock data.
export const isMock = (key: KeyName = "LLM_API_KEY") => !process.env[key]?.trim();

export const model = () => process.env.LLM_MODEL || "gpt-4o-mini";
// Menu photos need a model that accepts images; default to the text model.
export const visionModel = () => process.env.LLM_VISION_MODEL || model();

// Each capability can live on a different provider, so each has its own base URL.
// STT/TTS default to OpenAI's API, not LLM_BASE_URL: an LLM-only endpoint (e.g. ILMU)
// usually has no /audio routes.
// The SDK appends "/chat/completions" etc. to the base URL. OpenAI-compatible servers (LiteLLM
// proxies, most gateways) serve those under /v1, so a bare host like "https://llm.example.ai"
// gets "/v1" added. A URL that already has a path is used as given.
export function normalizeBaseUrl(raw: string | undefined): string | undefined {
  const s = raw?.trim();
  if (!s) return undefined;
  try {
    const u = new URL(s);
    if (u.pathname === "/" || u.pathname === "") return `${u.origin}/v1`;
  } catch {
    return s; // not a URL: let the SDK report it
  }
  return s.replace(/\/+$/, "");
}

const BASE_URL: Record<KeyName, () => string | undefined> = {
  LLM_API_KEY: () => normalizeBaseUrl(process.env.LLM_BASE_URL),
  STT_API_KEY: () => normalizeBaseUrl(process.env.STT_BASE_URL),
  TTS_API_KEY: () => normalizeBaseUrl(process.env.TTS_BASE_URL),
};

const clients = new Map<KeyName, OpenAI>();
export function client(key: KeyName = "LLM_API_KEY"): OpenAI {
  let c = clients.get(key);
  if (!c) {
    // maxRetries 0: chatJson does its own single retry so attempts and latency stay visible.
    c = new OpenAI({ apiKey: process.env[key], baseURL: BASE_URL[key](), timeout: 45_000, maxRetries: 0 });
    clients.set(key, c);
  }
  return c;
}

// ---- usage stats (latency + tokens), per AI function ----
export interface AiStat {
  calls: number;
  failures: number;
  totalMs: number;
  promptTokens: number;
  completionTokens: number;
}
const stats = new Map<string, AiStat>();

export function recordAi(label: string, ms: number, usage?: { prompt_tokens?: number; completion_tokens?: number }, ok = true) {
  const s = stats.get(label) ?? { calls: 0, failures: 0, totalMs: 0, promptTokens: 0, completionTokens: 0 };
  s.calls++;
  if (!ok) s.failures++;
  s.totalMs += ms;
  s.promptTokens += usage?.prompt_tokens ?? 0;
  s.completionTokens += usage?.completion_tokens ?? 0;
  stats.set(label, s);
  const tok = usage ? ` tokens=${usage.prompt_tokens ?? "?"}+${usage.completion_tokens ?? "?"}` : "";
  console.log(`[ai] ${label} ${ok ? "ok" : "FAILED"} ${Math.round(ms)}ms${tok}`);
}

export const aiStats = (): Record<string, AiStat & { avgMs: number }> =>
  Object.fromEntries([...stats].map(([k, s]) => [k, { ...s, avgMs: Math.round(s.totalMs / s.calls) }]));

// Times a non-chat AI call (STT, TTS) and records it.
export async function timed<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const t0 = performance.now();
  try {
    const out = await fn();
    recordAi(label, performance.now() - t0);
    return out;
  } catch (e) {
    recordAi(label, performance.now() - t0, undefined, false);
    throw e;
  }
}

// ---- JSON chat ----
// Models sometimes wrap JSON in ``` fences or add a sentence around it.
export function extractJson(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1] ?? raw;
  const start = fenced.search(/[{[]/);
  const end = Math.max(fenced.lastIndexOf("}"), fenced.lastIndexOf("]"));
  return JSON.parse(start >= 0 && end > start ? fenced.slice(start, end + 1) : fenced);
}

interface ChatJsonOptions<T> {
  label: string; // AI function name, for logs and stats
  system: string;
  user: string;
  schema: ZodType<T>;
  imageDataUrl?: string; // for the menu photo
  // Extra check after zod (e.g. dish names kept). Return an error message to trigger the retry.
  check?: (value: T) => string | null;
  // If the retry still fails only the check, return the schema-valid value anyway
  // (the caller repairs it) instead of throwing AI_ERROR.
  returnOnCheckFailure?: boolean;
}

// Some OpenAI-compatible servers reject response_format. Remember that per process.
let jsonModeSupported = process.env.LLM_JSON_MODE !== "false";

const status = (e: unknown) => (e as { status?: number }).status;
const isTransient = (e: unknown) => {
  const s = status(e);
  return s === undefined || s === 408 || s === 409 || s === 429 || s >= 500; // undefined = network/timeout
};
const rejectsJsonMode = (e: unknown) =>
  status(e) === 400 && /response_format|json_object|json mode/i.test(e instanceof Error ? e.message : "");

// Calls the model, validates with zod (+ optional check), and retries ONCE: after invalid output
// (telling the model what was wrong) or after a transient error. Auth/4xx errors are not retried.
export async function chatJson<T>({
  label, system, user, schema, imageDataUrl, check, returnOnCheckFailure,
}: ChatJsonOptions<T>): Promise<T> {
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
  let checkFailedValue: { value: T } | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    let raw = "";
    const t0 = performance.now();
    checkFailedValue = undefined; // only the latest attempt's value counts
    try {
      let res: OpenAI.Chat.ChatCompletion;
      const req = {
        model: imageDataUrl ? visionModel() : model(),
        messages,
        temperature: 0.2,
      };
      try {
        res = await client().chat.completions.create(
          jsonModeSupported ? { ...req, response_format: { type: "json_object" } } : req,
        );
      } catch (e) {
        if (!jsonModeSupported || !rejectsJsonMode(e)) throw e;
        jsonModeSupported = false; // fall back to prompt-only JSON; not counted as the retry
        console.warn("[ai] provider rejected response_format; continuing without JSON mode");
        res = await client().chat.completions.create(req);
      }
      raw = res.choices[0]?.message?.content ?? "";
      const value = schema.parse(extractJson(raw));
      const problem = check?.(value);
      if (problem) {
        checkFailedValue = { value };
        throw new Error(problem);
      }
      recordAi(label, performance.now() - t0, res.usage);
      return value;
    } catch (e) {
      recordAi(label, performance.now() - t0, undefined, false);
      lastError = e instanceof Error ? e.message : String(e);
      if (!raw) {
        if (!isTransient(e)) break; // e.g. 401 bad key: retrying won't help
        continue;
      }
      messages.push(
        { role: "assistant", content: raw },
        { role: "user", content: `Invalid output: ${lastError.slice(0, 500)}\nReturn ONLY corrected JSON.` },
      );
    }
  }
  if (returnOnCheckFailure && checkFailedValue) {
    console.warn(`[ai] ${label}: check still failing after retry (${lastError.slice(0, 200)})`);
    return checkFailedValue.value;
  }
  console.error(`[ai] ${label} failed:`, lastError);
  throw new ApiError("AI_ERROR", "AI returned invalid output. Try again.", 502);
}
