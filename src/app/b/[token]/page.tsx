"use client";

import { useParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { SpeakButton } from "@/components/SpeakButton";
import { Cat } from "@/components/Cat";
import { CheckIcon, FlameIcon } from "@/components/icons";
import type { workerView } from "@/lib/briefings";
import type { ApiResponse, Lang } from "@/types";

// Shape of GET /api/b/:token (API_SPEC §4.5), already in the worker's language. Type-only import:
// no server code reaches the browser.
type WorkerView = Awaited<ReturnType<typeof workerView>>;

// Button words only where we are sure of the wording; other languages get the symbols,
// which the WhatsApp buttons (✓ / ?) already taught them.
const WORDS: Partial<Record<Lang, { yes: string; no: string }>> = {
  en: { yes: "I understand", no: "I don't understand" },
  ms: { yes: "Faham", no: "Tak faham" },
  id: { yes: "Paham", no: "Tidak paham" },
  zh: { yes: "明白", no: "不明白" },
};

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const json = (await res.json()) as ApiResponse<T>;
  if (!json.ok) throw new Error(json.error.message);
  return json.data;
}

// useParams is request data: under Cache Components it must sit inside Suspense.
export default function WorkerBriefingPage() {
  return (
    <Suspense fallback={<div className="mm-app" />}>
      <WorkerBriefingPageInner />
    </Suspense>
  );
}

