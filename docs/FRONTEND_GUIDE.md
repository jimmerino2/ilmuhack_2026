# StallMate frontend guide

Which endpoints each screen calls, in what order, with one real response for each. Every example was
captured from the dev server on 7 Dec 2026 in **mock mode** (no AI or WhatsApp keys). Long arrays
and strings are shortened with `…`. The contract itself is [`API_SPEC.md`](API_SPEC.md); if this guide
and the spec disagree, the spec wins.

## Basics

- **Base URL:** same origin as the frontend (`/api/...`). Production: the Vercel URL.
- **Owner auth:** send `x-owner-token: <OWNER_TOKEN>` on every owner call. Sign in once with
  `POST /api/auth/login` `{ phone, key }` (owner phone + `OWNER_TOKEN`), then keep the key in memory or
  `localStorage`.
- **Worker pages** (`/b/<token>`) need no auth: the token in the URL is the credential.
- **Envelope:** success is `{ "ok": true, "data": … }`. Failure is `{ "ok": false, "error": { "code", "message" } }`
  with codes `VALIDATION` (400), `UNAUTHORIZED` (401), `NOT_FOUND` (404), `CONFLICT` (409),
  `UNSUPPORTED_LANGUAGE` (422), `AI_ERROR` (502), `INTERNAL` (500). Show `message` to the owner; it is
  written for people.
- **Slow calls:** anything with AI (generate, publish, answer, starter lessons, parse, feedback draft,
  onboarding) can take 5–30 s with real keys. Show a spinner and disable the button. They may fail with
  `AI_ERROR`; offer "Try again".
- **Mock mode badge:** `GET /api/health` → `data.mock.llm` / `data.mock.whatsapp`. When true, AI output is
  canned and WhatsApp sends nothing, so show the returned `wa.me` links as the way to send.
- **Voice, both directions, is done by the phone. There is no paid speech service.**
  - **Owner input** (lesson instruction, mistake note, feedback edits): use a plain `<textarea>`. The
    phone keyboard's mic button (Gboard, iOS dictation) turns speech into text, so no recording or upload
    is needed. Don't build an audio upload: without an STT key the server returns a canned mock transcript.
  - **Worker output** (reading the lesson aloud): the browser's `speechSynthesis`, driven by the `speak`
    field on every title and step. See §7.

```json
GET /api/health
{
  "ok": true,
  "data": {
    "ok": true,
    "store": {
      "driver": "file",
      "ok": true
    },
    "mock": {
      "llm": true,
      "stt": true,
      "tts": true,
      "whatsapp": true
    },
    "ttsProviders": []
  }
}
```

```json
GET /api/auth/check            (with a good token)
{
  "ok": true,
  "data": {
    "owner": true
  }
}
GET /api/auth/check            (no or wrong token → 401)
{
  "ok": false,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Unauthorized"
  }
}
```

Validation error example (`POST /api/workers` with bad fields):
```json
{
  "ok": false,
  "error": {
    "code": "VALIDATION",
    "message": "name: Too small: expected string to have >=1 characters; phone: Phone must be digits only, E.164 without '+' (e.g. 60123…"
  }
}
```

---

## 1. Owner onboarding

Order: check token → load stall → (optional) read menu photo → answer questions → save profile →
generate starter lessons → go to **Lesson review**.

1. `GET /api/auth/check`: validate the pasted owner token.
2. `GET /api/stall`: profile, menu, mistake types, hygiene items and languages. Cache it: it feeds
   dropdowns on every other screen (`languages` for workers, `mistakeTypes` for the mistake log,
   `hygieneItems` for labels).
   ```json
   {
     "ok": true,
     "data": {
       "profile": {
         "name": {
           "en": "Miao Miao Chicken Rice",
           "zh": "淼淼雞飯"
         },
         "tagline": {
           "zh": "讓你吃得安心，健康，美味",
           "en": "Good Food, Good Mood"
         },
         "location": "Stall inside Restoran Puchong Meet You (遇見茶餐室), Puchong, Selangor",
         "mealsServed": [
           "breakfast",
           "… 1 more"
         ],
         "hours": {
           "needsConfirm": true,
           "options": [
             {
               "open": "07:30",
               "close": "15:00",
               "source": "poster"
             },
             "… 1 more"
           ]
         },
         "services": [
           "dine-in",
           "… 2 more"
         ],
         "payment": "Cashless preferred: Touch 'n Go eWallet QR, with a soundbox that announces payments",
         "contact": "010-362 5688 (phone + WhatsApp)",
         "ownerLanguages": [
           "Chinese (Mandarin, Cantonese, Hokkien)",
           "… 2 more"
         ],
         "operations": [
           "Owner cooks all food and sauces, and takes orders from customers.",
           "… 8 more"
         ],
         "trainingHotspots": [
           "Dish names that look alike: 滑雞 (smooth sliced chicken) vs 雞絲 (shredded chicken); 鮮蝦 (fresh prawn) vs 蝦雲吞 (prawn wantan).…",
           "… 2 more"
         ],
         "openQuestions": [
           "Opening time: 7:30 or 7:45 am? When do staff arrive to prep?",
           "… 5 more"
         ]
       },
       "menu": [
         {
           "no": 1,
           "category": "main",
           "nameEn": "Ipoh Chicken Rice",
           "nameZh": "怡保滑雞飯",
           "price": 8.5
         },
         "… 13 more"
       ],
       "mistakeTypes": [
         {
           "id": "wrong_customer",
           "label": "Wrong customer",
           "lessonId": "l_cup_clip"
         },
         "… 5 more"
       ],
       "hygieneItems": [
         {
           "id": "mask",
           "icon": "😷",
           "labels": {
             "en": "Mask",
             "ms": "Pelitup muka",
             "zh": "口罩",
             "bn": "মাস্ক",
             "ne": "मास्क",
             "my": "မျက်နှာဖုံး",
             "id": "Masker"
           }
         },
         "… 4 more"
       ],
       "languages": [
         {
           "code": "en",
           "label": "English",
           "nativeLabel": "English"
         },
         "… 6 more"
       ]
     }
   }
   ```
