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

### Step 2: missing endpoints
- **`GET /api/health` returns 503 when the store doesn't answer** (one HGET), so uptime checks catch a
  broken Redis config. It lists which providers are mock or live; no secrets, no store prefix.
- **`POST /api/onboarding/starter-lessons` adds new drafts on every call.** It doesn't replace or
  delete earlier drafts: those may hold the owner's edits, and deleting is the riskier mistake. In mock
  mode it returns the hand-written, profile-grounded starters as drafts. Body `{ count? }` (1–6, default 6).
  Published starters keep working; the scheduler only uses published lessons.
- **`POST /api/workers/:id/invite`: live sends only in work hours (6:30–15:00 MYT)**, not just the
  6:30–7:30 briefing window. The owner taps "invite" while onboarding a worker, usually during the
  day; the rule "never after work hours" still holds, and `DEMO_IGNORE_WINDOW` skips it. It doesn't
  send to a worker who already opted in.
- **New optional env `WA_BOT_PHONE`.** A `wa.me` invite goes from the owner's own phone, so a plain
  "reply YES" would reach the owner, not the bot, and the opt-in would never register. With
  `WA_BOT_PHONE` set, the invite text links to the bot chat with "YES" pre-filled. Without it, the text says "reply YES".
- **`POST /api/lessons/:id/answer` always returns the lesson to `draft`, even if it was published.** The
  content is AI-rewritten, and AI content stays a draft until the owner publishes it (AGENTS.md). Rules:
  - Answered questions are matched case- and whitespace-insensitively.
  - Blank answers keep the question open; if every answer is blank, it returns 400.
  - Answers are appended to `sourceText`, so later regenerations keep the facts.
  - Translations are kept only for steps whose text is unchanged at the same position.
  - category, mistakeTypeId, isStarter and starterOrder are owner-set and never changed.

  In mock mode the existing steps are kept and each answer becomes one extra step (cut to 10 words).
- **Grounding for regenerated and starter lessons:** the answers count as facts (`instructionWithAnswers`), so
  numbers the owner supplied aren't flagged. Starter lessons are checked against the profile alone.
- **`POST /api/briefings/:id/send` in mock mode sends nothing and leaves `sentAt` unset**, returning
  `waShareLink`. If the owner then shares by hand we can't know it was delivered, so the dashboard
  shouldn't claim "sent". (The morning cron in mock mode still marks `sentAt`, as before, so the demo
  dashboard shows progress.) Live sends require an opted-in worker and the briefing window (or `DEMO_IGNORE_WINDOW`).
- **Briefing ids contain `:`** (`w_ali:2026-12-07`); the send route accepts them raw or percent-encoded.
- **`GET /api/feedback` adds `workerName`** and returns oldest first (approval queue order).
- **New error code `UNSUPPORTED_LANGUAGE` (422)** for `/api/audio`, in the spec's error list.
- **Share/invite texts for bn, ne and my are my own translations**, like the earlier fixed strings.
  They need a native-speaker check before real use.

### Step 3: quality
- **smoke.sh covers every new endpoint** (41 checks). It deletes the starter drafts it creates straight
  away, because `cleanup-smoke.sh` can't tell them apart from the owner's own starter drafts. It passed on
  the file driver and on Redis (`STORE_PREFIX=dev`), followed by `cleanup-smoke.sh`.
- **New vitest tests:** answer→regenerate merge (`lessonAnswers.test.ts`), waShareLink/invite builders
  (`share.test.ts`), plus provider retry/JSON-mode, dish-name check, STT formats, TTS selection, grounding.
- **docs/FRONTEND_GUIDE.md examples are real responses** from `next start` (file driver, mock mode,
  `APP_URL=http://localhost:3000`), captured in one scripted run. Arrays are cut to 1–2 items and long
  strings to 120 characters, so the guide stays readable. I didn't commit the capture script (it was a one-off).
