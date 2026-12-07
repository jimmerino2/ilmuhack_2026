"use client";

import { useEffect, useState } from "react";
import { useAnimatedClose } from "@/components/useAnimatedClose";
import { Tabs } from "@/components/Tabs";
import { Cat } from "@/components/Cat";
import { CATEGORY_STYLE, CloseIcon, mistakeIcon } from "@/components/icons";
import { MicButton } from "./MicButton";
import { useLoad, useOwner } from "./OwnerProvider";
import { Avatar, ErrorBox, type StallData, type WorkerWithStatus } from "./ui";
import type { Mistake } from "@/types";

export function LogMistakeSheet({ onClose: done, workerId }: { onClose: () => void; workerId?: string }) {
  const { closing, close } = useAnimatedClose(done);
  const { api, refresh } = useOwner();
  const [mode, setMode] = useState<"tap" | "type">("tap");
  const [text, setText] = useState("");
  // An unconfirmed mistake from POST /api/mistakes/parse, waiting for Confirm or Cancel.
  const [draft, setDraft] = useState<Mistake>();
  const workers = useLoad(() => api<WorkerWithStatus[]>("/api/workers"), []);
  const stall = useLoad(() => api<StallData>("/api/stall"), []);

  const [picked, setPicked] = useState<string | undefined>(workerId);
  const [type, setType] = useState<string>();
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  // Closing the sheet with a draft still open counts as Cancel.
  const onClose = () => {
    if (draft) void api(`/api/mistakes/${draft.id}`, { method: "DELETE" }).catch(() => {});
    close();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onClose reads the latest draft
  }, [draft]);

  const active = (workers.data ?? []).filter((w) => w.active);
  const workerSel = picked ?? (active.length === 1 ? active[0].id : undefined);
  const worker = active.find((w) => w.id === workerSel);

  async function parse() {
    setSaving(true);
    setError(undefined);
    try {
      setDraft(await api<Mistake>("/api/mistakes/parse", { method: "POST", body: { text: text.trim() } }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(`${msg} Use the buttons instead.`);
      setMode("tap");
      setNote(text.trim());
    } finally {
      setSaving(false);
    }
  }

  async function settle(confirmIt: boolean) {
    if (!draft) return;
    setSaving(true);
    setError(undefined);
    try {
      if (confirmIt) await api(`/api/mistakes/${draft.id}/confirm`, { method: "POST" });
      else await api(`/api/mistakes/${draft.id}`, { method: "DELETE" });
      setDraft(undefined);
      if (confirmIt) {
        refresh();
        close();
      } else setSaving(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }

  async function save() {
    if (!workerSel || !type) return;
    setSaving(true);
    setError(undefined);
    try {
      await api("/api/mistakes", { method: "POST", body: { workerId: workerSel, mistakeTypeId: type, note: note.trim() || undefined } });
      refresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }

  return (
    <div className={`mm-scrim${closing ? " mm-closing" : ""}`} onClick={onClose}>
      <div className="mm-sheet" role="dialog" aria-modal="true" aria-labelledby="mm-log-title" onClick={(e) => e.stopPropagation()}>
        <div className="mm-grabber" />
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="mm-logo-tile">
            <Cat size={46} />
          </div>
          <h1 id="mm-log-title" className="mm-h1" style={{ flex: 1 }}>
            Log a mistake
          </h1>
          <button type="button" aria-label="Close" className="mm-icon-btn" onClick={onClose}>
            <CloseIcon size={22} strokeWidth={2.4} />
          </button>
        </div>

        <Tabs label="How">
          <button type="button" role="tab" aria-selected={mode === "tap"} onClick={() => setMode("tap")} disabled={!!draft}>
            <span style={{ fontSize: 14, fontWeight: 800 }}>Tap</span>
          </button>
          <button type="button" role="tab" aria-selected={mode === "type"} onClick={() => setMode("type")}>
            <span style={{ fontSize: 14, fontWeight: 800 }}>Say or type it</span>
          </button>
        </Tabs>

        {mode === "type" ? (
          draft ? (
            <div className="mm-card" style={{ padding: 14, gap: 10 }}>
              <span style={{ fontSize: 17 }}>
                Log: <strong>{active.find((w) => w.id === draft.workerId)?.name ?? "?"}</strong>,{" "}
                <strong>{stall.data?.mistakeTypes.find((t) => t.id === draft.mistakeTypeId)?.label ?? draft.mistakeTypeId}</strong>?
              </span>
              {draft.note && <span style={{ fontSize: 13, color: "var(--muted)" }}>{draft.note}</span>}
              <ErrorBox error={error} />
              <div className="mm-btn-row">
                <button type="button" className="mm-btn-primary" style={{ flex: 1 }} disabled={saving} onClick={() => settle(true)}>
                  Confirm
                </button>
                <button type="button" className="mm-btn-outline" style={{ flex: 1 }} disabled={saving} onClick={() => settle(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <label className="mm-field">
                <span className="mm-label">What happened?</span>
                <textarea
                  className="mm-textarea"
                  rows={3}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Ali bagi cup 12 punya nasi kat meja salah"
                />
              </label>
              <MicButton onText={(said) => setText((t) => (t.trim() ? `${t.trim()} ${said}` : said))} />
              <ErrorBox error={error} />
              <button type="button" className="mm-btn-primary" disabled={!text.trim() || saving} onClick={parse}>
                {saving ? "Reading…" : "Next"}
              </button>
            </>
          )
        ) : (
        <>
        {/* Always visible, so the owner can switch worker at any time with one tap. */}
        <div className="mm-field">
          <span className="mm-label">Who?</span>
          <div role="radiogroup" aria-label="Worker" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {workers.loading && <span className="mm-sub">Loading…</span>}
            {active.map((w) => {
              const on = w.id === workerSel;
              return (
                <button
                  key={w.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setPicked(w.id)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 14px 6px 6px",
                    border: `2px solid ${on ? "var(--soy)" : "var(--field)"}`,
                    borderRadius: 28,
                    background: on ? "var(--cream)" : "#fff",
                    cursor: "pointer",
                    fontWeight: 800,
                    fontSize: 15,
                    opacity: workerSel && !on ? 0.6 : 1,
                    transition: "border-color 150ms, background 150ms, opacity 150ms",
                  }}
                >
                  <Avatar name={w.name} size={36} />
                  {w.name}
                </button>
              );
            })}
            {!workers.loading && active.length === 0 && <span className="mm-sub">Add a worker first.</span>}
          </div>
        </div>

        <div className="mm-field">
          <span className="mm-label">What happened?</span>
          {/* Same tiles as the new-template Type picker: the mistake's own icon on its lesson category's colour. */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
            {(stall.data?.mistakeTypes ?? []).map((t) => {
              const Icon = mistakeIcon(t.id);
              const { color } = CATEGORY_STYLE[t.category] ?? CATEGORY_STYLE.other;
              return (
                <button
                  key={t.id}
                  type="button"
                  className="mm-choice"
                  style={{ height: 76, fontSize: 13, textAlign: "center", lineHeight: 1.15, padding: "0 4px", whiteSpace: "nowrap" }}
                  aria-pressed={type === t.id}
                  onClick={() => setType(t.id)}
                >
                  <span style={{ width: 32, height: 32, borderRadius: 10, background: color, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Icon size={20} color="#FFFFFF" />
                  </span>
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <label className="mm-field">
          <span className="mm-label">Note (optional)</span>
          <input className="mm-input" type="text" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>

        {worker && type && <div className="mm-note">Tomorrow, {worker.name} gets a briefing on this.</div>}
        <ErrorBox error={error ?? workers.error ?? stall.error} />

        <button type="button" className="mm-btn-primary" disabled={!workerSel || !type || saving} onClick={save}>
          {saving ? "Saving…" : "Save"}
        </button>
        </>
        )}
      </div>
    </div>
  );
}
