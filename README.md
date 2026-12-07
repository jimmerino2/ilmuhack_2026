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
BASE_URL=... OWNER_TOKEN=... bash scripts/cleanup-smoke.sh   # deletes the "Smoke" workers and "[smoke]" lessons it left
BASE_URL=... OWNER_TOKEN=... bash scripts/persist-check.sh    # before a redeploy: creates a "Persist" worker, prints its id
ID=<id> BASE_URL=... OWNER_TOKEN=... bash scripts/persist-check.sh   # after: checks it survived, then deletes it
```

- **Mock mode:** with `LLM_API_KEY`, `STT_API_KEY`, `TTS_API_KEY` or the WhatsApp keys empty, AI and WhatsApp calls return mock data or only log. The app runs without any key.
- **Storage:** `STORE_DRIVER=file` writes `data/runtime/*.json` (local). On Vercel use `STORE_DRIVER=redis`, because Vercel's filesystem is read-only. Credentials are read from `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`, falling back to `KV_REST_API_URL` / `KV_REST_API_TOKEN`, which Vercel's Upstash integration sets for you. Each collection is a Redis hash at `<STORE_PREFIX>:<collection>` (default prefix `prod`), with atomic per-record writes, so it is safe with many Vercel instances. Old JSON-array keys are migrated on first access. To test locally against the production database without touching its data, run with `STORE_DRIVER=redis STORE_PREFIX=dev`. Redis starts empty (no demo workers); create them with `POST /api/workers`.
- **Auth:** owner routes need header `x-owner-token: $OWNER_TOKEN`. Cron routes need `Authorization: Bearer $CRON_SECRET`. Worker routes use the briefing token in the URL. An unset secret rejects every request.
- **Errors:** `{ "ok": false, "error": { "code": "NOT_FOUND|VALIDATION|UNAUTHORIZED|AI_ERROR|INTERNAL", "message": "..." } }`.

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
