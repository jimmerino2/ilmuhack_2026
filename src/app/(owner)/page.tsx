"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { addDays, daysBetween, today } from "@/lib/dates";
import { CategoryTile, CATEGORY_STYLE, CheckIcon, ChevronDown, ClockIcon, CloseIcon, LoopIcon, NextDayIcon, PencilIcon, PrevDayIcon } from "@/components/icons";
import { useAction, useLoad, useOwner } from "@/components/owner/OwnerProvider";
import {
  Avatar,
  avatarState,
  ErrorBox,
  fmtDay,
  fmtTime,
  fmtWeekday,
  Header,
  lastDays,
  Loading,
  Pill,
  relDay,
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

  // Which days, today included, already have briefings made.
  const upcoming = useLoad(
    () => Promise.all(nextDays(now).map((d) => api<BriefingRow[]>(`/api/briefings?date=${d}`))).then((x) => x.flat()),
    [now],
  );

  const active = (workers.data ?? []).filter((w) => w.active);
  const error = workers.error ?? lessons.error ?? pins.error ?? dayBriefings.error ?? recent.error ?? upcoming.error ?? dashboard.error;

  return (
    <main className="mm-main">
      <Header title={greeting()} />
      {/* Only once today's data is in: while switching days or returning to the page, the old data can still say "not done". */}
      {date === now && dashboard.data?.date === now && !dashboard.stale && !dashboard.data.closingCheckDone && <ClosingReminder date={date} />}
      <BriefingDay
        date={date}
        setDate={setDate}
        lessons={lessons.data}
        pins={pins.data ?? []}
        briefings={dayBriefings.data}
        workers={active}
      />
      {lessons.data && pins.data && upcoming.data && (
        <WeekAhead now={now} selected={date} onPick={setDate} lessons={lessons.data} pins={pins.data} briefings={upcoming.data} />
      )}

      <ErrorBox error={error} />

      {dashboard.data && <MistakesThisWeek dashboard={dashboard.data} />}

      <span className="mm-label">Briefings</span>
      {recent.loading || workers.loading ? (
        <Loading />
      ) : active.length === 0 ? (
        <div className="mm-card mm-row">
          <span className="mm-sub" style={{ flex: 1 }}>No workers yet.</span>
          <Link href="/workers" style={{ fontWeight: 800 }}>Add one</Link>
        </div>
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

const nextDays = (from: string) => Array.from({ length: 7 }, (_, i) => addDays(from, i));

// Today and the 6 days after. Green: briefings are made, or a lesson is picked. Yellow: nothing set yet.
function WeekAhead({
  now,
  selected,
  onPick,
  lessons,
  pins,
  briefings,
}: {
  now: string;
  selected: string;
  onPick: (date: string) => void;
  lessons: Lesson[];
  pins: Pin[];
  briefings: BriefingRow[];
}) {
  const published = new Set(lessons.map((l) => l.id));
  const isSet = (d: string) =>
    briefings.some((b) => b.date === d) || pins.some((p) => p.dateFrom <= d && d <= p.dateTo && published.has(p.lessonId));
  return (
    <div className="mm-card" role="group" aria-label="Today and the next 6 days" style={{ flexDirection: "row", gap: 6, padding: 10 }}>
      {nextDays(now).map((d) => {
        const set = isSet(d);
        const label = `${fmtDay(d)}: ${set ? "briefing set" : "no briefing set"}`;
        return (
          <button
            key={d}
            type="button"
            aria-label={label}
            title={label}
            aria-current={d === selected ? "date" : undefined}
            onClick={() => onPick(d)}
            style={{
              flex: 1,
              minWidth: 0,
              height: 46,
              borderRadius: 10,
              border: d === selected ? "2.5px solid var(--soy)" : "2.5px solid transparent",
              background: set ? "var(--ok)" : "#F2C230",
              color: set ? "#fff" : "#4F3B06",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: 0,
              font: "inherit",
              fontWeight: 800,
              lineHeight: 1.15,
              cursor: "pointer",
            }}
          >
            <span style={{ fontSize: 11 }}>{fmtWeekday(d).slice(0, 3)}</span>
            <span style={{ fontSize: 15 }}>{Number(d.slice(8))}</span>
          </button>
        );
      })}
    </div>
  );
}

// Today's send / resend control for one worker, shown in the briefing row.
function SendAction({ worker, briefing }: { worker: WorkerWithStatus; briefing?: BriefingRow }) {
  const { api } = useOwner();
  const { busy, error, run } = useAction();
  const [blocked, setBlocked] = useState<string>();
  if (!worker.optedIn) return <Pill tone="neutral">Not joined</Pill>;
  if (!briefing) return null;
  const again = briefing.status !== "not_sent";
  const send = (e: MouseEvent) => {
    // The button sits inside <summary>: don't also fold the row.
    e.preventDefault();
    setBlocked(undefined);
    run("send", async () => {
      const r = await api<{ sent: boolean; reason?: string }>(
        `/api/briefings/${encodeURIComponent(briefing.id)}/${again ? "resend" : "send"}`,
        { method: "POST" },
      );
      if (!r.sent) setBlocked(r.reason);
    });
  };
  const problem = error ?? (blocked && `Not sent: ${blocked}`);
  return (
    <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", maxWidth: 160 }}>
      <button
        type="button"
        aria-label={busy ? "Sending…" : again ? "Resend" : "Send"}
        title={again ? "Resend" : "Send"}
        disabled={!!busy}
        onClick={send}
        style={{ width: 40, height: 40, borderRadius: 20, border: "none", background: "#F2C230", color: "#4F3B06", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", opacity: busy ? 0.5 : 1 }}
      >
        <LoopIcon size={20} strokeWidth={2.4} />
      </button>
      {problem && (
        <span role="status" style={{ fontSize: 11, lineHeight: 1.25, textAlign: "right", color: "var(--muted)" }}>
          {problem}
        </span>
      )}
    </span>
  );
}

// This week's mistakes, by type.
function MistakesThisWeek({ dashboard }: { dashboard: Dashboard }) {
  if (dashboard.mistakesThisWeek.length === 0) return null;
  const counts = new Map<string, number>();
  for (const m of dashboard.mistakesThisWeek) counts.set(m.label, (counts.get(m.label) ?? 0) + m.count);
  return (
    <>
      <span className="mm-label">Mistakes this week</span>
      <div className="mm-card" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, padding: 12 }}>
        {[...counts].map(([label, count]) => (
          <Pill key={label} tone="bad">
            {label} × {count}
          </Pill>
        ))}
      </div>
    </>
  );
}

// End-of-day check as a slim reminder; it disappears once answered, so it never takes up a whole card.
function ClosingReminder({ date }: { date: string }) {
  const { api } = useOwner();
  const { busy, error, run } = useAction();
  const close = (allGood: boolean) => run(allGood ? "good" : "bad", () => api("/api/closing-check", { method: "POST", body: { allGood, date } }));
  return (
    <div className="mm-reminder" role="status">
      <ClockIcon size={18} />
      <span style={{ flex: 1 }}>
        <b>Any mistakes today?</b>
      </span>
      <span className="mm-reminder-actions">
        <button type="button" className="mm-reminder-btn primary" disabled={!!busy} onClick={() => close(true)}>
          {busy === "good" ? "Saving…" : "All good"}
        </button>
        <button type="button" className="mm-reminder-btn" disabled={!!busy} onClick={() => close(false)}>
          {busy === "bad" ? "Saving…" : "Had mistakes"}
        </button>
      </span>
      {error && <span style={{ flexBasis: "100%" }} className="mm-error">{error}</span>}
    </div>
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
                const label = `${CATEGORY_STYLE[c].label}${count ? ` (${count} ${count > 1 ? "lessons, choose" : "lesson"})` : " (no published lessons)"}`;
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
                      {count > 0 && <CountDot n={count} />}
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

// Small number on a type tile: how many published lessons it holds.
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

// Green tick: understood. Red ?: didn't understand. Yellow eye: sent, waiting to be read.
// Grey clock: not sent yet.
// Empty until the worker answers: green tick for "understand", red cross for "don't understand".
function AnswerBox({ briefing }: { briefing: BriefingRow }) {
  const answer = briefing.status === "completed" ? briefing.understood : undefined;
  const label = answer === true ? "Understood" : answer === false ? "Didn't understand" : "No answer yet";
  const background = answer === true ? "var(--ok)" : answer === false ? "var(--chilli)" : "#fff";
  return (
    <span role="img" aria-label={label} title={label} style={{ width: 24, height: 24, borderRadius: 7, background, border: answer === undefined ? "2px solid var(--field)" : "none", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
      {answer === true && <CheckIcon size={17} strokeWidth={3.2} />}
      {answer === false && <CloseIcon size={17} strokeWidth={3.2} />}
    </span>
  );
}

// Pick another published lesson for today.
function ChangeLessonSheet({ worker, briefing, lessons, onClose }: { worker: WorkerWithStatus; briefing: BriefingRow; lessons: Lesson[]; onClose: () => void }) {
  const { api } = useOwner();
  const { busy, error, run } = useAction();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pick = (lessonId: string) =>
    run(lessonId, async () => {
      await api(`/api/briefings/${encodeURIComponent(briefing.id)}`, { method: "PATCH", body: { lessonId } });
      onClose();
    });

  return (
    <div className="mm-scrim" onClick={onClose}>
      <div className="mm-sheet" role="dialog" aria-modal="true" aria-labelledby="mm-change-title" onClick={(e) => e.stopPropagation()}>
        <div className="mm-grabber" />
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <h1 id="mm-change-title" className="mm-h1" style={{ flex: 1, fontSize: 22 }}>
            Today&apos;s lesson for {worker.name}
          </h1>
          <button type="button" aria-label="Close" className="mm-icon-btn" onClick={onClose}>
            <CloseIcon size={22} strokeWidth={2.4} />
          </button>
        </div>
        <ErrorBox error={error} />
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[...lessons]
            .sort((a, b) => a.category.localeCompare(b.category))
            .map((l) => {
              const current = l.id === briefing.lessonId;
              return (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={current}
                  disabled={!!busy || current}
                  onClick={() => pick(l.id)}
                  style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 52, padding: "6px 12px", textAlign: "left", borderRadius: 14, border: `2px solid ${current ? "var(--soy)" : "var(--field)"}`, background: current ? "var(--cream)" : "#fff", color: "var(--soy)", fontSize: 15, fontWeight: 800, cursor: "pointer" }}
                >
                  <CategoryTile category={l.category} />
                  <span style={{ flex: 1 }}>{l.title}</span>
                  {busy === l.id ? <span className="mm-sub">Saving…</span> : current && <CheckIcon size={20} strokeWidth={3} />}
                </button>
              );
            })}
        </div>
      </div>
    </div>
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
  const [changing, setChanging] = useState(false);
  return (
    <div>
    <details open>
      <summary style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", minHeight: 44, cursor: "pointer", listStyle: "none" }}>
        <Avatar name={worker.name} size={36} state={avatarState(todays?.status)} />
        <span style={{ flex: 1, fontSize: 15, fontWeight: 800 }}>{worker.name}</span>
        {todays && worker.optedIn && (
          <button
            type="button"
            className="mm-icon-btn"
            aria-label={`Change today's lesson for ${worker.name}`}
            title="Change lesson"
            onClick={(e) => {
              e.preventDefault(); // inside <summary>: don't fold the row
              setChanging(true);
            }}
          >
            <PencilIcon size={20} strokeWidth={2.2} />
          </button>
        )}
        <SendAction worker={worker} briefing={todays} />
        <span className="chev" style={{ display: "flex" }}>
          <ChevronDown size={18} color="#6B5345" strokeWidth={2.6} />
        </span>
      </summary>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: "0 14px 10px" }}>
        {rows.length === 0 && <span className="mm-sub" style={{ paddingLeft: 48 }}>No briefings this week.</span>}
        {rows.map((b) => {
          const lesson = lessons.find((l) => l.id === b.lessonId);
          return (
            <Link key={b.id} href={`/briefings/${b.lessonId}`} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, textDecoration: "none", color: "var(--soy)" }}>
              <span style={{ width: 36, flexShrink: 0, display: "flex", justifyContent: "center", marginRight: 2 }}>
                <AnswerBox briefing={b} />
              </span>
              <CategoryTile category={lesson?.category ?? "other"} />
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
                <span style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.25 }}>{b.lessonTitle}</span>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>
                  {relDay(b.date, now)}
                  {b.sentAt ? ` · ${fmtTime(b.sentAt)}` : ""}
                </span>
              </span>
            </Link>
          );
        })}
      </div>
    </details>
    {changing && todays && <ChangeLessonSheet worker={worker} briefing={todays} lessons={lessons} onClose={() => setChanging(false)} />}
    </div>
  );
}
