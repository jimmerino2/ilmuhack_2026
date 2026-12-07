# StallMate backend

Training assistant for Miao Miao Chicken Rice (淼淼雞飯). Next.js (App Router) + TypeScript, no database.
Contract: [`docs/API_SPEC.md`](docs/API_SPEC.md). Agent rules: [`AGENTS.md`](AGENTS.md).

## Run

```bash
pnpm install
cp .env.example .env.local   # set OWNER_TOKEN and CRON_SECRET at least
pnpm dev                     # http://localhost:3000
pnpm test                    # vitest unit tests (scheduler, streak, store, AI layer with fakes)
pnpm ai-check                # end-to-end AI check with the keys in .env (mock without keys); output in ./tmp-audio
pnpm build
OWNER_TOKEN=... bash scripts/smoke.sh   # calls every P0 endpoint on localhost:3000
BASE_URL=https://your-app.vercel.app OWNER_TOKEN=... bash scripts/smoke.sh   # same, against a deployment
BASE_URL=... OWNER_TOKEN=... pnpm load-real                    # load data/real-setup.json (see Run the demo)
BASE_URL=... OWNER_TOKEN=... bash scripts/cleanup-smoke.sh   # deletes the "Smoke" workers and "[smoke]" lessons it left
BASE_URL=... OWNER_TOKEN=... bash scripts/persist-check.sh    # before a redeploy: creates a "Persist" worker, prints its id
ID=<id> BASE_URL=... OWNER_TOKEN=... bash scripts/persist-check.sh   # after: checks it survived, then deletes it
```

- **Mock mode:** with `LLM_API_KEY`, `STT_API_KEY`, `TTS_API_KEY` or the WhatsApp keys empty, AI and WhatsApp calls return mock data or only log. The app runs without any key.
- **Storage:** `STORE_DRIVER=file` writes `data/runtime/*.json` (local). On Vercel use `STORE_DRIVER=redis`, because Vercel's filesystem is read-only. Credentials are read from `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`, falling back to `KV_REST_API_URL` / `KV_REST_API_TOKEN`, which Vercel's Upstash integration sets for you. Each collection is a Redis hash at `<STORE_PREFIX>:<collection>` (default prefix `prod`), with atomic per-record writes, so it is safe with many Vercel instances. Old JSON-array keys are migrated on first access. To test locally against the production database without touching its data, run with `STORE_DRIVER=redis STORE_PREFIX=dev`. Redis starts empty (no demo workers); create them with `POST /api/workers`.
- **Auth:** owner routes need header `x-owner-token: $OWNER_TOKEN`. Cron routes need `Authorization: Bearer $CRON_SECRET`. Worker routes use the briefing token in the URL. An unset secret rejects every request.
- **Errors:** `{ "ok": false, "error": { "code": "NOT_FOUND|VALIDATION|UNAUTHORIZED|CONFLICT|UNSUPPORTED_LANGUAGE|NO_TTS_PROVIDER|AI_ERROR|INTERNAL", "message": "..." } }`.

## Run the demo

### 1. Environment
Copy `.env.example` to `.env` (local) or set the same names in Vercel. For the demo:

| Variable | Demo value | Why |
|---|---|---|
| `OWNER_TOKEN` | random 32 chars | owner API header; the frontend asks for it once |
| `CRON_SECRET` | random 32 chars | `Authorization: Bearer` for `/api/cron/*` |
| `STORE_DRIVER` | `file` locally, `redis` on Vercel | Vercel's filesystem is read-only |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | from Vercel's Upstash integration | Redis store (or the `UPSTASH_REDIS_REST_*` pair) |
| `STORE_PREFIX` | `prod` (Vercel), `dev` (local against the same Redis) | keeps environments apart |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | your OpenAI-compatible gateway | lessons, translation, mistake parsing; empty = mock AI |
| `PERFECTCORP_API_KEY` | Perfect Corp YouCam Video Generator V2.0 | briefing lesson videos; empty = mock mode |
| `APP_URL` | the public URL | `/b/<token>` and `wa.me` links (falls back to `https://$VERCEL_URL`) |
| `DEMO_IGNORE_WINDOW` | `true` only while demoing live WhatsApp | skips the 6:30–7:30 / work-hours checks |

