"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

// Segmented tabs with a white pill that slides to the selected tab. Children are the role="tab"
// buttons; the pill follows whichever has aria-selected="true", so callers keep their own state.
export function Tabs({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number }>();

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const tab = el.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      const next = tab ? { left: tab.offsetLeft, width: tab.offsetWidth } : undefined;
      // Only update on a real change, so this effect (which runs every render) can't loop.
      setPill((p) => (p?.left === next?.left && p?.width === next?.width ? p : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  });

  return (
    <div ref={ref} role="tablist" aria-label={label} className="mm-tabs mm-tabs-sliding">
      {pill && <span aria-hidden="true" className="mm-tab-pill" style={{ transform: `translateX(${pill.left}px)`, width: pill.width }} />}
      {children}
    </div>
  );
}

// Wraps the content under a tab bar. Switching to a shorter tab would shorten the page, and the
// browser would snap the scroll position, throwing the tabs out from under the owner's finger.
// So the panel never shrinks below the tallest content it has shown.
export function TabPanel({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [min, setMin] = useState(0);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const grow = () => setMin((m) => Math.max(m, el.offsetHeight));
    grow();
    const ro = new ResizeObserver(grow);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div style={{ minHeight: min }}>
      <div ref={inner}>{children}</div>
    </div>
  );
}
