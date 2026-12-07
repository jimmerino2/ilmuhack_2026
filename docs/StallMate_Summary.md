# StallMate: Summary

**What it is:** A training assistant for hawker stalls that employ foreign workers. The owner explains the stall's rules once, and every worker gets a short daily briefing in their own language.

**Who it's for:** Miao Miao Chicken Rice (淼淼雞飯), a chicken rice and hor fun stall in Puchong, Selangor. Built with the owner for the ILMUcode: Jom Bina Hackathon.

**The problem:** Foreign workers do the prep, serving and cleaning, but they leave often and don't speak the owner's languages well. So the owner repeats the same briefing every morning: what to wear, how to prep, and which dish goes to which customer. In the owner's words: *"Keep training staffs are the most headache."*

**How it works:**
1. **Setup (10 minutes):** The owner answers ten questions by voice and uploads a menu photo. AI builds a one-page Stall Profile, which the owner approves, and creates the first lessons from it.
2. **Daily briefing (1 minute):** At 6:45 am, each worker gets a WhatsApp message in their own language with a hygiene check and one lesson card (picture, short text, audio). They tap "Understand" or "Don't understand".
3. **Mistakes and streaks:** When a worker makes a mistake, the owner logs it with one tap or a voice note. Each worker's streak counts the days since their last mistake, and tomorrow's briefing covers what went wrong.
4. **Owner's view:** Who completed today's briefing, streaks, mistakes by type, and lessons workers didn't understand.

**Safeguards:** The AI only uses facts the owner gave it, and asks instead of guessing. The owner approves new lessons and personal feedback before they're sent.

**Built with:** Next.js, Supabase, the WhatsApp Cloud API and AI models, using ILMUcode and Claude Code.

**Deadline:** Tuesday 8 December, 12 pm.

**Pitch line:** *"Explain once. Every worker understands."*
