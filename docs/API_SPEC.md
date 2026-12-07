# StallMate: Backend API Spec

Next.js (App Router) + TypeScript. **No database**: static config lives in JSON files in the repo, and runtime data goes through a small `store` layer (see §2).
All times are Asia/Kuala_Lumpur. Dates are `YYYY-MM-DD`.

Priority: **P0** = needed for the demo · **P1** = makes the WhatsApp flow work · **P2** = only if time allows.

---

## 1. Response format and auth

```ts
// success
{ "ok": true, "data": ... }
// error
{ "ok": false, "error": { "code": "NOT_FOUND" | "VALIDATION" | "UNAUTHORIZED" | "AI_ERROR" | "CONFLICT" | "UNSUPPORTED_LANGUAGE" | "NO_TTS_PROVIDER" | "NO_VIDEO_PROVIDER" | "INTERNAL", "message": string } }
```

- **Owner endpoints:** header `x-owner-token: <OWNER_TOKEN>` (from env). Keep it simple: one stall, one owner. `OWNER_TOKEN` defaults to `1234` when unset.
- **Demo account:** `x-owner-token: demo` is accepted on owner endpoints but works in a separate sandbox (its own store namespace, WhatsApp always mock). Demo briefing tokens start with `demo_` and demo audio URLs carry `demo=1`.
- **Worker endpoints:** no login. Access uses the briefing's random `token` in the URL (`/b/<token>`).
- **Cron endpoints:** header `Authorization: Bearer <CRON_SECRET>`.
- **WhatsApp webhook:** verified with `WA_VERIFY_TOKEN` (GET) and optionally the `x-hub-signature-256` header (POST).
- Validate every request body with **zod**.

---

## 2. Storage

```
data/
  static/                 # committed, read-only at runtime
    stall.json            # Stall Profile (from Stall_Profile_Miao_Miao.md), menu, hours
    languages.json        # supported languages + labels
    hygiene.json          # hygiene checklist items with translations
    mistake-types.json    # wrong_customer, wrong_price, wrong_dish, hygiene, prep, cleaning → linked lessonId (wrong_customer and wrong_price → l_cup_clip, wrong_dish → l_lookalike)
    starter-lessons.json  # seed lessons (published), with translations
  runtime/                # written by the app
    workers.json  lessons.json  briefings.json  mistakes.json
    closing-checks.json  pins.json  feedback.json
    stall-profile.json    # one record (id "profile"): owner-approved profile saved by PUT /api/stall/profile; overrides stall.json
```