3. *(P2, optional)* `POST /api/onboarding/menu`, multipart field `image` (JPEG/PNG, ≤ 8 MB). Show the
   items for the owner to confirm. Items marked `needsConfirm` in `stall.json` came from ⚠ in the profile.
   ```json
   {
     "ok": true,
     "data": {
       "items": [
         {
           "no": 1,
           "nameEn": "Ipoh Chicken Rice",
           "nameZh": "怡保滑雞飯",
           "price": 8.5
         },
         "… 13 more"
       ]
     }
   }
   ```
4. *(P2, optional)* `POST /api/onboarding/profile` `{ answers: [{q, a}], menu }` → a profile draft plus
   `questionsForOwner` to show.
   ```json
   {
     "ok": true,
     "data": {
       "profile": {
         "name": {
           "en": "Miao Miao Chicken Rice",
           "zh": "淼淼雞飯"
         },
         "tagline": {
           "zh": "讓你吃得安心，健康，美味",
           "en": "Good Food, Good Mood"
         },
         "location": "Stall inside Restoran Puchong Meet You (遇見茶餐室), Puchong, Selangor",
         "mealsServed": [
           "breakfast",
           "… 1 more"
         ],
         "hours": {
           "needsConfirm": true,
           "options": [
             {
               "open": "07:30",
               "close": "15:00",
               "source": "poster"
             },
             "… 1 more"
           ]
         },
         "services": [
           "dine-in",
           "… 2 more"
         ],
         "payment": "Cashless preferred: Touch 'n Go eWallet QR, with a soundbox that announces payments",
         "contact": "010-362 5688 (phone + WhatsApp)",
         "ownerLanguages": [
           "Chinese (Mandarin, Cantonese, Hokkien)",
           "… 2 more"
         ],
         "operations": [
           "Owner cooks all food and sauces, and takes orders from customers.",
           "… 8 more"
         ],
         "trainingHotspots": [
           "Dish names that look alike: 滑雞 (smooth sliced chicken) vs 雞絲 (shredded chicken); 鮮蝦 (fresh prawn) vs 蝦雲吞 (prawn wantan).…",
           "… 2 more"
         ],
         "openQuestions": [
           "Opening time: 7:30 or 7:45 am? When do staff arrive to prep?",
           "… 5 more"
         ]
       },
       "questionsForOwner": [
         "(Mock mode, no AI key) Showing the existing profile. Please review every field."
       ]
     }
   }
   ```
5. `PUT /api/stall/profile` `{ profile }`: save the profile the owner approved (`approvedAt` is set).
   ```json
   {
     "ok": true,
     "data": {
       "name": {
         "en": "Miao Miao Chicken Rice",
         "zh": "淼淼雞飯"
       },
       "tagline": {
         "zh": "讓你吃得安心，健康，美味",
         "en": "Good Food, Good Mood"
       },
       "location": "Stall inside Restoran Puchong Meet You (遇見茶餐室), Puchong, Selangor",
       "mealsServed": [
         "breakfast",
         "… 1 more"
       ],
       "hours": {
         "needsConfirm": true,
         "options": [
           {
             "open": "07:30",
             "close": "15:00",
             "source": "poster"
           },
           "… 1 more"
         ]
       },
       "services": [
         "dine-in",
         "… 2 more"
       ],
       "payment": "Cashless preferred: Touch 'n Go eWallet QR, with a soundbox that announces payments",
       "contact": "010-362 5688 (phone + WhatsApp)",
       "ownerLanguages": [
         "Chinese (Mandarin, Cantonese, Hokkien)",
         "… 2 more"
       ],
       "operations": [
         "Owner cooks all food and sauces, and takes orders from customers.",
         "… 8 more"
       ],
       "trainingHotspots": [
         "Dish names that look alike: 滑雞 (smooth sliced chicken) vs 雞絲 (shredded chicken); 鮮蝦 (fresh prawn) vs 蝦雲吞 (prawn wantan).…",
         "… 2 more"
       ],
       "openQuestions": [
         "Opening time: 7:30 or 7:45 am? When do staff arrive to prep?",
         "… 5 more"
       ],
       "approvedAt": "2026-12-07T10:07:00.760Z"
     }
   }
   ```
