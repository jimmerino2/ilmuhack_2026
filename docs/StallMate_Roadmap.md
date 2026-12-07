# StallMate: Daily Briefings for Foreign Stall Workers

**ILMUcode: Jom Bina Hackathon · Project introduction and roadmap**
*StallMate is a working name; suggestions welcome.*

---

## 1. Introduction

### The hackathon
**ILMUcode: Jom Bina** (by YTL AI Labs) is a one-week build challenge with a simple brief: *ship a working product for someone you actually know, get them using it, and put it live.*

What we must submit by **Tue 8 Dec, 12:00 pm**:
1. A **live link** to the working product
2. A **GitHub repo** with commits made between **1 and 7 Dec** → our last commit must be before **Mon 7 Dec, 11:59 pm**
3. A **3-minute demo video**
4. One line on **who it's for, plus proof they used it** (screenshot, quote or photo)

Judging rewards **a real product used by a real person** more than a long feature list.

### In one paragraph
We're building StallMate for **Miao Miao Chicken Rice**, a hawker stall in Puchong. Like many stalls, it relies on foreign workers who often leave and who don't speak the owner's languages well, so the owner briefs every worker on the same rules again and again. With StallMate, **the owner explains each rule once** (voice or text, in Chinese, Malay or English). **AI turns it into short lessons** with pictures and audio, in each worker's own language. **Every morning before the shift, each worker gets a 1-minute briefing on WhatsApp**: a hygiene check and one short lesson. When a worker makes a mistake, the owner logs it with one tap. Each worker's **streak** counts the days since their last mistake, and tomorrow's briefing covers whatever went wrong.

**Pitch line:** *"Explain once. Every worker understands."*

---

## 2. Who we're building for: Miao Miao Chicken Rice (淼淼雞飯)

Full details and the full menu are in **`Stall_Profile_Miao_Miao.md`**. That file is also our sample data for the app's setup step.

