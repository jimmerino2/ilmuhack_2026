# TODO (blocked on the owner/team)

Deadline: Mon 7 Dec 2026, 11:59 pm MYT.

## Deploy (Vercel)
- [ ] **New Vercel token.** The one in `.env` can't be used by the CLI ("User not found"; it only sees the
      unrelated `kiro-cybersecurity-hackathon` project). Create one at vercel.com → Account Settings → Tokens,
      scoped to the account that should own StallMate, no expiry, and put it in `.env` as `VERCEL_TOKEN`.
- [ ] Then: link the project, set env vars (Redis `KV_*`, `STORE_DRIVER=redis`, `STORE_PREFIX=prod`, `LLM_*`,
      `OWNER_TOKEN`, `CRON_SECRET`, `WA_*`, `APP_URL`), deploy to production, run `persist-check.sh` before
      and after a redeploy.

## WhatsApp (Meta Cloud API, test number +1 555-639-0879)
- [ ] **Permanent access token.** The current `WA_TOKEN` is a 24 h token that expires **7 Dec, 23:00 MYT**.
      Meta Business Settings → Users → System users → add (Admin) → assign the app and the WhatsApp account
      → Generate token (`whatsapp_business_messaging`, `whatsapp_business_management`, never expires).
- [ ] **Approve the template texts, then create them** (via API, then wait for Meta's approval):
  - `daily_briefing_ready` (Utility, en): "Good morning {{1}}! Your 1-minute StallMate briefing for today is
    ready: {{2}}" + quick reply **START**. `{{1}}` = worker name, `{{2}}` = `/b/<token>` link.
  - `join_invite` (Utility, en): "Hi {{1}}! Miao Miao Chicken Rice sends a 1-minute training briefing every
    morning on WhatsApp. Tap YES to join." + quick reply **YES**.
- [ ] **Webhook:** after deploy, set the Meta callback URL to `https://<app>/api/whatsapp/webhook`, with the
      verify token = `WA_VERIFY_TOKEN` in `.env`, and subscribe to `messages`. Today the account is subscribed
      to Meta's default "WA DevX Webhook Events" app only.
- [ ] Add your phone (and any demo worker) to the test recipients (WhatsApp → API Setup → "To"), then send
      one `hello_world` test, and a real briefing once the templates are approved.

## Security
- [ ] **`OWNER_TOKEN` in `.env` is 3 characters.** Replace it with `openssl rand -hex 16`, and use the same
      value in Vercel and for the frontend. Create `CRON_SECRET` the same way.
- [ ] Give `skyfoojs` write access to `jimmerino2/ilmuhack_2026` (or push from an account that has it).

## Content
- [ ] Native-speaker check of the fixed bn/ne/my strings (share text, invite, YES reply, streak messages, hygiene labels).
- [ ] Real menu photo as `docs/menu.jpg`, then `MENU_IMAGE=docs/menu.jpg pnpm ai-check` for readMenu accuracy.