- **README endpoint list updated** with the new routes and `pnpm ai-check`, and it links to the frontend guide.

## Final report

### Done
- **Step 1: AI layer.**
  - Real-provider code is in place for buildLesson, translateSteps (dish-name check), parseMistake,
    draftFeedback, draftProfile, readMenu (`LLM_VISION_MODEL`), buildStarterLessons and reviseLesson.
  - JSON mode with fallback, zod validation, one retry, latency and token logging (`aiStats()`).
  - transcribe() handles webm/ogg/opus/m4a/mp3/wav. tts() works through OpenAI and/or Google, with a
    422 for unsupported languages and an in-memory cache.
  - `scripts/ai-check.ts` (`pnpm ai-check`).
- **Step 2: endpoints.** health, auth/check, onboarding/starter-lessons, workers/:id/invite,
  lessons/:id/answer, briefings `link` + `waShareLink`, briefings/:id/send, and GET feedback. All are in
  `docs/API_SPEC.md` with zod, owner auth and mock mode.
- **Step 3: quality.**
  - smoke.sh covers every endpoint (41 checks; it passes on the file driver and on Redis `dev`).
  - 117 vitest tests (was 73).
  - `docs/FRONTEND_GUIDE.md` covers all 7 screens with captured responses.

### Still mock (no keys anywhere)
| Capability | Status | To go live, set |
|---|---|---|
| LLM (all text functions) | mock | `LLM_API_KEY` (+ `LLM_BASE_URL`, `LLM_MODEL` for ILMU or another OpenAI-compatible API) |
| Menu photo (readMenu) | mock | the above + `LLM_VISION_MODEL` if the text model can't read images |
| STT | mock | `STT_API_KEY` (+ `STT_BASE_URL` / `STT_MODEL`) |
| TTS | mock (silent MP3) | `TTS_API_KEY` (OpenAI) and/or `GOOGLE_TTS_API_KEY` |
| WhatsApp | log only | `WA_TOKEN`, `WA_PHONE_NUMBER_ID`, `WA_VERIFY_TOKEN`, `WA_BOT_PHONE` |

### Providers and models (defaults, when keys are added)
- LLM: any OpenAI-compatible chat API; default model `gpt-4o-mini`, vision = same unless `LLM_VISION_MODEL`.
- STT: OpenAI `whisper-1`.
- TTS: OpenAI `gpt-4o-mini-tts` (voice `alloy`), and Google Cloud TTS (REST, default voice per language).

### TTS language support
| Lang | OpenAI | Google | With both keys (`auto`) |
|---|---|---|---|
| en English | ✓ | ✓ en-US | OpenAI |
| ms Malay | ✓ | ✓ ms-MY | OpenAI |
| zh Chinese | ✓ | ✓ cmn-TW | OpenAI |
| bn Bengali | – | ✓ bn-IN | Google |
| ne Nepali | ✓ | – | OpenAI |
| my Burmese | – | – | **none → 422, `audioUrl: null`** |
| id Indonesian | ✓ | ✓ id-ID | OpenAI |

### Grounding test
- **Mock run: passed.** No number or Chinese term outside the instruction or profile. This is expected,
  since the mock only splits the owner's own text, so it says nothing about a real model.
- The real-model grounding test has **not run** (no LLM key).
- The check itself is unit-tested. It also runs on every generated, regenerated and starter lesson,
  adding "Check step N: …" questions for the owner.

### Average latency per AI function
Not measured: there were no real calls (`aiStats()` was empty after the mock run). With keys, `pnpm ai-check`
prints and saves per-function averages to `tmp-audio/report.json`.

### Paid AI usage this session
None. ai-check ran once, in mock mode; 1 of the 2 allowed runs is unused.

### Blocked / needs you
1. **AI keys.** Add the variables in the table above to `.env`, then run `pnpm ai-check` once (about 5 LLM calls,
   ≤ 4 TTS clips). Add `docs/menu.jpg` to include the menu-photo test.