function WorkerBriefingPageInner() {
  const { token } = useParams<{ token: string }>();
  const base = `/api/b/${encodeURIComponent(token)}`;
  const [view, setView] = useState<WorkerView>();
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<{ streak: number; message: string; understood: boolean }>();
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    call<WorkerView>(base).then(
      (v) => {
        setView(v);
        // Opening the page counts as START (same as tapping START on WhatsApp).
        if (!v.status.startedAt && !started.current) {
          started.current = true;
          void call(`${base}/start`, {}).catch(() => {});
        }
      },
      (e: Error) => setError(e.message),
    );
  }, [base]);

  function tick(id: string, value: boolean) {
    if (!view) return;
    setView({ ...view, hygiene: view.hygiene.map((h) => (h.id === id ? { ...h, ticked: value } : h)) });
    void call(`${base}/hygiene`, { items: { [id]: value } }).catch(() => {});
  }

  async function answer(understood: boolean) {
    setBusy(true);
    try {
      const r = await call<{ streak: number; message: string }>(`${base}/understood`, { understood });
      setResult({ ...r, understood });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (error && !view) {
    return (
      <div className="mm-app">
        <main className="mm-main" style={{ alignItems: "center", justifyContent: "center", textAlign: "center" }}>
          <Cat size={120} />
          <p className="mm-sub">{error}</p>
        </main>
      </div>
    );
  }
  if (!view) {
    return (
      <div className="mm-app">
        <main className="mm-main" style={{ alignItems: "center", justifyContent: "center" }}>
          <div className="mm-loading">
            <Cat size={120} />
          </div>
        </main>
      </div>
    );
  }

  const words = WORDS[view.worker.language];
  const lang = view.worker.language;
  const answered = result ?? (view.status.completedAt && view.status.understood !== null ? { understood: view.status.understood, streak: view.streak, message: "" } : undefined);

  return (
    <div className="mm-app" lang={lang}>
      <main className="mm-main" style={{ paddingBottom: 32 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="mm-logo-tile">
            <Cat size={46} />
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
            <h1 className="mm-h1">{view.worker.name}</h1>
            <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 15, fontWeight: 800, color: "var(--soy-2)" }}>
              <FlameIcon size={18} />
              {view.streak}
            </span>
          </div>
        </div>

        <section className="mm-card" style={{ padding: 14, gap: 10 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 8 }}>
            {view.hygiene.map((h) => (
              <button
                key={h.id}
                type="button"
                aria-pressed={h.ticked}
                onClick={() => tick(h.id, !h.ticked)}
                style={{
                  position: "relative",
                  minHeight: 84,
                  borderRadius: 14,
                  border: `2px solid ${h.ticked ? "var(--ok)" : "var(--field)"}`,
                  background: h.ticked ? "var(--ok-soft)" : "#fff",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                  padding: 6,
                  cursor: "pointer",
                  fontSize: 14,
                  fontWeight: 800,
                }}
              >
                <span aria-hidden="true" style={{ fontSize: 30, lineHeight: 1 }}>
                  {h.icon}
                </span>
                {h.label}
                {h.ticked && (
                  <span style={{ position: "absolute", top: 4, right: 4, width: 20, height: 20, borderRadius: 10, background: "var(--ok)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <CheckIcon size={12} color="#FFFFFF" strokeWidth={4} />
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>

        <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h2 className="mm-display" style={{ flex: 1, margin: 0, fontSize: 21, fontWeight: 600, lineHeight: 1.2 }}>
              {view.lesson.title}
            </h2>
            <SpeakButton speak={[view.lesson.speak, ...view.lesson.steps.map((s) => s.speak)]} label={view.lesson.title} size={48} />
          </div>
          {view.lesson.steps.map((s) => (
            <div key={s.stepNo} className="mm-card" style={{ padding: "12px 14px", gap: 10, borderRadius: 16 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <span className="mm-step-no">{s.stepNo}</span>
                {s.icon && !s.icon.startsWith("/") && (
                  <span aria-hidden="true" style={{ fontSize: 26 }}>
                    {s.icon}
                  </span>
                )}
                <span style={{ flex: 1, fontSize: 17, lineHeight: 1.4, fontWeight: 700 }}>{s.text}</span>
                <SpeakButton speak={s.speak} audioUrl={s.audioUrl} label={`${s.stepNo}`} />
              </div>
              {(s.imageUrl ?? (s.icon?.startsWith("/") ? s.icon : null)) && (
                // eslint-disable-next-line @next/next/no-img-element -- step pictures are arbitrary URLs
                <img src={(s.imageUrl ?? s.icon)!} alt="" style={{ width: "100%", borderRadius: 12, objectFit: "cover", maxHeight: 220 }} />
              )}
            </div>
          ))}
        </section>

        {answered ? (
          <div
            className="mm-card"
            style={{ padding: 18, alignItems: "center", gap: 8, textAlign: "center", background: answered.understood ? "var(--ok-soft)" : "var(--warn-soft)" }}
          >
            <Cat size={72} />
            {answered.message && <span style={{ fontSize: 17, fontWeight: 800, lineHeight: 1.4 }}>{answered.message}</span>}
            <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 22, fontWeight: 800 }} className="mm-display">
              <FlameIcon size={24} />
              {answered.streak}
            </span>
          </div>
        ) : (
          <div style={{ display: "flex", gap: 10 }}>
            <AnswerButton yes disabled={busy} onClick={() => answer(true)} word={words?.yes} />
            <AnswerButton yes={false} disabled={busy} onClick={() => answer(false)} word={words?.no} />
          </div>
        )}
        {error && <div className="mm-error">{error}</div>}
      </main>
    </div>
  );
}

function AnswerButton({ yes, word, disabled, onClick }: { yes: boolean; word?: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={word ?? (yes ? "Understand" : "Don't understand")}
      style={{
        flex: 1,
        minHeight: 84,
        borderRadius: 18,
        border: yes ? "none" : "2px solid var(--chilli)",
        background: yes ? "var(--ok)" : "#fff",
        color: yes ? "#fff" : "var(--chilli-deep)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
        cursor: "pointer",
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <span className="mm-display" style={{ fontSize: 34, fontWeight: 700, lineHeight: 1 }}>
        {yes ? "✓" : "?"}
      </span>
      {word && <span style={{ fontSize: 15, fontWeight: 800 }}>{word}</span>}
    </button>
  );
}
