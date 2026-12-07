"use client";

import { useState, type ReactNode } from "react";
import { ChevronRight } from "@/components/icons";
import Link from "next/link";
import { useAction, useLoad, useOwner } from "@/components/owner/OwnerProvider";
import { ErrorBox, Header, Loading, Pill, type Lesson, type StallData, type WorkerWithStatus } from "@/components/owner/ui";
import type { MenuItem, StallProfile } from "@/types";

export default function StallPage() {
  const { api, signOut } = useOwner();
  const stall = useLoad(() => api<StallData>("/api/stall"), []);
  const workers = useLoad(() => api<WorkerWithStatus[]>("/api/workers"), []);
  const dash = useLoad(() => api<{ closingCheckDone: boolean }>("/api/dashboard"), []);

  const s = stall.data;
  const p = s?.profile;
  const active = (workers.data ?? []).filter((w) => w.active);
  const hours = p?.hours.options[0];
  const langName = (code: string) => s?.languages.find((l) => l.code === code)?.nativeLabel ?? code;

  return (
    <main className="mm-main">
      <Header title="Stall settings" sub={p ? `${p.name.en} · ${p.name.zh}` : " "} />
      <ErrorBox error={stall.error ?? workers.error} />
      {!s || !p ? (
        <Loading />
      ) : (
        <>
        <SetupCard stall={s} />
        <div className="mm-card mm-divided">
          <Row title="Menu and prices" sub={`${s.menu.filter((m) => m.category === "main").length} dishes, ${s.menu.filter((m) => m.category === "addon").length} add-ons`}>
            <MenuGroup title="Dishes" items={s.menu.filter((m) => m.category === "main")} />
            <MenuGroup title="Add-ons" items={s.menu.filter((m) => m.category === "addon")} />
          </Row>
          <Row
            title="Opening hours"
            sub={hours ? `${fmt12(hours.open)} to ${fmt12(hours.close)}${p.hours.needsConfirm ? " (please confirm)" : ""}` : "Not set"}
          >
            {p.hours.needsConfirm && p.hours.options.length > 1 && (
              <span className="mm-note" style={{ fontSize: 14 }}>These don&apos;t match. Which one is right?</span>
            )}
            <List>
              {p.hours.options.map((o) => (
                <Item key={o.source} label={`On the ${o.source}`}>
                  {fmt12(o.open)} to {fmt12(o.close)}
                </Item>
              ))}
            </List>
          </Row>
          <Row title="Workers and languages" sub={active.length ? `${active.length} working: ${active.map((w) => w.name).join(", ")}` : "None yet"}>
            <List>
              {active.map((w) => (
                <Item key={w.id} label={w.name}>
                  Reads {langName(w.language)}
                </Item>
              ))}
            </List>
          </Row>
          <Row title="Hygiene kit" sub={`${s.hygieneItems.length} things to wear or check`}>
            <List>
              {s.hygieneItems.map((h) => (
                <Item key={h.id} icon={h.icon}>
                  {h.labels.en}
                </Item>
              ))}
            </List>
          </Row>
          <Row title="Serving and payment" sub={p.services.map(cap).join(", ")}>
            <List>
              <Item label="Ways to order">{p.services.map(cap).join(", ")}</Item>
              <Item label="Payment">{sentences(p.payment).map((x) => <span key={x} style={{ display: "block" }}>{x}</span>)}</Item>
            </List>
          </Row>
          <Row title="Briefing time" sub="Every morning at 6:45 am, on WhatsApp" />
          <ClosingRow done={dash.data?.closingCheckDone} />
          <Row title="Mistake types" sub={`${s.mistakeTypes.length} kinds you can log`}>
            <List>
              {s.mistakeTypes.map((m) => (
                <Item key={m.id}>{m.label}</Item>
              ))}
            </List>
          </Row>
          {p.openQuestions.length > 0 && (
            <Row title="Open questions" sub={`${p.openQuestions.length} for you to answer`}>
              <List numbered>
                {p.openQuestions.map((q) => (
                  <Item key={q}>
                    <Question text={q} />
                  </Item>
                ))}
              </List>
            </Row>
          )}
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

function ClosingRow({ done }: { done?: boolean }) {
  const { api, refresh } = useOwner();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function check(allGood: boolean) {
    setBusy(true);
    setError(undefined);
    try {
      await api("/api/closing-check", { method: "POST", body: { allGood } });
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Row title="Closing check" sub={`Every day at 3:00 pm. Today: ${done ? "done" : "not done yet"}`}>
      <span style={{ fontSize: 15, lineHeight: 1.45 }}>How did today go? Streaks only count days you check.</span>
      {done ? (
        <span style={{ fontWeight: 800, color: "var(--ok)" }}>Done for today. Tap again to change it.</span>
      ) : null}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="mm-btn-outline" style={{ flex: 1 }} disabled={busy} onClick={() => check(true)}>
          {busy ? "Saving…" : "All good today"}
        </button>
        <button type="button" className="mm-btn-outline" style={{ flex: 1 }} disabled={busy} onClick={() => check(false)}>
          Had mistakes
        </button>
      </div>
      <ErrorBox error={error} />
    </Row>
  );
}

function Row({ title, sub, children }: { title: string; sub: ReactNode; children?: ReactNode }) {
  const head = (
    <>
      <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 1 }}>
        <span style={{ fontSize: 15, fontWeight: 800 }}>{title}</span>
        <span style={{ fontSize: 13, color: "var(--muted)" }}>{sub}</span>
      </span>
      {children && (
        <span className="chev" style={{ display: "flex", transition: "transform .15s" }}>
          <ChevronRight size={18} color="#8C7768" strokeWidth={2.2} />
        </span>
      )}
    </>
  );
  const rowStyle = { display: "flex", alignItems: "center", gap: 10, padding: "11px 14px" } as const;
  if (!children) return <div style={rowStyle}>{head}</div>;
  return (
    <details className="mm-rot90">
      <summary style={{ ...rowStyle, cursor: "pointer", listStyle: "none" }}>{head}</summary>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "0 14px 14px" }}>{children}</div>
    </details>
  );
}

const Line = ({ children }: { children: ReactNode }) => <span style={{ fontSize: 15, lineHeight: 1.45 }}>{children}</span>;

// Readable lists: one fact per line, with room between lines.
function List({ numbered, children }: { numbered?: boolean; children: ReactNode }) {
  const Tag = numbered ? "ol" : "ul";
  return (
    <Tag style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8, counterReset: "mm-q" }}>{children}</Tag>
  );
}