6. `POST /api/onboarding/starter-lessons` `{ count?: 1..6 }`: writes starter lessons from the saved
   profile as **drafts** (`isStarter`, `starterOrder`). Each call adds new drafts, so don't call it twice
   by accident. Then send the owner to Lesson review.
   ```json
   {
     "ok": true,
     "data": [
       {
         "id": "l_vtH6DXwFzU",
         "title": "Hygiene kit",
         "titleTranslations": {},
         "category": "hygiene",
         "sourceText": "Generated from the Stall Profile (starter track).",
         "status": "draft",
         "isStarter": true,
         "starterOrder": 1,
         "steps": [
           {
             "stepNo": 1,
             "text": "Wear your mask.",
             "icon": "😷",
             "translations": {}
           },
           "… 6 more"
         ],
         "questionsForOwner": [
           "When must staff put on the full hygiene kit (on arrival, before prep, before serving)?",
           "… 1 more"
         ],
         "createdAt": "2026-12-07T10:07:00.774Z",
         "updatedAt": "2026-12-07T10:07:00.774Z"
       },
       {
         "id": "l_0F2lrS6yPc",
         "title": "Blue cup + clip serving",
         "titleTranslations": {},
         "category": "serving",
         "sourceText": "Generated from the Stall Profile (starter track).",
         "status": "draft",
         "isStarter": true,
         "starterOrder": 2,
         "steps": [
           {
             "stepNo": 1,
             "text": "Each blue cup has a number.",
             "icon": "🔵",
             "translations": {}
           },
           "… 6 more"
         ],
         "questionsForOwner": [
           "Where do the numbered cups go (customer table or counter)?",
           "… 2 more"
         ],
         "createdAt": "2026-12-07T10:07:00.774Z",
         "updatedAt": "2026-12-07T10:07:00.774Z"
       }
     ]
   }
   ```

## 2. Lesson review

Order: list drafts → open one → edit or answer questions → publish.

1. `GET /api/lessons?status=draft` (or `published`, or no filter). Sorted starters-first by
   `starterOrder`, then oldest first.
   ```json
   {
     "ok": true,
     "data": [
       {
         "id": "l_vtH6DXwFzU",
         "title": "Hygiene kit",
         "titleTranslations": {},
         "category": "hygiene",
         "sourceText": "Generated from the Stall Profile (starter track).",
         "status": "draft",
         "isStarter": true,
         "starterOrder": 1,
         "steps": [
           {
             "stepNo": 1,
             "text": "Wear your mask.",
             "icon": "😷",
             "translations": {}
           },
           "… 6 more"
         ],
         "questionsForOwner": [
           "When must staff put on the full hygiene kit (on arrival, before prep, before serving)?",
           "… 1 more"
         ],
         "createdAt": "2026-12-07T10:07:00.774Z",
         "updatedAt": "2026-12-07T10:07:00.774Z"
       },
       {
         "id": "l_0F2lrS6yPc",
         "title": "Blue cup + clip serving",
         "titleTranslations": {},
         "category": "serving",
         "sourceText": "Generated from the Stall Profile (starter track).",
         "status": "draft",
         "isStarter": true,
         "starterOrder": 2,
         "steps": [
           {
             "stepNo": 1,
             "text": "Each blue cup has a number.",
             "icon": "🔵",
             "translations": {}
           },
           "… 6 more"
         ],
         "questionsForOwner": [
           "Where do the numbered cups go (customer table or counter)?",
           "… 2 more"
         ],
         "createdAt": "2026-12-07T10:07:00.774Z",
         "updatedAt": "2026-12-07T10:07:00.774Z"
       },
       "… 1 more"
     ]
   }
   ```
2. New lesson from the owner: `POST /api/lessons/generate` `{ text, category?, mistakeTypeId? }`. The
   owner speaks into the keyboard mic, so `text` is all you need (the multipart `audio` variant needs an STT
   key and is mock without one). Always returns a **draft**. Show `questionsForOwner` prominently: these are facts the AI refused to guess, plus any
   "Check step N…" grounding flags.
   ```json
   {
     "ok": true,
     "data": {
       "id": "l_LDGC6vIuBX",
       "title": "Wipe the table after each",
       "titleTranslations": {},
       "category": "cleaning",
       "sourceText": "Wipe the table after each customer leaves. Put the blue cup back on the counter.",
       "status": "draft",
       "isStarter": false,
       "steps": [
         {
           "stepNo": 1,
           "text": "Wipe the table after each customer leaves",
           "icon": "📌",
           "translations": {}
         },
         "… 1 more"
       ],
       "questionsForOwner": [
         "(Mock mode, no AI key) Please check the steps and add any missing time, temperature, amount or price."
       ],
       "createdAt": "2026-12-07T10:07:00.787Z",
       "updatedAt": "2026-12-07T10:07:00.787Z"
     }
   }
   ```