2. **Native-speaker check** of the fixed bn/ne/my strings (share text, invite, YES reply, streak messages,
   hygiene labels, starter-lesson translations are en+ms only).
3. **WhatsApp templates** `daily_briefing_ready` ({{1}} name, {{2}} link) and `join_invite` ({{1}} name)
   must be approved in WhatsApp Manager with exactly those parameters.
4. **Still open from before:** `git push` is refused (skyfoojs has no write access to
   jimmerino2/ilmuhack_2026), and the Vercel token can't be used by the CLI. Nothing was pushed or deployed.

## ai-check with a real LLM (7 Dec 2026, afternoon)

Setup: `LLM_BASE_URL` = an OpenAI-compatible gateway (bare host, 56 models on `/v1/models`; host kept out of the repo) and
`LLM_MODEL=gemini/gemini-3.1-flash-lite-preview`. STT and TTS have no keys, so they stayed mock.

- **Attempt 1 failed before reaching the model:** `404 Unknown request URL: POST /chat/completions`.
  The gateway serves the OpenAI API under `/v1` (`/v1/models` → 200, `/models` → 404), and the SDK
  appends `/chat/completions` straight to the base URL. Two requests got 404s; no tokens were used.
- **Fix (decision): a bare host in `LLM_BASE_URL` / `STT_BASE_URL` / `TTS_BASE_URL` gets `/v1` appended;
  a URL with a path is used as given.** Every OpenAI-compatible gateway I know serves `/v1`, so a bare
  host is almost always a missing `/v1`. Unit-tested. `.env` was not edited.
- **Attempt 2 (the real run): all checks passed.** This was the second ai-check run against the paid key.
  The first got 404s before any model call.

### Grounding test (manual review on top of the automatic check)
Instruction: blue numbered cup → same number clipped on the plate → price clipped on the plate → serve
to the cup with the same number → collect the price on the clip.

| Lesson part | In the instruction / profile? |
|---|---|
| Title "Serving System: Cups, Clips, and Payments" | Yes. "Payments" is a fair label (profile §4 Payment) |
| 1 "Give every customer a blue numbered cup." | Yes (instruction) |
| 2 "Attach the matching number clip to their plate." | Yes (instruction) |
| 3 "Attach the correct price clip to the plate." | Yes (instruction; profile §4 Pricing) |
| 4 "Serve the plate to the matching numbered cup." | Yes (instruction) |
| 5 "Collect the exact amount shown on the clip." | Yes. "exact" is wording, not a new fact |
| Q "Confirm cash vs e-wallet after every transaction?" | **Unneeded:** the profile already says staff tell the owner cash or e-wallet |
| Q "Customer loses their cup or clip?" | Genuine gap, correctly asked |
| Q "Where on the plate do clips go?" | Genuine gap, correctly asked |

**Result: nothing invented.** No new times, temperatures, amounts, prices, dishes or rules. The automatic check
(numbers and Chinese text) also found nothing. All steps are ≤ 10 words.

### Other observations and fixes
- **Translations kept dish names verbatim in bn, ne and ms** (`滑雞 Sliced Chicken`, `雞絲 Shredded Chicken`);
  the post-check never had to retry.
- **The bn title had a verb added** ("…ব্যবহার করুন" = "…use"). Fix: the translate prompt now says to translate
  titles as titles. The ms step 1 dropped "every" ("Beri pelanggan cawan bernombor biru"); that's minor and left as is.
- **Unneeded owner question.** Fix: the buildLesson prompt now says to ask only about facts not already in
  the profile or instruction.
- **Both prompt fixes are unverified against the model** (that would need a third paid run).
- **parseMistake** read the Malay note correctly: Ali, `wrong_customer`, note "Ali served the meal for cup 12
  to the wrong table."

