"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { ChatIcon, ChevronRight, MoonIcon, SunIcon } from "@/components/icons";
import { useAction, useLoad, useOwner } from "@/components/owner/OwnerProvider";
import { ErrorBox, Header, Loading, type StallData } from "@/components/owner/ui";
import type { MenuItem, StallProfile } from "@/types";

export default function StallPage() {
  const { api, signOut } = useOwner();
  const stall = useLoad(() => api<StallData>("/api/stall"), []);

  const s = stall.data;
  const p = s?.profile;

  return (
    <main className="mm-main">
      <Header title="Stall settings" sub={p ? `${p.name.en} · ${p.name.zh}` : " "} />
      <ErrorBox error={stall.error} />
      {!s || !p ? (
        <Loading />
      ) : (
        <>
        <span className="mm-label">Schedule</span>
        <Times profile={p} />
        <span className="mm-label">Menu</span>
        <div className="mm-card" style={{ padding: 14, gap: 12 }}>
          <MenuPhoto />
          <MenuGroup title="Dishes" items={s.menu.filter((m) => m.category === "main")} />
          <MenuGroup title="Add-ons" items={s.menu.filter((m) => m.category === "addon")} />
        </div>
        </>
      )}
      <button
        type="button"
        onClick={signOut}
        style={{ height: 44, border: "none", background: "transparent", color: "var(--chilli-ink)", fontWeight: 800, fontSize: 15, cursor: "pointer" }}
      >
        Sign out
      </button>
    </main>
  );
}

// A photo of the menu updates names and prices. Nothing changes until the owner checks and saves.
function MenuPhoto() {
  const { api } = useOwner();
  const { busy, error, run } = useAction();
  const [read, setRead] = useState<MenuItem[]>();
  const picker = useRef<HTMLInputElement>(null);

  const readPhoto = (file: File) =>
    run(
      "read",
      async () => {
        const form = new FormData();
        form.append("image", file);
        setRead((await api<{ items: MenuItem[] }>("/api/onboarding/menu", { method: "POST", body: form })).items);
      },
      { keep: true },
    );
  const save = () =>
    run("save", async () => {
      await api("/api/stall/menu", { method: "PUT", body: { items: read } });
      setRead(undefined);
    });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <input
        ref={picker}
        type="file"
        accept="image/jpeg,image/png"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = ""; // so the same photo can be picked again
          if (f) void readPhoto(f);
        }}
      />
      <button type="button" className="mm-btn-outline" style={{ flex: "none" }} disabled={!!busy} onClick={() => picker.current?.click()}>
        Upload image
      </button>
      {busy === "read" && <span className="mm-sub">Reading the menu…</span>}
      {read && (
        <div className="mm-note" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <strong>Read {read.length} items. Check them:</strong>
          {read.map((m) => (
            <MenuRow key={m.no} item={m} />
          ))}
          <div className="mm-btn-row">
            <button type="button" className="mm-btn-primary" disabled={!!busy || read.length === 0} onClick={save}>
              {busy === "save" ? "Saving…" : "Save to menu"}
            </button>
            <button type="button" className="mm-link-btn" disabled={!!busy} onClick={() => setRead(undefined)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <ErrorBox error={error} />
    </div>
  );
}

// Closed until tapped. .mm-rot90 turns the arrow down when open.
function MenuGroup({ title, items }: { title: string; items: MenuItem[] }) {
  if (!items.length) return null;
  return (
    <details className="mm-rot90">
      <summary style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, cursor: "pointer", listStyle: "none" }}>
        <span className="mm-label-sm" style={{ flex: 1 }}>{title}</span>
        <span style={{ fontSize: 13, color: "var(--muted)" }}>{items.length}</span>
        <span className="chev" style={{ display: "flex", transition: "transform .15s" }}>
          <ChevronRight size={18} color="#8C7768" strokeWidth={2.2} />
        </span>
      </summary>
      <div className="mm-divided" style={{ display: "flex", flexDirection: "column" }}>
        {items.map((m) => (
          <MenuRow key={m.no} item={m} />
        ))}
      </div>
    </details>
  );
}