3. `GET /api/lessons/:id?lang=bn` shows the lesson as a worker sees it (title and steps in that language),
   with `speak` on the title and every step, so the owner can hear it too (same player as §7).
   ```json
   {
     "ok": true,
     "data": {
       "id": "l_lookalike",
       "title": "Look-alike dishes",
       "titleTranslations": {
         "en": "Look-alike dishes",
         "ms": "Hidangan yang nampak serupa"
       },
       "category": "serving",
       "sourceText": "Stall Profile: §5 Training hotspots; §2 Main menu",
       "status": "published",
       "isStarter": true,
       "starterOrder": 3,
       "mistakeTypeId": "wrong_dish",
       "steps": [
         {
           "stepNo": 1,
           "text": "滑雞 Sliced Chicken: smooth sliced chicken.",
           "icon": "🍗",
           "translations": {
             "en": "滑雞 Sliced Chicken: smooth sliced chicken.",
             "ms": "滑雞 Sliced Chicken: ayam hirisan yang licin."
           },
           "speak": {
             "text": "滑雞 Sliced Chicken: smooth sliced chicken.",
             "lang": "en-US"
           }
         },
         "… 7 more"
       ],
       "questionsForOwner": [
         "How can staff tell 滑雞 from 雞絲 on the plate (what does each look like)?"
       ],
       "createdAt": "2026-12-03T00:00:00+08:00",
       "speak": {
         "text": "Look-alike dishes",
         "lang": "en-US"
       }
     }
   }
   ```
4. Edit: `PATCH /api/lessons/:id` `{ title?, steps?: [{text, icon?, imageUrl?}], category?, mistakeTypeId? }`.
   Steps are max 10 words each (the owner may write longer; nothing blocks it, but keep the hint visible).
   ```json
   {
     "ok": true,
     "data": {
       "id": "l_LDGC6vIuBX",
       "title": "Table and cup after each customer",
       "titleTranslations": {},
       "category": "cleaning",
       "sourceText": "Wipe the table after each customer leaves. Put the blue cup back on the counter.",
       "status": "draft",
       "isStarter": false,
       "steps": [
         {
           "stepNo": 1,
           "text": "Wipe the table after each customer leaves",
           "icon": "📌",
           "translations": {}
         },
         "… 1 more"
       ],
       "questionsForOwner": [
         "(Mock mode, no AI key) Please check the steps and add any missing time, temperature, amount or price."
       ],
       "createdAt": "2026-12-07T10:07:00.787Z",
       "updatedAt": "2026-12-07T10:07:00.831Z"
     }
   }
   ```
5. Answer questions: `POST /api/lessons/:id/answer` `{ answers: [{ question, answer }] }`. The AI rewrites
   the lesson with the answers. Answered questions disappear, and the lesson is **always a draft
   afterwards**, even if it was published, so the owner must publish again. Blank answers are ignored.
   ```json
   {
     "ok": true,
     "data": {
       "id": "l_LDGC6vIuBX",
       "title": "Table and cup after each customer",
       "titleTranslations": {},
       "category": "cleaning",
       "sourceText": "Wipe the table after each customer leaves. Put the blue cup back on the counter.\n\nOwner answers:\n- What should staff wip…",
       "status": "draft",
       "isStarter": false,
       "steps": [
         {
           "stepNo": 1,
           "text": "Wipe the table after each customer leaves",
           "icon": "📌",
           "translations": {}
         },
         "… 2 more"
       ],
       "questionsForOwner": [
         "(Mock mode, no AI key) Please check the steps and add any missing time, temperature, amount or price."
       ],
       "createdAt": "2026-12-07T10:07:00.787Z",
       "updatedAt": "2026-12-07T10:07:00.841Z"
     }
   }
   ```
6. `POST /api/lessons/:id/publish` translates into every active worker's language, then publishes.
   Only published lessons reach workers.
   ```json
   {
     "ok": true,
     "data": {
       "id": "l_LDGC6vIuBX",
       "title": "Table and cup after each customer",
       "titleTranslations": {
         "bn": "[bn] Table and cup after each customer",
         "ne": "[ne] Table and cup after each customer"
       },
       "category": "cleaning",
       "sourceText": "Wipe the table after each customer leaves. Put the blue cup back on the counter.\n\nOwner answers:\n- What should staff wip…",
       "status": "published",
       "isStarter": false,
       "steps": [
         {
           "stepNo": 1,
           "text": "Wipe the table after each customer leaves",
           "icon": "📌",
           "translations": {
             "bn": "[bn] Wipe the table after each customer leaves",
             "ne": "[ne] Wipe the table after each customer leaves"
           }
         },
         "… 2 more"
       ],
       "questionsForOwner": [
         "(Mock mode, no AI key) Please check the steps and add any missing time, temperature, amount or price."
       ],
       "createdAt": "2026-12-07T10:07:00.787Z",
       "updatedAt": "2026-12-07T10:07:00.851Z"
     }
   }
   ```
