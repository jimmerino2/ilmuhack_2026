"use client";

import Link from "next/link";
import { TabPanel, Tabs } from "@/components/Tabs";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { SpeakButton } from "@/components/SpeakButton";
import { Cat } from "@/components/Cat";
import { BackIcon, CategoryTile, CATEGORY_STYLE, TrashIcon } from "@/components/icons";
import { MicButton } from "@/components/owner/MicButton";
import { VideoCard } from "@/components/owner/VideoCard";
import { useAction, useLoad, useOwner } from "@/components/owner/OwnerProvider";
import { ErrorBox, Loading, Pill, type Lesson, type StallData, type WorkerWithStatus } from "@/components/owner/ui";
import type { SpeakableLesson } from "@/lib/speech";
import type { Lang } from "@/types";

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
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  const active = workers.filter((w) => w.active);
  const langs = [...new Set(active.map((w) => w.language))].filter((l) => l !== "en");
  const langInfo = (code: string) => stall.languages.find((l) => l.code === code);
  const mistake = stall.mistakeTypes.find((m) => m.id === lesson.mistakeTypeId);
  const dirty = title.trim() !== lesson.title;
  const valid = title.trim();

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
        body: { title: title.trim() },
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
          {lesson.steps.map((step) => (
            <StepRow key={step.stepNo} no={step.stepNo} icon={step.icon}>
              <span style={{ flex: 1, fontSize: 15, lineHeight: 1.4 }}>{step.text}</span>
            </StepRow>
          ))}
        </div>
      ) : (
        <Translation lesson={lesson} lang={lang} />
      )}
      </TabPanel>

      {/* Always below the steps. Steps are not typed over: this is how a wrong one gets fixed. */}
      <Reply lesson={lesson} />
      <VideoCard lessonId={lesson.id} published={lesson.status === "published"} />

      <ErrorBox error={error} />
      <div style={{ flex: 1 }} />
      <div className="mm-btn-row" style={{ justifyContent: "flex-end" }}>
        {lang === "src" && (dirty || lesson.status === "published") && (
          <button type="button" className="mm-btn-primary" disabled={!dirty || !valid || !!busy} onClick={save}>
            {busy === "save" ? (lesson.status === "published" ? "Saving and translating…" : "Saving…") : "Save"}
          </button>
        )}
        {lesson.status === "draft" && !dirty && (
          <button type="button" className="mm-btn-primary" disabled={!!busy} onClick={publish}>
            {busy === "publish" ? "Translating…" : "Publish"}
          </button>
        )}
        <button type="button" className="mm-link-btn danger" aria-label="Delete template" title="Delete template" disabled={!!busy} onClick={remove}>
          <TrashIcon size={22} />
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

// One spoken or typed reply covers every question the AI would not guess, or asks for a change.
// POST /answer rewrites the lesson as a draft.
function Reply({ lesson }: { lesson: Lesson }) {
  const { api } = useOwner();
  const { busy, error, run } = useAction();
  const [reply, setReply] = useState("");
  const questions = lesson.questionsForOwner;

  const send = () => run("answer", () => api(`/api/lessons/${lesson.id}/answer`, { method: "POST", body: { reply: reply.trim() } }));

  return (
    <div className="mm-note" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <strong>{questions.length ? "Answer all at once:" : "Something to change?"}</strong>
      {questions.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.5 }}>
          {questions.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ul>
      )}
      <MicButton onText={(said) => setReply((t) => (t.trim() ? `${t.trim()} ${said}` : said))} />
      <textarea
        className="mm-textarea"
        rows={2}
        aria-label={questions.length ? "Your answers" : "What to change"}
        placeholder="Speak, or type here."
        value={reply}
        onChange={(e) => setReply(e.target.value)}
      />
      <ErrorBox error={error} />
      <button type="button" className="mm-btn-outline" style={{ flex: "none" }} disabled={!reply.trim() || !!busy} onClick={send}>
        {busy ? "Rewriting the steps…" : "Update steps"}
      </button>
      {lesson.status === "published" && reply.trim() && (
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
