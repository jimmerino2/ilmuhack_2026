"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PauseIcon, PlayIcon } from "@/components/icons";

// FRONTEND_GUIDE §7: play `audioUrl` when the server has a real clip, otherwise speak `speak.text`
// with the phone's own voice. No voice for the language (common for Burmese, Nepali) → no button.
export interface Speak {
  text: string;
  lang: string;
}

const norm = (t: string) => t.replace("_", "-").toLowerCase();

function findVoice(lang: string): SpeechSynthesisVoice | undefined {
  if (typeof window === "undefined" || !window.speechSynthesis) return undefined;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => norm(v.lang) === norm(lang)) ??
    voices.find((v) => norm(v.lang).startsWith(norm(lang).split("-")[0] + "-"))
  );
}

// Voices load asynchronously (Chrome returns [] until `voiceschanged`), so treat the voice list
// as an external store and re-render when it arrives.
const subscribeVoices = (cb: () => void) => {
  const s = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  s?.addEventListener("voiceschanged", cb);
  return () => s?.removeEventListener("voiceschanged", cb);
};
const voiceCount = () => (typeof window !== "undefined" && window.speechSynthesis ? window.speechSynthesis.getVoices().length : 0);

export function useCanSpeak(lang: string | undefined): boolean {
  useSyncExternalStore(subscribeVoices, voiceCount, () => 0);
  return !!lang && !!findVoice(lang);
}

// One thing plays at a time across the page.
let stopCurrent: (() => void) | null = null;

function speakList(list: Speak[], onEnd: () => void): () => void {
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterances = list.flatMap((s) => {
    const voice = findVoice(s.lang);
    if (!voice || !s.text.trim()) return [];
    return [Object.assign(new SpeechSynthesisUtterance(s.text), { voice, lang: voice.lang, rate: 0.9 })];
  });
  if (!utterances.length) {
    onEnd();
    return () => {};
  }
  utterances[utterances.length - 1].onend = onEnd;
  utterances[utterances.length - 1].onerror = onEnd;
  utterances.forEach((u) => synth.speak(u));
  return () => {
    synth.cancel();
    onEnd();
  };
}

export function SpeakButton({
  speak,
  audioUrl,
  label,
  size = 40,
}: {
  // One item, or a list read one after another (the "whole lesson" button).
  speak: Speak | Speak[];
  audioUrl?: string | null;
  label: string;
  size?: number;
}) {
  const list = Array.isArray(speak) ? speak : [speak];
  const canSpeak = useCanSpeak(list[0]?.lang);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const stopMine = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      if (stopCurrent && stopCurrent === stopMine.current) stopCurrent();
    },
    [],
  );

  if (!audioUrl && !canSpeak) return null;

  function start() {
    stopCurrent?.();
    const done = () => {
      setPlaying(false);
      if (stopCurrent === stopMine.current) stopCurrent = null;
    };
    if (audioUrl) {
      const a = audio.current ?? new Audio(audioUrl);
      audio.current = a;
      a.onended = a.onpause = a.onerror = done;
      a.currentTime = 0;
      void a.play().catch(done);
      stopMine.current = () => {
        a.pause();
        done();
      };
    } else {
      stopMine.current = speakList(list, done);
    }
    stopCurrent = stopMine.current;
    setPlaying(true);
  }

  return (
    <button
      type="button"
      onClick={() => (playing ? stopMine.current?.() : start())}
      aria-label={playing ? `Stop ${label}` : `Play ${label}`}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: size / 2,
        border: "2px solid var(--soy)",
        background: playing ? "var(--soy)" : "#fff",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        padding: 0,
      }}
    >
      {playing ? <PauseIcon size={size * 0.4} color="#FFFFFF" /> : <PlayIcon size={size * 0.4} />}
    </button>
  );
}
