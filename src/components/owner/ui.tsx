"use client";

import type { ReactNode } from "react";
import { addDays, daysBetween, today } from "@/lib/dates";
import { CatTile } from "@/components/Cat";
import { CheckIcon, FlameIcon } from "@/components/icons";
import type { BriefingStatus } from "@/lib/briefings";
import type { WorkerWithStatus } from "@/lib/workers";
import type {
  Briefing,
  HygieneItem,
  LanguageInfo,
  Lesson,
  MenuItem,
  MistakeType,
  StallProfile,
} from "@/types";

// ---------- API shapes as the UI sees them (type-only imports keep server code out of the bundle) ----------

export type { WorkerWithStatus };
export type BriefingRow = Briefing & {
  workerName: string;
  lessonTitle: string;
  status: BriefingStatus;
  link: string;
  waShareLink: string | null;
};

// Why the scheduler picked a lesson (Briefing.reason), in the owner's words.
export const REASON_LABEL: Record<Briefing["reason"], string> = {
  pin: "You picked it",
  mistake: "After a mistake",
  dont_understand: "Didn't understand last time",
  starter: "New-worker lesson",
  rotation: "Revision",
};
export interface StallData {
  profile: StallProfile;
  menu: MenuItem[];
  mistakeTypes: MistakeType[];
  hygieneItems: HygieneItem[];
  languages: LanguageInfo[];
}
export type { Lesson };

// ---------- dates ----------

const dayFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const wdFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const timeFmt = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kuala_Lumpur",
});

const utc = (d: string) => new Date(`${d}T00:00:00Z`);
export const fmtDay = (d: string) => dayFmt.format(utc(d)).replace(",", ""); // "Fri 4 Dec"
export const fmtWeekday = (d: string) => wdFmt.format(utc(d)); // "Fri"
export const fmtTime = (iso: string) => timeFmt.format(new Date(iso)).toLowerCase(); // "6:45 am"

export function relDay(d: string, now = today()): string {
  const n = daysBetween(now, d);
  if (n === 0) return "Today";
  if (n === -1) return "Yesterday";
  if (n === 1) return "Tomorrow";
  return fmtDay(d);
}

// Last `n` dates ending today, oldest first.
export const lastDays = (n: number, end = today()) => Array.from({ length: n }, (_, i) => addDays(end, i - n + 1));

export function fmtPhone(p: string): string {
  // 60123456789 → +60 12-345 6789 (Malaysian mobile); anything else just gets a "+".
  const m = p.match(/^60(1\d)(\d{3,4})(\d{4})$/);
  return m ? `+60 ${m[1]}-${m[2]} ${m[3]}` : `+${p}`;
}

// ---------- briefing status → design states ----------

export type Tone = "ok" | "warn" | "bad" | "neutral";

export function briefingBadge(b: { status: BriefingStatus; understood?: boolean }): { label: string; tone: Tone } {
  if (b.status === "completed") return b.understood === false ? { label: "Didn't understand", tone: "bad" } : { label: "Read", tone: "ok" };
  if (b.status === "started") return { label: "Opened", tone: "warn" };
  if (b.status === "sent") return { label: "Not opened", tone: "warn" };
  return { label: "Not sent", tone: "neutral" };
}

export function Pill({ tone, children }: { tone: Tone | "lang" | "draft"; children: ReactNode }) {
  const cls = { ok: "mm-pill-ok", warn: "mm-pill-warn", bad: "mm-pill-bad", neutral: "mm-pill-draft", lang: "mm-pill-lang", draft: "mm-pill-draft" }[tone];
  return <span className={`mm-pill ${cls}`}>{children}</span>;
}

// ---------- worker bits ----------

export function Avatar({
  name,
  size = 44,
  state = "idle",
  children,
}: {
  name: string;
  size?: number;
  state?: "done" | "waiting" | "idle";
  children?: ReactNode;
}) {
  const waiting = state === "waiting";
  return (
    <div
      aria-label={waiting ? `${name} has not opened today's briefing` : undefined}
      style={{
        position: "relative",
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: size / 2,
        boxSizing: "border-box",
        background: waiting ? "var(--warn)" : "var(--avatar)",
        border: waiting ? "2px solid var(--warn-edge)" : undefined,
        color: waiting ? "var(--warn-ink)" : "var(--soy)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontWeight: 800,
        fontSize: size > 46 ? 18 : 16,
      }}
    >
      {name.slice(0, 1).toUpperCase()}
      {state === "done" && (
        <span
          aria-label="Briefing done"
          style={{
            position: "absolute",
            top: -3,
            right: -3,
            width: 20,
            height: 20,
            borderRadius: 10,
            background: "var(--ok)",
            border: "2px solid #fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <CheckIcon size={11} color="#FFFFFF" strokeWidth={4} />
        </span>
      )}
      {children}
    </div>
  );
}

export function avatarState(status: BriefingStatus | undefined): "done" | "waiting" | "idle" {
  if (status === "completed") return "done";
  if (status === "sent" || status === "started") return "waiting";
  return "idle";
}

export function StreakLine({ streak }: { streak: number }) {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 700, color: "var(--soy-2)" }}>
      {streak >= 3 ? (
        <FlameIcon />
      ) : (
        <span
          aria-hidden="true"
          style={{ width: 12, height: 12, margin: "0 2px", borderRadius: 6, background: "#F2C230", flexShrink: 0 }}
        />
      )}
      {streak} day streak
    </span>
  );
}

// ---------- layout helpers ----------

export function Header({ title, sub, action }: { title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <CatTile />
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
        <h1 className="mm-h1">{title}</h1>
        {sub && <span className="mm-sub">{sub}</span>}
      </div>
      {action}
    </div>
  );
}

export function Loading() {
  return (
    <div className="mm-card mm-loading" style={{ height: 120 }} aria-busy="true" aria-label="Loading" />
  );
}

export function ErrorBox({ error }: { error?: string }) {
  return error ? <div className="mm-error">{error}</div> : null;
}
