import { beforeEach, describe, expect, it, vi } from "vitest";

// Fake OpenAI client (same pattern as provider.test.ts): queue the model's replies.
const queue: string[] = [];
const calls: { messages: { role: string; content: string }[] }[] = [];
vi.mock("openai", () => ({
  default: class {
    chat = {
      completions: {
        create: async (req: { messages: { role: string; content: string }[] }) => {
          calls.push(req);
          return { choices: [{ message: { content: queue.shift() } }], usage: { prompt_tokens: 1, completion_tokens: 1 } };
        },
      },
    };
  },
}));

// The cup-and-clip rule as a Chinese-speaking owner would write it (Traditional, like the menu).
const ZH_CUP_CLIP = "每位客人都拿一個藍色號碼杯。把同一個號碼夾在他的盤子上。價錢也夾在盤子上。把盤子送到同號碼的杯子那裡。按夾子上的價錢收錢。";

const good = {
  title: "Blue cup and clip serving",
  title_zh: "藍色號碼杯和夾子",
  category: "serving",
  steps: [
    { text: "Give each customer a blue numbered cup.", text_zh: "給每位客人一個藍色號碼杯。", icon: "🔵" },
    { text: "Clip the same number on their plate.", text_zh: "把同一個號碼夾在盤子上。", icon: "📎" },
  ],
  questions_for_owner: [],
  source_lang: "zh",
};

beforeEach(() => {
  queue.length = 0;
  calls.length = 0;
  vi.resetModules();
});

describe("buildLesson: English steps + Chinese copy", () => {
  it("returns English text, the zh copy and sourceLang for a Chinese instruction", async () => {
    vi.stubEnv("LLM_API_KEY", "k");
    const { buildLesson } = await import("./buildLesson");
    queue.push(JSON.stringify(good));
    const d = await buildLesson(ZH_CUP_CLIP);
    expect(d.sourceLang).toBe("zh");
    expect(d.title).toBe("Blue cup and clip serving");
    expect(d.titleZh).toBe("藍色號碼杯和夾子");
    expect(d.steps.map((s) => [s.text, s.textZh])).toEqual([
      ["Give each customer a blue numbered cup.", "給每位客人一個藍色號碼杯。"],
      ["Clip the same number on their plate.", "把同一個號碼夾在盤子上。"],
    ]);
    expect(calls[0].messages.at(-1)!.content).toContain(ZH_CUP_CLIP);
  });

  it("retries once when the model writes the steps in Chinese", async () => {
    vi.stubEnv("LLM_API_KEY", "k");
    const { buildLesson } = await import("./buildLesson");
    const chinese = { ...good, title: "藍色號碼杯", steps: [{ text: "給每位客人一個藍色號碼杯。", text_zh: "給每位客人一個藍色號碼杯。" }] };
    queue.push(JSON.stringify(chinese), JSON.stringify(good));
    const d = await buildLesson(ZH_CUP_CLIP);
    expect(calls).toHaveLength(2);
    expect(calls[1].messages.at(-1)!.content).toMatch(/must be English/);
    expect(d.steps[0].text).toBe("Give each customer a blue numbered cup.");
  });

  it("requires the Chinese copy (missing text_zh -> retry)", async () => {
    vi.stubEnv("LLM_API_KEY", "k");
    const { buildLesson } = await import("./buildLesson");
    queue.push(JSON.stringify({ ...good, steps: [{ text: "Give each customer a blue numbered cup." }] }), JSON.stringify(good));
    await expect(buildLesson(ZH_CUP_CLIP)).resolves.toMatchObject({ titleZh: "藍色號碼杯和夾子" });
    expect(calls).toHaveLength(2);
  });

  it("drops a Chinese copy that lost a dish name, keeping the English step", async () => {
    vi.stubEnv("LLM_API_KEY", "k");
    const { buildLesson } = await import("./buildLesson");
    const lost = { ...good, steps: [{ text: "Serve 滑雞 Sliced Chicken, not 雞絲.", text_zh: "上雞肉，不是雞絲。" }] };
    queue.push(JSON.stringify(lost), JSON.stringify(lost)); // still wrong after the retry
    const d = await buildLesson("Serve 滑雞 Sliced Chicken, not 雞絲 Shredded Chicken.");
    expect(d.steps[0]).toEqual({ text: "Serve 滑雞 Sliced Chicken, not 雞絲." });
  });

  it("falls back to detecting the language when source_lang is missing or unknown", async () => {
    vi.stubEnv("LLM_API_KEY", "k");
    const { buildLesson } = await import("./buildLesson");
    queue.push(JSON.stringify({ ...good, source_lang: "chinese" }));
    expect((await buildLesson(ZH_CUP_CLIP)).sourceLang).toBe("zh");
  });

  it("mock mode: Chinese instruction gives [en] placeholders, the original as zh, sourceLang zh", async () => {
    vi.stubEnv("LLM_API_KEY", "");
    const { buildLesson } = await import("./buildLesson");
    const d = await buildLesson(ZH_CUP_CLIP);
    expect(d.sourceLang).toBe("zh");
    expect(d.steps[0]).toMatchObject({ text: "[en] 每位客人都拿一個藍色號碼杯", textZh: "每位客人都拿一個藍色號碼杯" });
    expect(d.steps).toHaveLength(5);
  });
});