const SIZE_NAME: Record<string, string> = { S: "Small", M: "Medium", B: "Big" };
const rm = (n: number) => `RM ${n.toFixed(2)}`;

function MenuRow({ item: m }: { item: MenuItem }) {
  const price =
    m.price !== undefined
      ? rm(m.price)
      : m.sizes
        ? Object.entries(m.sizes).map(([k, v]) => `${SIZE_NAME[k] ?? k} ${rm(v)}`)
        : m.range
          ? `${rm(m.range.min)} to ${rm(m.range.max)}`
          : "";
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 0" }}>
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
        <span style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.3 }}>{m.nameEn}</span>
        <span style={{ fontSize: 14, color: "var(--muted)" }}>{m.nameZh}</span>
      </span>
      <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
        {(Array.isArray(price) ? price : [price]).map((x) => (
          <span key={x} style={{ fontSize: 14, fontWeight: 800, whiteSpace: "nowrap" }}>{x}</span>
        ))}
      </span>
    </div>
  );
}

function TimeIcon({ Icon, color }: { Icon: typeof SunIcon; color: string }) {
  return (
    <span aria-hidden="true" style={{ width: 32, height: 32, borderRadius: 10, background: color, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Icon size={20} color="#FFFFFF" />
    </span>
  );
}

// Opening, closing and briefing times (PUT /api/stall/times).
function Times({ profile }: { profile: StallProfile }) {
  const { api } = useOwner();
  const { busy, error, run } = useAction();
  const hours = profile.hours.options[0];
  const saved = { briefingTime: profile.briefingTime ?? "06:45", open: hours?.open ?? "", close: hours?.close ?? "" };
  const [edits, setEdits] = useState<Partial<typeof saved>>({});
  const times = { ...saved, ...edits };
  const dirty = (Object.keys(saved) as (keyof typeof saved)[]).some((k) => times[k] !== saved[k]);
  // Unconfirmed hours can be saved as they are, to confirm them.
  const canSave = dirty || profile.hours.needsConfirm;

  const field = (key: keyof typeof saved) => ({
    type: "time",
    className: "mm-input",
    value: times[key],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setEdits({ ...edits, [key]: e.target.value }),
  });

  const save = () =>
    run("times", async () => {
      await api("/api/stall/times", { method: "PUT", body: times });
      setEdits({});
    });

  return (
    <div className="mm-card" style={{ padding: 14, gap: 12 }}>
      <label style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <TimeIcon Icon={ChatIcon} color="#1F8A4C" />
        <span style={{ flex: 1, fontSize: 15, fontWeight: 800 }}>Briefing time</span>
        <input {...field("briefingTime")} style={{ width: 140, height: 44, fontSize: 15 }} />
      </label>
      <div role="group" aria-label="Operation hours" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <span style={{ fontSize: 15, fontWeight: 800 }}>Operation hours</span>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <TimeIcon Icon={SunIcon} color="#C77700" />
          <input {...field("open")} aria-label="Opening time" style={{ flex: 1, minWidth: 0, height: 44, fontSize: 15, padding: "0 8px" }} />
          <span aria-hidden="true" style={{ fontWeight: 800 }}>-</span>
          <TimeIcon Icon={MoonIcon} color="#3F3D8F" />
          <input {...field("close")} aria-label="Closing time" style={{ flex: 1, minWidth: 0, height: 44, fontSize: 15, padding: "0 8px" }} />
        </div>
      </div>
      <ErrorBox error={error} />
      {canSave && (
        <button type="button" className="mm-btn-primary" disabled={!!busy || !times.briefingTime || !times.open || !times.close} onClick={save}>
          {busy ? "Saving…" : "Save times"}
        </button>
      )}
    </div>
  );
}
