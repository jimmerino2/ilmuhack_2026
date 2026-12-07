"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const CLOSE_MS = 240; // matches mm-slide-down in globals.css

// Delays a sheet's onClose until its slide-down has played. Every way of closing (✕, Cancel,
// tapping outside, Escape, after Save) goes through `close`, so they all animate the same.
export function useAnimatedClose(done: () => void) {
  const [closing, setClosing] = useState(false);
  const started = useRef(false);
  const latest = useRef(done);
  useEffect(() => {
    latest.current = done;
  });

  const close = useCallback(() => {
    if (started.current) return;
    started.current = true;
    setClosing(true);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => latest.current(), reduce ? 0 : CLOSE_MS);
  }, []);

  return { closing, close };
}