7. Translate on demand: `POST /api/lessons/:id/translate` `{ langs?: [...], force?: false }`. You rarely
   need it: publish translates, and `briefings/generate` translates a lesson the first time a worker
   needs it. Use it for a "Translate now" button (e.g. after adding a worker with a new language), or
   with `force: true` to redo a bad translation. `skipped` lists languages already done (and English,
   the source); `failed` lists languages to retry. Example (mock mode, so the text is tagged `[bn]`):
   ```json
   {
     "ok": true,
     "data": {
       "lesson": {
         "id": "l_cup_clip",
         "title": "Blue cup + clip serving",
         "titleTranslations": {
           "en": "Blue cup + clip serving",
           "ms": "Hidangan cawan biru + klip",
           "bn": "[bn] Blue cup + clip serving"
         },
         "category": "serving",
         "sourceText": "Stall Profile: §4 Serving system; Pricing; Payment",
         "status": "published",
         "isStarter": true,
         "starterOrder": 2,
         "mistakeTypeId": "wrong_customer",
         "steps": [
           {
             "stepNo": 1,
             "text": "Each blue cup has a number.",
             "icon": "🔵",
             "translations": {
               "en": "Each blue cup has a number.",
               "ms": "Setiap cawan biru ada nombor.",
               "bn": "[bn] Each blue cup has a number."
             }
           },
           "… 6 more"
         ],
         "questionsForOwner": [
           "Where do the numbered cups go (customer table or counter)?",
           "… 2 more"
         ],
         "createdAt": "2026-12-03T00:00:00+08:00"
       },
       "translated": [
         "bn"
       ],
       "skipped": [
         "en",
         "… 1 more"
       ],
       "failed": []
     }
   }
   ```
8. `DELETE /api/lessons/:id` → `{ deleted: true }` (also removes pins to it).

## 3. Workers

1. `GET /api/workers`: each worker with `streak` and `todayBriefing` (`null` until briefings are generated).
   ```json
   {
     "ok": true,
     "data": [
       {
         "id": "w_ali",
         "name": "Ali",
         "phone": "60100000001",
         "language": "bn",
         "startDate": "2026-12-07",
         "optedIn": true,
         "active": true,
         "streak": 0,
         "todayBriefing": {
           "id": "w_ali:2026-12-07",
           "token": "vkz9VRZ9Ixr9ullXzinfU7c6",
           "lessonId": "l_hygiene_kit",
           "status": "completed"
         }
       },
       {
         "id": "w_ram",
         "name": "Ram",
         "phone": "60100000002",
         "language": "ne",
         "startDate": "2026-12-07",
         "optedIn": true,
         "active": true,
         "streak": 0,
         "todayBriefing": {
           "id": "w_ram:2026-12-07",
           "token": "8H6B6zZeUY27FC8jwL05VMPH",
           "lessonId": "l_hygiene_kit",
           "status": "not_sent"
         }
       },
       "… 1 more"
     ]
   }
   ```
2. Add: `POST /api/workers` `{ name, phone, language, startDate? }`. `phone` is digits only with the
   country code (`60123456789`, no `+`). `language` is a `code` from `stall.languages`. New workers start
   with `optedIn: false`.
   ```json
   {
     "ok": true,
     "data": {
       "id": "w_XK0UBua9",
       "name": "Kyaw",
       "phone": "60100000003",
       "language": "my",
       "startDate": "2026-12-07",
       "optedIn": false,
       "active": true,
       "createdAt": "2026-12-07T10:07:00.869Z"
     }
   }
   ```
3. Invite: `POST /api/workers/:id/invite`. Live: sends the WhatsApp template. Mock (or outside hours): `sent: false`
   with a `waLink`; show a "Send invite on WhatsApp" button that opens it.
   ```json
   {
     "ok": true,
     "data": {
       "sent": false,
       "mock": true,
       "reason": "mock mode: WhatsApp keys not set",
       "waLink": "https://wa.me/60100000003?text=%E1%80%99%E1%80%84%E1%80%BA%E1%80%B9%E1%80%82%E1%80%9C%E1%80%AC%E1%80%95%E1%80%AB%20Kyaw!…"
     }
   }
   ```
4. Edit or deactivate: `PATCH /api/workers/:id` (any of `name, phone, language, startDate, optedIn, active`).
   `optedIn` normally flips to `true` when the worker replies YES on WhatsApp; the owner can also set it.
   ```json
   {
     "ok": true,
     "data": {
       "id": "w_XK0UBua9",
       "name": "Kyaw",
       "phone": "60100000003",
       "language": "my",
       "startDate": "2026-12-07",
       "optedIn": true,
       "active": true,
       "createdAt": "2026-12-07T10:07:00.869Z"
     }
   }
   ```
5. Remove: `DELETE /api/workers/:id`. Also deletes their briefings, mistakes and feedback. To keep history, use
   `PATCH { active: false }`.

## 4. Dashboard

Order: dashboard summary → today's briefings (generate if empty) → per-worker "send" / share.

1. `GET /api/dashboard?date=YYYY-MM-DD` (default today, MYT).
   - `completion[].status` is one of `not_sent` | `sent` | `started` | `completed`.
   - `reason` is why the scheduler picked the lesson: `pin` | `mistake` | `dont_understand` | `starter` | `rotation`.
   ```json
   {
     "ok": true,
     "data": {
       "date": "2026-12-07",
       "completion": [
         {
           "workerId": "w_ali",
           "name": "Ali",
           "status": "completed",
           "lessonTitle": "Hygiene kit",
           "reason": "starter"
         },
         "… 2 more"
       ],
       "streaks": [
         {
           "workerId": "w_ali",
           "name": "Ali",
           "streak": 0
         },
         "… 2 more"
       ],
       "mistakesThisWeek": [
         {
           "mistakeTypeId": "wrong_customer",
           "label": "Wrong customer",
           "count": 1
         },
         "… 1 more"
       ],
       "dontUnderstand": [],
       "closingCheckDone": true
     }
   }
   ```
