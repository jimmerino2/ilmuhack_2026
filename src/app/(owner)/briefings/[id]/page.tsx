"use client";

import Link from "next/link";
import { TabPanel, Tabs } from "@/components/Tabs";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { SpeakButton } from "@/components/SpeakButton";
import { Cat } from "@/components/Cat";
import { BackIcon, CategoryTile, CATEGORY_STYLE, CloseIcon, PlusIcon } from "@/components/icons";
import { useAction, useLoad, useOwner } from "@/components/owner/OwnerProvider";
import { ErrorBox, Loading, Pill, type Lesson, type StallData, type WorkerWithStatus } from "@/components/owner/ui";
import type { SpeakableLesson } from "@/lib/speech";
import type { Lang, LessonCategory } from "@/types";

// useParams is request data: under Cache Components it must sit inside Suspense.
export default function LessonPage() {
  return (
    <Suspense fallback={<main className="mm-main" />}>
      <LessonPageInner />
    </Suspense>
  );
}

function LessonPageInner() {
  const { id } = useParams<{ id: string }>();
  const { api } = useOwner();
  const lesson = useLoad(() => api<Lesson>(`/api/lessons/${encodeURIComponent(id)}`), [id]);
  const workers = useLoad(() => api<WorkerWithStatus[]>("/api/workers"), []);
  const stall = useLoad(() => api<StallData>("/api/stall"), []);
  // Lives here, not in Editor: Editor remounts on every save/translate, and the tab should stay put.
  const [lang, setLang] = useState<Lang | "src">("src");

  return (
    <main className="mm-main" style={{ paddingBottom: 24 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Link href="/briefings" aria-label="Back to Briefings" className="mm-icon-btn" style={{ marginLeft: -10 }}>
          <BackIcon size={24} strokeWidth={2.2} />
        </Link>
        <div className="mm-logo-tile">
          <Cat size={46} />
        </div>
        <h1 className="mm-h1" style={{ marginLeft: 4 }}>
          {lesson.data?.title ?? (lesson.loading ? "…" : "Template")}
        </h1>
      </div>
      <ErrorBox error={lesson.error ?? workers.error ?? stall.error} />
      {lesson.data && stall.data && workers.data ? (
        // key: reset the editor's local state when a save/publish returns a new lesson
        <Editor key={lesson.data.updatedAt ?? lesson.data.createdAt} lesson={lesson.data} stall={stall.data} workers={workers.data} lang={lang} setLang={setLang} />
      ) : (
        lesson.loading && <Loading />
      )}
    </main>
  );
}

function Editor({
  lesson,
  stall,
  workers,
  lang,
  setLang,
}: {
  lesson: Lesson;
  stall: StallData;
  workers: WorkerWithStatus[];
  lang: Lang | "src";
  setLang: (l: Lang | "src") => void;
}) {
  const { api, refresh } = useOwner();
  const router = useRouter();
  const [title, setTitle] = useState(lesson.title);
  const [steps, setSteps] = useState(lesson.steps.map((s) => ({ text: s.text, icon: s.icon, imageUrl: s.imageUrl })));
  const [category, setCategory] = useState<LessonCategory>(lesson.category);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  const active = workers.filter((w) => w.active);
  const langs = [...new Set(active.map((w) => w.language))].filter((l) => l !== "en");
  const langInfo = (code: string) => stall.languages.find((l) => l.code === code);
  const mistake = stall.mistakeTypes.find((m) => m.id === lesson.mistakeTypeId);
  const dirty = category !== lesson.category || title.trim() !== lesson.title || JSON.stringify(steps.map((s) => s.text.trim())) !== JSON.stringify(lesson.steps.map((s) => s.text));
  const valid = title.trim() && steps.length > 0 && steps.every((s) => s.text.trim());

  async function run(what: string, fn: () => Promise<unknown>) {
    setBusy(what);
    setError(undefined);
    try {
      await fn();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(undefined);
    }
  }

  const save = () =>
    run("save", () =>
      api(`/api/lessons/${lesson.id}`, {
        method: "PATCH",
        body: { title: title.trim(), category, steps: steps.map((s) => ({ ...s, text: s.text.trim() })) },
      }),
    );
  const publish = () => run("publish", () => api(`/api/lessons/${lesson.id}/publish`, { method: "POST" }));
  const remove = () =>
    run("delete", async () => {
      if (!confirm(`Delete "${lesson.title}"?`)) return;
      await api(`/api/lessons/${lesson.id}`, { method: "DELETE" });
      router.push("/briefings");
    });

  return (
    <>
      <div className="mm-card" style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: "10px 14px", borderRadius: 18 }}>
        <CategoryTile category={lesson.category} size={40} radius={12} iconSize={22} />
        <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 1 }}>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>
            {mistake ? "Sent after a mistake of type" : lesson.isStarter ? "New-worker lesson" : "Type"}
          </span>
          <span style={{ fontSize: 16, fontWeight: 800 }}>
            {mistake?.label ?? (lesson.isStarter ? `Day ${lesson.starterOrder ?? "–"}` : CATEGORY_STYLE[lesson.category].label)}
          </span>
        </span>
        {lesson.status === "draft" ? <Pill tone="draft">Draft</Pill> : <Pill tone="ok">Published</Pill>}
      </div>

      {lesson.questionsForOwner.length > 0 && <Questions lesson={lesson} />}

      <div className="mm-field">
        <span className="mm-label">View as</span>
        <Tabs label="View as">
          <LangTab selected={lang === "src"} onClick={() => setLang("src")} code="EN" names={["You"]} dark />
          {langs.map((l) => (
            <LangTab
              key={l}
              selected={lang === l}
              onClick={() => setLang(l)}
              code={l.toUpperCase()}
              label={langInfo(l)?.nativeLabel}
              names={active.filter((w) => w.language === l).map((w) => w.name)}
            />
          ))}
        </Tabs>
      </div>

      <TabPanel>
      {lang === "src" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label className="mm-field">
            <span className="mm-label-sm">Title</span>
            <input className="mm-input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <div role="radiogroup" aria-label="Type" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {(Object.keys(CATEGORY_STYLE) as LessonCategory[]).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={category === c}
                onClick={() => setCategory(c)}
                className="mm-pill"
                style={{ border: "none", cursor: "pointer", padding: "6px 10px", background: category === c ? CATEGORY_STYLE[c].color : "var(--line-2)", color: category === c ? "#fff" : "var(--soy)" }}
              >
                {CATEGORY_STYLE[c].label}
              </button>
            ))}
          </div>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>Keep each step under 10 words, one action each.</span>
          {steps.map((s, i) => (
            <StepRow key={i} no={i + 1} icon={s.icon}>
              <textarea
                className="mm-textarea"
                aria-label={`Step ${i + 1}`}
                rows={2}
                value={s.text}
                onChange={(e) => setSteps(steps.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                style={{ border: "none", padding: 0, fontSize: 15, resize: "none" }}
              />
              {steps.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove step ${i + 1}`}
                  className="mm-icon-btn"
                  style={{ width: 32, height: 32, color: "var(--faint)" }}
                  onClick={() => setSteps(steps.filter((_, j) => j !== i))}
                >
                  <CloseIcon size={16} strokeWidth={2.4} />
                </button>
              )}
            </StepRow>
          ))}
          <button type="button" className="mm-btn-outline" style={{ flex: "none" }} onClick={() => setSteps([...steps, { text: "", icon: undefined, imageUrl: undefined }])}>
            <PlusIcon size={18} strokeWidth={2.6} />
            Add step
          </button>
        </div>
      ) : (
        <Translation lesson={lesson} lang={lang} />
      )}
      </TabPanel>

      <ErrorBox error={error} />
      <div style={{ flex: 1 }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {lang === "src" && (dirty || lesson.status === "published") && (
          <button type="button" className="mm-btn-primary" disabled={!dirty || !valid || !!busy} onClick={save}>
            {busy === "save" ? (lesson.status === "published" ? "Saving and translating…" : "Saving…") : "Save"}
          </button>
        )}
        {lesson.status === "draft" && !dirty && (
          <button type="button" className="mm-btn-primary" disabled={!!busy} onClick={publish}>
            {busy === "publish" ? "Translating…" : "Publish to workers"}
          </button>
        )}
        <button
          type="button"
          onClick={remove}
          disabled={!!busy}
          style={{ height: 44, border: "none", background: "transparent", color: "var(--chilli-ink)", fontWeight: 800, fontSize: 15, cursor: "pointer" }}
        >
          Delete template
        </button>
      </div>
    </>
  );
}

function StepRow({ no, icon, children }: { no: number; icon?: string; children: ReactNode }) {
  return (
    <div className="mm-card" style={{ flexDirection: "row", gap: 12, alignItems: "center", padding: "10px 14px", borderRadius: 16 }}>
      <span className="mm-step-no">{no}</span>
      {icon && !icon.startsWith("/") && (
        <span aria-hidden="true" style={{ fontSize: 22 }}>
          {icon}
        </span>
      )}
      {children}
    </div>
  );
}

function LangTab({
  selected,
  onClick,
  code,
  label,
  names,
  dark,
}: {
  selected: boolean;
  onClick: () => void;
  code: string;
  label?: string;
  names: string[];
  dark?: boolean;
}) {
  return (
    <button type="button" role="tab" aria-selected={selected} aria-label={`${label ?? code}: ${names.join(", ")}`} onClick={onClick}>
      <span style={{ fontSize: 15, fontWeight: 800 }}>{code}</span>
      <span style={{ display: "flex", marginLeft: 4 }}>
        {names.slice(0, 3).map((n, i) => (
          <span
            key={n + i}
            style={{
              width: 20,
              height: 20,
              borderRadius: 10,
              background: dark ? "var(--soy)" : "var(--avatar)",
              color: dark ? "#fff" : "var(--soy)",
              boxShadow: "0 0 0 2px #fff",
              marginLeft: i ? -5 : 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 9,
              fontWeight: 800,
            }}
          >
            {n.slice(0, 1).toUpperCase()}
          </span>
        ))}
      </span>
    </button>
  );
}

// Facts the AI would not guess. Answers go to POST /answer, which rewrites the lesson as a draft.
function Questions({ lesson }: { lesson: Lesson }) {
  const { api } = useOwner();
  const { busy, error, run } = useAction();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const filled = lesson.questionsForOwner.filter((q) => answers[q]?.trim());

  const send = () =>
    run("answer", () =>
      api(`/api/lessons/${lesson.id}/answer`, {
        method: "POST",
        body: { answers: filled.map((q) => ({ question: q, answer: answers[q].trim() })) },
      }),
    );

  return (
    <div className="mm-note" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <strong>MiaoMiao didn&apos;t guess these. Answer what you can:</strong>
      {lesson.questionsForOwner.map((q) => (
        <label key={q} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 14 }}>{q}</span>
          <input
            className="mm-input"
            style={{ height: 40, fontSize: 15 }}
            value={answers[q] ?? ""}
            onChange={(e) => setAnswers({ ...answers, [q]: e.target.value })}
          />
        </label>
      ))}
      <ErrorBox error={error} />
      <button type="button" className="mm-btn-outline" style={{ flex: "none" }} disabled={!filled.length || !!busy} onClick={send}>
        {busy ? "Rewriting the steps…" : error ? "Try again" : `Update steps with ${filled.length || ""} answer${filled.length === 1 ? "" : "s"}`}
      </button>
      {lesson.status === "published" && filled.length > 0 && (
        <span style={{ fontSize: 12 }}>The lesson goes back to draft. Publish again after checking it.</span>
      )}
    </div>
  );
}

// The lesson as a worker sees it (GET /api/lessons/:id?lang=), with the phone reading it aloud.
function Translation({ lesson, lang }: { lesson: Lesson; lang: Lang }) {
  const { api } = useOwner();
  const { busy, error, run } = useAction();
  const view = useLoad(() => api<SpeakableLesson>(`/api/lessons/${lesson.id}?lang=${lang}`), [lesson.id, lang]);
  const missing = lesson.steps.some((s) => !s.translations[lang]) || !lesson.titleTranslations[lang];
  const translate = (force: boolean) =>
    run("translate", () => api(`/api/lessons/${lesson.id}/translate`, { method: "POST", body: { langs: [lang], force } }));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {view.data && (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }} lang={lang}>
          <span style={{ flex: 1, fontSize: 17, fontWeight: 800 }}>{view.data.title}</span>
          <SpeakButton speak={[view.data.speak, ...view.data.steps.map((s) => s.speak)]} label="whole lesson" size={40} />
        </div>
      )}
      {missing && (
        <span className="mm-note" style={{ fontSize: 14 }}>
          Not translated yet{lesson.status === "draft" ? ". Publishing translates it" : ""}. Workers see English until then.
        </span>
      )}
      {(view.data?.steps ?? []).map((s) => {
        const translated = !!lesson.steps.find((x) => x.stepNo === s.stepNo)?.translations[lang];
        return (
          <StepRow key={s.stepNo} no={s.stepNo} icon={s.icon}>
            <span lang={translated ? lang : "en"} style={{ flex: 1, fontSize: 15, lineHeight: 1.4, color: translated ? undefined : "var(--faint)" }}>
              {s.text}
            </span>
            <SpeakButton speak={s.speak} label={`step ${s.stepNo}`} size={36} />
          </StepRow>
        );
      })}
      {view.loading && <Loading />}
      <ErrorBox error={error ?? view.error} />
      <button type="button" className="mm-btn-outline" style={{ flex: "none" }} disabled={!!busy} onClick={() => translate(!missing)}>
        {busy ? "Translating…" : missing ? "Translate now" : "Redo translation"}
      </button>
    </div>
  );
}
