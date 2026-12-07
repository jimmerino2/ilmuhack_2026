"use client";

import Link from "next/link";
import { useAnimatedClose } from "@/components/useAnimatedClose";
import { TabPanel, Tabs } from "@/components/Tabs";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CategoryTile, CATEGORY_STYLE, ChevronRight, CloseIcon } from "@/components/icons";
import { Cat } from "@/components/Cat";
import { useLoad, useOwner } from "@/components/owner/OwnerProvider";
import { usePageAction } from "@/components/owner/OwnerShell";
import { ErrorBox, Header, Loading, Pill, type Lesson, type StallData } from "@/components/owner/ui";
import type { LessonCategory } from "@/types";

export default function BriefingsPage() {
  const { api } = useOwner();
  const [filter, setFilter] = useState<"" | "draft" | "published">("");
  const lessons = useLoad(() => api<Lesson[]>(`/api/lessons${filter ? `?status=${filter}` : ""}`), [filter]);
  const [creating, setCreating] = useState(false);
  usePageAction("New template", () => setCreating(true));

  return (
    <main className="mm-main" style={{ gap: 10, paddingTop: 16 }}>
      <Header
        title="Briefings"
        sub="Sent on WhatsApp"
      />
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="mm-label">Templates</span>
        <Tabs label="Show">
          {([["", "All"], ["draft", "Drafts"], ["published", "Published"]] as const).map(([v, label]) => (
            <button key={v} type="button" role="tab" aria-selected={filter === v} onClick={() => setFilter(v)}>
              <span style={{ fontSize: 14, fontWeight: 800 }}>{label}</span>
            </button>
          ))}
        </Tabs>
        <ErrorBox error={lessons.error} />
        <TabPanel>
        {lessons.loading ? (
          <Loading />
        ) : (
          <div className="mm-card mm-divided" style={{ borderRadius: 18 }}>
            {(lessons.data ?? []).map((l) => (
              <Link
                key={l.id}
                href={`/briefings/${l.id}`}
                style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 12px", minHeight: 44, textDecoration: "none", color: "var(--soy)" }}
              >
                <CategoryTile category={l.category} />
                <span style={{ flex: 1, fontSize: 15, fontWeight: 700 }}>{l.title}</span>
                {l.status === "draft" && <Pill tone="draft">Draft</Pill>}
                {l.questionsForOwner.length > 0 && <Pill tone="warn">{l.questionsForOwner.length} ?</Pill>}
                <ChevronRight size={16} color="#8C7768" strokeWidth={2.4} />
              </Link>
            ))}
            {lessons.data?.length === 0 && (
              <div className="mm-row mm-sub">{filter ? "Nothing here." : "No templates yet. Tap + to explain a rule."}</div>
            )}
          </div>
        )}
        </TabPanel>
      </div>
      {creating && <NewTemplateSheet onClose={() => setCreating(false)} />}
    </main>
  );
}

const CATEGORIES = Object.keys(CATEGORY_STYLE) as LessonCategory[];

function NewTemplateSheet({ onClose: done }: { onClose: () => void }) {
  const { closing, close: onClose } = useAnimatedClose(done);
  const { api, refresh } = useOwner();
  const router = useRouter();
  const [text, setText] = useState("");
  const [category, setCategory] = useState<LessonCategory>();
  const [mistakeTypeId, setMistakeTypeId] = useState<string>();
  const stall = useLoad(() => api<StallData>("/api/stall"), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function generate() {
    setBusy(true);
    setError(undefined);
    try {
      const lesson = await api<Lesson>("/api/lessons/generate", { method: "POST", body: { text: text.trim(), category, mistakeTypeId } });
      refresh();
      router.push(`/briefings/${lesson.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className={`mm-scrim${closing ? " mm-closing" : ""}`} onClick={onClose}>
      <div className="mm-sheet" role="dialog" aria-modal="true" aria-labelledby="mm-new-title" onClick={(e) => e.stopPropagation()}>
        <div className="mm-grabber" />
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="mm-logo-tile">
            <Cat size={46} />
          </div>
          <h1 id="mm-new-title" className="mm-h1" style={{ flex: 1 }}>
            New template
          </h1>
          <button type="button" aria-label="Close" className="mm-icon-btn" onClick={onClose}>
            <CloseIcon size={22} strokeWidth={2.4} />
          </button>
        </div>
        <label className="mm-field">
          <span className="mm-label">Explain the rule once</span>
          <textarea
            className="mm-textarea"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Say it the way you'd tell a new worker."
          />
          <span style={{ fontSize: 12, color: "var(--muted)" }}>Tip: tap the mic on your phone keyboard to speak instead of typing.</span>
        </label>
        <div className="mm-field">
          <span className="mm-label">Type (optional)</span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
            {CATEGORIES.map((c) => {
              const { Icon, label } = CATEGORY_STYLE[c];
              return (
                <button
                  key={c}
                  type="button"
                  className="mm-choice"
                  style={{ height: 64, fontSize: 13 }}
                  aria-pressed={category === c}
                  onClick={() => setCategory(category === c ? undefined : c)}
                >
                  <Icon size={20} />
                  {label}
                </button>
              );
            })}
          </div>
        </div>
        {(stall.data?.mistakeTypes.length ?? 0) > 0 && (
          <label className="mm-field">
            <span className="mm-label">Fixes a mistake (optional)</span>
            <select className="mm-input" value={mistakeTypeId ?? ""} onChange={(e) => setMistakeTypeId(e.target.value || undefined)}>
              <option value="">None</option>
              {stall.data!.mistakeTypes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="mm-note">MiaoMiao writes short steps from this. If a time, price or amount is missing, it asks you instead of guessing.</div>
        <ErrorBox error={error} />
        <button type="button" className="mm-btn-primary" disabled={!text.trim() || busy} onClick={generate}>
          {busy ? "Writing steps… (up to 30 s)" : error ? "Try again" : "Make steps"}
        </button>
      </div>
    </div>
  );
}