function Item({ label, icon, children }: { label?: string; icon?: string; children: ReactNode }) {
  return (
    <li style={{ display: "flex", gap: 10, alignItems: "baseline", fontSize: 15, lineHeight: 1.45, padding: "8px 12px", borderRadius: 12, background: "var(--cream)" }}>
      {icon && <span aria-hidden="true" style={{ fontSize: 20 }}>{icon}</span>}
      {label && <span style={{ flex: "0 0 auto", minWidth: 88, fontWeight: 800 }}>{label}</span>}
      <span style={{ flex: 1, minWidth: 0 }}>{children}</span>
    </li>
  );
}

// A long question reads better one sentence per line, the first one bold.
function Question({ text }: { text: string }) {
  const [first, ...rest] = sentences(text);
  return (
    <>
      <span style={{ display: "block", fontWeight: 800 }}>{first}</span>
      {rest.map((x) => (
        <span key={x} style={{ display: "block", color: "var(--muted)" }}>{x}</span>
      ))}
    </>
  );
}

// Splits after "?", "." or ":" followed by a space; never changes the words.
function sentences(text: string): string[] {
  return text.split(/(?<=[?.:])\s+(?=[A-Z(])/).filter(Boolean);
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

function MenuGroup({ title, items }: { title: string; items: MenuItem[] }) {
  if (!items.length) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <span className="mm-label-sm">{title}</span>
      <div className="mm-divided" style={{ display: "flex", flexDirection: "column" }}>
        {items.map((m) => (
          <MenuRow key={m.no} item={m} />
        ))}
      </div>
    </div>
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
        {m.needsConfirm && <Pill tone="warn">Please confirm</Pill>}
      </span>
    </div>
  );
}

// "07:30" → "7:30 am"
function fmt12(hm: string): string {
  const [h, m] = hm.split(":").map(Number);
  if (Number.isNaN(h)) return hm;
  return `${h % 12 || 12}:${String(m ?? 0).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

// FRONTEND_GUIDE §1: answer the profile's open questions (and optionally read a menu photo), let the
// AI draft the profile, save what the owner approves, then write starter lessons as drafts.
function SetupCard({ stall }: { stall: StallData }) {
  const { api } = useOwner();
  const { busy, error, run } = useAction();
  const p = stall.profile;
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [menu, setMenu] = useState<MenuItem[]>();
  const [draft, setDraft] = useState<{ profile: StallProfile; questionsForOwner: string[] }>();
  const [count, setCount] = useState(6);
  const [made, setMade] = useState<number>();
  const drafts = useLoad(() => api<Lesson[]>("/api/lessons?status=draft"), []);
  const starterDrafts = (drafts.data ?? []).filter((l) => l.isStarter).length;

  const readMenu = (file: File) =>
    run(
      "menu",
      async () => {
        const form = new FormData();
        form.append("image", file);
        setMenu((await api<{ items: MenuItem[] }>("/api/onboarding/menu", { method: "POST", body: form })).items);
      },
      { keep: true },
    );
  const draftProfile = () =>
    run(
      "draft",
      async () =>
        setDraft(
          await api("/api/onboarding/profile", {
            method: "POST",
            body: {
              answers: p.openQuestions.filter((q) => answers[q]?.trim()).map((q) => ({ q, a: answers[q].trim() })),
              menu: menu ?? stall.menu,
            },
          }),
        ),
      { keep: true },
    );
  const save = () =>
    run("save", async () => {
      await api("/api/stall/profile", { method: "PUT", body: { profile: draft!.profile } });
      setDraft(undefined);
      setAnswers({});
    });
  const starters = () => {
    if (starterDrafts && !confirm(`There are already ${starterDrafts} starter drafts. Make ${count} more?`)) return;
    void run("starters", async () => setMade((await api<Lesson[]>("/api/onboarding/starter-lessons", { method: "POST", body: { count } })).length));
  };

  return (
    <div className="mm-card mm-divided">
      <Row title="Set up with MiaoMiao" sub={p.approvedAt ? "Profile approved" : "Check the stall profile, then make starter lessons"}>
        <span className="mm-sub">1. Answer what you can. MiaoMiao only uses what you say and the menu.</span>
        {p.openQuestions.map((q) => (
          <label key={q} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 15, lineHeight: 1.45 }}><Question text={q} /></span>
            <input className="mm-input" style={{ height: 40, fontSize: 15 }} value={answers[q] ?? ""} onChange={(e) => setAnswers({ ...answers, [q]: e.target.value })} />
          </label>
        ))}

        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 14 }}>Menu photo (optional)</span>
          <input
            type="file"
            accept="image/jpeg,image/png"
            disabled={!!busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void readMenu(f);
            }}
          />
        </label>
        {busy === "menu" && <span className="mm-sub">Reading the menu…</span>}
        {menu && (
          <div className="mm-note" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <strong>Read {menu.length} items. Check them:</strong>
            {menu.map((m) => (
              <MenuRow key={m.no} item={m} />
            ))}
          </div>
        )}

        <button type="button" className="mm-btn-outline" style={{ flex: "none" }} disabled={!!busy} onClick={draftProfile}>
          {busy === "draft" ? "Drafting the profile…" : "2. Draft the profile"}
        </button>
        {draft && (
          <div className="mm-card" style={{ padding: 12, gap: 6 }}>
            {draft.questionsForOwner.map((q) => (
              <span key={q} className="mm-note" style={{ fontSize: 13 }}>{q}</span>
            ))}
            <Line><strong>Hours:</strong> {draft.profile.hours.options.map((o) => `${fmt12(o.open)} – ${fmt12(o.close)} (${o.source})`).join(" or ")}{draft.profile.hours.needsConfirm ? " · please confirm" : ""}</Line>
            <Line><strong>Payment:</strong> {draft.profile.payment}</Line>
            <Line><strong>Services:</strong> {draft.profile.services.join(", ")}</Line>
            <Line><strong>How the stall works:</strong></Line>
            {draft.profile.operations.map((o) => (
              <Line key={o}>· {o}</Line>
            ))}
            {draft.profile.openQuestions.length > 0 && <Line><strong>Still open:</strong> {draft.profile.openQuestions.length} questions</Line>}
            <button type="button" className="mm-btn-primary" disabled={!!busy} onClick={save}>
              {busy === "save" ? "Saving…" : "Looks right, save it"}
            </button>
          </div>
        )}

        <span className="mm-sub" style={{ marginTop: 6 }}>3. Starter lessons for new workers (saved as drafts for you to check)</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <select className="mm-input" style={{ width: 80, height: 44 }} value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="How many">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <button type="button" className="mm-btn-outline" style={{ flex: 1 }} disabled={!!busy} onClick={starters}>
            {busy === "starters" ? "Writing lessons…" : "Make starter lessons"}
          </button>
        </div>
        {made !== undefined && (
          <span style={{ fontSize: 14 }}>
            {made} drafts ready. <Link href="/briefings" style={{ fontWeight: 800 }}>Review them in Briefings</Link>
          </span>
        )}
        <ErrorBox error={error} />
      </Row>
    </div>
  );
}
