# AGENTS.md: StallMate backend

Instructions for AI coding agents (Claude Code, ILMUcode, Codex) working in this repo. Read this file first, then `docs/API_SPEC.md`.

## What this project is
StallMate is a training assistant for **Miao Miao Chicken Rice (淼淼雞飯)**, a hawker stall in Puchong. The owner explains a rule once. AI turns it into short lesson cards (text, emoji or picture, audio) in each foreign worker's language, and workers get a 1-minute briefing every morning on WhatsApp. When the owner logs a mistake, it decides tomorrow's lesson, and a streak counts the days since each worker's last mistake.

Built for the **ILMUcode: Jom Bina** hackathon. **Final commit deadline: Tue 8 Dec 2026, 12:00 pm (MYT)** (moved from 7 Dec, 11:59 pm). Speed and a working demo matter more than completeness.

## Source of truth
| File | Use it for |
|---|---|
| `docs/API_SPEC.md` | Routes, request/response shapes, types, scheduler rules, env vars. **Follow it exactly.** If you need to change a contract, update the spec in the same commit. |
| `docs/Stall_Profile_Miao_Miao.md` | Stall facts and menu. The only source of stall facts. |
| `docs/StallMate_Roadmap.md` | Product context and priorities (if present) |

## Scope of this agent
- **You own:** `src/app/api/**`, `src/lib/**`, `src/types/**`, `data/**`, `scripts/**`, tests.
- **Don't touch:** UI pages and components (`src/app/**/page.tsx`, `src/components/**`). The frontend belongs to a teammate. If the frontend needs something, change the API, not the UI.

## Stack
- Next.js (App Router) + TypeScript (strict), pnpm
- zod for every request body and every AI output
- No database and no Supabase. Static config is in `data/static/*.json` (read-only). Runtime data goes **only** through `src/lib/store.ts`:
  - `STORE_DRIVER=file` → `data/runtime/*.json` (local dev)
  - `STORE_DRIVER=redis` → Upstash Redis (production: **Vercel's filesystem is read-only**, so file writes there are lost)
- AI through `src/lib/ai/*` (OpenAI-compatible client: `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`)
- WhatsApp through `src/lib/whatsapp.ts` (Meta Cloud API)
- Allowed dependencies: `next react zod nanoid @upstash/redis openai vitest`. Ask before adding anything else.

## Commands
```bash
pnpm dev               # http://localhost:3000
pnpm build             # must pass before every push
pnpm lint
pnpm test              # vitest (scheduler, streak)
bash scripts/smoke.sh  # calls every P0 endpoint on localhost
```

## Folder layout
```
src/app/api/...          # route handlers: thin (parse → call lib → respond)
src/lib/store.ts         # the only place that reads or writes runtime data
src/lib/api.ts           # ok(), fail(), requireOwner(), requireCron()
src/lib/dates.ts         # today(), etc. Always Asia/Kuala_Lumpur
src/lib/scheduler.ts     # pure pickLesson(); no I/O
src/lib/streak.ts        # pure streak calculation
src/lib/ai/              # provider, prompts, one file per AI function
src/lib/whatsapp.ts
src/types/index.ts
data/static/  data/runtime/
```

## Coding rules
1. **Response format:** always `ok(data)` or `fail(code, message, status)` from `src/lib/api.ts`. Never return a bare `NextResponse.json`.
2. **Auth:** owner routes call `requireOwner(req)`, cron routes call `requireCron(req)`, and worker routes are reached only via the briefing `token`. Never expose another worker's data through a token.
3. **Validation:** use zod to parse the body, query and AI output. Invalid input returns `fail("VALIDATION", ..., 400)`.
4. **Thin handlers:** put business logic in `src/lib`, so the WhatsApp webhook and HTTP routes can share it. For example, the "understood" logic is one function called from both places.
5. **Dates:** never use `new Date().toISOString().slice(0,10)` for "today". It's UTC and will be wrong before 8 am MYT, exactly when briefings go out. Use `src/lib/dates.ts`.
6. **Idempotent:** `briefings/generate` creates at most one briefing per worker per date, and closing checks upsert by date.
7. **Streaks are computed, never stored.**
8. **Mock mode:** if `LLM_API_KEY` (or a WhatsApp or TTS key) is empty, AI and WhatsApp functions return realistic mock data or log instead of sending, so the app always runs for the demo.
9. **Webhook:** `POST /api/whatsapp/webhook` must always return 200 fast. Catch and log errors, never throw.
10. Keep functions small and typed. Don't use `any`. Comment *why*, not *what*.

## AI rules (non-negotiable: this is food handling)
Every generation prompt must include the **full Stall Profile** and these rules:
```
Use ONLY facts from the Stall Profile and the owner's instruction.
If a needed fact is missing (time, temperature, amount, price), do NOT guess.
Return it under "questions_for_owner".
Steps: max 10 words, one action each, simple verbs.
Keep dish names in Chinese + English as on the menu.
Output JSON.
```
- Never invent stall rules, prices, times or temperatures, including in seed data and mock data.
- Translations keep dish names as `滑雞 Sliced Chicken` (never translate them away), because workers match them to the menu.
- AI-written content is a **draft** until the owner publishes or approves it. Personal feedback is never sent without approval.

## WhatsApp rules
- Only message workers with `optedIn: true`.
- Send only in the briefing window (about 6:30–7:30 am MYT), never after work hours or on off days. The owner gets only the 3 pm closing check.
- Free-form messages only inside the 24-hour window that opens when the worker messages us (YES, START). The reply to YES is the only free-form message before START. Outside it, only approved templates (`work_briefing_ready`, `staff_briefing_signup`; names set by `WA_TEMPLATE_BRIEFING` / `WA_TEMPLATE_INVITE`).
- Always include the `/b/<token>` web link as a fallback.

## Git
- Commit small and often, with clear messages (`feat(api): briefings generate + scheduler`). The repo must show steady work between 1 and 7 Dec.
- `pnpm build` must pass before pushing.
- Never commit `.env*` (only `.env.example`) or `data/runtime/*.json` containing real phone numbers.

## Definition of done for an endpoint
- [ ] Matches `docs/API_SPEC.md` (path, auth, body, response)
- [ ] zod validation plus a correct error code
- [ ] Works in mock mode with no API keys
- [ ] Covered by `scripts/smoke.sh` (P0) or a vitest test (pure logic)
- [ ] `pnpm build` passes

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
