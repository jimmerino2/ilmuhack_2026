"use client";

import { useEffect, useRef, useState } from "react";
import { MicIcon } from "@/components/icons";
import { useOwner } from "./OwnerProvider";
import { ErrorBox } from "./ui";

const MAX_MS = 2 * 60 * 1000; // keeps the upload well under the host's request size limit

// Records the owner speaking and hands back the words, to be checked before they become a lesson.
export function MicButton({ onText }: { onText: (text: string) => void }) {
  const { api } = useOwner();
  const [state, setState] = useState<"idle" | "recording" | "working">("idle");
  const [error, setError] = useState<string>();
  const [sample, setSample] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const alive = useRef(true);

  // Closing the sheet mid-recording must release the microphone.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (recorder.current?.state === "recording") recorder.current.stop();
    };
  }, []);

  async function send(audio: Blob) {
    setState("working");
    try {
      const form = new FormData();
      form.append("audio", audio);
      const res = await api<{ text: string; mock: boolean }>("/api/transcribe", { method: "POST", body: form });
      setSample(res.mock);
      onText(res.text);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setState("idle");
  }

  async function start() {
    setError(undefined);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const limit = setTimeout(() => rec.state === "recording" && rec.stop(), MAX_MS);
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        clearTimeout(limit);
        stream.getTracks().forEach((t) => t.stop());
        if (alive.current) void send(new Blob(chunks, { type: rec.mimeType }));
      };
      if (!alive.current) return stream.getTracks().forEach((t) => t.stop());
      recorder.current = rec;
      rec.start();
      setState("recording");
    } catch {
      setError("Can't use the microphone. Allow it in the browser, or type instead.");
    }
  }

  const recording = state === "recording";
  const status = recording ? "Listening… tap to stop" : state === "working" ? "Writing it down…" : undefined;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <button
        type="button"
        className="mm-btn-outline"
        // mm-btn-outline has flex: 1 for button rows; in a column it would stretch.
        style={{
          flex: "none",
          height: 52,
          border: "none",
          background: recording ? "var(--chilli)" : "#E8692A",
          color: "#fff",
        }}
        aria-label={recording ? "Stop recording" : "Speak the rule"}
        aria-pressed={recording}
        disabled={state === "working"}
        onClick={() => (recording ? recorder.current?.stop() : void start())}
      >
        <MicIcon size={24} />
      </button>
      {(status || sample) && (
        <span style={{ fontSize: 12, color: "var(--muted)", textAlign: "center" }} role="status">
          {status ?? "No speech key is set, so this is a sample sentence, not what you said."}
        </span>
      )}
      <ErrorBox error={error} />
    </div>
  );
}
