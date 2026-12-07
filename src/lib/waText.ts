// Fixed WhatsApp wording that needs no AI. Pure, so it is unit-tested.
import type { Lang } from "@/types";

// Case-insensitive; "ya" is the Malay/Indonesian "yes".
export const isOptInReply = (s: string): boolean => ["yes", "ya"].includes(s.trim().toLowerCase());

const JOIN_CONFIRMED: Record<Lang, string> = {
  en: "You're in! Your briefing arrives every morning around 6:45 am.",
  ms: "Anda sudah didaftarkan! Taklimat anda tiba setiap pagi sekitar 6:45 pagi.",
  zh: "你已加入！每天早上約 6:45 你會收到簡報。",
  bn: "আপনি যুক্ত হয়েছেন! প্রতিদিন সকাল প্রায় ৬:৪৫ টায় আপনার ব্রিফিং আসবে।",
  ne: "तपाईं सामेल हुनुभयो! तपाईंको ब्रिफिङ हरेक बिहान करिब ६:४५ बजे आउँछ।",
  my: "သင် ပါဝင်ပြီးပါပြီ! နံနက်တိုင်း ၆:၄၅ နာရီခန့်တွင် သင့်အတွက် briefing ရောက်လာပါမည်။",
  id: "Anda sudah terdaftar! Briefing Anda datang setiap pagi sekitar pukul 6:45.",
};

export const joinConfirmedText = (lang: Lang): string => JOIN_CONFIRMED[lang] ?? JOIN_CONFIRMED.en;
