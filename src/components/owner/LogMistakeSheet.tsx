"use client";

import { useEffect, useState } from "react";
import { Tabs } from "@/components/Tabs";
import { Cat } from "@/components/Cat";
import { CloseIcon, mistakeIcon } from "@/components/icons";
import { useLoad, useOwner } from "./OwnerProvider";
import { Avatar, ErrorBox, fmtPhone, Pill, type StallData, type WorkerWithStatus } from "./ui";
import type { Mistake } from "@/types";

export function LogMistakeSheet({ onClose: close, workerId }: { onClose: () => void; workerId?: string }) {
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
  const langLabel = (code: string) => stall.data?.languages.find((l) => l.code === code)?.nativeLabel ?? code;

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
    <div className="mm-scrim" onClick={onClose}>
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
              <div style={{ display: "flex", gap: 8 }}>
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
                <span style={{ fontSize: 12, color: "var(--muted)" }}>English, Malay or Chinese. Tap the keyboard mic to speak.</span>
              </label>
              <ErrorBox error={error} />
              <button type="button" className="mm-btn-primary" disabled={!text.trim() || saving} onClick={parse}>
                {saving ? "Reading…" : "Next"}
              </button>
            </>
          )
        ) : (
        <>
        {worker ? (
          <div className="mm-card" style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 16 }}>
            <Avatar name={worker.name} />
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 1 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 17, fontWeight: 800 }}>{worker.name}</span>
                <Pill tone="lang">{langLabel(worker.language)}</Pill>
              </span>
              <span style={{ fontSize: 13, color: "var(--muted)" }}>{fmtPhone(worker.phone)}</span>
            </div>
            {active.length > 1 && (
              <button type="button" className="mm-pill mm-pill-draft" style={{ border: "none", cursor: "pointer", padding: "6px 10px" }} onClick={() => setPicked(undefined)}>
                Change
              </button>
            )}
          </div>
        ) : (
          <div className="mm-field">
            <span className="mm-label">Who?</span>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {workers.loading && <span className="mm-sub">Loading…</span>}
              {active.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setPicked(w.id)}
                  style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 14px 6px 6px", border: "2px solid var(--field)", borderRadius: 28, background: "#fff", cursor: "pointer", fontWeight: 800, fontSize: 15 }}
                >
                  <Avatar name={w.name} size={36} />
                  {w.name}
                </button>
              ))}
              {!workers.loading && active.length === 0 && <span className="mm-sub">Add a worker first.</span>}
            </div>
          </div>
        )}

        <div className="mm-field">
          <span className="mm-label">What happened?</span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
            {(stall.data?.mistakeTypes ?? []).map((t) => {
              const Icon = mistakeIcon(t.id);
              return (
                <button key={t.id} type="button" className="mm-choice" aria-pressed={type === t.id} onClick={() => setType(t.id)}>
                  <Icon size={24} />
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
