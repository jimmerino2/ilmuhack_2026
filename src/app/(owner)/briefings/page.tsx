"use client";

import Link from "next/link";
import { useAnimatedClose } from "@/components/useAnimatedClose";
import { TabPanel, Tabs } from "@/components/Tabs";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CategoryTile, CATEGORY_STYLE, ChevronDown, ChevronRight, CloseIcon } from "@/components/icons";
import { Cat } from "@/components/Cat";
import { MicButton } from "@/components/owner/MicButton";
import { useLoad, useOwner } from "@/components/owner/OwnerProvider";
import { usePageAction } from "@/components/owner/OwnerShell";
import { ErrorBox, Header, Loading, Pill, type Lesson } from "@/components/owner/ui";
import type { LessonCategory } from "@/types";

export default function BriefingsPage() {
  const { api } = useOwner();
  const [filter, setFilter] = useState<"" | "draft" | "published">("");
  const lessons = useLoad(() => api<Lesson[]>(`/api/lessons${filter ? `?status=${filter}` : ""}`), [filter]);
  const [creating, setCreating] = useState(false);
  // Kept here, so a group stays open when the All / Drafts / Published tab changes.
  const [expanded, setExpanded] = useState<ReadonlySet<LessonCategory>>(new Set());
  const toggle = (c: LessonCategory) =>
    setExpanded((old) => {
      const next = new Set(old);
      if (!next.delete(c)) next.add(c);
      return next;
    });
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
          <TemplateGroups lessons={lessons.data ?? []} expanded={expanded} onToggle={toggle} empty={filter ? "Nothing here." : "No templates yet. Tap + to explain a rule."} />
        )}
        </TabPanel>
      </div>
      {creating && <NewTemplateSheet onClose={() => setCreating(false)} />}
    </main>
  );
}

function TemplateGroups({
  lessons,
  expanded,
  onToggle,
  empty,
}: {
  lessons: Lesson[];
  expanded: ReadonlySet<LessonCategory>;
  onToggle: (c: LessonCategory) => void;
  empty: string;
}) {
  // Every type, "other" included, so no template can go missing from the list.
  const groups = (Object.keys(CATEGORY_STYLE) as LessonCategory[])
    .map((category) => ({ category, items: lessons.filter((l) => l.category === category) }))
    .filter((g) => g.items.length > 0);
  if (groups.length === 0) return <div className="mm-card mm-row mm-sub">{empty}</div>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {groups.map(({ category, items }) => {
        const open = expanded.has(category);
        return (
          <section key={category} className="mm-card mm-divided" style={{ borderRadius: 18, overflow: "hidden" }}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => onToggle(category)}
              style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", minHeight: 48, border: "none", background: `${CATEGORY_STYLE[category].color}1F`, color: "var(--soy)", font: "inherit", textAlign: "left", cursor: "pointer" }}
            >
              <CategoryTile category={category} />
              <span style={{ flex: 1, fontSize: 15, fontWeight: 800 }}>{CATEGORY_STYLE[category].label}</span>
              <span style={{ fontSize: 13, color: "var(--muted)" }}>{items.length}</span>
              <span style={{ display: "flex", transform: open ? "rotate(180deg)" : undefined }}>
                <ChevronDown size={18} color="#8C7768" strokeWidth={2.4} />
              </span>
            </button>
            {open &&
              items.map((l) => (
                <Link
                  key={l.id}
                  href={`/briefings/${l.id}`}
                  style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 12px", minHeight: 44, textDecoration: "none", color: "var(--soy)" }}
                >
                  <span style={{ width: 32, display: "flex", justifyContent: "center" }}>
                    <ChevronRight size={16} color="#8C7768" strokeWidth={2.4} />
                  </span>
                  <span style={{ flex: 1, fontSize: 15, fontWeight: 700 }}>{l.title}</span>
                  {l.status === "draft" && <Pill tone="draft">Draft</Pill>}
                  {l.questionsForOwner.length > 0 && <Pill tone="warn">{l.questionsForOwner.length} ?</Pill>}
                </Link>
              ))}
          </section>
        );
      })}
    </div>
  );
}

// "other" is not offered: it matches no mistake. The AI may still assign it.
const CATEGORIES = (Object.keys(CATEGORY_STYLE) as LessonCategory[]).filter((c) => c !== "other");

function NewTemplateSheet({ onClose: done }: { onClose: () => void }) {
  const { closing, close: onClose } = useAnimatedClose(done);
  const { api, refresh } = useOwner();
  const router = useRouter();
  const [text, setText] = useState("");
  const [category, setCategory] = useState<LessonCategory>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function generate() {
    setBusy(true);
    setError(undefined);
    try {
      const lesson = await api<Lesson>("/api/lessons/generate", { method: "POST", body: { text: text.trim(), category } });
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
        </label>
        <MicButton onText={(said) => setText((t) => (t.trim() ? `${t.trim()} ${said}` : said))} />
        <div className="mm-field">
          <span className="mm-label">Type</span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
            {CATEGORIES.map((c) => {
              const { label } = CATEGORY_STYLE[c];
              return (
                <button
                  key={c}
                  type="button"
                  className="mm-choice"
                  style={{ height: 76, fontSize: 13 }}
                  aria-pressed={category === c}
                  onClick={() => setCategory(c)}
                >
                  <CategoryTile category={c} />
                  {label}
                </button>
              );
            })}
          </div>
        </div>
        <ErrorBox error={error} />
        <button type="button" className="mm-btn-primary" disabled={!text.trim() || !category || busy} onClick={generate}>
          {busy ? "Writing steps… (up to 30 s)" : "Confirm"}
        </button>
      </div>
    </div>
  );
}
