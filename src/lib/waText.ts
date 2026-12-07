// Fixed WhatsApp wording that needs no AI. Pure, so it is unit-tested.
import type { Lang } from "@/types";

// Case-insensitive; "ya" is the Malay/Indonesian "yes".
export const isOptInReply = (s: string): boolean => ["yes", "ya"].includes(s.trim().toLowerCase());

// The morning question. No link: tapping Start sends the lesson. Button titles: max 20 characters.
const READY: Record<Lang, { ask: (name: string) => string; start: string }> = {
  en: { ask: (n) => `Good morning ${n}! Ready for today's briefing?`, start: "Start" },
  ms: { ask: (n) => `Selamat pagi ${n}! Sedia untuk taklimat hari ini?`, start: "Mula" },
  zh: { ask: (n) => `${n}，早安！準備好看今天的簡報了嗎？`, start: "開始" },
  bn: { ask: (n) => `সুপ্রভাত ${n}! আজকের ব্রিফিংয়ের জন্য প্রস্তুত?`, start: "শুরু করুন" },
  ne: { ask: (n) => `शुभ प्रभात ${n}! आजको ब्रिफिङका लागि तयार हुनुहुन्छ?`, start: "सुरु गर्नुहोस्" },
  my: { ask: (n) => `မင်္ဂလာနံနက်ခင်းပါ ${n}! ဒီနေ့ briefing အတွက် အဆင်သင့်ဖြစ်ပြီလား?`, start: "စတင်မယ်" },
  id: { ask: (n) => `Selamat pagi ${n}! Siap untuk briefing hari ini?`, start: "Mulai" },
};

export function briefingReady(lang: Lang, name: string): { body: string; button: { id: string; title: string } } {
  const t = READY[lang] ?? READY.en;
  return { body: t.ask(name), button: { id: "START", title: t.start } };
}

// Heading above the numbered steps, in the worker's language.
const STEPS_LABEL: Record<Lang, string> = {
  en: "Steps:", ms: "Langkah:", zh: "步驟：", bn: "ধাপ:", ne: "चरणहरू:", my: "အဆင့်များ:", id: "Langkah:",
};

// The whole briefing as one message: just the numbered steps (the owner's choice: no title, and the
// hygiene checklist is left to the web page, where it can be ticked).
export function briefingMessage(steps: { stepNo: number; text: string; icon?: string }[], lang: Lang = "en"): string {
  return [STEPS_LABEL[lang] ?? STEPS_LABEL.en, ...steps.map((s) => `${s.icon ?? "▪️"} ${s.stepNo}. ${s.text}`)].join("\n");
}

const JOIN_CONFIRMED: Record<Lang, string> = {
  en: "You're in! Your briefing arrives every morning around 6:45 am.",
  ms: "Anda sudah didaftarkan! Taklimat anda tiba setiap pagi sekitar 6:45 pagi.",
  zh: "你已加入！每天早上約 6:45 你會收到簡報。",
  bn: "আপনি যুক্ত হয়েছেন! প্রতিদিন সকাল প্রায় ৬:৪৫ টায় আপনার ব্রিফিং আসবে।",
  ne: "तपाईं सामेल हुनुभयो! तपाईंको ब्रिफिङ हरेक बिहान करिब ६:४५ बजे आउँछ।",
  my: "သင် ပါဝင်ပြီးပါပြီ! နံနက်တိုင်း ၆:၄၅ နာရီခန့်တွင် သင့်အတွက် briefing ရောက်လာပါမည်။",
  id: "Anda sudah terdaftar! Briefing Anda datang setiap pagi sekitar pukul 6:45.",
};

// First digit of each script, for the languages that don't write the time with 0-9.
const ZERO: Partial<Record<Lang, number>> = { bn: 0x09e6, ne: 0x0966, my: 0x1040 };

export function joinConfirmedText(lang: Lang, briefingTime = "06:45"): string {
  const known = lang in JOIN_CONFIRMED ? lang : "en";
  const zero = ZERO[known];
  const local = (t: string) => (zero ? t.replace(/\d/g, (d) => String.fromCodePoint(zero + Number(d))) : t);
  const time = briefingTime.replace(/^0/, "");
  return JOIN_CONFIRMED[known].replace(local("6:45"), local(time));
}