To generate a real local sample video, set `PERFECTCORP_API_KEY` in `.env.local` and run `pnpm create-video-sample`. The MP4 is written to `/private/tmp/stallmate-briefing-video-sample.mp4` by default.

Leave the STT/TTS/WhatsApp keys empty. Voice is browser speech and the keyboard mic, and briefings are shared
through `wa.me` links. `GET /api/health` shows what is live and what is mock.

### 2. Load the real stall data
```bash
cp data/real-setup.example.json data/real-setup.json   # edit: real workers + the owner's instructions (gitignored)
BASE_URL=https://<app> OWNER_TOKEN=... pnpm load-real
```
The script works through the API:
- It creates the workers (`optedIn: true` only if the worker agreed in person; otherwise they reply YES on WhatsApp).
- It generates one lesson per instruction, prints the AI's questions for the owner, and publishes only lessons with no open questions.
- It generates tomorrow's briefings and prints each worker's `link` and `waShareLink`.

It's safe to re-run: existing phones and instructions are skipped. Two optional fields per lesson close the loop:
- `"answers": [{ "question", "answer" }]`: copy the questions the script printed, add the owner's answers, and
  re-run. They're sent to `POST /api/lessons/:id/answer` before publishing, each answer only once.
- `"forcePublish": true`: publish even with open questions, **only if the owner approved the lesson in
  person**. The open questions are printed as a warning.

### 3. The daily flow
1. **~6:45 MYT, morning:** the cron (`/api/cron/morning`) or the owner (`POST /api/briefings/generate`) creates one
   briefing per opted-in worker. The scheduler picks the lesson, and any missing translation is made then.
   Without WhatsApp keys, the owner taps each worker's `waShareLink` on the dashboard to send the link.
2. **Worker, ~1 minute:** opens `/b/<token>` → ticks the hygiene kit → reads and hears the steps (browser speech in
   their language) → taps Understand ✓ or Don't understand ?. The reply shows their streak.
3. **During the day:** the owner logs mistakes (one tap, or a typed or dictated note that the AI parses). A mistake
   today makes tomorrow's lesson for that worker.
4. **15:00 MYT, closing:** the owner answers "Any mistakes today?" (`POST /api/closing-check`). Each closing-check
   day without a mistake adds 1 to a worker's streak.

### 4. Proof screenshots
- **Owner screens** (frontend): dashboard (completion, streaks, "why this lesson"), lesson review showing
  `questionsForOwner`, the workers list.
- **Worker page** `/b/<token>` on a phone: a printed `link` from `load-real`, ideally in Bengali or Nepali
  with ▶ speaking it.
- **WhatsApp:** tap a `waShareLink` on the owner's phone; the message opens pre-filled in the worker's language.
- **Terminal:** `pnpm ai-check` (real LLM, grounding result and per-function latency; report in `tmp-audio/report.json`),
  `bash scripts/smoke.sh` (every endpoint), `pnpm load-real` output, `curl <app>/api/health`, `pnpm test`.
- **Process:** `git log` (steady commits) and `docs/WORKLOG.md` (every decision and why).

## Architecture

- **Next.js App Router API** (`src/app/api/**`): thin handlers that parse with zod, check auth, call
  `src/lib`, and return `{ ok, data }` or `{ ok, error }`. All business logic is in `src/lib`, so the WhatsApp
  webhook, crons and HTTP routes share it. The UI is a separate frontend in the same app.
- **Store** (`src/lib/store.ts`): no database. Static stall config is in `data/static/*.json`; runtime data goes
  through one store with two drivers:
  - `file` (local): JSON arrays in `data/runtime/`, with a per-file write queue.
  - `redis` (Vercel): Upstash, one hash per collection. The record update is a single Lua script (deep merge
    with `$if` guards), so many serverless instances can write at once without losing updates. Briefing ids are
    `workerId:date`, so racing generates converge on one briefing.

  Why: Vercel can't persist files, a hackathon doesn't need a database, and Upstash's free tier covers it.
