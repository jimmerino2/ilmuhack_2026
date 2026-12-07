"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { addDays, daysBetween, today } from "@/lib/dates";
import { CategoryTile, CATEGORY_STYLE, CheckIcon, ChevronDown, ClockIcon, NextDayIcon, PrevDayIcon } from "@/components/icons";
import { useAction, useLoad, useOwner } from "@/components/owner/OwnerProvider";
import {
  Avatar,
  avatarState,
  briefingBadge,
  ErrorBox,
  fmtDay,
  fmtTime,
  Header,
  lastDays,
  Loading,
  Pill,
  relDay,
  StreakLine,
  REASON_LABEL,
  type BriefingRow,
  type Lesson,
  type WorkerWithStatus,
} from "@/components/owner/ui";
import type { Briefing, LessonCategory, Pin } from "@/types";

export default function TodayPage() {
  const { api } = useOwner();
  const now = today();
  const [date, setDate] = useState(now);

  const workers = useLoad(() => api<WorkerWithStatus[]>("/api/workers"), []);
  const lessons = useLoad(() => api<Lesson[]>("/api/lessons?status=published"), []);
  const pins = useLoad(() => api<Pin[]>("/api/pins"), []);
  const dayBriefings = useLoad(() => api<BriefingRow[]>(`/api/briefings?date=${date}`), [date]);
  const dashboard = useLoad(() => api<Dashboard>(`/api/dashboard?date=${date}`), [date]);
  // Last week's briefings for the per-worker history list.
  const recent = useLoad(
    () => Promise.all(lastDays(7, now).map((d) => api<BriefingRow[]>(`/api/briefings?date=${d}`))).then((x) => x.flat()),
    [now],
  );

  const active = (workers.data ?? []).filter((w) => w.active);
  const error = workers.error ?? lessons.error ?? pins.error ?? dayBriefings.error ?? recent.error ?? dashboard.error;
  const lessonTitle = (id: string) => lessons.data?.find((l) => l.id === id)?.title ?? "a lesson";

  return (
    <main className="mm-main">
      <Header title={greeting()} />
      <BriefingDay
        date={date}
        setDate={setDate}
        lessons={lessons.data}
        pins={pins.data ?? []}
        briefings={dayBriefings.data}
        workers={active}
      />

      <ErrorBox error={error} />

      <span className="mm-label">Workers · {relDay(date, now)}</span>
      {workers.loading ? (
        <Loading />
      ) : active.length === 0 ? (
        <div className="mm-card mm-row">
          <span className="mm-sub" style={{ flex: 1 }}>No workers yet.</span>
          <Link href="/workers" style={{ fontWeight: 800 }}>Add one</Link>
        </div>
      ) : (
        <div className="mm-card">
          {active.map((w) => (
            <WorkerDayRow key={w.id} worker={w} briefing={dayBriefings.data?.find((b) => b.workerId === w.id)} sendable={date === now} />
          ))}
        </div>
      )}

      {dashboard.data && (
        <DaySummary dashboard={dashboard.data} isToday={date === now} names={active} lessonTitle={lessonTitle} />
      )}

      <span className="mm-label">Briefings</span>
      {recent.loading ? (
        <Loading />
      ) : (
        <div className="mm-card mm-divided">
          {active.map((w) => (
            <WorkerHistory
              key={w.id}
              worker={w}
              rows={(recent.data ?? []).filter((b) => b.workerId === w.id).reverse()}
              lessons={lessons.data ?? []}
              now={now}
            />
          ))}
        </div>
      )}
    </main>
  );
}

interface Dashboard {
  date: string;
  completion: { workerId: string; name: string; status: string; lessonTitle: string | null; reason: Briefing["reason"] | null }[];
  mistakesThisWeek: { mistakeTypeId: string; label: string; count: number }[];
  dontUnderstand: { workerId: string; lessonId: string; date: string }[];
  closingCheckDone: boolean;
}

function greeting(): string {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kuala_Lumpur" }).format(new Date()));
  return h < 12 ? "Good morning, Boss" : h < 18 ? "Good afternoon, Boss" : "Good evening, Boss";
}