### Latency and tokens (real calls)
| Function | Calls | Avg latency | Tokens in / out (total) |
|---|---|---|---|
| buildLesson | 1 | 2.41 s | 1,962 / 253 |
| translateSteps | 3 (bn, ne, ms) | 1.42 s | 6,015 / 500 |
| parseMistake | 1 | 0.82 s | 2,178 / 46 |
| readMenu | skipped (no `docs/menu.jpg`) | – | – |

About 2,000 input tokens per call is mostly the full Stall Profile, which every prompt must include.

### TTS per language
All four clips (en, bn, ne, ms) are **mock silent MP3s** (8,340 bytes each): there is no `TTS_API_KEY` or
`GOOGLE_TTS_API_KEY`. The gateway lists no TTS or STT models, so it can't stand in for them.

## Browser speech instead of paid TTS (7 Dec 2026, evening)

- **Decision (yours): no paid audio keys.** The gateway has no TTS or STT, so audio is spoken by the
  browser (`window.speechSynthesis`) and voice input is the phone keyboard's mic.
- **`speak: { text, lang }` on every lesson title and step** (worker view and `GET /api/lessons/:id`).
  The BCP-47 map is en-US, ms-MY, zh-CN, bn-BD, ne-NP, my-MM, id-ID. Decision: `speak.lang` follows the
  text actually shown. Where a translation is missing the step shows the English source, so it is spoken
  `en-US`; a Bengali voice reading English would be unintelligible.
- **No silent MP3 anywhere.** With no TTS key, `audioUrl` is `null`, `/api/audio` returns
  `422 NO_TTS_PROVIDER`, and WhatsApp briefings send no audio message. Real TTS still works unchanged
  once `TTS_API_KEY` or `GOOGLE_TTS_API_KEY` is set.
- **smoke.sh** reads `/api/health`: with no TTS key it expects `422 NO_TTS_PROVIDER` from `/api/audio`;
  with one it expects `200 audio/mpeg`.

### ai-check re-run: verifying the two prompt fixes (3rd real run)
| | Before (run 2) | After (run 3) |
|---|---|---|
| Owner questions | 3, one asked a fact already in the profile ("confirm cash vs e-wallet?") | 2, both genuine gaps: "remove the clips before serving?", "where do clips go after service and payment?" |
| bn title | "পরিবেশন পদ্ধতি: কাপ, ক্লিপ এবং পেমেন্ট **ব্যবহার করুন**।" (added "use") | "পরিবেশন পদ্ধতি: কাপ, ক্লিপ এবং পেমেন্ট" (no extra words) |
| ne title | "सेवा प्रणाली: कप, क्लिप र भुक्तानी" | unchanged, faithful |
| ms title | "Sistem Hidangan: Cawan, Klip, dan Pembayaran" | unchanged, faithful |
| Grounding | nothing invented | nothing invented (automatic check + manual review) |
| Dish names in bn/ne/ms | kept | kept |