2. `GET /api/briefings?date=`: today's briefings with `workerName`, `lessonTitle`, `status`, `link` (the
   worker page) and `waShareLink` (opens WhatsApp to the worker with a greeting and the link, in their
   language).
   ```json
   {
     "ok": true,
     "data": [
       {
         "id": "w_ali:2026-12-07",
         "token": "vkz9VRZ9Ixr9ullXzinfU7c6",
         "workerId": "w_ali",
         "date": "2026-12-07",
         "lessonId": "l_hygiene_kit",
         "reason": "starter",
         "createdAt": "2026-12-07T10:07:00.915Z",
         "workerName": "Ali",
         "link": "http://localhost:3000/b/vkz9VRZ9Ixr9ullXzinfU7c6",
         "waShareLink": "https://wa.me/60100000001?text=%E0%A6%B6%E0%A7%81%E0%A6%AD%20%E0%A6%B8%E0%A6%95%E0%A6%BE%E0%A6%B2%20Ali!%20%E2%98%80%EF%…",
         "lessonTitle": "Hygiene kit",
         "status": "not_sent"
       },
       {
         "id": "w_XK0UBua9:2026-12-07",
         "token": "LMqT5Mbq3wq6CAz_gIM56D4Z",
         "workerId": "w_XK0UBua9",
         "date": "2026-12-07",
         "lessonId": "l_hygiene_kit",
         "reason": "starter",
         "createdAt": "2026-12-07T10:07:00.916Z",
         "workerName": "Kyaw",
         "link": "http://localhost:3000/b/LMqT5Mbq3wq6CAz_gIM56D4Z",
         "waShareLink": "https://wa.me/60100000003?text=%E1%80%99%E1%80%84%E1%80%BA%E1%80%B9%E1%80%82%E1%80%9C%E1%80%AC%E1%80%94%E1%80%B6%E1%80%9…",
         "lessonTitle": "Hygiene kit",
         "status": "not_sent"
       },
       "… 1 more"
     ]
   }
   ```
3. If empty: `POST /api/briefings/generate` `{ date? }`. Idempotent, so it's safe to call on every load.
   With a real LLM it also translates each picked lesson into the worker's language the first time
   (a few seconds per missing language, then never again), so show a spinner. If a translation fails,
   that worker's page shows English; nothing else breaks.
   ```json
   {
     "ok": true,
     "data": [
       {
         "id": "w_ali:2026-12-07",
         "token": "vkz9VRZ9Ixr9ullXzinfU7c6",
         "workerId": "w_ali",
         "date": "2026-12-07",
         "lessonId": "l_hygiene_kit",
         "reason": "starter",
         "createdAt": "2026-12-07T10:07:00.915Z"
       },
       {
         "id": "w_ram:2026-12-07",
         "token": "8H6B6zZeUY27FC8jwL05VMPH",
         "workerId": "w_ram",
         "date": "2026-12-07",
         "lessonId": "l_hygiene_kit",
         "reason": "starter",
         "createdAt": "2026-12-07T10:07:00.916Z"
       },
       "… 1 more"
     ]
   }
   ```
4. Per worker: `POST /api/briefings/:id/send` (ids look like `w_ali:2026-12-07`; percent-encoding the
   `:` is fine). In mock mode `sent: false`; open `waShareLink` instead.
   ```json
   {
     "ok": true,
     "data": {
       "sent": false,
       "mock": true,
       "reason": "mock mode: WhatsApp keys not set",
       "waShareLink": "https://wa.me/60100000001?text=%E0%A6%B6%E0%A7%81%E0%A6%AD%20%E0%A6%B8%E0%A6%95%E0%A6%BE%E0%A6%B2%20Ali!%20%E2%98%80%EF%…",
       "link": "http://localhost:3000/b/vkz9VRZ9Ixr9ullXzinfU7c6",
       "briefing": {
         "id": "w_ali:2026-12-07",
         "token": "vkz9VRZ9Ixr9ullXzinfU7c6",
         "workerId": "w_ali",
         "date": "2026-12-07",
         "lessonId": "l_hygiene_kit",
         "reason": "starter",
         "createdAt": "2026-12-07T10:07:00.915Z",
         "status": "not_sent"
       }
     }
   }
   ```
5. Pin a lesson for some days: `POST /api/pins` `{ lessonId, dateFrom, dateTo }`, list with `GET /api/pins`,
   remove with `DELETE /api/pins/:id`.
   ```json
   {
     "ok": true,
     "data": {
       "id": "p_2fLRK7dJ",
       "lessonId": "l_lookalike",
       "dateFrom": "2026-12-08",
       "dateTo": "2026-12-09",
       "createdAt": "2026-12-07T10:07:01.082Z"
     }
   }
   ```

## 5. Mistake log

1. Quick log (buttons): `POST /api/mistakes` `{ workerId, mistakeTypeId, note? }` → confirmed at once.
   `mistakeTypeId` comes from `stall.mistakeTypes`. A mistake today sets tomorrow's lesson for that worker.
   ```json
   {
     "ok": true,
     "data": {
       "id": "m_9RzSUfyP",
       "workerId": "w_ram",
       "mistakeTypeId": "wrong_dish",
       "note": "Gave 雞絲 instead of 滑雞",
       "source": "app",
       "loggedAt": "2026-12-07T10:07:01.021Z",
       "date": "2026-12-07",
       "confirmed": true
     }
   }
   ```