- **AI grounding** (`src/lib/ai/*`): every prompt carries the full Stall Profile and fixed rules: use only
  profile and owner facts, put missing times/temperatures/amounts/prices into `questions_for_owner`, steps of
  10 words or fewer, dish names kept as on the menu, JSON output. On top of the prompt:
  - zod validation and one retry.
  - A grounding check: numbers or Chinese text not found in the sources become owner questions.
  - A dish-name check after translation: the item falls back to the source text rather than show a wrong name.
  - AI output is always a draft until the owner publishes.
- **Scheduler** (`src/lib/scheduler.ts`, pure, unit-tested): one lesson per worker per day, first match wins:
  1. A pin covering today.
  2. A confirmed mistake since the last briefing → that mistake type's lesson.
  3. "Don't understand" last time → the same lesson again.
  4. First 7 days → the next starter lesson.
  5. Otherwise the published lesson seen longest ago.

  The rule that fired is saved as `reason`. Streaks are computed from closing checks, never stored.
- **Browser speech:** no paid TTS or STT. Each lesson title and step has `speak: { text, lang }` (BCP-47), and the
  worker page reads it with `window.speechSynthesis` (hidden if the phone has no voice for that language). The
  owner dictates with the phone keyboard's mic. Real TTS (`audioUrl`) turns on if a key is ever added.

## Endpoints

Screen-by-screen call order with real example responses: [`docs/FRONTEND_GUIDE.md`](docs/FRONTEND_GUIDE.md).

The examples assume:

```bash
B=http://localhost:3000/api
O="x-owner-token: $OWNER_TOKEN"
J="content-type: application/json"
```

### System
```bash
curl $B/health                                          # public: store driver + ok, mock flags per provider
curl -H "$O" $B/auth/check                              # 200 {owner:true} or 401
```

### Stall (owner)
```bash
curl -H "$O" $B/stall                                   # P0 profile, menu, mistakeTypes, hygieneItems, languages
curl -X PUT -H "$O" -H "$J" $B/stall/profile -d @profile.json          # P2 body: {"profile": {...}}
curl -X POST -H "$O" $B/onboarding/menu -F image=@menu.jpg             # P2
curl -X POST -H "$O" -H "$J" $B/onboarding/profile \
  -d '{"answers":[{"q":"Opening time?","a":"7:30"}],"menu":[]}'        # P2
curl -X POST -H "$O" -H "$J" $B/onboarding/starter-lessons -d '{"count":6}'   # P1 starter lessons as drafts
```

### Workers (owner)
```bash
curl -H "$O" $B/workers                                 # P0 with streak + todayBriefing
curl -X POST -H "$O" -H "$J" $B/workers \
  -d '{"name":"Ali","phone":"60123456789","language":"bn"}'            # P0
curl -X PATCH -H "$O" -H "$J" $B/workers/w_ali -d '{"optedIn":true}'   # P0
curl -X POST -H "$O" $B/workers/w_ali/invite                           # P1 join_invite template, or {waLink}
curl -X DELETE -H "$O" $B/workers/WORKER_ID             # P1 also deletes their briefings, mistakes, feedback
```

### Lessons (owner)
```bash
curl -H "$O" "$B/lessons?status=published"              # P0
curl -H "$O" "$B/lessons/l_cup_clip?lang=ms"            # P0
curl -X POST -H "$O" -H "$J" $B/lessons/generate \
  -d '{"text":"Put the clip on the plate","category":"serving"}'       # P0 -> draft lesson
curl -X POST -H "$O" $B/lessons/generate -F audio=@note.m4a            # P0 voice note instead of text
curl -X PATCH -H "$O" -H "$J" $B/lessons/LESSON_ID -d '{"title":"New title"}'   # P0
curl -X POST -H "$O" $B/lessons/LESSON_ID/publish       # P0 translates, then publishes
curl -X POST -H "$O" -H "$J" $B/lessons/LESSON_ID/answer \
  -d '{"answers":[{"question":"Which vegetables?","answer":"Bean sprouts"}]}'   # P1 regenerate -> draft
curl -X DELETE -H "$O" $B/lessons/LESSON_ID             # P1
```

### Pins (owner)
```bash
curl -H "$O" $B/pins                                                   # P1
curl -X POST -H "$O" -H "$J" $B/pins \
  -d '{"lessonId":"l_lookalike","dateFrom":"2026-12-08","dateTo":"2026-12-10"}'  # P1
curl -X DELETE -H "$O" $B/pins/PIN_ID                                  # P1
```