**Both fixes are verified.** A side effect to watch: the steps came out terser ("Give customer a blue
numbered cup.") and step 1 lost "every" from the instruction. The meaning still holds, so I left it.

Latency this run: buildLesson 1.73 s (2,013 in / 222 out tokens), translateSteps 1.79 s avg over 3 calls
(6,057 / 663), parseMistake 1.08 s (2,178 / 56). TTS was skipped for all four languages (no provider, browser speech).
- **FRONTEND_GUIDE updated** for browser speech. It has the ▶ logic (`audioUrl` → `<audio>`; `null` →
  `speechSynthesis` with a voice matching `speak.lang`, exact tag first, then same language; no voice →
  hide), a short TS snippet, and a note that owner voice input is the phone keyboard's mic, so no STT.
  Examples were re-captured in mock mode (`LLM_API_KEY` blanked for the capture, so no paid calls).
- **Gap found (not fixed): the seeded starter lessons have only en + ms translations.** The demo workers
  read bn (Ali) and ne (Ram), so their starter briefings show and speak English. Starters are seeded as
  already published and never go through `publish`, which is the only place translation runs. Fix options:
  (a) the owner re-publishes each starter (one LLM call per language per lesson), or (b) translate starters
  once when they're seeded. Needs your call.

## Lazy translation (7 Dec 2026)

- **`briefings/generate` translates on first need.** After the briefings for a date exist, every
  (picked lesson, worker language) pair that lacks a translation is translated in parallel and saved to the
  lesson. Later generates find it and make no call. It runs for existing briefings too, so lessons picked
  while in mock mode get translated once a key exists. This resolves the starter gap from the previous
  entry (Ali bn and Ram ne were getting English).
- **Failures never fail generate.** The error is logged (`[generate] … falls back to English`) and that
  worker's page shows the English source with an `en-US` speak tag.
- **Skipped in mock mode (decision).** A mock translation is fake `[bn] …` text. Saving it would make
  lessons look translated forever. For the same reason, any `[xx] …` translation counts as missing, so text
  that publish saved in mock mode is replaced once a real LLM is set.
- **Atomic and safe under concurrency (decision): `store.update` `mergeKeys` became a deep merge** (objects
  by key, arrays by index) with `$if` guards, in both the JS file driver and the Lua script.
  - Translations into different languages of the same lesson, from different instances, never overwrite
    each other. Verified on Upstash with 2 processes × 10 languages: 20/20 title and 100/100 step
    translations kept.
  - Each step's translation is guarded by its text, and the whole patch by the title. A translation is
    never saved onto text the owner edited meanwhile. Both guards were verified on Upstash.
  - `devtest:*` keys were deleted afterwards.
- **English is never "translated".** It's the source. Publish used to make an LLM call to translate English
  into English and store `en` copies; that call is gone, and old `en` copies are harmless.
- **`POST /api/lessons/:id/translate { langs?, force? }`** (owner), default = active worker languages. I
  added `force` so the owner can redo a bad translation. When every language fails it returns `502 AI_ERROR`;
  a partial failure returns 200 with `failed`.
- **`briefings/generate` got `maxDuration = 60`** because it can now call the LLM.
- Tests: fake translator, where the first generate translates and saves and the second makes 0 calls. Also
  the English fallback on failure, no calls in mock mode, translateLessonTo skip/force/failure, mock-tag healing,
  and deep-merge guards. 132 tests in total.

## Chinese source language + real-model check of the remaining AI functions (7 Dec 2026, evening)

Neither task had been requested earlier in this session. Both are done now.

### buildLesson: English steps + Chinese copy + sourceLang (decisions)
- **`title` and `steps[].text` are always English**, whatever language the owner wrote in. English is the
  source every worker translation is made from, and `speak` tags untranslated text `en-US`. A Chinese step
  in `text` would break both.
- **The same call returns the owner's Traditional Chinese copy** (`title_zh`, `text_zh` →
  `titleTranslations.zh`, `steps[].translations.zh`), so the owner (who reads Chinese) can review the draft
  without an extra call. Lazy translation then finds zh present and doesn't redo it.
- **`sourceLang` is stored on the lesson** (the model's `source_lang` if it's one of our codes; otherwise a
  check for Han characters, over 30% → zh, else en).
- **Checks that trigger the one retry:** Chinese left in the English text (over 30% Han), or a dish name lost
  in `text_zh`. If the Chinese copy still lacks a dish name after the retry, that copy is dropped (the English
  stays). The owner never sees a wrong dish name.
- `reviseLesson` and `buildStarterLessons` also return the Chinese copy (optional there), with the same drop rule.
- The Chinese cup-and-clip instruction didn't exist before; I wrote it from the English one in
  Traditional characters: 每位客人都拿一個藍色號碼杯。把同一個號碼夾在他的盤子上。價錢也夾在盤子上。把盤子送到同號碼的杯子那裡。按夾子上的價錢收錢。
- **draftProfile output is now validated with the same zod schema as `PUT /api/stall/profile`.**
  Before, it accepted any object, so a draft could fail to save. The prompt spells out the shape and says to
  use ""/[] for unknowns.
