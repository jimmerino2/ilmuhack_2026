"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { CatTile } from "@/components/Cat";
import type { ApiResponse } from "@/types";

const KEY = "stallmate.ownerToken";

export class ApiCallError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

type Api = <T>(path: string, init?: { method?: string; body?: unknown }) => Promise<T>;

interface OwnerCtx {
  api: Api;
  // Bumped after any write, so every screen's useLoad refetches (e.g. a mistake
  // logged from the FAB updates the Workers list behind the sheet).
  version: number;
  refresh: () => void;
  signOut: () => void;
  // Signed in to the sample sandbox, not the real stall.
  demo: boolean;
  // From GET /api/health. In mock mode WhatsApp sends nothing, so screens offer the wa.me links.
  mock: { llm: boolean; whatsapp: boolean };
}

const Ctx = createContext<OwnerCtx | null>(null);

export function useOwner(): OwnerCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useOwner outside OwnerProvider");
  return c;
}

// localStorage as an external store: no setState-in-effect, and SSR renders the gate's
// loading state (server snapshot is undefined) instead of flashing the sign-in form.
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const readToken = () => localStorage.getItem(KEY) ?? "";
const writeToken = (t: string) => {
  if (t) localStorage.setItem(KEY, t);
  else localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
};

export function OwnerProvider({ children }: { children: ReactNode }) {
  const token = useSyncExternalStore<string | undefined>(subscribe, readToken, () => undefined);
  const [version, setVersion] = useState(0);

  const api = useCallback<Api>(
    async (path, init) => {
      const res = await fetch(path, {
        method: init?.method ?? "GET",
        headers: {
          "x-owner-token": token ?? "",
          // FormData (file uploads) sets its own multipart content-type.
          ...(init?.body !== undefined && !(init.body instanceof FormData) ? { "content-type": "application/json" } : {}),
        },
        body: init?.body instanceof FormData ? init.body : init?.body !== undefined ? JSON.stringify(init.body) : undefined,
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as ApiResponse<unknown> | null;
      if (res.status === 401) writeToken("");
      if (!json) throw new ApiCallError("INTERNAL", `HTTP ${res.status}`, res.status);
      if (!json.ok) throw new ApiCallError(json.error.code, json.error.message, res.status);
      return json.data as never;
    },
    [token],
  );

  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const signOut = useCallback(() => writeToken(""), []);
  const [mock, setMock] = useState({ llm: false, whatsapp: false });
  useEffect(() => {
    // The key is sent so the demo account is told WhatsApp is off.
    fetch("/api/health", { headers: { "x-owner-token": token ?? "" }, cache: "no-store" })
      .then((r) => r.json() as Promise<ApiResponse<{ mock: { llm: boolean; whatsapp: boolean } }>>)
      .then((j) => j.ok && setMock({ llm: j.data.mock.llm, whatsapp: j.data.mock.whatsapp }))
      .catch(() => {});
  }, [token]);

  if (token === undefined) return <div className="mm-app" />;
  if (!token) return <SignIn />;

  return <Ctx.Provider value={{ api, version, refresh, signOut, demo: token === "demo", mock }}>{children}</Ctx.Provider>;
}

// Checks phone + key with POST /api/auth/login before keeping the key, so a typo shows here, not as 401s later.
function SignIn() {
  const [phone, setPhone] = useState("");
  const [value, setValue] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string>();

  async function openDemo() {
    setChecking(true);
    setError(undefined);
    try {
      const res = await fetch("/api/auth/demo", { method: "POST", cache: "no-store" });
      const json = (await res.json().catch(() => null)) as ApiResponse<{ key: string }> | null;
      if (json?.ok) writeToken(json.data.key);
      else setError(`Could not open the demo (HTTP ${res.status}).`);
    } catch {
      setError("Could not reach the server.");
    } finally {
      setChecking(false);
    }
  }

  async function submit() {
    const key = value.trim();
    if (!phone.trim() || !key) return;
    setChecking(true);
    setError(undefined);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone, key }),
        cache: "no-store",
      });
      if (res.ok) writeToken(key);
      else setError(res.status === 401 ? "Phone number or key is not right." : `Could not sign in (HTTP ${res.status}).`);
    } catch {
      setError("Could not reach the server.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="mm-app">
      <form
        className="mm-main"
        style={{ justifyContent: "center", paddingBottom: 40 }}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <CatTile />
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <h1 className="mm-h1">
              Miao<span style={{ color: "#D9483B" }}>Miao</span>
            </h1>
            <span className="mm-sub">Explain once. Every worker understands.</span>
          </div>
        </div>
        <label className="mm-field">
          <span className="mm-label">Owner phone</span>
          <input
            className="mm-input"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>
        <label className="mm-field">
          <span className="mm-label">Owner key</span>
          <input
            className="mm-input"
            type="password"
            autoComplete="current-password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        {error && <div className="mm-error">{error}</div>}
        <button type="submit" className="mm-btn-primary" disabled={!phone.trim() || !value.trim() || checking}>
          {checking ? "Checking…" : "Open"}
        </button>
        {/* mm-btn-outline has flex: 1 for button rows; in this column it would stretch downwards. */}
        <button type="button" className="mm-btn-outline" style={{ flex: "none" }} disabled={checking} onClick={() => void openDemo()}>
          Try the demo
        </button>
        <span className="mm-sub">Sample workers only. No WhatsApp messages are sent.</span>
      </form>
    </div>
  );
}

// Small data hook: refetches when deps or the global version change.
// `stale`: the page came back from a hidden <Activity> (cacheComponents keeps routes alive), so
// `data` may be old until the refetch lands. Refetches after our own actions are not marked stale.
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const { version } = useOwner();
  const key = JSON.stringify([...deps, version]);
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean; key?: string; stale?: boolean }>({
    loading: true,
  });
  useEffect(() => {
    let live = true;
    // Same key as the data we hold means this effect re-ran on re-show, not because inputs changed.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState((s) => (s.key === key && !s.stale ? { ...s, stale: true } : s));
    load().then(
      (data) => live && setState({ data, loading: false, key }),
      (e: unknown) => live && setState({ error: e instanceof Error ? e.message : String(e), loading: false, key }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);
  return state;
}

// wa.me links open WhatsApp with the message typed in; the owner presses send.
export function openWhatsApp(url: string | null | undefined) {
  if (url) window.open(url, "_blank", "noopener");
}

// Shared busy/error state for buttons that call the API.
export function useAction() {
  const { refresh } = useOwner();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const run = useCallback(
    // keep: skip the global refetch, so a card showing a result (e.g. a wa.me link) isn't unmounted.
    async <T,>(what: string, fn: () => Promise<T>, opts?: { keep?: boolean }): Promise<T | undefined> => {
      setBusy(what);
      setError(undefined);
      try {
        const out = await fn();
        if (!opts?.keep) refresh();
        return out;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return undefined;
      } finally {
        setBusy(undefined);
      }
    },
    [refresh],
  );
  return { busy, error, setError, run };
}
