# StallMate backend: work log

Autonomous session, 7 Dec 2026 (started 13:53 MYT). Rules for this session: commit locally after
each step, no push, no deploys, no real WhatsApp sends, Redis only under `STORE_PREFIX=dev`.

## Decisions

Each entry: decision, then why.

### Setup
- **No AI keys exist, so every provider stays in mock mode.** `.env` and the shell environment hold
  only `KV_*`, `REDIS_URL`, `KV_URL` and `VERCEL_TOKEN`: no `LLM_*`, `STT_*`, `TTS_*` or `WA_*`.
  The real-provider code paths are written and unit-tested with fakes where possible, but not run
  against a real model. `scripts/ai-check.ts` therefore ran in mock mode, and no paid calls were made.
- **WhatsApp stays in log mode** because no `WA_*` keys exist. I added no extra kill switch (YAGNI):
  `isLive()` already requires both `WA_TOKEN` and `WA_PHONE_NUMBER_ID`.

### Step 1: real AI providers
- **JSON mode on by default, with automatic fallback.** OpenAI-compatible servers differ. If one returns
  400 mentioning `response_format`, the process stops sending it (`LLM_JSON_MODE=false` forces that).
  This lets one code path serve OpenAI and ILMU-style endpoints.
- **Retry policy: once, for invalid output or transient errors only** (network, 408, 409, 429, 5xx).
  No retry on 401/403/other 4xx, because the same call would fail again. The SDK's own retries are off
  (`maxRetries: 0`), so "retry once" really is one retry and latency stats stay honest. 45 s timeout per call.
- **`LLM_VISION_MODEL`** (default `LLM_MODEL`) is used only for `readMenu`.
- **Separate base URLs for STT and TTS** (`STT_BASE_URL`, `TTS_BASE_URL`, default OpenAI), not
  `LLM_BASE_URL`. An LLM-only endpoint usually has no `/audio` routes, so sharing the URL would break STT
  and TTS as soon as the LLM points elsewhere.
- **Dish-name post-check falls back to the source text.** If a translation still drops or changes a
  dish name after the one retry, that item keeps the source wording. Throwing would block publishing
  every language over one item, and a wrong dish name is worse for a worker than an English line.
  Protected terms are Chinese runs (plus the Title-Case English right after them, so
  `滑雞 Sliced Chicken` stays whole) and menu English names found in the text.
- **Grounding check also runs at generation time, not only in ai-check.** Ungrounded numbers or Chinese
  text become `questionsForOwner` entries, so the owner sees them before publishing. It's a heuristic
  covering numbers and Chinese only. Invented wording is not detected; the owner's review still covers that.
- **STT rename.** Whisper-style APIs detect the format from the file name. Browser recordings arrive as
  `blob` (webm) and WhatsApp's as ogg/opus, so files are renamed to `audio.<ext>`. `.opus` maps to `.ogg`.
  The format is validated even in mock mode, so the frontend sees format errors early.
- **TTS providers: OpenAI and Google, `TTS_PROVIDER=auto` by default.** "Whichever key exists" is
  covered by auto. Neither provider covers every language. OpenAI has Nepali but no Bengali; Google has
  Bengali but no Nepali. Auto picks per language, so with both keys bn and ne both work. Burmese (`my`) has
  no provider: 422 UNSUPPORTED_LANGUAGE, and the worker view sends `audioUrl: null`. Google uses the
  `cmn-TW` voice because the menu is in Traditional characters. Sources: OpenAI TTS guide (follows
  Whisper's language list) and the Google Cloud TTS voice list, both checked 7 Dec 2026.
- **Google TTS via REST with the key in the `X-Goog-Api-Key` header** (no SDK, no new dependency, and
  the key never appears in a URL or log).
- **Mock TTS stays "supported" for every language** (silent MP3), so the demo UI works without keys.
- **TTS cache:** in-memory LRU, 200 clips per instance, keyed by provider + lang + sha256(text). It's
  lost on cold start; the 1-year `Cache-Control` on `/api/audio` does most of the work on Vercel.
- **`tsx` added as a devDependency** (you asked for it). Its esbuild build script stays disabled
  (`allowBuilds: esbuild: false`). It isn't needed, because the platform binary comes from esbuild's optional deps.
- **`vitest.config.ts` renamed to `.mts`** to silence the "ESM syntax in a CommonJS file" warning.
- **ai-check run 1 of 2: mock mode** (no keys). Everything passed; no paid calls. readMenu was skipped
  (no `docs/menu.jpg`). I didn't use the second run, because it would also be mock.