- A chicken rice and hor fun stall inside **Restoran Puchong Meet You (遇見茶餐室)**, Puchong, Selangor
- Open for breakfast and lunch, **7:30/7:45 am – 3:00 pm** (to confirm)
- 10 main dishes (RM 7.50–14.00) + 4 add-ons; dine-in, lunch boxes, GrabFood delivery
- Mostly cashless (Touch 'n Go eWallet, with a soundbox that announces payments)
- **The owner** cooks all the food and sauces and takes orders. Speaks Chinese (Mandarin, Cantonese, Hokkien), Malay and English.
- **The foreign workers** prep ingredients (washing and cutting vegetables, poultry), serve, wash and clean.
- **The owner's own systems:** blue numbered cups and clips on plates match each dish to the right customer, and a price clip on the plate shows the amount to collect.

---

## 3. What we learned from the owner

We first planned a voice-ordering app for hawker stalls. Before building it, we interviewed the owner over WhatsApp. They said ordering and money tracking already work fine for them, and pointed us to a different problem.

> *"Training staffs are hidden issue which u wont know until u urself involve in FnB."*
> *"Keep training staffs are the most headache."*
> *"I wil daily repeat it again n again… this wil nail in their mind."*
> *"If u can hv a system… train on them… simplifies for them… owners wil happy with it."*

| What we heard | Detail |
|---|---|
| Hard to hire locals | "Local susah dapat… only the foreigners willing to work hard" |
| Workers leave often | So training never stops |
| Language barrier | Workers "can't understand n speak well" |
| Mistakes that happen | Serving the wrong customer; getting prices wrong |
| Hygiene matters | Mask, gloves, apron, shoe cover, cap; the owner is strict where other stalls aren't |
| How the owner trains today | A briefing before every shift, repeated daily until it sticks |
| Phones | Workers don't use phones while working (quick calls only) |
| After hours | The owner doesn't contact workers after work or on off days |

The menu also shows why serving mistakes happen. Several dish names look almost the same to someone who doesn't read Chinese, for example 滑雞 (sliced chicken) vs 雞絲 (shredded chicken), and 鮮蝦 (fresh prawn) vs 蝦雲吞 (prawn wantan).

**Problem statement:**
> Hawker owners like Miao Miao Chicken Rice rely on foreign workers who leave often and don't share their language, so the owner repeats the same briefing every day. StallMate captures the owner's rules once and turns them into a 1-minute daily briefing in each worker's language, so the repetition happens without the owner, and the lessons follow the mistakes that actually happen.

---

## 4. The idea: what a day with StallMate looks like

**Once, at setup (about 10 minutes):** The owner answers ten questions by voice ("What must workers wear?", "How do the number cups work?") and uploads a photo of the menu. AI turns this into a **Stall Profile**, a one-page summary of how the stall runs, which the owner checks and approves. From it, StallMate creates the first lessons automatically: the hygiene kit, the cup and clip system, dishes that look alike, vegetable prep, poultry prep, and cleaning.

**6:45 am, every working day:** Each worker gets a WhatsApp message in their own language: *"Good morning Ali! Today's briefing is ready. Tap START."* In about a minute they:
1. tick the hygiene check (mask, gloves, apron, shoe cover, cap)
2. go through one lesson card, with a picture, a short sentence and an audio button, and tap **"Understand ✓"** or **"Don't understand ?"**
3. see their streak: *"6 days with no mistakes! 💪"*

StallMate chooses each day's lesson on its own. New workers get a 7-day starter course. **If the owner logged a mistake yesterday, the worker gets the matching lesson today** (served the wrong customer → the cup and clip lesson). Lessons marked "Don't understand" come back, and older lessons rotate in. The owner can pin a topic if they want ("This week: hygiene").

**During the day, when something goes wrong:** The owner logs it in a few seconds, either with one tap on the app (worker + type of mistake) or by sending StallMate a WhatsApp voice note like *"Ali served cup 12 to the wrong table"*, which AI turns into a log entry for the owner to confirm. That worker's streak goes back to zero.

**3:00 pm, closing time:** StallMate asks the owner one question: *"Any mistakes today?"* → **All good** / **Log one**. This way a streak means "confirmed no mistakes", not "the owner forgot to log".

**Anytime:** The owner records a voice note about a new rule. StallMate turns it into a lesson in every worker's language, and the owner approves it before it goes out.

**On the owner's phone:** A progress page shows who completed today's briefing, each worker's streak, the mistakes logged this week, and lessons workers marked "Don't understand". When StallMate suggests personal feedback for a worker, the owner approves it before it's sent.

---

## 5. Key design choices

| Choice | Why |
|---|---|
| **Training workers, not tracking orders** | It's the owner's biggest pain; ordering already works |
| **The owner is the main app user** | The owner sets things up, approves content and checks progress; workers just receive briefings |
| **A daily briefing before the shift** | It matches how the owner already trains, and respects their rules: no phones while working, no messages after hours |
| **Lessons are scheduled automatically; the owner can pin a topic** | Picking a lesson every day would be another chore for a busy owner |
| **WhatsApp to reach workers** | They already use it: nothing to install, no login, and pictures and audio work for workers who don't read much |
| **The owner approves personal feedback** | AI-written criticism, translated into a language we can't check, could come across as rude |
| **Setup is an interview, plus a menu photo** | Owners keep their knowledge in their heads, not in documents. The menu is required because dish names and prices drive the serving lessons |
| **The whole Stall Profile goes into every AI prompt (no RAG)** | One stall's information is only 1–3 pages; a retrieval system would add complexity with no benefit |
| **Streaks count days without a mistake, not quiz scores** | It measures real work at the stall, and it's how the owner already judges staff. Quizzes would make the briefing longer and test memory, not behaviour |
| **Logging a mistake takes seconds, and the owner confirms "all good" at closing** | The owner is busy cooking, and a streak must mean no mistakes, not that nobody logged them |
| **Mistakes decide tomorrow's lesson** | Training follows what actually goes wrong at this stall |
| **The AI never invents stall rules** | This is food handling. If a fact is missing, StallMate asks the owner instead of guessing |

**What we're not building this week:** live serving tickets, demand forecasting, a Q&A chatbot for workers during shifts, and support for multiple stalls. These go on the "future work" slide.

---

## 6. Phase 0: test the idea first (Fri 4 Dec morning, ~2 hrs, WhatsApp only)

**Question:** *Do workers understand the owner's rules better when AI translates them into their language with pictures and audio?*

1. Ask the owner for: the workers' languages, and **one voice note** explaining a task (ideally *"how the blue cup + clip system works"*).
2. We transcribe → AI writes 4–6 short steps → translate → add pictures + text-to-speech audio.
3. The owner shows it to one worker. We ask them 3 questions in their language.
4. Record the result: a photo or quote.

**Go:** the worker answers correctly, or the owner says it's clearer → build.
**Adjust:** translation is weak → more pictures and audio, fewer words, simple Malay as a backup.

This also gives us our first lesson and our first proof of use.

---

## 7. How it works

### Owner flow
1. **Onboarding (once, ~10 min):** a guided interview by voice or text, plus a **required menu photo**, plus optional documents → AI builds the **Stall Profile** → the owner reviews and approves it.
2. **Starter lessons generated automatically** from the profile (e.g. hygiene kit, cup + clip serving, look-alike dishes, vegetable prep, poultry prep, cleaning).
3. **Add a lesson anytime:** a voice note → AI makes step cards → translated for each worker. The owner reviews before publishing.
4. **Pin a topic** for today or this week (optional).
5. **Review and approve** suggested personal feedback messages.
6. **Log a mistake:** one tap (worker + type) or a WhatsApp voice note → AI turns it into a log entry → owner confirms.
7. **Closing check (3 pm):** "Any mistakes today?" → All good / Log one.
8. **Progress page:** who did today's briefing, streaks, mistakes this week by type, lessons marked "Don't understand".

### Worker flow (WhatsApp)
1. Consent once: reply **YES** to join (sets their language).
2. **~6:45 am daily:** a template message, e.g. *"Good morning Ali! Today's briefing is ready 👉 START"*
3. Tap START → receive: **hygiene check** (mask, gloves, apron, shoe cover, cap) → **1 lesson card** (picture + short text + audio) → **Understand ✓ / Don't understand ?** buttons.
4. Their streak: *"6 days with no mistakes! 💪"* (or, after a mistake: *"New start today. You can do it!"*)
5. A link to the full lesson on the web, in case WhatsApp media fails.

### Daily briefing scheduler (automatic + pin)
- **Every day:** hygiene check
- **New worker (days 1–7):** starter track in a fixed order
- **Mistake logged yesterday →** the lesson for that type of mistake today
- **Marked "Don't understand" →** that lesson again, and the owner is told
- **Otherwise:** rotate older lessons, oldest first
- **Owner pin:** overrides lesson selection for that day or week

---

## 8. Modules

| Module | Priority | Description |
|---|---|---|
| **M1. Onboarding + Stall Profile** | Must | Interview (voice or text), **menu photo → AI reads items and prices**, optional docs → structured profile → owner approves/edits |
| **M2. Lesson builder** | Must | Voice note or text → AI steps (≤10 words each, one action) → translations + audio → owner review → publish |
| **M3. Briefing scheduler** | Must | The rules in §7 + the owner pin |
| **M4. WhatsApp delivery** | Must (with backup) | Morning template → START → hygiene check, lesson card, audio, Understand / Don't understand buttons → record replies. Also receives the owner's mistake voice notes and the 3 pm closing check |
| **M5. Worker web view** | Must | A web page per briefing (cards + ▶ audio + Understand buttons). This is the backup and our "live link" |
| **M6. Mistake log + streaks** | Must | One-tap log (worker + type) or WhatsApp voice note → AI entry → owner confirms; 3 pm closing check; streak = working days since last mistake |
| **M6b. Owner progress page** | Must | Completion today, streaks, mistakes by type, "Don't understand" flags |
| **M7. Feedback + motivation** | Should | Streak messages automatic; personal tips drafted by AI → **owner approves** → sent |
| **M8. Owner app in Chinese/Malay/English** | Should | Owner side defaults to Chinese |
| Stretch | Could | Worker voice Q&A outside work hours; live serving tickets; prep forecast |

---

## 9. AI design

### Stall Profile (no RAG)
- Stored as structured JSON + readable text; about 1–3 pages per stall
- **The full profile goes into every generation prompt**
- Kept up to date: new voice notes suggest updates (*"Add: chilli sauce RM 1?"*) → the owner approves

### Rules in every prompt
```
Use ONLY facts from the Stall Profile and the owner's instruction.
If a needed fact is missing (time, temperature, amount, price), do NOT guess.
Return it under "questions_for_owner".
Steps: max 10 words, one action each, simple verbs.
Keep dish names in Chinese + English as on the menu.
Output JSON.
```

### Pipelines
| Pipeline | Input | Output |
|---|---|---|
| Menu reading | Menu photo | `[{no, name_en, name_zh, price / sizes / range}]` → owner confirms |
| Profile builder | Interview answers + docs + menu | Stall Profile JSON + list of open questions |
| Lesson builder | Owner instruction + profile | Steps + an icon/picture idea per step + which mistake type it fixes |
| Mistake parser | Owner voice note or text | `{worker, mistake_type, note}` → owner confirms |
| Translator | Steps + worker language | Translated steps (dish names kept) + text-to-speech audio |
| Feedback drafter | Mistake log + streaks | 1 encouraging line + 1 gentle tip → owner approval |

### Models (to confirm Fri)
- LLM: ILMU model API if available to participants; otherwise any LLM API
- Speech-to-text (owner voice notes): ILMU speech recognition or Whisper
- Text-to-speech: ILMU TTS / Google TTS. **Check support for each worker's language** (Bengali, Nepali and Burmese can be weaker)

---

## 10. WhatsApp integration

- **Meta WhatsApp Cloud API test number:** free, **up to 5 allowlisted recipients** (enough for the owner + 2–3 workers + 1 team phone)
- **Messages we send first need a pre-approved template**, so submit templates **Fri 4 Dec**
- After the worker taps START (a reply), a **24-hour window** opens → we can then send free-form cards, images, audio and reply buttons
- Webhook receives worker replies, the owner's mistake voice notes and the closing check → saved to the database → shown on the owner's progress page
- **Sending rules:** briefing window only (~6:30–7:30 am); never after work or on off days; only to workers who opted in
- **Backup:** a "Share to WhatsApp" button on the owner's page sends the briefing link manually. **If the API isn't working by Sat night, switch to the backup and move on.**

Templates to submit:
1. `daily_briefing_ready`: "Good morning {{1}}! Today's briefing is ready. Tap START." [START button]
2. `join_invite`: "{{1}} invites you to StallMate daily briefings. Reply YES to join."

---

## 11. Tech stack

| Layer | Choice |
|---|---|
| Building | **ILMUcode** (free for participants; mention it in the submission) + **Claude Code** (AI coding assistant for scaffolding, features, debugging and tests). Commit often so the repo shows steady work between 1 and 7 Dec. Check the hackathon rules or Discord to confirm other AI coding tools are allowed |
| Frontend | Next.js (or React) PWA + Tailwind, phone-first |
| Backend + DB + storage | Supabase (Postgres, file storage for photos and audio) |
| Scheduled send | Supabase cron / Vercel cron (~6:45 am Asia/Kuala_Lumpur) |
| WhatsApp | Meta Cloud API + webhook (Next.js API route) |
| Hosting | Vercel (live link from day 1) |

### Data model
```
stalls(id, name, owner_name, owner_lang, open_time, profile_json, profile_approved_at)
menu_items(id, stall_id, no, name_en, name_zh, price, sizes_json, photo_url)
documents(id, stall_id, type, file_url, extracted_text)
workers(id, stall_id, name, phone, language, start_date, opted_in, active)
lessons(id, stall_id, title, category, source_text, status[draft|published], is_starter, starter_order)
lesson_steps(id, lesson_id, step_no, text_src, image_url)
step_translations(step_id, language, text, audio_url)
pins(id, stall_id, lesson_id, date_from, date_to)
briefings(id, worker_id, date, lesson_ids, sent_at, started_at, completed_at)
card_replies(id, briefing_id, step_id, understood)
mistake_types(id, stall_id, name, lesson_id)   -- e.g. wrong customer, wrong price, hygiene, prep, cleaning
mistakes(id, worker_id, mistake_type_id, note, source[app|whatsapp], logged_at, confirmed)
closing_checks(id, stall_id, date, all_good)
hygiene_checks(id, briefing_id, items_json)
feedback_drafts(id, worker_id, text_src, text_translated, status[pending|approved|sent])
```

---

## 12. Build plan

| When | Goal | Done when |
|---|---|---|
| **Thu 3 Dec (tonight)** | Send the owner the open questions (§15) | Message sent |
| **Fri 4 Dec, AM** | **Phase 0** WhatsApp test; set up Meta app + test number; **submit templates**; repo + Vercel + Supabase live | Owner + 1 worker saw a translated lesson; live link exists |
| **Fri 4 Dec, PM** | M1 onboarding + menu reading, M2 lesson builder with translations | Miao Miao profile approved; 3 starter lessons generated |
| **Sat 5 Dec** | M3 scheduler, M4 WhatsApp send + webhook, M5 worker web view. **First real briefing sent to a worker that evening or Sun morning** | A worker receives a briefing and taps Understand; the owner logs a test mistake and the next briefing changes |
| **Sun 6 Dec** | M6 progress page, M7 feedback approval. **Stall visit** (owner + worker use it; photos, quotes) | Proof of use collected ✅ |
| **Mon 7 Dec** | Fix issues found at the stall; polish; README; **record the 3-min video**. **Final commit before 11:59 pm** | Video done, repo frozen |
| **Tue 8 Dec, by 12 pm** | Submit: live link, repo, video, "who it's for" + proof | Submitted ✅ |

Daily briefings sent on **Sat/Sun → Mon → Tue** mornings give us **2–3 days of real usage** as proof.

### Team split (adjust to names)
| Person | Owns |
|---|---|
| A | AI pipelines: menu reading, profile builder, lesson builder, translation, text-to-speech, speech-to-text |
| B | WhatsApp: Meta setup, templates, sending, webhook, scheduler |
| C | Frontend: owner onboarding, lesson review, progress page, worker web view |
| D (or shared) | Vendor contact, Phase 0, stall visit, demo video, submission |

---

## 13. Demo video (3 min)

| Time | Scene |
|---|---|
| 0:00–0:20 | The repeated-training problem: the owner's quote, *"keep training staffs are the most headache"*, with shots of the stall |
| 0:20–0:45 | Why training is specific here: show the numbered cups, plate clips, price clips and similar-looking menu items |
| 0:45–1:15 | The stall profile: show the actual profile and one confirmed rule; show an owner question only if that flow is working in the recorded build |
| 1:15–1:45 | **New lesson from a voice note:** the owner explains the cup + clip system in Chinese; show actual lesson steps and owner review |
| 1:45–2:15 | **Worker's phone, before the shift:** show the real briefing link, hygiene check, lesson, available audio, and "Understand / Don't understand" action |
| 2:15–2:35 | **Mistake → lesson:** show a real or clearly labeled test mistake and the matching lesson selected for a later briefing |
| 2:35–2:50 | **Proof:** show a real photo or consented reaction/quote. If there's no verified pilot result, show the worker completing the briefing without adding a claim |
| 2:50–3:00 | Close on the product name and tagline: *"Explain once. Every worker understands."* |

---

## 14. Risks

| Risk | What to do |
|---|---|
| Owner slow to reply or busy | Ask for voice notes (low effort); book Sunday now |
| Workers' languages unknown | Top question tonight; build the language as a setting, not hard-coded |
| Poor translation or TTS for a language | Pictures + audio first; worker taps "don't understand"; Malay backup line |
| Meta setup / template approval delays | Start Fri AM; "Share to WhatsApp" backup; deadline Sat night |
| AI invents a rule | Grounding rule + owner review before publishing |
| Worker has no data or phone | Owner's phone or the stall's Wi-Fi |
| Too many features | Must-haves only until Sun night |
| The owner forgets to log mistakes | One-tap logging, voice notes on WhatsApp, and the 3 pm "any mistakes today?" check |
| Streaks feel like blame | Positive wording ("6 days with no mistakes"), a fresh start message after a reset, and a mistake always comes with a helpful lesson, not a scolding |
| Commit date rule | **Freeze Mon 7 Dec, 11:59 pm** |

---

## 15. Open questions for the owner (send tonight)

1. **What nationalities are your workers, how many are there, and which language does each read or speak best?** ← most important
2. Opening time: 7:30 or 7:45 am? What time do workers arrive?
3. Can you send a voice note explaining the **blue cup + clip system** the way you'd tell a new worker?
4. Which 3 things do new workers get wrong most often? (These become the mistake types the owner can log.)
5. Would you log a mistake with one tap, or by sending a voice note, when it happens? Is a 3 pm "any mistakes today?" check OK?
6. Can we visit on **Sunday 6 Dec** for 30 min to try it with one worker (and take a photo)?
7. Menu checks: Prawn Hor Fun RM 13 correct? Portion sizes for the bean sprout and gizzard/liver price ranges?
8. Do workers handle lunch box orders?
9. Is it OK for workers to receive a WhatsApp briefing at ~6:45 am before the shift?

---

## 16. Future work (slide only)

- Shared lesson library across stalls (e.g. the hygiene kit written once, used by many) → retrieval (RAG) becomes worthwhile here
- Live serving tickets by cup number, with cash/e-wallet logging
- Prep forecasting from weather and holidays (cuts food waste)
- Voice Q&A for workers outside work hours
- Certificates for workers: proof of skills → easier hiring, better pay

---

**Files:** `StallMate_Roadmap.md` (this file) · `Stall_Profile_Miao_Miao.md` (vendor profile + menu, sample onboarding data)