`lib/store.ts` exposes `getAll(collection)`, `getById`, `find`, `insert`, `insertIfAbsent`, `update`, `remove`, `upsert`, with two drivers that behave the same:
- `file` driver (local dev, one process): reads and writes `data/runtime/*.json` (one JSON array per collection), using a per-collection write queue so concurrent writes don't corrupt files or lose updates.
- `redis` driver (production, safe across many instances): each collection is a Redis **hash**; field = record key, value = record JSON.
  - `getAll` = `HGETALL`, then sorted (hashes are unordered). `getById` = `HGET`. `remove` = `HDEL`.
  - `insert` = `HSETNX`: an existing key fails with `409 CONFLICT`. `insertIfAbsent` returns the existing record instead (used where the key is natural, so racing creates converge).
  - `update(collection, key, patch, { mergeKeys? })` is one atomic Lua `EVAL`: read, merge, write, return. Top-level keys are replaced, except `mergeKeys`, which are deep-merged (objects by key, arrays by index). That way `briefing.hygiene` ticks, and translations into different languages (`titleTranslations`, `steps[].translations`), never overwrite each other. Guards: an object in the patch may carry `"$if": { field: value }`. If the stored object's field differs, that object is skipped; a top-level `$if` skips the whole update. Translations use this, so they're never written onto text the owner just changed. A patch can't change the key.
  - `upsert` replaces the whole record (`HSET`, last write wins): closing checks and the stall profile.
  - Every read is normalised, because Lua's cjson can't tell an empty array from an empty object: Redis writes both as `{}`, and Upstash writes both as `[]`. `null` may survive or vanish. Known array fields (`steps`, `questionsForOwner`, the profile's lists) are forced to arrays, known object fields (`titleTranslations`, `steps[].translations`, `hygiene`) to objects, and `null` fields are dropped.
  - Migration: a collection still stored in the old layout (a string key holding a JSON array) is converted to a hash on first access, atomically and once, and the old key is deleted.
- Record keys: `id` (nanoid) for most collections; briefings use `id = ${workerId}:${date}` so two racing `briefings/generate` calls return the same briefing; closing checks are keyed by `date`; the stall profile by `"profile"`.
- `getAll` order (both drivers): `createdAt` (workers, lessons, pins, feedback; set by the store on insert), briefings by `createdAt` then `date`, mistakes by `loggedAt`, closing checks by `date`, then by key. Records saved before `createdAt` existed sort first.
- Redis credentials come from `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`, or, if that pair is not set, `KV_REST_API_URL` + `KV_REST_API_TOKEN` (the names Vercel's Upstash integration creates). Keys are `${STORE_PREFIX}:${collection}`, e.g. `prod:workers`. `STORE_PREFIX` defaults to `prod`, so local testing against the same database with `STORE_PREFIX=dev` never touches production data. With `STORE_DRIVER=redis` and neither pair set, every store call fails with an error naming the missing variables.

The driver is picked with `STORE_DRIVER=file|redis`.

> ⚠️ **Vercel's filesystem is read-only** (only `/tmp` is writable, and it gets wiped). JSON file writes will **not** persist on Vercel. Use the `redis` driver with Upstash's free tier there, or host on a server with a persistent disk.

Starter lessons from `starter-lessons.json` are copied into the `lessons` collection once, the first time it is empty. After that they are ordinary lessons: a deleted starter stays deleted.

Audio is **not stored**. `GET /api/audio` generates TTS on demand and returns it with a long cache header (§3.8).

**Blobs** (binary files: lesson videos) go through `putBlob(name, buffer)`, `getBlob(name)`, `removeBlob(name)` in `lib/store.ts`. Redis: base64 split into ~700 KB chunks at `${STORE_PREFIX}:blob:<name>:<i>`, with the chunk count at `${STORE_PREFIX}:blob:<name>` (written last, so a half-written blob is never read). File driver: `data/runtime/blobs/<name>`. A lesson video is blob `video-<jobId>.mp4`.

---

## 3. Types

```ts
type Lang = "en" | "ms" | "zh" | "bn" | "ne" | "my" | "id"; // extend in languages.json

interface Worker {
  id: string; name: string; phone: string;      // phone in E.164 without "+": 60123456789
  language: Lang; startDate: string;
  optedIn: boolean; active: boolean;
  createdAt?: string;                            // set by the store on insert
  lastInboundAt?: string;                        // last WhatsApp message from the worker; opens the 24 h free-form window
}

interface LessonStep {
  stepNo: number;
  text: string;                                  // source language (owner's)
  icon?: string;                                 // emoji or /public/icons/*.svg
  imageUrl?: string;
  translations: Partial<Record<Lang, string>>;
}

interface Lesson {
  id: string; title: string;
  titleTranslations: Partial<Record<Lang, string>>;
  category: "hygiene" | "serving" | "prep" | "cleaning" | "pricing" | "other";
  sourceText: string;
  sourceLang?: Lang;                             // language the owner wrote sourceText in; title/steps are always English
  status: "draft" | "published";
  isStarter: boolean; starterOrder?: number;     // 1..7 for the new-worker track
  mistakeTypeId?: string;                        // which mistake this lesson fixes
  steps: LessonStep[];
  questionsForOwner: string[];                   // facts the AI refused to guess
  createdAt: string;
  video?: LessonVideo;                           // AI how-to video (§4.3)
}

interface LessonVideo {
  jobId: string;                                 // video service job id; MP4 stored as blob video-<jobId>.mp4
  status: "queued" | "in_progress" | "completed" | "failed";
  progress?: number; seconds: number;
  stepsHash: string;                             // hash of the step texts it was made from
  error?: string; createdAt: string; completedAt?: string;
}

type BriefingReason = "pin" | "mistake" | "dont_understand" | "starter" | "rotation";

interface Briefing {
  id: string; token: string;                     // id = `${workerId}:${date}`; token = random 24 chars, used in /b/<token>
  workerId: string; date: string;
  lessonId: string; reason: BriefingReason;
  sentAt?: string; startedAt?: string; completedAt?: string;
  hygiene?: Record<string, boolean>;             // itemId -> ticked
  understood?: boolean;                          // Understand ✓ / Don't understand ?
  createdAt?: string;                            // set by the store on insert
}

interface Mistake {
  id: string; workerId: string; mistakeTypeId: string;
  note: string; source: "app" | "whatsapp";
  loggedAt: string; date: string; confirmed: boolean;
}

interface ClosingCheck { date: string; allGood: boolean; at: string; }
interface Pin { id: string; lessonId: string; dateFrom: string; dateTo: string; createdAt?: string; }

interface FeedbackDraft {
  id: string; workerId: string; textSrc: string; textTranslated: string;
  status: "pending" | "approved" | "sent"; createdAt?: string;
}
```

**Streak (computed, never stored):** the number of closing-check dates after the worker's last confirmed mistake (and on or after their `startDate`). This makes a streak mean "the owner confirmed no mistakes", as the roadmap intends. For a demo with no closing checks yet, fall back to counting calendar days.

---

## 4. Endpoints

### 4.0 System
| P | Method | Path | Auth | Returns |
|---|---|---|---|---|
| P0 | GET | `/api/health` | public | `{ ok, store: { driver: "file"\|"redis", ok, error? }, mock: { llm, stt, tts, whatsapp }, ttsProviders: ("openai"\|"google")[] }`. 503 if the store doesn't answer. No secrets |
| P0 | GET | `/api/auth/check` | owner | `{ owner: true }`, or 401. Lets the frontend validate a pasted owner token |
| P0 | POST | `/api/auth/login` | public | Body `{ phone, key }`. `{ owner: true }` when `phone` matches `OWNER_PHONE` (a leading `0` counts as `60`; spaces and symbols ignored) and `key` matches `OWNER_TOKEN`, else 401. The client then sends `key` as `x-owner-token` |
| P0 | POST | `/api/auth/demo` | public | `{ key: "demo" }`. Seeds sample workers and today's briefings in the demo sandbox |

### 4.1 Stall (owner)
| P | Method | Path | Body / query | Returns |
|---|---|---|---|---|
| P0 | GET | `/api/stall` | – | `{ profile, menu, mistakeTypes, hygieneItems, languages }` |
| P2 | PUT | `/api/stall/profile` | `{ profile }` | saved profile with `approvedAt` |
| P1 | PUT | `/api/stall/menu` | `{ items }` as returned by `onboarding/menu` (1–60) | `MenuItem[]`: the menu after applying `items` by `no`. Dishes not listed are kept; a new price clears `needsConfirm` |
| P1 | PUT | `/api/stall/times` | `{ open, close, briefingTime }` as `HH:MM` MYT. `briefingTime` 05:00–11:00, `close` after `open` | the same. Replaces `hours.options` with the owner's one entry and sets `profile.briefingTime` (default 06:45). Proactive sends are allowed from 15 min before to 45 min after it; the scheduler calling `/api/cron/morning` must be set to match |
| P2 | POST | `/api/onboarding/menu` | multipart `image` | `{ items: [{no, nameEn, nameZh, price?, sizes?, range?}] }` (owner confirms in the UI) |
| P2 | POST | `/api/onboarding/profile` | `{ answers: [{q, a}], menu }` | `{ profile, questionsForOwner }` |
| P1 | POST | `/api/onboarding/starter-lessons` | `{ count?: 1..6 }` (default 6) | `Lesson[]`: new **drafts** written from the saved profile (`isStarter: true`, `starterOrder` 1..n), with grounding questions. Each call adds new drafts; publish the ones you keep |

### 4.2 Workers (owner)
| P | Method | Path | Body | Returns |
|---|---|---|---|---|
| P0 | GET | `/api/workers` | – | `Worker[]` with `streak` and `todayBriefing` status added |
| P0 | POST | `/api/workers` | `{ name, phone, language, startDate? }` | `Worker` |
| P0 | PATCH | `/api/workers/:id` | partial `Worker` | `Worker` |
| P1 | DELETE | `/api/workers/:id` | – | `{ deleted: true }`. Also deletes the worker's briefings, mistakes and feedback. To keep history, PATCH `{ active: false }` instead |
| P1 | POST | `/api/workers/:id/invite` | – | `{ sent, mock, reason?, waLink }`. Sends the invite template (`WA_TEMPLATE_INVITE`, default `staff_briefing_signup`; param `{{1}}` = name) when live, the worker isn't opted in yet, and it's work hours (6:30–15:00 MYT, or `DEMO_IGNORE_WINDOW`). If the template fails inside the 24 h window, the same text goes out with a YES button (`fallback: true`). `waLink` is always returned: a `wa.me/<worker>` link with the invite text in the worker's language. If `WA_BOT_PHONE` is set, the text links to the bot chat with "YES" typed, so the reply reaches the bot, not the owner's phone |

### 4.3 Lessons (owner)
| P | Method | Path | Body / query | Returns |
|---|---|---|---|---|
| P0 | GET | `/api/lessons` | `?status=draft\|published` | `Lesson[]`, sorted by `starterOrder` ascending (starter lessons first), then `createdAt` ascending |
| P0 | GET | `/api/lessons/:id` | `?lang=bn` | `Lesson` with title and steps in `lang` if given (else the source text), plus `speak: { text, lang }` on the title and on every step (BCP-47, see the worker view) |
| P0 | POST | `/api/lessons/generate` | `{ text, category?, mistakeTypeId? }` **or** multipart `audio` | draft `Lesson` + `questionsForOwner`. `text` may be in any language. `title` and `steps[].text` are always **English** (the source for every worker translation). The owner's Chinese copy comes from the same call (`titleTranslations.zh`, `steps[].translations.zh`), and `sourceLang` records the instruction's language |
| P0 | PATCH | `/api/lessons/:id` | `{ title?, steps?, category?, mistakeTypeId? }` | `Lesson` |
| P0 | POST | `/api/lessons/:id/publish` | – | translates into every active worker language → `status: "published"` |
| P1 | DELETE | `/api/lessons/:id` | – | `{ deleted: true }` |
| P1 | POST | `/api/lessons/:id/translate` | `{ langs?: Lang[], force?: boolean }` | `{ lesson, translated: Lang[], skipped: Lang[], failed: [{ lang, error }] }`. Translates title + steps into each language in parallel; default `langs` = every active worker's language. Without `force`, only languages that are missing (or hold mock `[xx] …` text) are translated. English (the source) is always skipped. All requested languages failed → `502 AI_ERROR`; partial failure → 200 with `failed` |
| P2 | GET | `/api/lessons/:id/video` | – | `VideoStatus = { video: LessonVideo \| null, matchesSteps: boolean, url: string \| null }`. While the job is `queued`/`in_progress`, each call polls the video service once; on `completed` it downloads the MP4 into the store (blob) and sets `url`. `matchesSteps` = the video was made from the current step texts |
| P2 | POST | `/api/lessons/:id/video` | – | `VideoStatus`. Starts an AI cartoon video of the **published** steps (draft → `400 VALIDATION`). A job already running is returned instead of starting a second one. The previous video's blob is removed. No `LLM_API_KEY` → `422 NO_VIDEO_PROVIDER` |
| P2 | GET | `/api/lessons/:id/video/content` | `?v=<jobId>` (`&demo=1` in the demo sandbox) | `video/mp4`, public (opened in an iframe, which can't send the owner header). Only the lesson's current video is served; supports `Range` (206) for iPhone Safari. Long immutable cache when `v` is given |
| P1 | POST | `/api/lessons/:id/answer` | `{ answers: [{ question, answer }] }` (1–20) **or** `{ reply }`: one free-form message that answers any open questions or asks for step changes; it closes every earlier question and asks no new ones (only a number or Chinese term nobody gave is still flagged) | `Lesson`: regenerated with the answers. Answered questions are removed (matched case- and space-insensitively), open and new ones stay. Answers are appended to `sourceText`. Translations are kept only for unchanged steps. **Always back to `status: "draft"`**, even if it was published. Blank answers don't count; all blank → 400 |

`generate` pipeline: (audio → speech-to-text) → LLM with the **full Stall Profile** + the grounding rules → `{ title, category, steps[{text, icon}], questionsForOwner[] }`.

### 4.4 Pins (owner)
| P | Method | Path | Body | Returns |
|---|---|---|---|---|
| P1 | GET | `/api/pins` | – | `Pin[]` |
| P1 | POST | `/api/pins` | `{ lessonId, dateFrom, dateTo }` | `Pin` |
| P1 | DELETE | `/api/pins/:id` | – | `{ deleted: true }` |

### 4.5 Briefings
| P | Method | Path | Auth | Body / query | Returns |
|---|---|---|---|---|---|
| P0 | POST | `/api/briefings/generate` | owner or cron | `{ date? }` | `Briefing[]`. **Idempotent**: one per worker per date; existing ones are returned unchanged. **Lazy translation:** each day's picked lesson is translated into the worker's language if it isn't yet (one LLM call per missing lesson × language, saved to the lesson, then never again). A failed translation is logged and that briefing shows the English source; generate never fails because of it. Skipped in mock mode, so no fake text is saved |
| P0 | GET | `/api/briefings` | owner | `?date=` | `Briefing[]` + `workerName`, `lessonTitle`, `status`, `link` (full `/b/<token>` URL), `waShareLink` (`wa.me/<phone>?text=…` greeting + link in the worker's language) |
| P1 | POST | `/api/briefings/:id/send` | owner | – | `{ sent, mock, reason?, link, waShareLink, briefing }`. Sends the morning message to that worker now (opted in, briefing window or `DEMO_IGNORE_WINDOW`) and sets `sentAt`. If the worker messaged us in the last 24 h (`lastInboundAt`), it is a question in their language ("Ready for today's briefing?") with a Start button and no link; otherwise the approved briefing template (`WA_TEMPLATE_BRIEFING`, default `work_briefing_ready`). The cron sends the same. Mock mode sends nothing and leaves `sentAt` unset; use `waShareLink`. Briefing ids contain `:`; raw or percent-encoded both work |
| P1 | POST | `/api/briefings/:id/resend` | owner | – | as `send`. Today's briefing only: clears `startedAt`, `completedAt`, `understood` and `hygiene` (back to unread), then sends as above but **at any time of day**: the briefing window is not checked (opt-in still is). The reset happens even if the send is blocked |
| P1 | PATCH | `/api/briefings/:id` | owner | `{ lessonId }` | the briefing. Today's only, published lessons only. Swaps the lesson, sets `reason: "pin"` and puts it back to unread (as `resend` does). Same link; sends nothing |
| P0 | GET | `/api/b/:token` | token | – | worker view (below) |
| P0 | POST | `/api/b/:token/start` | token | – | sets `startedAt` |
| P0 | POST | `/api/b/:token/hygiene` | token | `{ items: { [itemId]: boolean } }` | `Briefing` |
| P0 | POST | `/api/b/:token/understood` | token | `{ understood: boolean }` | sets `completedAt` → `{ streak, message }` |

Worker view response (`GET /api/b/:token`), already in the worker's language.
- `speak` on the title and on every step drives browser speech (`window.speechSynthesis`). `speak.text`
  is the text shown, and `speak.lang` is its BCP-47 tag: en→`en-US`, ms→`ms-MY`, zh→`zh-CN`,
  bn→`bn-BD`, ne→`ne-NP`, my→`my-MM`, id→`id-ID`. Where a translation is missing, the step shows the
  English source and `speak.lang` is `en-US`.
- `audioUrl` is set only when a real TTS provider speaks the language (see §5). Otherwise it is `null`
  and the page uses `speak`.
```json
{
  "worker": { "name": "Ali", "language": "bn" },
  "date": "2026-12-08",
  "hygiene": [{ "id": "mask", "label": "মাস্ক", "icon": "😷" }],
  "lesson": {
    "id": "l_cup_clip", "title": "...",
    "speak": { "text": "...", "lang": "bn-BD" },
    "steps": [{ "stepNo": 1, "text": "...", "icon": "🔵", "imageUrl": null,
                "audioUrl": null,
                "speak": { "text": "...", "lang": "bn-BD" } }]
  },
  "streak": 6,
  "status": { "startedAt": null, "completedAt": null }
}
```

**Scheduler** (`lib/scheduler.ts`, a pure function that's easy to test). For each active, opted-in worker, pick **one** lesson, checking the rules in this order:
1. Pin covering today → that lesson. With several pins on one day, a worker whose rule 2–5 lesson is one of them gets that one; otherwise the pinned lesson they saw longest ago (never seen first; ties go to the one fewer workers got that day, then the newest pin). This is how the owner sends different lessons to different workers on one day.
2. A confirmed mistake yesterday (or since their last briefing) → the newest published non-starter lesson whose `category` matches that mistake type's `category` (serving covers `wrong_customer` and `wrong_dish`, pricing covers `wrong_price`), else that type's built-in `lessonId`. A lesson's own `mistakeTypeId` is a label only
3. Their last briefing marked `understood: false` → the same lesson again
4. Worker started less than 7 days ago → the next starter lesson they haven't done yet (`starterOrder`)
5. Otherwise → the published lesson this worker saw longest ago (or has never seen)

Save which rule fired in `reason`, so the owner's page can show "why this lesson".

### 4.6 Mistakes and closing check (owner)
| P | Method | Path | Body / query | Returns |
|---|---|---|---|---|
| P0 | GET | `/api/mistakes` | `?from=&to=&workerId=` | `Mistake[]` |
| P0 | POST | `/api/mistakes` | `{ workerId, mistakeTypeId, note? }` | `Mistake` (`confirmed: true`, `source: "app"`) |
| P1 | POST | `/api/transcribe` | multipart `audio` (owner) | `{ text, mock }`. Words only, so the owner can correct them before generating. `mock: true` means no speech key: `text` is a sample sentence |
| P1 | POST | `/api/mistakes/parse` | `{ text }` or multipart `audio` | draft `Mistake` (`confirmed: false`) |
| P1 | POST | `/api/mistakes/:id/confirm` | – | `Mistake` |
| P0 | DELETE | `/api/mistakes/:id` | – | `{ deleted: true }` |
| P0 | POST | `/api/closing-check` | `{ date?, allGood }` | `ClosingCheck` (upsert by date) |

### 4.7 Dashboard (owner)
| P | Method | Path | Query | Returns |
|---|---|---|---|---|
| P0 | GET | `/api/dashboard` | `?date=` | see below |

```json
{
  "date": "2026-12-08",
  "completion": [{ "workerId": "w1", "name": "Ali", "status": "completed|started|sent|not_sent", "lessonTitle": "...", "reason": "mistake" }],
  "streaks": [{ "workerId": "w1", "name": "Ali", "streak": 6 }],
  "mistakesThisWeek": [{ "mistakeTypeId": "wrong_customer", "label": "Wrong customer", "count": 2 }],
  "dontUnderstand": [{ "workerId": "w2", "lessonId": "l_lookalike", "date": "2026-12-07" }],
  "closingCheckDone": false
}
```

### 4.8 Audio (public)
| P | Method | Path | Query | Returns |
|---|---|---|---|---|
| P0 | GET | `/api/audio` | `?lesson=&step=&lang=` (`step=all` reads the whole lesson as one clip, used for the WhatsApp audio message) | `audio/mpeg`, with `Cache-Control: public, max-age=31536000, immutable`. `422 NO_TTS_PROVIDER` when no TTS key is set (the page uses browser speech via `speak`), `422 UNSUPPORTED_LANGUAGE` if the configured providers don't speak `lang` |

Generates TTS on demand from the step's translation. Add `&v=<lesson updatedAt>` to the URL so edited lessons get fresh audio.

### 4.9 Feedback (owner) – P2
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/feedback/draft` | `{ workerId }` | `FeedbackDraft` (1 encouraging line + 1 gentle tip, from mistakes and streak) |
| POST | `/api/feedback/:id/approve` | `{ text? }` | sends via WhatsApp, or returns a `wa.me` link → `status: "sent"` |
| DELETE | `/api/feedback/:id` | – | `{ deleted: true }` (the owner discards a draft) |
| GET | `/api/feedback` | `?status=pending\|approved\|sent` | `FeedbackDraft[]` + `workerName`, oldest first |

### 4.10 WhatsApp – P1
| Method | Path | What it does |
|---|---|---|
| GET | `/api/whatsapp/webhook` | Meta verification: return `hub.challenge` if `hub.verify_token === WA_VERIFY_TOKEN` |
| POST | `/api/whatsapp/webhook` | Handles incoming messages (below). **Always return 200 quickly**, even on errors, or Meta will retry |
| POST or GET | `/api/cron/morning` | cron: `briefings/generate` → send the briefing template to each worker → set `sentAt` |
| POST or GET | `/api/cron/closing` | cron: send the owner "Any mistakes today?" with buttons [All good] [Log one] |

Both cron routes accept GET as well as POST, because Vercel cron calls them with GET. Both need `Authorization: Bearer <CRON_SECRET>`.

What the webhook handles:
- Worker replies **YES** (or **YA**, any case) → `optedIn = true`, then a free-form reply in the worker's language: "You're in! Your briefing arrives every morning around 6:45 am." Any inbound message opens WhatsApp's 24-hour window, so this reply is allowed. It is sent whatever the time of day, because it answers the worker's own message
- Worker taps **START** → sets `startedAt`, then sends (within the 24-hour window) **one message**: the numbered steps in the worker's language (no lesson title and no hygiene list: the list stays on the web page) (translating first if missing), with buttons [Understand ✓] [Don't understand ?]. No link. The steps are listed under a "Steps:" heading in the worker's language. Only if the lesson has step images, a how-to video or audio (or the text is over 1024 characters): the text first, then the images and audio, then the buttons. With a how-to video (`completed` and still matching the steps), the buttons message carries it as a `video` header linking `/api/lessons/:id/video/content`, and its text is only the worker's `/b/<token>` link (`🎬` when there is none); if Meta rejects the header, the same buttons go out without it. Otherwise the buttons sit under the `/b/<token>` link (`☀️` when there is none).
- Worker taps Understand or Don't understand → same logic as `POST /api/b/:token/understood`, then replies with the streak message
- **Owner** sends a voice note or text → `mistakes/parse` → reply "Log: Ali, wrong customer?" with buttons [Confirm] [Cancel]
- Owner taps **All good** or **Log one** → `closing-check`

Match the sender's phone number against workers and `OWNER_PHONE`, and ignore numbers you don't recognise.
Audio messages on WhatsApp use `{ type: "audio", audio: { link: "<public /api/audio URL>" } }` (MP3 is accepted).

**Sending rules (implemented in `lib/whatsapp.ts`):**
- Proactive sends (the morning template, approved feedback) only go out 6:30–7:30 MYT.
- Replies to a worker's own tap (START, Understand) are sent whenever the tap comes.
- `DEMO_IGNORE_WINDOW=true` skips the briefing-window and work-hours checks even with real keys (the opt-in and 24-hour free-form checks stay on). Every WhatsApp send logs a warning while it is on. Use it for the demo only.
- In mock mode (no `WA_TOKEN`) nothing is sent, so these time checks are skipped and the demo can trigger the crons at any time.
- `POST /api/feedback/:id/approve` sends on WhatsApp only when live credentials are set, the worker is opted in, it is inside the briefing window and the worker's 24-hour window is open. Otherwise it returns `waLink` (a `wa.me` link) and sets `status: "sent"`.
- The owner's "Any mistakes today?" buttons are free-form, so they only deliver within 24 hours of the owner's last message to the bot.

**Timeouts:** the routes that call AI, TTS or WhatsApp export `maxDuration = 60` (seconds): `lessons/generate`, `lessons/:id/publish`, `audio`, `transcribe`, `mistakes/parse`, `onboarding/*`, `feedback/draft`, `whatsapp/webhook` and both crons.

**Region:** `vercel.json` pins functions to `sin1` (Singapore), the closest Vercel region to Puchong. Create the Upstash database in a Singapore region too, so each store call stays short.

**Cron timing:** Vercel cron runs in UTC, so 6:45 MYT = `45 22 * * *` and 15:00 MYT = `0 7 * * *`. On Vercel's free (Hobby) plan cron timing isn't precise, so for the demo trigger these endpoints by hand or use a free external cron such as cron-job.org.

---

## 5. AI layer (`lib/ai/*`)

One provider wrapper with an OpenAI-style interface (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`), so you can swap in the ILMU API if it's compatible. Every function returns validated JSON (parse with zod, retry once on failure).

- **JSON mode:** `response_format: json_object` is sent; if the server rejects it, the process falls back to prompt-only JSON (or set `LLM_JSON_MODE=false`).
- **Retry:** once, after invalid JSON / schema failure (the model is told what was wrong) or a transient error (network, 408, 429, 5xx). Auth and other 4xx errors are not retried. Final failure → `502 AI_ERROR`.
- **Logging:** every call logs `[ai] <function> ok|FAILED <ms> tokens=<prompt>+<completion>`; `aiStats()` keeps per-function averages.
- **Dish names:** a menu dish is the pair (`nameZh`, `nameEn`) exactly as in `stall.json`. Whenever a step or a translation mentions a dish by either name, both names must appear exactly, canonically `怡保滑雞飯 Ipoh Chicken Rice`. Detection is longest-name-first, so `Shredded Chicken Hor Fun` is dish 8, not dish 6 inside it, and English case doesn't matter. Other Chinese terms with their English (`滑雞 Sliced Chicken`) must stay verbatim.
  - Applies in buildLesson (English steps and the Chinese copy), starter lessons, revised lessons and translateSteps.
  - A failed check triggers the one retry with the names spelled out.
  - If it still fails, the text is **rewritten deterministically** from `stall.json`. In English, the mention becomes the canonical pair. In translations, the missing name is added next to the one present, or the pair is appended in parentheses. Steps and translations are never dropped.
  - A full dish name counts as one word for the 10-word step limit.
- **Grounding check:** numbers (times, temperatures, amounts, prices) and Chinese text in a generated lesson must appear in the instruction or the Stall Profile. Anything else is added to `questionsForOwner` as "Check step N: "75" is not in the Stall Profile…".
- **Grounding self-check:** after buildLesson and after each starter lesson, one extra LLM call (`groundingCheck`) gets the profile, the instruction and the steps, and returns, per step, `{ stepNo, evidence, unsupported }`: the supporting sentence first, then the unsupported detail as a phrase of at most 6 words, or `null`. A "claim" that only echoes the whole step is ignored. Each claim becomes an owner question, "Step 2 mentions a tray. Is that right?". It **never edits the steps**. If the call fails it is skipped and logged. It is skipped in mock mode.
- **STT:** accepts webm, ogg (WhatsApp voice notes, opus), m4a/mp4, mp3, wav; other formats → `400 VALIDATION`. Files are renamed to a matching extension before upload.
- **TTS:** `TTS_PROVIDER=auto|openai|google`. Language support:

  | Lang | OpenAI (`TTS_API_KEY`) | Google (`GOOGLE_TTS_API_KEY`) |
  |---|---|---|
  | en | ✓ | ✓ en-US |
  | ms | ✓ | ✓ ms-MY |
  | zh | ✓ | ✓ cmn-TW |
  | bn | – | ✓ bn-IN |
  | ne | ✓ | – |
  | my | – | – |
  | id | ✓ | ✓ id-ID |

  `auto` picks the first provider (OpenAI, then Google) that has a key and speaks the language. Unsupported → `422 UNSUPPORTED_LANGUAGE`, and the worker view returns `audioUrl: null` for that language. Clips are cached in memory by (provider, lang, text hash), 200 entries per instance. With no TTS key there is no audio at all: `/api/audio` returns `422 NO_TTS_PROVIDER`, `audioUrl` is `null`, and the worker page speaks `speak.text` with the browser's `speechSynthesis`. WhatsApp briefings then send no audio message.

| Function | Input | Output |
|---|---|---|
| `buildLesson(instruction, profile)` | owner text + full Stall Profile | `{ title, category, steps[{text, icon}], questionsForOwner[] }` |
| `translateSteps(steps, lang, profile)` | steps + target language | translated steps, **dish names kept in Chinese + English** |
| `parseMistake(text, workers, mistakeTypes)` | owner note | `{ workerId, mistakeTypeId, note }` |
| `readMenu(imageBase64)` | menu photo | menu items (P2) |
| `draftFeedback(worker, mistakes, streak)` | log data | `{ textSrc }` (P2) |
| `transcribe(audio)` | owner voice note | text (ElevenLabs Scribe, else Whisper-compatible) |
| `tts(text, lang)` | step text | MP3 buffer |

System rules included in every generation prompt:
```
Use ONLY facts from the Stall Profile and the owner's instruction.
If a needed fact is missing (time, temperature, amount, price), do NOT guess.
Return it under "questions_for_owner".
Steps: max 10 words, one action each, simple verbs.
Keep dish names in Chinese + English as on the menu.
Output JSON.
```

---

## 6. Environment variables

```
OWNER_TOKEN=            # owner API header
OWNER_PHONE=60103625688 # replace with the real owner number
CRON_SECRET=
STORE_DRIVER=file       # file | redis
STORE_PREFIX=prod       # redis key prefix: keys are <prefix>:<collection>. Use dev locally to keep production data untouched
UPSTASH_REDIS_REST_URL=   # redis driver; if empty, KV_REST_API_URL is used
UPSTASH_REDIS_REST_TOKEN= # redis driver; if empty, KV_REST_API_TOKEN is used
KV_REST_API_URL=          # set automatically by Vercel's Upstash integration
KV_REST_API_TOKEN=
LLM_BASE_URL=           # OpenAI-compatible chat API (empty = OpenAI). A bare host gets /v1 appended
LLM_API_KEY=            # empty = mock AI
LLM_MODEL=              # default gpt-4o-mini
LLM_VISION_MODEL=       # for readMenu (menu photo); default LLM_MODEL
LLM_JSON_MODE=          # false if the server rejects response_format (auto-detected too)
VIDEO_MODEL=            # lesson videos via LLM_BASE_URL /v1/videos; default byteplus/seedance-2-0-mini
VIDEO_SIZE=             # default 864x496 (480p 16:9)
ELEVENLABS_API_KEY=     # speech-to-text (ElevenLabs Scribe); used before STT_API_KEY
STT_API_KEY=            # OpenAI-compatible alternative; both empty = mock transcription
STT_BASE_URL=           # default OpenAI
STT_MODEL=              # default whisper-1
TTS_PROVIDER=auto       # auto | openai | google (auto: first provider with a key that speaks the language)
TTS_API_KEY=            # OpenAI TTS
TTS_BASE_URL=           # default OpenAI
TTS_MODEL=              # default gpt-4o-mini-tts
TTS_VOICE=              # default alloy
GOOGLE_TTS_API_KEY=     # Google Cloud Text-to-Speech (adds Bengali)
WA_TOKEN=               # Meta Cloud API access token
WA_PHONE_NUMBER_ID=
WA_VERIFY_TOKEN=
WA_BOT_PHONE=           # optional: the bot's WhatsApp number (E.164, no +); invite links point the YES reply at it
WA_APP_SECRET=          # optional: verifies x-hub-signature-256 on the webhook
WA_API_VERSION=         # optional, default v23.0
WA_TEMPLATE_LANG=       # optional, template language code, default en
WA_TEMPLATE_BRIEFING=   # optional, briefing template name, default work_briefing_ready
WA_TEMPLATE_INVITE=     # optional, invite template name, default staff_briefing_signup
DEMO_IGNORE_WINDOW=false # true = skip the briefing-window and work-hours checks (demo only; logs a warning on every send)
APP_URL=                # public base URL for /b/<token> and audio links; if unset, https://$VERCEL_URL, then http://localhost:3000
```