2. Free text (typed, or dictated with the keyboard mic): `POST /api/mistakes/parse` `{ text }` → an
   **unconfirmed** draft. It understands English, Malay and Chinese, e.g. "Ali bagi cup 12 punya nasi kat meja salah". Show "Log: Ali, wrong customer?" with Confirm and Cancel. A 422 `AI_ERROR` means it couldn't
   tell the worker or the type; fall back to the buttons.
   ```json
   {
     "ok": true,
     "data": {
       "id": "m_Vj9gcWw3",
       "workerId": "w_ali",
       "mistakeTypeId": "wrong_customer",
       "note": "Ali bagi cup 12 punya nasi kat meja salah",
       "source": "app",
       "loggedAt": "2026-12-07T10:07:01.030Z",
       "date": "2026-12-07",
       "confirmed": false
     }
   }
   ```
3. Confirm: `POST /api/mistakes/:id/confirm`. Cancel: `DELETE /api/mistakes/:id`.
   ```json
   {
     "ok": true,
     "data": {
       "id": "m_Vj9gcWw3",
       "workerId": "w_ali",
       "mistakeTypeId": "wrong_customer",
       "note": "Ali bagi cup 12 punya nasi kat meja salah",
       "source": "app",
       "loggedAt": "2026-12-07T10:07:01.030Z",
       "date": "2026-12-07",
       "confirmed": true
     }
   }
   ```
4. History: `GET /api/mistakes?from=&to=&workerId=` (newest first).
   ```json
   {
     "ok": true,
     "data": [
       {
         "id": "m_Vj9gcWw3",
         "workerId": "w_ali",
         "mistakeTypeId": "wrong_customer",
         "note": "Ali bagi cup 12 punya nasi kat meja salah",
         "source": "app",
         "loggedAt": "2026-12-07T10:07:01.030Z",
         "date": "2026-12-07",
         "confirmed": true
       },
       {
         "id": "m_9RzSUfyP",
         "workerId": "w_ram",
         "mistakeTypeId": "wrong_dish",
         "note": "Gave 雞絲 instead of 滑雞",
         "source": "app",
         "loggedAt": "2026-12-07T10:07:01.021Z",
         "date": "2026-12-07",
         "confirmed": true
       }
     ]
   }
   ```
5. End of day: `POST /api/closing-check` `{ allGood, date? }`. One per day; calling again overwrites it.
   Streaks count closing-check days with no mistake, so remind the owner at 3 pm.
   ```json
   {
     "ok": true,
     "data": {
       "date": "2026-12-07",
       "allGood": false,
       "at": "2026-12-07T10:07:01.073Z"
     }
   }
   ```

## 6. Feedback approval (P2)

1. `POST /api/feedback/draft` `{ workerId }` → one line of praise plus one tip, in the owner's language
   (`textSrc`) and the worker's (`textTranslated`). Status `pending`: **nothing is sent yet**.
   ```json
   {
     "ok": true,
     "data": {
       "id": "f_B02B_NwC",
       "workerId": "w_ram",
       "textSrc": "Thank you for your hard work, Ram. Tip: take extra care with \"served wrong dish\".",
       "textTranslated": "[ne] Thank you for your hard work, Ram. Tip: take extra care with \"served wrong dish\".",
       "status": "pending",
       "createdAt": "2026-12-07T10:07:01.112Z"
     }
   }
   ```
2. Queue: `GET /api/feedback?status=pending` (also `approved`, `sent`).
   ```json
   {
     "ok": true,
     "data": [
       {
         "id": "f_B02B_NwC",
         "workerId": "w_ram",
         "textSrc": "Thank you for your hard work, Ram. Tip: take extra care with \"served wrong dish\".",
         "textTranslated": "[ne] Thank you for your hard work, Ram. Tip: take extra care with \"served wrong dish\".",
         "status": "pending",
         "createdAt": "2026-12-07T10:07:01.112Z",
         "workerName": "Ram"
       }
     ]
   }
   ```
3. Approve: `POST /api/feedback/:id/approve` `{ text? }` (pass the edited text if the owner changed it;
   it is re-translated). It sends on WhatsApp only when allowed. Otherwise the response has `waLink` for
   the owner to send by hand. Status becomes `sent` either way.
   ```json
   {
     "ok": true,
     "data": {
       "id": "f_B02B_NwC",
       "workerId": "w_ram",
       "textSrc": "Thank you for your hard work, Ram. Tip: take extra care with \"served wrong dish\".",
       "textTranslated": "[ne] Thank you for your hard work, Ram. Tip: take extra care with \"served wrong dish\".",
       "status": "sent",
       "createdAt": "2026-12-07T10:07:01.112Z",
       "waLink": "https://wa.me/60100000002?text=%5Bne%5D%20Thank%20you%20for%20your%20hard%20work%2C%20Ram.%20Tip%3A%20take%20extra%20car…"
     }
   }
   ```

4. Discard a draft: `DELETE /api/feedback/:id` → `{ deleted: true }`.