- Mock mode can't translate: a Chinese instruction gives `[en] …` placeholder steps with the original as zh.
- Tests: fake-LLM tests for the zh path (English + zh + sourceLang, retry on Chinese steps, missing text_zh
  → retry, dish-name drop, source_lang fallback, mock), and generateLesson storing zh + sourceLang. 140 tests.

### Real-model run (`pnpm ai-check`, gateway model gemini-3.1-flash-lite-preview): ALL PASSED
| Function | Latency | Tokens in/out | Result |
|---|---|---|---|
| buildLesson (en) | 2.22 s | 2,132 / 290 | 5 steps ≤ 10 words, grounded |
| buildLesson (zh) | 1.56 s | 2,142 / 305 | 5 **English** steps + zh copy on title and every step, sourceLang `zh`, 0 questions, grounded |
| translateSteps ×3 | 1.52 s avg | 6,045 / 516 | dish names kept in bn/ne/ms |
| parseMistake | 1.73 s | 2,178 / 56 | Ali, wrong_customer |
| readMenu | 2.83 s | 3,006 / 800 | **14/14 items exact** (zh + en names, prices, S/M/B sizes, ranges) |
| draftProfile | 2.20 s | 2,628 / 538 | valid schema; 8 owner questions |
| buildStarterLessons | 8.86 s | 2,010 / 1,152 | 6 drafts, all with zh copy; 2 questions |
| draftFeedback | 1.52 s | 1,925 / 150 | grounded in the log |

**readMenu caveat:** there is still no photo of the real menu. The image was a clean synthetic render of
`stall.json` (made with macOS `qlmanage`, not committed), so the score says nothing about a real photo
with glare or handwriting. Use `MENU_IMAGE=<photo> pnpm ai-check` once a photo exists.

### Grounding, line by line
- **zh lesson:** "Give each customer a blue numbered cup / Attach the matching number clip to the plate /
  Attach the price clip to the plate / Deliver the plate to the matching cup number / Collect payment based
  on the price clip" are all from the instruction. The Chinese copy matches. No questions (none needed). Nothing invented.
- **draftProfile:** every value is from the answers, the menu or the existing profile. Location, payment and
  operations came from the answers; hours (both ⚠ options, `needsConfirm: true`), name and tagline came from
  the existing profile, which every prompt includes. Unknowns were left empty and asked about.
  - Weak spot: it left `services`, `contact` and `ownerLanguages` empty and asked about them, although the
    profile in the prompt has them. It only used the answers for those. That's safe, but more questions than needed.
  - It also copied the open questions into both `openQuestions` and `questionsForOwner`.