// One worker on the chosen day: status, which lesson and why, and a way to send it.
function WorkerDayRow({ worker, briefing, sendable }: { worker: WorkerWithStatus; briefing?: BriefingRow; sendable: boolean }) {
  const { api, mock } = useOwner();
  const { busy, error, run } = useAction();
  const [outcome, setOutcome] = useState<{ sent: boolean; reason?: string; waShareLink: string }>();
  const badge = briefing && briefingBadge(briefing);

  const send = () =>
    run("send", async () => {
      const r = await api<{ sent: boolean; reason?: string; waShareLink: string }>(
        `/api/briefings/${encodeURIComponent(briefing!.id)}/send`,
        { method: "POST" },
      );
      setOutcome(r);
    });

  // Mock mode: WhatsApp can't send, so the button is the wa.me link itself (a real tap, never popup-blocked).
  const canSend = sendable && briefing && briefing.status === "not_sent" && worker.optedIn;
  return (
    <div className="mm-row" style={{ flexWrap: "wrap" }}>
      <Avatar name={worker.name} state={avatarState(briefing?.status)} />
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
        <span style={{ fontSize: 16, fontWeight: 800 }}>{worker.name}</span>
        {briefing ? (
          <span style={{ fontSize: 13, color: "var(--muted)" }}>
            {briefing.lessonTitle} · {REASON_LABEL[briefing.reason]}
          </span>
        ) : (
          <StreakLine streak={worker.streak} />
        )}
      </div>
      {!worker.optedIn ? (
        <Pill tone="neutral">Not joined</Pill>
      ) : canSend && !outcome ? (
        mock.whatsapp && briefing.waShareLink ? (
          <a className="mm-link-btn wa" href={briefing.waShareLink} target="_blank" rel="noopener">
            Send on WhatsApp
          </a>
        ) : (
          <button type="button" className="mm-link-btn wa" disabled={!!busy} onClick={send}>
            {busy ? "Sending…" : "Send"}
          </button>
        )
      ) : (
        badge && <Pill tone={badge.tone}>{outcome?.sent ? "Sent" : badge.label}</Pill>
      )}
      {outcome && !outcome.sent && (
        <span style={{ flexBasis: "100%", display: "flex", alignItems: "center", gap: 8, paddingLeft: 56, fontSize: 13, color: "var(--muted)" }}>
          Not sent: {outcome.reason}.
          <a className="mm-link-btn wa" href={outcome.waShareLink} target="_blank" rel="noopener">
            Send by hand
          </a>
        </span>
      )}
      {error && <span style={{ flexBasis: "100%" }} className="mm-error">{error}</span>}
    </div>
  );
}