## 7. Worker briefing page (`/b/<token>`)

No owner token. Everything is already in the worker's language. Order: load → start → tick hygiene →
read and listen to steps → Understand / Don't understand.

1. `GET /api/b/:token`: render this. A 404 `NOT_FOUND` means the link is wrong or old.
   `status.completedAt` set means it's already done today. Each step (and the lesson title) has:
   - `audioUrl`: a real TTS clip for an `<audio>` element, **or `null`** (always `null` today: there is no TTS key).
   - `speak: { text, lang }`: the same text with a BCP-47 tag (`bn-BD`, `ne-NP`, `ms-MY`, `zh-CN`, `my-MM`,
     `id-ID`, `en-US`). Where a translation is missing, the text is English and `lang` is `en-US`.
     The example below shows exactly that. Ali reads Bengali, the seeded starter lessons only carry
     English and Malay, and this capture ran in mock mode, so he gets English text with an English voice.
     With a real LLM, `briefings/generate` translates the lesson into Bengali before he opens it.
   ```json
   {
     "ok": true,
     "data": {
       "worker": {
         "name": "Ali",
         "language": "bn"
       },
       "date": "2026-12-07",
       "hygiene": [
         {
           "id": "mask",
           "label": "মাস্ক",
           "icon": "😷",
           "ticked": false
         },
         "… 4 more"
       ],
       "lesson": {
         "id": "l_hygiene_kit",
         "title": "Hygiene kit",
         "speak": {
           "text": "Hygiene kit",
           "lang": "en-US"
         },
         "steps": [
           {
             "stepNo": 1,
             "text": "Wear your mask.",
             "icon": "😷",
             "imageUrl": null,
             "audioUrl": null,
             "speak": {
               "text": "Wear your mask.",
               "lang": "en-US"
             }
           },
           "… 6 more"
         ]
       },
       "streak": 0,
       "status": {
         "startedAt": null,
         "completedAt": null,
         "understood": null
       }
     }
   }
   ```
2. `POST /api/b/:token/start` when the page opens (or on the first tap). Safe to repeat.
   ```json
   {
     "ok": true,
     "data": {
       "id": "w_ali:2026-12-07",
       "token": "vkz9VRZ9Ixr9ullXzinfU7c6",
       "workerId": "w_ali",
       "date": "2026-12-07",
       "lessonId": "l_hygiene_kit",
       "reason": "starter",
       "createdAt": "2026-12-07T10:07:00.915Z",
       "startedAt": "2026-12-07T10:07:00.988Z"
     }
   }
   ```
3. `POST /api/b/:token/hygiene` `{ items: { mask: true, gloves: true } }` on each tick. Send only the
   item that changed; the server merges.
   ```json
   {
     "ok": true,
     "data": {
       "id": "w_ali:2026-12-07",
       "token": "vkz9VRZ9Ixr9ullXzinfU7c6",
       "workerId": "w_ali",
       "date": "2026-12-07",
       "lessonId": "l_hygiene_kit",
       "reason": "starter",
       "createdAt": "2026-12-07T10:07:00.915Z",
       "startedAt": "2026-12-07T10:07:00.988Z",
       "hygiene": {
         "mask": true,
         "gloves": true
       }
     }
   }
   ```
4. **The ▶ button.** If `audioUrl` is set, play it with `<audio>`. If it is `null`, speak `speak.text` with
   `window.speechSynthesis`. Pick a voice whose `lang` matches `speak.lang`: first the exact tag (`bn-BD`),
   then the same language (`bn-IN`). **If no voice exists, hide the button**; many phones have no Burmese
   or Nepali voice. Voices load asynchronously (Chrome returns `[]` until `voiceschanged` fires), so decide
   visibility after that event.
   ```ts
   const norm = (t: string) => t.replace("_", "-").toLowerCase();
   export function findVoice(lang: string): SpeechSynthesisVoice | undefined {
     const voices = window.speechSynthesis?.getVoices() ?? [];
     return voices.find((v) => norm(v.lang) === norm(lang))
       ?? voices.find((v) => norm(v.lang).startsWith(norm(lang).split("-")[0] + "-"));
   }
   export function speak(s: { text: string; lang: string }): boolean {
     const voice = findVoice(s.lang);
     if (!voice) return false; // caller hides ▶
     const u = Object.assign(new SpeechSynthesisUtterance(s.text), { voice, lang: voice.lang, rate: 0.9 });
     speechSynthesis.cancel(); speechSynthesis.speak(u); return true;
   }
   // On mount: speechSynthesis.onvoiceschanged = () => setCanSpeak(!!findVoice(step.speak.lang));
   ```
   `GET <audioUrl>` without a TTS key would return:
   ```json
   {
     "ok": false,
     "error": {
       "code": "NO_TTS_PROVIDER",
       "message": "No TTS provider is configured; use browser speech (speak) instead"
     }
   }
   ```
5. `POST /api/b/:token/understood` `{ understood: true | false }` → show `message` (already translated)
   and the streak. `false` repeats the lesson tomorrow.
   ```json
   {
     "ok": true,
     "data": {
       "streak": 0,
       "message": "🔥 0 দিন কোনো ভুল নেই!"
     }
   }
   ```
