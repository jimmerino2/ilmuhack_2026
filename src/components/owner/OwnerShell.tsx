"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ChatIcon, FlagIcon, HomeIcon, PeopleIcon, PlusIcon, StallIcon } from "@/components/icons";
import { LogMistakeSheet } from "./LogMistakeSheet";
import { OwnerProvider, useOwner } from "./OwnerProvider";

const LogCtx = createContext<(workerId?: string) => void>(() => {});
export const useLogMistake = () => useContext(LogCtx);

// A page's "add" action (new template, add worker) shown as a bubble beside the flag.
type PageAction = { label: string; run: () => void };
const ActionCtx = createContext<(a: PageAction | null) => void>(() => {});

export function usePageAction(label: string, onClick: () => void) {
  const set = useContext(ActionCtx);
  // Latest handler without re-registering (which would replay the bubble animation).
  const latest = useRef(onClick);
  useEffect(() => {
    latest.current = onClick;
  });
  useEffect(() => {
    set({ label, run: () => latest.current() });
    return () => set(null);
  }, [label, set]);
}

const TABS = [
  { href: "/", label: "Today", Icon: HomeIcon },
  { href: "/briefings", label: "Briefings", Icon: ChatIcon },
  { href: "/workers", label: "Workers", Icon: PeopleIcon },
  { href: "/stall", label: "Stall", Icon: StallIcon },
];

export function OwnerShell({ children }: { children: ReactNode }) {
  return (
    <OwnerProvider>
      <Frame>{children}</Frame>
    </OwnerProvider>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { mock, demo } = useOwner();
  const [sheet, setSheet] = useState<{ workerId?: string } | null>(null);
  const open = useCallback((workerId?: string) => setSheet({ workerId }), []);
  const close = useCallback(() => setSheet(null), []);
  const [action, setAction] = useState<PageAction | null>(null);
  // Lesson detail is a full-screen editor in the design: no tab bar or FAB there.
  const detail = /^\/briefings\/.+/.test(path);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <LogCtx.Provider value={open}>
      <ActionCtx.Provider value={setAction}>
      <div className="mm-app">
        {(mock.whatsapp || mock.llm) && (
          <div className="mm-demo" role="status">
            {demo ? "Demo account" : "Test mode"}: {[mock.llm && "AI gives sample text", mock.whatsapp && "WhatsApp sends nothing (use the WhatsApp links)"].filter(Boolean).join(" · ")}
          </div>
        )}
        {children}
        {!detail && (
          <>
            <FabDock action={action} onFlag={() => open()} />
            <nav className="mm-nav" aria-label="Main">
              {TABS.map(({ href, label, Icon }) => (
                <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}>
                  <Icon size={24} />
                  {label}
                </Link>
              ))}
            </nav>
          </>
        )}
      </div>
      {sheet && <LogMistakeSheet workerId={sheet.workerId} onClose={close} />}
      </ActionCtx.Provider>
    </LogCtx.Provider>
  );
}

// The flag, plus the page's add bubble. The red shapes sit in one layer under an SVG "goo" filter
// (blur + alpha threshold), so while the add bubble slides out they stay joined by a stretching
// neck, then snap apart like a water drop. Icons and buttons sit above, unfiltered and crisp.
function FabDock({ action, onFlag }: { action: PageAction | null; onFlag: () => void }) {
  return (
    <div className="mm-fab-dock">
      <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
        <filter id="mm-goo" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="blur" />
          <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" result="goo" />
          <feComposite in="SourceGraphic" in2="goo" operator="atop" />
        </filter>
      </svg>
      <div className="mm-goo" aria-hidden="true">
        <span className="mm-blob mm-blob-flag" />
        {action && <span key={action.label} className="mm-blob mm-blob-add" />}
      </div>
      {action && (
        <button key={action.label} type="button" className="mm-fab-btn mm-fab-add" aria-label={action.label} title={action.label} onClick={action.run}>
          <PlusIcon size={26} color="#FFFFFF" strokeWidth={2.8} />
        </button>
      )}
      <button type="button" className="mm-fab-btn mm-fab-flag" aria-label="Log a mistake" title="Log a mistake" onClick={onFlag}>
        <FlagIcon />
      </button>
    </div>
  );
}