// Dashboard extras: who didn't understand, this week's mistakes, and the end-of-day check.
function DaySummary({
  dashboard,
  isToday,
  names,
  lessonTitle,
}: {
  dashboard: Dashboard;
  isToday: boolean;
  names: WorkerWithStatus[];
  lessonTitle: (id: string) => string;
}) {
  const { api } = useOwner();
  const { busy, error, run } = useAction();
  const nameOf = (id: string) => names.find((w) => w.id === id)?.name ?? "A worker";
  const close = (allGood: boolean) => run(allGood ? "good" : "bad", () => api("/api/closing-check", { method: "POST", body: { allGood, date: dashboard.date } }));
  const show = isToday || dashboard.dontUnderstand.length > 0 || dashboard.mistakesThisWeek.length > 0;
  if (!show) return null;

  return (
    <>
      {dashboard.dontUnderstand.length > 0 && (
        <>
          <span className="mm-label">Didn&apos;t understand (this week)</span>
          <div className="mm-card mm-divided">
            {dashboard.dontUnderstand.map((d) => (
              <Link key={`${d.workerId}:${d.date}`} href={`/briefings/${d.lessonId}`} className="mm-row" style={{ textDecoration: "none", color: "var(--soy)" }}>
                <Avatar name={nameOf(d.workerId)} size={36} />
                <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                  <span style={{ fontWeight: 800 }}>{nameOf(d.workerId)}</span>
                  <span style={{ fontSize: 13, color: "var(--muted)" }}>
                    {lessonTitle(d.lessonId)} · {relDay(d.date)}
                  </span>
                </span>
                <Pill tone="bad">Repeat tomorrow</Pill>
              </Link>
            ))}
          </div>
        </>
      )}

      {dashboard.mistakesThisWeek.length > 0 && (
        <>
          <span className="mm-label">Mistakes this week</span>
          <div className="mm-card" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, padding: 12 }}>
            {dashboard.mistakesThisWeek.map((m) => (
              <Pill key={m.mistakeTypeId} tone="bad">
                {m.label} × {m.count}
              </Pill>
            ))}
          </div>
        </>
      )}

      {isToday && (
        <>
          <span className="mm-label">Closing check</span>
          <div className="mm-card" style={{ padding: 14, gap: 10 }}>
            {dashboard.closingCheckDone ? (
              <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 800, color: "var(--ok)" }}>
                <CheckIcon size={18} strokeWidth={3} /> Done for today. Streaks are up to date.
              </span>
            ) : (
              <>
                <span style={{ fontSize: 15 }}>Any mistakes today? Log them with the red flag first. Streaks only count checked days.</span>
                <div className="mm-btn-row">
                  <button type="button" className="mm-btn-primary" style={{ flex: 1 }} disabled={!!busy} onClick={() => close(true)}>
                    {busy === "good" ? "Saving…" : "All good today"}
                  </button>
                  <button type="button" className="mm-btn-outline" style={{ flex: 1 }} disabled={!!busy} onClick={() => close(false)}>
                    {busy === "bad" ? "Saving…" : "Had mistakes"}
                  </button>
                </div>
              </>
            )}
            <ErrorBox error={error} />
          </div>
        </>
      )}
    </>
  );
}

// The five lesson types on the dark card, as in the design.
const PICKER: LessonCategory[] = ["hygiene", "prep", "cleaning", "pricing", "serving"];

