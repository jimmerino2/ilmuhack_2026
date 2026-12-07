// Mirrors API_SPEC §1 and §3. Change the spec in the same commit as any change here.

export type Lang = "en" | "ms" | "zh" | "bn" | "ne" | "my" | "id"; // extend in languages.json

export type Translations = Partial<Record<Lang, string>>;

export interface Worker {
  id: string;
  name: string;
  phone: string; // E.164 without "+": 60123456789
  language: Lang;
  startDate: string; // YYYY-MM-DD
  optedIn: boolean;
  active: boolean;
  createdAt?: string; // set by the store on insert; sort order
  lastInboundAt?: string; // ISO; last WhatsApp message from this worker. Opens the 24 h free-form window
}

export interface LessonStep {
  stepNo: number;
  text: string; // source language (owner's)
  icon?: string; // emoji or /public/icons/*.svg
  imageUrl?: string;
  translations: Translations;
}

export type LessonCategory =
  | "hygiene"
  | "serving"
  | "prep"
  | "cleaning"
  | "pricing"
  | "other";

export interface Lesson {
  id: string;
  title: string;
  titleTranslations: Translations;
  category: LessonCategory;
  sourceText: string;
  sourceLang?: Lang; // language the owner wrote sourceText in; title/steps are always English
  status: "draft" | "published";
  isStarter: boolean;
  starterOrder?: number; // 1..7 for the new-worker track
  mistakeTypeId?: string; // which mistake this lesson fixes
  steps: LessonStep[];
  questionsForOwner: string[]; // facts the AI refused to guess
  createdAt: string;
  updatedAt?: string; // used as the &v= cache-buster on /api/audio
  video?: LessonVideo;
}

// AI cartoon video of the steps. The MP4 lives in the store as blob `video-<jobId>.mp4`.
export interface LessonVideo {
  jobId: string;
  status: "queued" | "in_progress" | "completed" | "failed";
  progress?: number; // 0–100 while generating
  seconds: number;
  stepsHash: string; // hash of the step texts it was made from
  error?: string;
  createdAt: string;
  completedAt?: string;
}

export type BriefingReason =
  | "pin"
  | "mistake"
  | "dont_understand"
  | "starter"
  | "rotation";

export interface Briefing {
  id: string; // `${workerId}:${date}`, so two racing generate calls can't create two
  token: string; // random 24 chars, used in /b/<token>
  workerId: string;
  date: string;
  lessonId: string;
  reason: BriefingReason;
  sentAt?: string;
  startedAt?: string;
  completedAt?: string;
  hygiene?: Record<string, boolean>; // itemId -> ticked
  understood?: boolean; // Understand ✓ / Don't understand ?
  createdAt?: string; // set by the store on insert
}

export interface Mistake {
  id: string;
  workerId: string;
  mistakeTypeId: string;
  note: string;
  source: "app" | "whatsapp";
  loggedAt: string;
  date: string;
  confirmed: boolean;
}

export interface ClosingCheck {
  date: string;
  allGood: boolean;
  at: string;
}

export interface Pin {
  id: string;
  lessonId: string;
  dateFrom: string;
  dateTo: string;
  createdAt?: string; // set by the store on insert
}

export interface FeedbackDraft {
  id: string;
  workerId: string;
  textSrc: string;
  textTranslated: string;
  status: "pending" | "approved" | "sent";
  createdAt?: string; // set by the store on insert
}

// --- API envelope (§1) ---

export type ErrorCode =
  | "NOT_FOUND"
  | "VALIDATION"
  | "UNAUTHORIZED"
  | "AI_ERROR"
  | "CONFLICT"
  | "UNSUPPORTED_LANGUAGE"
  | "NO_TTS_PROVIDER"
  | "NO_VIDEO_PROVIDER"
  | "INTERNAL";

export type ApiSuccess<T> = { ok: true; data: T };
export type ApiFailure = {
  ok: false;
  error: { code: ErrorCode; message: string };
};
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

// --- Static config shapes (§2). Entries here are inferred from §4.1/§4.7 and
// will be finalised with the Stall Profile. ---

export interface LanguageInfo {
  code: Lang;
  label: string; // English name
  nativeLabel: string;
}

export interface HygieneItem {
  id: string;
  icon: string;
  labels: Record<Lang, string>;
}

export interface MistakeType {
  id: string;
  label: string;
  category: LessonCategory; // an owner lesson of this type replaces lessonId
  lessonId: string; // the built-in lesson
}

// Runtime collections handled by lib/store.ts (§2)
export type CollectionName =
  | "workers"
  | "lessons"
  | "briefings"
  | "mistakes"
  | "closing-checks"
  | "pins"
  | "feedback"
  | "stall-profile"; // one record, id "profile": owner-approved override of data/static/stall.json

// data/static/stall.json
export interface MenuItem {
  no: number;
  category: "main" | "addon";
  nameEn: string;
  nameZh: string;
  price?: number; // RM
  sizes?: Record<string, number>; // S / M / B
  range?: { min: number; max: number };
  needsConfirm?: boolean; // ⚠ in the Stall Profile: owner has not confirmed
}

export interface StallProfile {
  name: { en: string; zh: string };
  tagline: { zh: string; en: string };
  location: string;
  mealsServed: string[];
  hours: {
    needsConfirm: boolean;
    options: { open: string; close: string; source: string }[];
  };
  services: string[];
  payment: string;
  contact: string;
  ownerLanguages: string[];
  operations: string[];
  trainingHotspots: string[];
  openQuestions: string[];
  briefingTime?: string; // "HH:MM" MYT, set by PUT /api/stall/times; default 06:45
  approvedAt?: string; // set by PUT /api/stall/profile
}

export interface StallFile {
  profile: StallProfile;
  menu: MenuItem[];
}

export type StoredProfile = StallProfile & { id: "profile"; menu?: MenuItem[] }; // menu: set by PUT /api/stall/menu