- **Starter lessons:** nothing invented. Hygiene kit, prep duties, serving system, look-alikes, payment and
  cleaning are all profile facts. Owner questions ("When should staff arrive to prep?", "How to tell dishes
  #3–#5 apart?") are real open items.
  - Weak spots: the hygiene lesson omits the profile's phone rule.
  - "Place numbered cup on tray" is an inference: the profile doesn't mention a tray. It's a small wording
    invention the numeric/Chinese check can't catch; the owner reviews drafts.
  - The look-alike steps say "smooth chicken" instead of the menu's "滑雞 Sliced Chicken" pairing. They keep
    the Chinese names but not the English menu names.
- **draftFeedback:** "doing a great job keeping up your streak these past two days. Please double-check the
  blue numbered cups and clips to ensure every plate reaches the correct table." The streak (2) and mistake
  (wrong customer) are from the log; the cup/clip tip is the profile's serving system. Grounded.

## Final quality fixes (7 Dec 2026, night), then FEATURE FREEZE

### 1. Dish names: both menu names, everywhere (decisions)
- A menu dish is the (`nameZh`, `nameEn`) pair exactly as in `stall.json`. Any step or translation that
  mentions a dish by either name must contain **both**, canonically `怡保滑雞飯 Ipoh Chicken Rice`. Detection is
  longest-name-first (so "Shredded Chicken Hor Fun" isn't read as "Chicken Hor Fun") and case-insensitive for
  English; the required form is exact.
- Ingredient words that aren't menu items (滑雞, 雞絲, 鮮蝦, 蝦雲吞) are **not** dishes. They keep the old rule
  (Chinese + the English after it, verbatim in translations). Mapping 滑雞 to one dish would be wrong, because it's
  in three.
- Order: check → one retry with the names spelled out → **deterministic rewrite** from stall.json.
  - English: the mention becomes the canonical pair.
  - Translations: the missing name goes next to the present one, or the pair is appended in parentheses.
  - This replaces both earlier fallbacks (dropping the zh copy, reverting a translation to English).
- A full dish name counts as one word for the 10-word limit, so required names can't fail a step.

### 2. Grounding self-check
- One cheap call per generated lesson and per starter lesson. It returns, per step, the supporting evidence and
  any unsupported detail. Each detail becomes "Step N mentions X. Is that right?". Steps are never edited,
  and a failed check is skipped and logged.
- **Run 1 showed false positives:** with the first prompt (a bare list of claims), the model "flagged" whole steps
  copied straight from the instruction ("Step 1 mentions Give each customer a blue numbered cup"). Fix:
  evidence first, details of at most 6 words, and step echoes ignored in code. Run 2 was clean (below).
- Cost: +1 call per lesson (~2.1k input tokens, mostly the profile; ~1.2 s, run in parallel for starters).

### 3. draftProfile asks only about missing or ⚠ facts
- Fill order is now answers → menu → existing profile, and the model may only ask about fields still empty or marked ⚠/needsConfirm.

### ai-check results (2 real runs used: run 1 found the self-check misfire, run 2 after the fix)
- **draftProfile questions: 8 → 6.** `services`, `contact` and `ownerLanguages` are now filled from the profile
  (before: left empty and asked about). The 6 left are exactly the profile's own ⚠ open questions: opening time,
  Prawn Hor Fun RM 13, range portions, workers' languages, lunch boxes, the 森森 poster typo.
- **Look-alike lesson (starter 4, run 2):** "Compare 滑雞河粉 Chicken Hor Fun and 雞絲河粉 Shredded Chicken Hor Fun." /
  "Compare 鮮蝦河粉 Prawn Hor Fun and 蝦雲吞河粉 Prawn Wantan Hor Fun." Both are exact menu pairs, they differ only by the
  look-alike ingredient, and the zh copy carries the same pairs.
  - Run 1, before the starter prompt fix, paired 怡保滑雞飯 Ipoh Chicken Rice with 雞絲河粉 Shredded Chicken Hor Fun. The
    names were correct but it wasn't a look-alike pair, which the self-check flagged.
  - A separate starter (2) now teaches the ingredient words 滑雞/雞絲, 鮮蝦/蝦雲吞 using the profile's own descriptions.
- **"Tray"-type catches by the self-check (run 2):**
  - Starter 3 "Place numbered cup on the table." → "Step 1 mentions on the table. Is that right?" Correct: the
    profile never says where the cup goes.
  - Cup lesson "Clip the price tag on the plate." → "Step 3 mentions price tag." Fair: the profile says price
    *clip*, not tag.
  - No false flags on steps taken from the instruction.
  - Missed: starter 6 put "Wash vegetables and poultry during prep" into the Cleaning lesson. That's supported
    by the profile, just the wrong lesson; out of scope for a fact check.
- **readMenu on the real photo: not measured.** `docs/menu.jpg` still doesn't exist, and I didn't re-use the synthetic render.
- Everything else passed: English steps + zh copy + sourceLang zh for the Chinese instruction, dish names in
  bn/ne/ms, parseMistake, grounding of the feedback.

**FEATURE FREEZE from here: bug fixes only.**
