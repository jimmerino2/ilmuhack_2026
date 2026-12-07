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

// First digit of each script, for the languages that don't write the time with 0-9.
const ZERO: Partial<Record<Lang, number>> = { bn: 0x09e6, ne: 0x0966, my: 0x1040 };

export function joinConfirmedText(lang: Lang, briefingTime = "06:45"): string {
  const known = lang in JOIN_CONFIRMED ? lang : "en";
  const zero = ZERO[known];
  const local = (t: string) => (zero ? t.replace(/\d/g, (d) => String.fromCodePoint(zero + Number(d))) : t);
  const time = briefingTime.replace(/^0/, "");
  return JOIN_CONFIRMED[known].replace(local("6:45"), local(time));
}
