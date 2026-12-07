// The one place public links are built (WhatsApp messages, feedback, templates).
import { isDemo } from "./demo";
import type { Lang } from "@/types";

type Env = Record<string, string | undefined>;

// APP_URL when set; otherwise the Vercel deployment URL (VERCEL_URL has no scheme);
// otherwise local dev.
export function baseUrl(env: Env = process.env): string {
  const app = env.APP_URL?.trim();
  if (app) return app.replace(/\/+$/, "");
  const vercel = env.VERCEL_URL?.trim();
  if (vercel) return `https://${vercel.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return "http://localhost:3000";
}

// Absolute URL for a path ("/api/...") or pass-through for an already absolute one.
export const absoluteUrl = (pathOrUrl: string, env: Env = process.env): string =>
  /^https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${baseUrl(env)}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;

export const briefingLink = (token: string, env: Env = process.env): string => absoluteUrl(`/b/${token}`, env);

// Relative audio path, as returned in the worker view (same origin as the frontend).
// `v` = lesson updatedAt: busts caches after an edit.
export const audioPath = (lessonId: string, step: number | "all", lang: Lang, v?: string): string =>
  `/api/audio?lesson=${encodeURIComponent(lessonId)}&step=${step}&lang=${lang}${v ? `&v=${encodeURIComponent(v)}` : ""}${isDemo() ? "&demo=1" : ""}`;

// Absolute audio link, for WhatsApp (Meta fetches it from outside).
export const audioLink = (lessonId: string, step: number | "all", lang: Lang, v?: string, env: Env = process.env): string =>
  absoluteUrl(audioPath(lessonId, step, lang, v), env);
