// wa.me links: the owner sends these from their own WhatsApp, so they work with no API keys.
// Pure (no I/O), unit-tested.
import type { Lang } from "@/types";

const digits = (phone: string) => phone.replace(/\D/g, "");

export const waMeLink = (phone: string, text: string): string =>
  `https://wa.me/${digits(phone)}?text=${encodeURIComponent(text)}`;

const BRIEFING_TEXT: Record<Lang, (name: string, link: string) => string> = {
  en: (n, l) => `Good morning ${n}! ☀️ Your 1-minute briefing for today: ${l}`,
  ms: (n, l) => `Selamat pagi ${n}! ☀️ Taklimat 1 minit anda hari ini: ${l}`,
  zh: (n, l) => `${n}，早安！☀️ 今天的一分鐘簡報：${l}`,
  bn: (n, l) => `শুভ সকাল ${n}! ☀️ আজকের ১ মিনিটের ব্রিফিং: ${l}`,
  ne: (n, l) => `शुभ प्रभात ${n}! ☀️ आजको १ मिनेटको ब्रिफिङ: ${l}`,
  my: (n, l) => `မင်္ဂလာနံနက်ခင်းပါ ${n}! ☀️ ဒီနေ့အတွက် ၁ မိနစ် briefing: ${l}`,
  id: (n, l) => `Selamat pagi ${n}! ☀️ Briefing 1 menit Anda hari ini: ${l}`,
};

export const briefingShareText = (lang: Lang, name: string, link: string): string =>
  (BRIEFING_TEXT[lang] ?? BRIEFING_TEXT.en)(name, link);

// The /b/<token> link, as a wa.me message to the worker in their language.
export const waShareLink = (worker: { phone: string; language: Lang; name: string }, link: string): string =>
  waMeLink(worker.phone, briefingShareText(worker.language, worker.name, link));

// Invite. The reply must reach the StallMate bot number (not the owner's phone), so when
// WA_BOT_PHONE is known the text carries a wa.me link that opens the bot chat with "YES" typed.
const INVITE_TEXT: Record<Lang, (name: string, stall: string, join: string) => string> = {
  en: (n, s, j) => `Hi ${n}! ${s} sends a 1-minute training briefing every morning on WhatsApp. To join, ${j}`,
  ms: (n, s, j) => `Hai ${n}! ${s} menghantar taklimat latihan 1 minit setiap pagi di WhatsApp. Untuk sertai, ${j}`,
  zh: (n, s, j) => `${n} 你好！${s} 每天早上在 WhatsApp 發一分鐘培訓簡報。要加入，${j}`,
  bn: (n, s, j) => `হ্যালো ${n}! ${s} প্রতিদিন সকালে WhatsApp-এ ১ মিনিটের প্রশিক্ষণ ব্রিফিং পাঠায়। যোগ দিতে, ${j}`,
  ne: (n, s, j) => `नमस्ते ${n}! ${s} हरेक बिहान WhatsApp मा १ मिनेटको तालिम ब्रिफिङ पठाउँछ। सामेल हुन, ${j}`,
  my: (n, s, j) => `မင်္ဂလာပါ ${n}! ${s} သည် နံနက်တိုင်း WhatsApp တွင် ၁ မိနစ် လေ့ကျင့်ရေး briefing ပို့ပါသည်။ ပါဝင်ရန် ${j}`,
  id: (n, s, j) => `Halo ${n}! ${s} mengirim briefing pelatihan 1 menit setiap pagi di WhatsApp. Untuk bergabung, ${j}`,
};
const JOIN: Record<Lang, (link?: string) => string> = {
  en: (l) => (l ? `tap ${l} and send YES.` : "reply YES."),
  ms: (l) => (l ? `tekan ${l} dan hantar YES.` : "balas YES."),
  zh: (l) => (l ? `請點 ${l} 並發送 YES。` : "請回覆 YES。"),
  bn: (l) => (l ? `${l} চাপুন এবং YES পাঠান।` : "YES লিখে উত্তর দিন।"),
  ne: (l) => (l ? `${l} थिच्नुहोस् र YES पठाउनुहोस्।` : "YES लेखेर जवाफ दिनुहोस्।"),
  my: (l) => (l ? `${l} ကိုနှိပ်ပြီး YES ပို့ပါ။` : "YES ဟု ပြန်ပို့ပါ။"),
  id: (l) => (l ? `ketuk ${l} lalu kirim YES.` : "balas YES."),
};

export function inviteText(lang: Lang, name: string, stallName: string, botPhone?: string): string {
  const join = (JOIN[lang] ?? JOIN.en)(botPhone ? waMeLink(botPhone, "YES") : undefined);
  return (INVITE_TEXT[lang] ?? INVITE_TEXT.en)(name, stallName, join);
}