// The dark card: pick which types of lesson go out on a day, then confirm to create briefings.
// Picking a type pins all its published lessons for that day (one-day pins). Several types are
// allowed: each worker gets the pinned lesson they need most (scheduler rule 1).
function BriefingDay({
  date,
  setDate,
  lessons,
  pins,
  briefings,
  workers,
}: {
  date: string;
  setDate: (d: string) => void;
  lessons?: Lesson[];
  pins: Pin[];
  briefings?: BriefingRow[];
  workers: WorkerWithStatus[];
}) {
  const { api } = useOwner();
  const { busy, error, setError, run } = useAction();
  const now = today();
  const offset = daysBetween(now, date);
  const heading = offset === 0 ? "Today's briefing" : offset === 1 ? "Tomorrow" : offset === -1 ? "Yesterday" : relDay(date);

  const generated = (briefings?.length ?? 0) > 0;
  const covering = pins.filter((p) => p.dateFrom <= date && date <= p.dateTo);
  const catOf = (lessonId: string) => lessons?.find((l) => l.id === lessonId)?.category;
  const ofCat = (c: LessonCategory) => (lessons ?? []).filter((l) => l.category === c);
  const chosenLessons = generated ? (briefings ?? []).map((b) => b.lessonId) : covering.map((p) => p.lessonId);
  const chosen = new Set(chosenLessons.map(catOf).filter((c): c is LessonCategory => !!c));
  const editable = !generated && offset >= 0;

  // A type with several lessons opens a chooser; a type with one lesson just toggles it.
  const [choosing, setChoosing] = useState<{ category: LessonCategory; anchor: DOMRect }>();

  // Make the one-day pins for this type match `want` (lesson ids). Pins spanning several days
  // also cover other dates, so they are left alone and reported instead.
  const applyPicks = (c: LessonCategory, want: Set<string>) => {
    const ids = new Set(ofCat(c).map((l) => l.id));
    const mine = covering.filter((p) => ids.has(p.lessonId));
    const longer = mine.find((p) => p.dateFrom !== p.dateTo && !want.has(p.lessonId));
    if (longer) {
      setError(`"${lessons?.find((l) => l.id === longer.lessonId)?.title}" is pinned from ${fmtDay(longer.dateFrom)} to ${fmtDay(longer.dateTo)}.`);
      return;
    }
    const have = new Set(mine.map((p) => p.lessonId));
    void run("pick", () =>
      Promise.all([
        ...mine.filter((p) => !want.has(p.lessonId)).map((p) => api(`/api/pins/${p.id}`, { method: "DELETE" })),
        ...[...want]
          .filter((id) => !have.has(id))
          .map((lessonId) => api("/api/pins", { method: "POST", body: { lessonId, dateFrom: date, dateTo: date } })),
      ]),
    );
  };
  const toggle = (c: LessonCategory, el: HTMLElement) => {
    const list = ofCat(c);
    if (list.length > 1) setChoosing(choosing?.category === c ? undefined : { category: c, anchor: el.getBoundingClientRect() });
    else applyPicks(c, chosen.has(c) ? new Set() : new Set(list.map((l) => l.id)));
  };
  // ✓ asks first, then makes the briefings; on success the button bursts into confetti.
  const [asking, setAsking] = useState<DOMRect>();
  const [burst, setBurst] = useState<{ at: DOMRect; key: number }>();
  const endBurst = useCallback(() => setBurst(undefined), []);
  const confirm = async (at: DOMRect) => {
    setAsking(undefined);
    const out = await run("confirm", () => api<unknown[]>("/api/briefings/generate", { method: "POST", body: { date } }));
    if (out) setBurst({ at, key: Date.now() });
  };
  const receiving = workers.filter((w) => w.optedIn);
  const pickedTitles = (lessons ?? []).filter((l) => chosenLessons.includes(l.id)).map((l) => l.title);

  const badgeFor = (c: LessonCategory) => {
    if (!chosen.has(c)) return null;
    if (!generated) return "waiting";
    const rows = (briefings ?? []).filter((b) => catOf(b.lessonId) === c);
    return rows.some((b) => b.status !== "not_sent") ? "sent" : "waiting";
  };

  return (
    <div className="mm-card" style={{ overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, background: "var(--soy)", color: "#fff", padding: "12px 14px" }}>
        <DayButton label="Previous day" onClick={() => setDate(addDays(date, -1))}>
          <PrevDayIcon size={22} strokeWidth={2.6} />
        </DayButton>
        <span style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
          <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: "#F2D9A8" }}>{heading}</span>
          <span className="mm-display" style={{ fontSize: 22, fontWeight: 600 }}>{fmtDay(date).replace(" ", ", ")}</span>
        </span>
        <DayButton label="Next day" onClick={() => setDate(addDays(date, 1))}>
          <NextDayIcon size={22} strokeWidth={2.6} />
        </DayButton>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "12px 14px" }}>
        {!lessons ? (
          <div className="mm-loading" style={{ height: 48, borderRadius: 14, background: "var(--line-2)" }} />
        ) : lessons.length === 0 ? (
          <span className="mm-sub">No published lessons yet. Make one in Briefings.</span>
        ) : (
          <div style={{ display: "flex", alignItems: "flex-start" }}>
            <div className="mm-picker" role="group" aria-label="Lesson types for this day" style={{ flex: 1, minWidth: 0, display: "flex", justifyContent: "space-between", gap: 4, padding: "4px 8px 6px 2px" }}>
              {PICKER.map((c) => {
                const badge = badgeFor(c);
                const count = ofCat(c).length;
                const label = `${CATEGORY_STYLE[c].label}${count ? (count > 1 ? ` (${count} lessons, choose)` : "") : " (no published lessons)"}`;
                return (
                  <button
                    key={c}
                    type="button"
                    title={label}
                    aria-label={label}
                    aria-pressed={chosen.size ? chosen.has(c) : undefined}
                    disabled={!editable || !!busy || count === 0}
                    onClick={(e) => toggle(c, e.currentTarget)}
                    aria-haspopup={count > 1 ? "menu" : undefined}
                    aria-expanded={count > 1 ? choosing?.category === c : undefined}
                    style={{ flex: "0 0 48px", height: 52, border: "none", padding: 0, background: "transparent", display: "flex", alignItems: "center", justifyContent: "center", cursor: editable && count ? "pointer" : "default", opacity: count ? undefined : 0.32 }}
                  >
                    <span style={{ position: "relative", display: "flex" }}>
                      {badge && <StateBadge sent={badge === "sent"} />}
                      <CategoryTile category={c} size={44} radius={14} iconSize={24} />
                      {count > 1 && <CountDot n={count} />}
                    </span>
                  </button>
                );
              })}
            </div>
            {editable && (
              <button
                type="button"
                aria-label="Confirm briefing"
                disabled={!!busy}
                onClick={(e) => setAsking(e.currentTarget.getBoundingClientRect())}
                className={busy === "confirm" ? "mm-confirm-busy" : undefined}
                style={{ flex: "0 0 auto", width: 52, marginLeft: 8, height: 52, border: "none", borderLeft: "2px solid #CBB8A2", padding: "0 0 0 4px", background: "transparent", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
              >
                <span style={{ width: 34, height: 34, borderRadius: 17, background: "var(--soy)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <CheckIcon size={17} color="#FFFFFF" strokeWidth={3} />
                </span>
              </button>
            )}
          </div>
        )}
        <span style={{ fontSize: 13, color: "var(--muted)" }}>
          {busy === "confirm"
            ? "Making the briefings… (translating can take a few seconds)"
            : generated
              ? `${briefings!.length} briefing${briefings!.length > 1 ? "s" : ""} ready for this day.`
              : offset < 0
                ? "No briefings this day."
                : chosenLessons.length > 1
                  ? "Tap ✓ to confirm. Each worker gets one."
                  : chosen.size
                    ? "Tap ✓ to confirm."
                    : "Pick lessons, or tap ✓ to let MiaoMiao choose."}
        </span>
        <ErrorBox error={error} />
      </div>
      {asking && (
        <ConfirmDialog
          date={date}
          picked={pickedTitles}
          receiving={receiving.map((w) => w.name)}
          notJoined={workers.length - receiving.length}
          onCancel={() => setAsking(undefined)}
          onConfirm={() => void confirm(asking)}
        />
      )}
      {burst && <Burst key={burst.key} at={burst.at} onDone={endBurst} />}
      {choosing && (
        <LessonDropdown
          category={choosing.category}
          anchor={choosing.anchor}
          lessons={ofCat(choosing.category)}
          picked={new Set(covering.map((p) => p.lessonId))}
          busy={!!busy}
          onClose={() => setChoosing(undefined)}
          onChange={(want) => applyPicks(choosing.category, want)}
        />
      )}
    </div>
  );
}

// Small number on a type tile: how many lessons it holds (so the owner knows a chooser opens).
function CountDot({ n }: { n: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ position: "absolute", top: -6, left: -6, zIndex: 1, minWidth: 18, height: 18, padding: "0 4px", boxSizing: "border-box", borderRadius: 9, background: "var(--soy)", color: "#fff", border: "2px solid #fff", fontSize: 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}
    >
      {n}
    </span>
  );
}

// Dropdown under a type with several lessons: each tick saves at once. Fixed-positioned from the
// tile's rect because the card clips overflow; any scroll, resize, outside tap or Escape closes it.
function LessonDropdown({
  category,
  anchor,
  lessons,
  picked,
  busy,
  onClose,
  onChange,
}: {
  category: LessonCategory;
  anchor: DOMRect;
  lessons: Lesson[];
  picked: Set<string>;
  busy: boolean;
  onClose: () => void;
  onChange: (want: Set<string>) => void;
}) {
  // Optimistic ticks: the pins list catches up after the save.
  const [want, setWant] = useState(() => new Set(lessons.filter((l) => picked.has(l.id)).map((l) => l.id)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onClose, { passive: true });
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const flip = (id: string) => {
    const next = new Set(want);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setWant(next);
    onChange(next);
  };

  const WIDTH = 260;
  const left = Math.max(8, Math.min(anchor.left + anchor.width / 2 - WIDTH / 2, window.innerWidth - WIDTH - 8));
  const arrowLeft = anchor.left + anchor.width / 2 - left - 7;

  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 40 }} />
      <div
        role="menu"
        aria-label={`${CATEGORY_STYLE[category].label} lessons`}
        style={{ position: "fixed", top: anchor.bottom + 8, left, width: WIDTH, zIndex: 41, background: "#fff", borderRadius: 14, boxShadow: "0 8px 24px rgba(59,42,34,.22)", border: "1px solid var(--line-2)", padding: 6 }}
      >
        <span aria-hidden="true" style={{ position: "absolute", top: -7, left: arrowLeft, width: 14, height: 14, background: "#fff", borderLeft: "1px solid var(--line-2)", borderTop: "1px solid var(--line-2)", transform: "rotate(45deg)" }} />
        <span style={{ display: "block", padding: "4px 8px 6px", fontSize: 12, fontWeight: 800, letterSpacing: 0.5, textTransform: "uppercase", color: "var(--muted)" }}>
          {CATEGORY_STYLE[category].label} · pick one or more
        </span>
        {lessons.map((l) => {
          const on = want.has(l.id);
          return (
            <button
              key={l.id}
              type="button"
              role="menuitemcheckbox"
              aria-checked={on}
              disabled={busy}
              onClick={() => flip(l.id)}
              style={{ width: "100%", minHeight: 44, display: "flex", alignItems: "center", gap: 10, padding: "6px 8px", border: "none", borderRadius: 10, background: on ? "var(--cream)" : "transparent", cursor: busy ? "default" : "pointer", textAlign: "left", font: "inherit", color: "var(--soy)" }}
            >
              <span
                aria-hidden="true"
                style={{ width: 22, height: 22, flexShrink: 0, borderRadius: 6, boxSizing: "border-box", border: on ? "none" : "2px solid var(--field)", background: on ? CATEGORY_STYLE[category].color : "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                {on && <CheckIcon size={14} color="#FFFFFF" strokeWidth={3.2} />}
              </span>
              <span style={{ flex: 1, fontSize: 15, fontWeight: 700 }}>{l.title}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

function ConfirmDialog({
  date,
  picked,
  receiving,
  notJoined,
  onCancel,
  onConfirm,
}: {
  date: string;
  picked: string[];
  receiving: string[];
  notJoined: number;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="mm-scrim mm-center" onClick={onCancel}>
      <div className="mm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="mm-confirm-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="mm-confirm-title" className="mm-h1" style={{ fontSize: 22 }}>
          Make {relDay(date) === "Today" ? "today's" : `${fmtDay(date)}'s`} briefings?
        </h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 15, lineHeight: 1.45 }}>
          <span>
            <strong>Lessons: </strong>
            {picked.length ? picked.join(", ") : "MiaoMiao picks what each worker needs most."}
          </span>
          <span>
            <strong>For: </strong>
            {receiving.length ? receiving.join(", ") : "nobody yet"}
          </span>
          {notJoined > 0 && (
            <span style={{ color: "var(--muted)" }}>
              {notJoined} worker{notJoined > 1 ? "s haven't" : " hasn't"} said YES on WhatsApp yet, so they get nothing.
            </span>
          )}
          <span style={{ color: "var(--muted)" }}>You can&apos;t change the lessons for this day after this.</span>
        </div>
        <div className="mm-btn-row">
          <button type="button" className="mm-btn-outline" style={{ flex: 1 }} onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="mm-btn-primary" style={{ flex: 1 }} disabled={!receiving.length} onClick={onConfirm} autoFocus>
            Make briefings
          </button>
        </div>
      </div>
    </div>
  );
}

// Celebration after the briefings are made: the ✓ pops into a big green tick while lesson-coloured
// confetti and little lesson tiles fly out of it, then everything falls away (about 1.4 s).
const BURST_COLORS = Object.values(CATEGORY_STYLE).map((c) => c.color).concat(["#F2C230", "#E8692A"]);

function Burst({ at, onDone }: { at: DOMRect; onDone: () => void }) {
  const [pieces] = useState(() =>
    Array.from({ length: 30 }, (_, i) => {
      const angle = (i / 30) * Math.PI * 2 + Math.random() * 0.4;
      const dist = 70 + Math.random() * 90;
      return {
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist - 30, // a little upward bias, then "gravity" in the keyframes
        rot: (Math.random() - 0.5) * 720,
        color: BURST_COLORS[i % BURST_COLORS.length],
        shape: i < 5 ? "tile" : (["dot", "bar", "tri"] as const)[i % 3],
        cat: PICKER[i % PICKER.length],
        delay: Math.random() * 80,
      };
    }),
  );
  useEffect(() => {
    const t = setTimeout(onDone, 1500);
    return () => clearTimeout(t);
  }, [onDone]);

  const x = at.left + at.width / 2;
  const y = at.top + at.height / 2;
  return (
    <div aria-hidden="true" className="mm-burst" style={{ left: x, top: y }}>
      <span className="mm-burst-ring" />
      <span className="mm-burst-tick">
        <CheckIcon size={30} color="#FFFFFF" strokeWidth={3.4} />
      </span>
      {pieces.map((p, i) => (
        <span
          key={i}
          className={`mm-piece mm-piece-${p.shape}`}
          style={{ ["--dx" as string]: `${p.dx}px`, ["--dy" as string]: `${p.dy}px`, ["--rot" as string]: `${p.rot}deg`, background: p.shape === "tile" ? undefined : p.color, animationDelay: `${p.delay}ms` }}
        >
          {p.shape === "tile" && <CategoryTile category={p.cat} size={26} radius={8} iconSize={15} />}
        </span>
      ))}
      <span className="mm-burst-label">Briefings ready!</span>
    </div>
  );
}

function DayButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      style={{ width: 44, height: 44, flexShrink: 0, borderRadius: 22, border: "2.5px solid #fff", background: "transparent", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
    >
      {children}
    </button>
  );
}

function StateBadge({ sent }: { sent: boolean }) {
  return (
    <span
      role="img"
      aria-label={sent ? "Sent" : "Not sent yet"}
      style={{
        position: "absolute",
        right: -7,
        bottom: -7,
        zIndex: 1,
        width: 22,
        height: 22,
        boxSizing: "border-box",
        borderRadius: 11,
        border: sent ? "2px solid var(--ok)" : "2px solid #fff",
        background: sent ? "#fff" : "#F2C230",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {sent ? <CheckIcon size={13} color="#2F6B2A" strokeWidth={3.2} /> : <ClockIcon size={14} color="#4F3B06" strokeWidth={2.8} />}
    </span>
  );
}

function WorkerHistory({
  worker,
  rows,
  lessons,
  now,
}: {
  worker: WorkerWithStatus;
  rows: BriefingRow[];
  lessons: Lesson[];
  now: string;
}) {
  const todays = rows.find((b) => b.date === now);
  const todayText = todays ? briefingBadge(todays).label.toLowerCase() : "none";
  const waiting = avatarState(todays?.status) === "waiting";
  return (
    <details>
      <summary style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", minHeight: 44, cursor: "pointer", listStyle: "none" }}>
        <span
          aria-hidden="true"
          style={{ width: 32, height: 32, borderRadius: 16, background: waiting ? "var(--warn)" : "var(--avatar)", color: waiting ? "var(--warn-ink)" : "var(--soy)", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 800 }}
        >
          {worker.name.slice(0, 1).toUpperCase()}
        </span>
        <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 1 }}>
          <span style={{ fontSize: 15, fontWeight: 800 }}>{worker.name}</span>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>
            {rows.length} briefing{rows.length === 1 ? "" : "s"} · Today: {todayText}
          </span>
        </span>
        <span className="chev" style={{ display: "flex" }}>
          <ChevronDown size={18} color="#6B5345" strokeWidth={2.6} />
        </span>
      </summary>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: "0 14px 10px 58px" }}>
        {rows.length === 0 && <span className="mm-sub">No briefings this week.</span>}
        {rows.map((b) => {
          const lesson = lessons.find((l) => l.id === b.lessonId);
          const badge = briefingBadge(b);
          return (
            <Link key={b.id} href={`/briefings/${b.lessonId}`} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, textDecoration: "none", color: "var(--soy)" }}>
              <CategoryTile category={lesson?.category ?? "other"} />
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
                <span style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.25 }}>{b.lessonTitle}</span>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>
                  {relDay(b.date, now)}
                  {b.sentAt ? ` · ${fmtTime(b.sentAt)}` : ""}
                </span>
              </span>
              <Pill tone={badge.tone}>{badge.label}</Pill>
            </Link>
          );
        })}
      </div>
    </details>
  );
}
