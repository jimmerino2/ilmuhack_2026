"use client";

import { useState } from "react";
import { useAnimatedClose } from "@/components/useAnimatedClose";
import { addDays, today } from "@/lib/dates";
import { Cat } from "@/components/Cat";
import { CloseIcon } from "@/components/icons";
import { useAction, useLoad, useOwner } from "@/components/owner/OwnerProvider";
import { usePageAction } from "@/components/owner/OwnerShell";
import {
  Avatar,
  avatarState,
  ErrorBox,
  fmtDay,
  fmtPhone,
  fmtWeekday,
  Header,
  lastDays,
  Loading,
  Pill,
  StreakLine,
  type BriefingRow,
  type StallData,
  type WorkerWithStatus,
} from "@/components/owner/ui";
import type { FeedbackDraft, Lang, Mistake, Worker } from "@/types";

export default function WorkersPage() {
  const { api } = useOwner();
  const now = today();
  const days = lastDays(7, now);
  const workers = useLoad(() => api<WorkerWithStatus[]>("/api/workers"), []);
  const stall = useLoad(() => api<StallData>("/api/stall"), []);
  const briefings = useLoad(
    () => Promise.all(days.map((d) => api<BriefingRow[]>(`/api/briefings?date=${d}`))).then((x) => x.flat()),
    [now],
  );
  const mistakes = useLoad(() => api<Mistake[]>(`/api/mistakes?from=${addDays(now, -29)}`), [now]);
  const feedback = useLoad(() => api<(FeedbackDraft & { workerName: string })[]>("/api/feedback?status=pending"), []);
  const [editing, setEditing] = useState<Worker | "new">();
  // Approved cards stay on screen (they hold the wa.me link) but no longer count as pending.
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const hasPending = (workerId: string) => (feedback.data ?? []).some((f) => f.workerId === workerId && !approved.has(f.id));
  usePageAction("Add worker", () => setEditing("new"));

  const active = (workers.data ?? []).filter((w) => w.active);
  const inactive = (workers.data ?? []).filter((w) => !w.active);
  const done = active.filter((w) => w.todayBriefing?.status === "completed").length;

  return (
    <main className="mm-main">
      <Header
        title="Workers"
        sub={workers.data ? `${done} of ${active.length} briefed today` : " "}
      />
      <ErrorBox error={workers.error ?? stall.error ?? briefings.error ?? mistakes.error ?? feedback.error} />
      {(feedback.data?.length ?? 0) > 0 && (
        <>
          <span className="mm-label">Feedback to approve</span>
          {feedback.data!.map((f) => (
            <FeedbackCard key={f.id} draft={f} onApproved={() => setApproved((a) => new Set(a).add(f.id))} />
          ))}
        </>
      )}
      {workers.loading && <Loading />}
      {active.map((w) => (
        <WorkerCard
          key={w.id}
          worker={w}
          days={days}
          now={now}
          langLabel={stall.data?.languages.find((l) => l.code === w.language)?.nativeLabel ?? w.language}
          briefings={(briefings.data ?? []).filter((b) => b.workerId === w.id)}
          mistakes={(mistakes.data ?? []).filter((m) => m.workerId === w.id && m.confirmed)}
          typeLabel={(id) => stall.data?.mistakeTypes.find((t) => t.id === id)?.label ?? id}
          onEdit={() => setEditing(w)}
          feedbackPending={hasPending(w.id)}
        />
      ))}
      {workers.data && active.length === 0 && <div className="mm-card mm-row mm-sub">No workers yet. Tap + to add one.</div>}
      {inactive.length > 0 && (
        <>
          <span className="mm-label">Not working now</span>
          <div className="mm-card mm-divided">
            {inactive.map((w) => (
              <div key={w.id} className="mm-row">
                <Avatar name={w.name} size={36} />
                <span style={{ flex: 1, fontWeight: 800 }}>{w.name}</span>
                <button type="button" className="mm-link-btn" onClick={() => setEditing(w)}>
                  Edit
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      {editing && stall.data && (
        <WorkerSheet stall={stall.data} worker={editing === "new" ? undefined : editing} onClose={() => setEditing(undefined)} />
      )}
    </main>
  );
}

function WorkerCard({
  worker: w,
  days,
  now,
  langLabel,
  briefings,
  mistakes,
  typeLabel,
  onEdit,
  feedbackPending,
}: {
  worker: WorkerWithStatus;
  days: string[];
  now: string;
  langLabel: string;
  briefings: BriefingRow[];
  mistakes: Mistake[];
  typeLabel: (id: string) => string;
  onEdit: () => void;
  feedbackPending: boolean;
}) {
  const { api } = useOwner();
  const { busy, error, run } = useAction();
  const [invite, setInvite] = useState<{ sent: boolean; reason?: string; waLink: string }>();

  const sendInvite = () =>
    run("invite", async () => setInvite(await api(`/api/workers/${w.id}/invite`, { method: "POST" })));
  const markJoined = () => run("join", () => api(`/api/workers/${w.id}`, { method: "PATCH", body: { optedIn: true } }));
  const draftFeedback = () =>
    run("feedback", async () => {
      await api("/api/feedback/draft", { method: "POST", body: { workerId: w.id } });
    });
  const removeMistake = (m: Mistake) =>
    confirm(`Remove "${typeLabel(m.mistakeTypeId)}" on ${fmtDay(m.date)}?`) &&
    run("mistake", () => api(`/api/mistakes/${m.id}`, { method: "DELETE" }));
  const recentMistakes = [...mistakes].sort((a, b) => b.loggedAt.localeCompare(a.loggedAt)).slice(0, 3);

  return (
    <div className="mm-card" style={{ padding: 14, gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <Avatar name={w.name} size={52} state={avatarState(w.todayBriefing?.status)} />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 17, fontWeight: 800 }}>{w.name}</span>
            <Pill tone="lang">{langLabel}</Pill>
            {!w.optedIn && <Pill tone="neutral">Waiting for YES</Pill>}
          </span>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>{fmtPhone(w.phone)}</span>
          <StreakLine streak={w.streak} />
        </div>
        <button type="button" className="mm-link-btn" onClick={onEdit}>
          Edit
        </button>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {!w.optedIn &&
          (invite && !invite.sent ? (
            <a className="mm-link-btn wa" href={invite.waLink} target="_blank" rel="noopener">
              Send invite on WhatsApp
            </a>
          ) : (
            <button type="button" className="mm-link-btn wa" disabled={!!busy || invite?.sent} onClick={sendInvite}>
              {busy === "invite" ? "Inviting…" : invite?.sent ? "Invite sent" : "Invite"}
            </button>
          ))}
        {!w.optedIn && (
          <button type="button" className="mm-link-btn" disabled={!!busy} onClick={markJoined}>
            {busy === "join" ? "Saving…" : "They said YES"}
          </button>
        )}
        <button type="button" className="mm-link-btn" disabled={!!busy || feedbackPending} onClick={draftFeedback}>
          {busy === "feedback" ? "Writing…" : feedbackPending ? "Feedback drafted ↑" : "Draft feedback"}
        </button>
      </div>
      {invite && !invite.sent && invite.reason && <span style={{ fontSize: 13, color: "var(--muted)" }}>Not sent automatically: {invite.reason}.</span>}
      <ErrorBox error={error} />

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="mm-label-sm">Briefings</span>
        <div style={{ display: "flex", gap: 6 }}>
          {days.map((d) => {
            const s = dayState(briefings.find((b) => b.date === d), d, now);
            return (
              <span
                key={d}
                aria-label={`${d === now ? "Today" : fmtDay(d)}: ${s.label}`}
                title={`${fmtDay(d)}: ${s.label}`}
                style={{ flex: 1, height: 30, borderRadius: 8, background: s.bg, color: s.fg, fontSize: 12, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                {fmtWeekday(d).slice(0, 1)}
              </span>
            );
          })}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="mm-label-sm">Mistakes</span>
        {recentMistakes.length === 0 ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, background: "var(--ok-soft)", borderRadius: 12, padding: "10px 12px", color: "var(--ok-ink)", fontSize: 15, fontWeight: 800 }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M8 12.5l2.7 2.7L16 10" />
            </svg>
            No mistakes
          </div>
        ) : (
          recentMistakes.map((m) => (
            <div key={m.id} style={{ display: "flex", gap: 12, alignItems: "center", background: "var(--chilli-soft)", borderRadius: 12, padding: "8px 12px" }}>
              <span style={{ width: 56, flexShrink: 0, display: "flex", flexDirection: "column", lineHeight: 1.2, color: "var(--chilli-deep)" }}>
                <span style={{ fontSize: 13, fontWeight: 800 }}>{fmtWeekday(m.date)}</span>
                <span style={{ fontSize: 13, fontWeight: 700 }}>{fmtDay(m.date).split(" ").slice(1).join(" ")}</span>
              </span>
              <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 1 }}>
                <span style={{ fontSize: 15, fontWeight: 800 }}>{typeLabel(m.mistakeTypeId)}</span>
                {m.note && <span style={{ fontSize: 13, color: "var(--muted)" }}>{m.note}</span>}
              </span>
              <button type="button" aria-label="Remove mistake" className="mm-icon-btn" style={{ width: 32, height: 32, color: "var(--chilli-deep)" }} disabled={!!busy} onClick={() => removeMistake(m)}>
                <CloseIcon size={16} strokeWidth={2.4} />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function dayState(b: BriefingRow | undefined, d: string, now: string): { label: string; bg: string; fg: string } {
  const green = { bg: "var(--ok)", fg: "#fff" };
  const red = { bg: "#F8D3CC", fg: "var(--chilli-deep)" };
  if (!b) return { label: "no briefing", bg: "#EFE3D3", fg: "var(--faint)" };
  if (b.status === "completed") return b.understood === false ? { label: "didn't understand", ...red } : { label: "understood", ...green };
  if (d < now) return { label: "missed", ...red };
  return { label: "not opened yet", bg: "var(--warn)", fg: "var(--warn-ink)" };
}

// One praise + one tip, drafted by AI. Nothing reaches the worker until the owner approves it.
function FeedbackCard({ draft, onApproved }: { draft: FeedbackDraft & { workerName: string }; onApproved: () => void }) {
  const { api, refresh } = useOwner();
  // Deleting plays the collapse first, then refetches (which removes the card for real).
  const [leaving, setLeaving] = useState(false);
  const { busy, error, run } = useAction();
  const [text, setText] = useState(draft.textSrc);
  const [result, setResult] = useState<{ waLink?: string; status: string }>();

  const discard = () =>
    confirm(`Delete this feedback for ${draft.workerName}? Nothing has been sent.`) &&
    run(
      "delete",
      async () => {
        await api(`/api/feedback/${draft.id}`, { method: "DELETE" });
        setLeaving(true);
        setTimeout(refresh, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 320);
      },
      { keep: true },
    );

  const approve = () =>
    run(
      "approve",
      async () => {
        const r = await api<{ waLink?: string; status: string }>(`/api/feedback/${draft.id}/approve`, {
          method: "POST",
          body: text.trim() !== draft.textSrc ? { text: text.trim() } : {},
        });
        setResult(r);
        onApproved();
      },
      { keep: true },
    );

  return (
    <div className={`mm-collapse${leaving ? " mm-leaving" : ""}`}>
    <div className="mm-card" style={{ padding: 14, gap: 8 }}>
      <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Avatar name={draft.workerName} size={36} />
        <span style={{ flex: 1, fontWeight: 800 }}>{draft.workerName}</span>
        <Pill tone="draft">Not sent</Pill>
      </span>
      {result ? (
        <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ color: "var(--ok)" }}>Approved.</strong>
          {result.waLink && (
            <a className="mm-link-btn wa" href={result.waLink} target="_blank" rel="noopener">
              Send on WhatsApp
            </a>
          )}
        </span>
      ) : (
        <>
          <textarea className="mm-textarea" rows={3} value={text} onChange={(e) => setText(e.target.value)} aria-label={`Feedback for ${draft.workerName}`} />
          {text.trim() === draft.textSrc && (
            <span style={{ fontSize: 13, color: "var(--muted)" }}>
              They read: {draft.textTranslated}
            </span>
          )}
          <ErrorBox error={error} />
          <div className="mm-btn-row">
            <button type="button" className="mm-btn-primary" style={{ flex: 1 }} disabled={!text.trim() || !!busy} onClick={approve}>
              {busy === "approve" ? "Approving…" : "Approve and send"}
            </button>
            <button type="button" className="mm-link-btn danger" disabled={!!busy} onClick={discard}>
              {busy === "delete" ? "Deleting…" : "Delete"}
            </button>
          </div>
        </>
      )}
    </div>
    </div>
  );
}

// Add a worker, or edit one (name, number, language, working or not, remove).
function WorkerSheet({ stall, worker, onClose: done }: { stall: StallData; worker?: Worker; onClose: () => void }) {
  const { closing, close: onClose } = useAnimatedClose(done);
  const { api, refresh } = useOwner();
  const [name, setName] = useState(worker?.name ?? "");
  const [phone, setPhone] = useState(worker?.phone ?? "");
  const [language, setLanguage] = useState<Lang>(worker?.language ?? "id");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // Accept what owners type ("012-345 6789", "+60 12…") and send E.164 without "+".
  const digits = phone.replace(/\D/g, "");
  const e164 = digits.startsWith("0") ? `6${digits}` : digits;

  async function save() {
    setBusy(true);
    setError(undefined);
    try {
      const body = { name: name.trim(), phone: e164, language };
      if (worker) await api(`/api/workers/${worker.id}`, { method: "PATCH", body });
      else await api("/api/workers", { method: "POST", body });
      refresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  async function change(what: "active" | "delete") {
    if (!worker) return;
    if (what === "delete" && !confirm(`Remove ${worker.name}? This also deletes their briefings, mistakes and feedback.`)) return;
    setBusy(true);
    setError(undefined);
    try {
      if (what === "delete") await api(`/api/workers/${worker.id}`, { method: "DELETE" });
      else await api(`/api/workers/${worker.id}`, { method: "PATCH", body: { active: !worker.active } });
      refresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className={`mm-scrim${closing ? " mm-closing" : ""}`} onClick={onClose}>
      <div className="mm-sheet" role="dialog" aria-modal="true" aria-labelledby="mm-add-title" onClick={(e) => e.stopPropagation()}>
        <div className="mm-grabber" />
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="mm-logo-tile">
            <Cat size={46} />
          </div>
          <h1 id="mm-add-title" className="mm-h1" style={{ flex: 1 }}>
            {worker ? `Edit ${worker.name}` : "Add worker"}
          </h1>
          <button type="button" aria-label="Close" className="mm-icon-btn" onClick={onClose}>
            <CloseIcon size={22} strokeWidth={2.4} />
          </button>
        </div>
        <label className="mm-field">
          <span className="mm-label">Name</span>
          <input className="mm-input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </label>
        <label className="mm-field">
          <span className="mm-label">WhatsApp number</span>
          <input className="mm-input" type="tel" inputMode="tel" placeholder="012-345 6789" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <div className="mm-field">
          <span className="mm-label">Language</span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
            {stall.languages.map((l) => (
              <button key={l.code} type="button" className="mm-choice" style={{ height: 56 }} aria-pressed={language === l.code} onClick={() => setLanguage(l.code)}>
                {l.nativeLabel}
              </button>
            ))}
          </div>
        </div>
        {!worker && <div className="mm-note">Next, tap Invite on their card. Briefings start when they send YES on WhatsApp.</div>}
        <ErrorBox error={error} />
        <button type="button" className="mm-btn-primary" disabled={!name.trim() || digits.length < 9 || busy} onClick={save}>
          {busy ? "Saving…" : worker ? "Save" : "Add worker"}
        </button>
        {worker && (
          <div className="mm-btn-row">
            <button type="button" className="mm-btn-outline" style={{ flex: 1 }} disabled={busy} onClick={() => change("active")}>
              {worker.active ? "Stopped working here" : "Working here again"}
            </button>
            <button type="button" className="mm-link-btn danger" disabled={busy} onClick={() => change("delete")}>
              Remove
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
