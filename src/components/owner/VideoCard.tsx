"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useOwner } from "@/components/owner/OwnerProvider";
import { CloseIcon } from "@/components/icons";
import { useAnimatedClose } from "@/components/useAnimatedClose";
import type { LessonVideo } from "@/types";

interface VideoStatus {
  video: LessonVideo | null;
  matchesSteps: boolean;
  url: string | null;
}

const POLL_MS = 5000;
const PURPLE = "#6a3d8f";
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// "How-to video": an AI cartoon of the published steps. Tap the thumbnail to watch it in a popup.
export function VideoCard({ lessonId, published }: { lessonId: string; published: boolean }) {
  const { api } = useOwner();
  const [status, setStatus] = useState<VideoStatus>();
  const [error, setError] = useState<string>();
  const [starting, setStarting] = useState(false);
  const [open, setOpen] = useState(false);

  const running = status?.video?.status === "queued" || status?.video?.status === "in_progress";

  // Loads once, then keeps polling while the job runs (each GET advances the job on the server).
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () =>
      api<VideoStatus>(`/api/lessons/${lessonId}/video`).then(
        (s) => {
          if (!live) return;
          setStatus(s);
          const busy = s.video?.status === "queued" || s.video?.status === "in_progress";
          if (busy) timer = setTimeout(tick, POLL_MS);
        },
        (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
      );
    if (!status || running) void tick();
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart only when a job starts
  }, [api, lessonId, running]);

  async function make() {
    setStarting(true);
    setError(undefined);
    try {
      setStatus(await api<VideoStatus>(`/api/lessons/${lessonId}/video`, { method: "POST" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStarting(false);
    }
  }

  const v = status?.video;
  const ready = v?.status === "completed" && !!status?.url;
  const canMake = published && !running && !starting;
  const makeLabel = starting ? "Starting…" : !v ? "Make video" : v.status === "failed" ? "Try again" : "Remake video";

  let sub: ReactNode;
  if (!published) sub = <span style={{ color: "var(--muted)" }}>Publish the lesson first</span>;
  else if (!v) sub = <span style={{ color: "var(--muted)" }}>A short cartoon of these steps</span>;
  else if (running) sub = <span style={{ color: "var(--muted)" }}>Making the video… {v.progress ? `${Math.round(v.progress)}%` : ""}</span>;
  else if (v.status === "failed") sub = <span style={{ color: "var(--chilli-ink)" }}>{v.error ?? "Video failed"}</span>;
  else if (status?.matchesSteps)
    sub = (
      <span style={{ color: "var(--ok)", display: "flex", alignItems: "center", gap: 6 }}>
        <Check /> Matches the steps
      </span>
    );
  else sub = <span style={{ color: "var(--warn-ink)" }}>Steps changed. Remake to match</span>;

  return (
    <div className="mm-card" style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 12, borderRadius: 20 }}>
      <button
        type="button"
        aria-label={ready ? "Play how-to video" : "How-to video"}
        disabled={!ready}
        onClick={() => setOpen(true)}
        style={{
          position: "relative",
          width: 112,
          height: 72,
          flex: "none",
          borderRadius: 14,
          border: 0,
          background: ready ? PURPLE : "#b7a4c6",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: ready ? "pointer" : "default",
        }}
      >
        <span
          style={{
            width: 34,
            height: 34,
            borderRadius: 17,
            background: "rgba(255,255,255,0.9)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {running ? <Spinner /> : <Play />}
        </span>
        {v && (
          <span style={{ position: "absolute", right: 7, bottom: 4, color: "#fff", fontSize: 12, fontWeight: 800 }}>{clock(v.seconds)}</span>
        )}
      </button>
      <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        <span style={{ fontSize: 17, fontWeight: 800 }}>How-to video</span>
        <span style={{ fontSize: 14, fontWeight: 700 }}>{sub}</span>
        {error && <span style={{ fontSize: 13, color: "var(--chilli-ink)" }}>{error}</span>}
        {published && (!ready || !status?.matchesSteps) && !running && (
          <button type="button" className="mm-link-btn" style={{ alignSelf: "flex-start", marginTop: 2, minHeight: 32, padding: "0 14px", borderWidth: 1.5, fontSize: 14, fontWeight: 800 }} disabled={!canMake} onClick={make}>
            {makeLabel}
          </button>
        )}
      </span>
      {open && status?.url && <VideoPopup url={status.url} onClose={() => setOpen(false)} />}
    </div>
  );
}

function VideoPopup({ url, onClose }: { url: string; onClose: () => void }) {
  const { closing, close } = useAnimatedClose(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  return (
    <div className={`mm-scrim mm-center${closing ? " mm-closing" : ""}`} onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="How-to video"
        onClick={(e) => e.stopPropagation()}
        style={{ position: "relative", width: "100%", maxWidth: 720, borderRadius: 18, overflow: "hidden", background: "#000" }}
      >
        <iframe
          src={url}
          title="How-to video"
          allow="autoplay; fullscreen"
          allowFullScreen
          style={{ display: "block", width: "100%", aspectRatio: "864 / 496", border: 0 }}
        />
        <button
          type="button"
          aria-label="Close video"
          onClick={close}
          className="mm-icon-btn"
          style={{ position: "absolute", top: 6, right: 6, background: "rgba(255,255,255,0.9)", borderRadius: 20 }}
        >
          <CloseIcon size={20} />
        </button>
      </div>
    </div>
  );
}

const Play = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d="M3 1.5v11l9-5.5z" fill="#3b2a22" />
  </svg>
);

const Check = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Spinner = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <circle cx="9" cy="9" r="7" fill="none" stroke={PURPLE} strokeOpacity="0.25" strokeWidth="2.5" />
    <path d="M9 2a7 7 0 0 1 7 7" fill="none" stroke={PURPLE} strokeWidth="2.5" strokeLinecap="round">
      <animateTransform attributeName="transform" type="rotate" from="0 9 9" to="360 9 9" dur="0.9s" repeatCount="indefinite" />
    </path>
  </svg>
);
