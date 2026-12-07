import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// Fake OpenAI client: each test queues the responses (or errors) create() should produce.
const queue: (unknown | Error)[] = [];
const calls: Record<string, unknown>[] = [];
vi.mock("openai", () => ({
  default: class {
    chat = {
      completions: {
        create: async (req: Record<string, unknown>) => {
          calls.push(req);
          const next = queue.shift();
          if (next instanceof Error) throw next;
          return { choices: [{ message: { content: next } }], usage: { prompt_tokens: 10, completion_tokens: 5 } };
        },
      },
    };
  },
}));

const httpError = (status: number, message: string) => Object.assign(new Error(message), { status });

beforeEach(() => {
  queue.length = 0;
  calls.length = 0;
  vi.stubEnv("LLM_API_KEY", "test-key");
  vi.resetModules(); // fresh jsonModeSupported flag per test
});

const schema = z.object({ a: z.number() });

describe("chatJson", () => {
  it("uses JSON mode and records stats", async () => {
    const { chatJson, aiStats } = await import("./provider");
    queue.push('{"a":1}');
    await expect(chatJson({ label: "t", system: "s", user: "u", schema })).resolves.toEqual({ a: 1 });
    expect(calls[0].response_format).toEqual({ type: "json_object" });
    expect(aiStats().t).toMatchObject({ calls: 1, failures: 0, promptTokens: 10, completionTokens: 5 });
  });

  it("falls back once when the provider rejects response_format", async () => {
    const { chatJson } = await import("./provider");
    queue.push(httpError(400, "response_format is not supported"), '```json\n{"a":2}\n```');
    await expect(chatJson({ label: "t", system: "s", user: "u", schema })).resolves.toEqual({ a: 2 });
    expect(calls[1].response_format).toBeUndefined();
  });

  it("retries once on invalid output, telling the model why", async () => {
    const { chatJson } = await import("./provider");
    queue.push('{"a":"x"}', '{"a":3}');
    await expect(chatJson({ label: "t", system: "s", user: "u", schema })).resolves.toEqual({ a: 3 });
    const msgs = calls[1].messages as { role: string; content: string }[];
    expect(msgs.at(-1)!.content).toMatch(/^Invalid output/);
  });

  it("gives up after the one retry", async () => {
    const { chatJson } = await import("./provider");
    queue.push("nope", "still nope");
    await expect(chatJson({ label: "t", system: "s", user: "u", schema })).rejects.toMatchObject({ code: "AI_ERROR" });
    expect(calls).toHaveLength(2);
  });

  it("does not retry an auth error", async () => {
    const { chatJson } = await import("./provider");
    queue.push(httpError(401, "bad key"));
    await expect(chatJson({ label: "t", system: "s", user: "u", schema })).rejects.toMatchObject({ code: "AI_ERROR" });
    expect(calls).toHaveLength(1);
  });

  it("retries a transient error once", async () => {
    const { chatJson } = await import("./provider");
    queue.push(httpError(429, "rate limited"), '{"a":4}');
    await expect(chatJson({ label: "t", system: "s", user: "u", schema })).resolves.toEqual({ a: 4 });
  });
});

describe("translateSteps dish-name check", () => {
  const src = ["滑雞 Sliced Chicken: smooth sliced chicken.", "Wash your hands."];

  it("retries when a dish name is translated away, and accepts the fixed answer", async () => {
    const { translateSteps } = await import("./translateSteps");
    queue.push(
      JSON.stringify({ translations: ["Ayam hiris: ayam licin.", "Basuh tangan."] }),
      JSON.stringify({ translations: ["滑雞 Sliced Chicken: ayam licin.", "Basuh tangan."] }),
    );
    await expect(translateSteps(src, "ms")).resolves.toEqual(["滑雞 Sliced Chicken: ayam licin.", "Basuh tangan."]);
    const retryMsg = (calls[1].messages as { content: string }[]).at(-1)!.content;
    expect(retryMsg).toContain("滑雞 Sliced Chicken");
  });

  it("repairs an item still wrong after the retry instead of dropping the translation", async () => {
    const { translateSteps } = await import("./translateSteps");
    const bad = JSON.stringify({ translations: ["Ayam hiris: ayam licin.", "Basuh tangan."] });
    queue.push(bad, bad);
    await expect(translateSteps(src, "ms")).resolves.toEqual(["Ayam hiris: ayam licin. (滑雞 Sliced Chicken)", "Basuh tangan."]);
  });

  it("requires both menu names for a dish, then repairs from stall.json", async () => {
    const { translateSteps } = await import("./translateSteps");
    const dishSrc = ["Serve 滑雞河粉 Chicken Hor Fun to cup 3."];
    const half = JSON.stringify({ translations: ["Hidang 滑雞河粉 ke cawan 3."] });
    queue.push(half, half);
    await expect(translateSteps(dishSrc, "ms")).resolves.toEqual(["Hidang 滑雞河粉 Chicken Hor Fun ke cawan 3."]);
    expect((calls[1].messages as { content: string }[]).at(-1)!.content).toContain("滑雞河粉 Chicken Hor Fun");
  });
});

describe("normalizeBaseUrl", () => {
  it("adds /v1 to a bare host and keeps explicit paths", async () => {
    const { normalizeBaseUrl } = await import("./provider");
    expect(normalizeBaseUrl("https://llm.example.ai")).toBe("https://llm.example.ai/v1");
    expect(normalizeBaseUrl("https://llm.example.ai/")).toBe("https://llm.example.ai/v1");
    expect(normalizeBaseUrl("https://api.example.com/v1/")).toBe("https://api.example.com/v1");
    expect(normalizeBaseUrl("https://gw.example.com/openai/v1")).toBe("https://gw.example.com/openai/v1");
    expect(normalizeBaseUrl("  ")).toBeUndefined();
  });
});

describe("buildStarterLessons dish check", () => {
  it("retries once, then canonicalizes the look-alike dishes from stall.json", async () => {
    const { buildStarterLessons } = await import("./buildStarterLessons");
    const lesson = (text: string) => ({ title: "Look-alike Dishes", category: "serving", steps: [{ text }], questions_for_owner: [] });
    const first = JSON.stringify({ lessons: [lesson("Do not confuse chicken hor fun with shredded chicken hor fun.")] });
    queue.push(first, first, JSON.stringify({ steps: [{ stepNo: 1, evidence: null, unsupported: "a tray" }] }));
    const [l] = await buildStarterLessons(undefined, 1);
    expect(calls).toHaveLength(3); // 2 generation attempts + 1 self-check
    expect(l.steps[0].text).toBe("Do not confuse 滑雞河粉 Chicken Hor Fun with 雞絲河粉 Shredded Chicken Hor Fun.");
    expect(l.questionsForOwner).toEqual(["Step 1 mentions a tray. Is that right?"]);
  });
});