### Briefings
```bash
curl -X POST -H "$O" -H "$J" $B/briefings/generate -d '{}'             # P0 owner or cron; idempotent
curl -H "$O" "$B/briefings?date=2026-12-08"                            # P0 + link, waShareLink
curl -X POST -H "$O" "$B/briefings/w_ali:2026-12-08/send"              # P1 send now, or waShareLink in mock mode
# Worker view: no login, the token in the URL is the credential
curl $B/b/TOKEN                                                        # P0
curl -X POST $B/b/TOKEN/start                                          # P0
curl -X POST -H "$J" $B/b/TOKEN/hygiene -d '{"items":{"mask":true,"gloves":true}}'   # P0
curl -X POST -H "$J" $B/b/TOKEN/understood -d '{"understood":true}'    # P0 -> {streak, message}
```

### Mistakes and closing check (owner)
```bash
curl -H "$O" "$B/mistakes?from=2026-12-01&to=2026-12-08&workerId=w_ali"   # P0
curl -X POST -H "$O" -H "$J" $B/mistakes \
  -d '{"workerId":"w_ali","mistakeTypeId":"wrong_customer","note":"gave to table 3"}'   # P0
curl -X POST -H "$O" -H "$J" $B/mistakes/parse -d '{"text":"Ram forgot his gloves"}'    # P1 -> draft (confirmed:false)
curl -X POST -H "$O" $B/mistakes/parse -F audio=@note.m4a                              # P1
curl -X POST -H "$O" $B/mistakes/MISTAKE_ID/confirm                    # P1
curl -X DELETE -H "$O" $B/mistakes/MISTAKE_ID                          # P0
curl -X POST -H "$O" -H "$J" $B/closing-check -d '{"allGood":true}'    # P0 upsert by date
```

### Dashboard (owner) and audio (public)
```bash
curl -H "$O" "$B/dashboard?date=2026-12-08"                            # P0
curl -o step.mp3 "$B/audio?lesson=l_cup_clip&step=1&lang=ms"           # P0 (step=all reads the whole lesson)
```

### Feedback (owner, P2)
```bash
curl -X POST -H "$O" -H "$J" $B/feedback/draft -d '{"workerId":"w_ali"}'
curl -H "$O" "$B/feedback?status=pending"                              # pending | approved | sent
curl -X POST -H "$O" -H "$J" $B/feedback/FEEDBACK_ID/approve -d '{}'   # optional {"text": "..."}
```
Approve sends on WhatsApp only when the worker is opted in, the 24-hour window is open and it is 6:30-7:30 MYT. Otherwise the response includes a `waLink` (wa.me) for the owner to send.

### WhatsApp and cron (P1)
```bash
# Meta webhook verification
curl "$B/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=$WA_VERIFY_TOKEN&hub.challenge=123"
# Incoming message (always answers 200)
curl -X POST -H "$J" $B/whatsapp/webhook \
  -d '{"entry":[{"changes":[{"value":{"messages":[{"from":"60123456789","type":"text","text":{"body":"YES"}}]}}]}]}'
# Crons (Vercel sends GET with the Bearer secret; POST works for manual runs)
curl -X POST -H "Authorization: Bearer $CRON_SECRET" $B/cron/morning
curl -X POST -H "Authorization: Bearer $CRON_SECRET" $B/cron/closing
```
`vercel.json` schedules morning at `45 22 * * *` (6:45 MYT) and closing at `0 7 * * *` (15:00 MYT).

## WhatsApp setup notes

- Approve two templates in WhatsApp Manager: `daily_briefing_ready` (body: `{{1}}` = worker name, `{{2}}` = `/b/<token>` link, plus a quick-reply button `START`) and `join_invite`. The code assumes template language `WA_TEMPLATE_LANG` (default `en`).
- Point the Meta webhook at `/api/whatsapp/webhook` and subscribe to `messages`.
- The live morning send only runs 6:30-7:30 MYT. In mock mode it runs any time, so the demo can trigger it by hand.
- For a live demo outside those hours set `DEMO_IGNORE_WINDOW=true`. It skips the time-of-day checks and logs a warning on every send. Unset it afterwards.
