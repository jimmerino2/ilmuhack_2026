"use client";

import { useEffect, useState } from "react";
import { useAnimatedClose } from "@/components/useAnimatedClose";
import { Cat } from "@/components/Cat";
import { CategoryTile, CATEGORY_STYLE, CloseIcon } from "@/components/icons";
import { MicButton } from "./MicButton";
import { useLoad, useOwner } from "./OwnerProvider";
import { Avatar, ErrorBox, type StallData, type WorkerWithStatus } from "./ui";
import type { LessonCategory } from "@/types";

// The same five types, in the same order, as everywhere else.
const CATEGORIES: LessonCategory[] = ["hygiene", "prep", "cleaning", "pricing", "serving"];

export function LogMistakeSheet({ onClose: done, workerId }: { onClose: () => void; workerId?: string }) {
  const { closing, close } = useAnimatedClose(done);
  const { api, refresh } = useOwner();
  const workers = useLoad(() => api<WorkerWithStatus[]>("/api/workers"), []);
  const stall = useLoad(() => api<StallData>("/api/stall"), []);

  const [picked, setPicked] = useState<string | undefined>(workerId);
  const [type, setType] = useState<string>();
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const active = (workers.data ?? []).filter((w) => w.active);
  const workerSel = picked ?? (active.length === 1 ? active[0].id : undefined);

  async function save() {
    if (!workerSel || !type) return;
    setSaving(true);
    setError(undefined);
    try {
      await api("/api/mistakes", { method: "POST", body: { workerId: workerSel, mistakeTypeId: type, note: note.trim() || undefined } });
      refresh();
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }

  return (
    <div className={`mm-scrim${closing ? " mm-closing" : ""}`} onClick={close}>
      <div className="mm-sheet" role="dialog" aria-modal="true" aria-labelledby="mm-log-title" onClick={(e) => e.stopPropagation()}>
        <div className="mm-grabber" />
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="mm-logo-tile">
            <Cat size={46} />
          </div>
          <h1 id="mm-log-title" className="mm-h1" style={{ flex: 1 }}>
            Log a mistake
          </h1>
          <button type="button" aria-label="Close" className="mm-icon-btn" onClick={close}>
            <CloseIcon size={22} strokeWidth={2.4} />
          </button>
        </div>

        {/* Always visible, so the owner can switch worker at any time with one tap. */}
        <div className="mm-field">
          <span className="mm-label">Worker</span>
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
          <span className="mm-label">Type</span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
            {CATEGORIES.map((c) => {
              // Serving has two mistake ids; the first one listed is the one logged.
              const id = stall.data?.mistakeTypes.find((t) => t.category === c)?.id;
              return (
                <button
                  key={c}
                  type="button"
                  className="mm-choice"
                  style={{ height: 76, fontSize: 13 }}
                  disabled={!id}
                  aria-pressed={!!id && type === id}
                  onClick={() => setType(id)}
                >
                  <CategoryTile category={c} />
                  {CATEGORY_STYLE[c].label}
                </button>
              );
            })}
          </div>
        </div>

        <label className="mm-field">
          <span className="mm-label">Note</span>
          <textarea className="mm-textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Speak, or type here." />
        </label>
        <MicButton onText={(said) => setNote((t) => (t.trim() ? `${t.trim()} ${said}` : said))} />

        <ErrorBox error={error ?? workers.error ?? stall.error} />

        <button type="button" className="mm-btn-primary" disabled={!workerSel || !type || saving} onClick={save}>
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}
