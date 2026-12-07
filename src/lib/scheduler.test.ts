import { describe, expect, it } from "vitest";
import { pickLesson, type SchedulerContext } from "./scheduler";
import { mistakeTypes, starterLessons } from "./static";
import type { Briefing, Lesson, Mistake, Worker } from "@/types";

const worker: Worker = {
  id: "w1", name: "Ali", phone: "60100000001", language: "bn",
  startDate: "2026-11-01", optedIn: true, active: true,
};
const lesson = (id: string, extra: Partial<Lesson> = {}): Lesson => ({
  id, title: id, titleTranslations: {}, category: "other", sourceText: "",
  status: "published", isStarter: false, steps: [], questionsForOwner: [],
  createdAt: `2026-12-01T00:00:0${id.length % 10}Z`, ...extra,
});
const briefing = (b: Partial<Briefing> & Pick<Briefing, "date" | "lessonId">): Briefing => ({
  id: `b_${b.date}`, token: "t", workerId: "w1", reason: "rotation", ...b,
});
const mistake = (extra: Partial<Mistake> = {}): Mistake => ({
  id: "m1", workerId: "w1", mistakeTypeId: "wrong_customer", note: "", source: "app",
  loggedAt: "2026-12-07T10:00:00Z", date: "2026-12-07", confirmed: true, ...extra,
});

const base: SchedulerContext = {
  today: "2026-12-08",
  lessons: [lesson("l_a"), lesson("l_bb"), lesson("l_ccc"), lesson("l_cup", { isStarter: true, starterOrder: 2 }), lesson("l_hyg", { isStarter: true, starterOrder: 1 })],
  pins: [], mistakes: [], briefings: [],
  mistakeTypes: [{ id: "wrong_customer", category: "serving", lessonId: "l_cup" }],
};

describe("pickLesson", () => {
  it("2. the owner's newest published lesson of that type beats the built-in one", () => {
    const own = (id: string, createdAt: string, extra: Partial<Lesson> = {}) =>
      lesson(id, { category: "serving", createdAt, ...extra });
    const ctx = {
      ...base,
      lessons: [
        ...base.lessons,
        own("l_old", "2026-12-02T00:00:00Z"),
        own("l_new", "2026-12-03T00:00:00Z"),
        own("l_draft", "2026-12-04T00:00:00Z", { status: "draft" }),
      ],
      mistakes: [mistake()],
    };
    expect(pickLesson(worker, ctx)).toEqual({ lessonId: "l_new", reason: "mistake" });
  });

  it("1. pin covering today wins over everything", () => {
    const ctx = {
      ...base,
      pins: [{ id: "p", lessonId: "l_a", dateFrom: "2026-12-08", dateTo: "2026-12-09" }],
      mistakes: [mistake()],
    };
    expect(pickLesson(worker, ctx)).toEqual({ lessonId: "l_a", reason: "pin" });
  });

  it("1. several pins: a worker whose need is pinned gets it", () => {
    const ctx = {
      ...base,
      pins: [
        { id: "p1", lessonId: "l_a", dateFrom: "2026-12-08", dateTo: "2026-12-08" },
        { id: "p2", lessonId: "l_cup", dateFrom: "2026-12-08", dateTo: "2026-12-08" },
      ],
      mistakes: [mistake()],
    };
    expect(pickLesson(worker, ctx)).toEqual({ lessonId: "l_cup", reason: "pin" });
  });

  it("1. several pins: otherwise the pinned lesson seen longest ago", () => {
    const ctx = {
      ...base,
      lessons: base.lessons.filter((l) => !l.isStarter),
      pins: [
        { id: "p1", lessonId: "l_a", dateFrom: "2026-12-08", dateTo: "2026-12-08" },
        { id: "p2", lessonId: "l_bb", dateFrom: "2026-12-08", dateTo: "2026-12-08" },
      ],
      briefings: [
        briefing({ date: "2026-12-06", lessonId: "l_a" }),
        briefing({ date: "2026-12-07", lessonId: "l_bb" }),
        briefing({ date: "2026-12-05", lessonId: "l_ccc" }),
      ],
    };
    expect(pickLesson(worker, ctx)).toEqual({ lessonId: "l_a", reason: "pin" });
  });

  it("1. several pins: ties are shared out across workers", () => {
    const ctx = {
      ...base,
      lessons: base.lessons.filter((l) => !l.isStarter),
      pins: [
        { id: "p1", lessonId: "l_a", dateFrom: "2026-12-08", dateTo: "2026-12-08", createdAt: "2026-12-07T01:00:00Z" },
        { id: "p2", lessonId: "l_bb", dateFrom: "2026-12-08", dateTo: "2026-12-08", createdAt: "2026-12-07T02:00:00Z" },
      ],
      // Another worker already got the newest pin today.
      briefings: [briefing({ id: "w2:2026-12-08", workerId: "w2", date: "2026-12-08", lessonId: "l_bb" })],
    };
    expect(pickLesson(worker, ctx)).toEqual({ lessonId: "l_a", reason: "pin" });
  });

  it("1. ignores pins outside today's range", () => {
    const ctx = { ...base, pins: [{ id: "p", lessonId: "l_a", dateFrom: "2026-12-09", dateTo: "2026-12-10" }] };
    expect(pickLesson(worker, ctx)?.reason).not.toBe("pin");
  });

  it("2. confirmed mistake yesterday picks the mistake type's lesson", () => {
    expect(pickLesson(worker, { ...base, mistakes: [mistake()] })).toEqual({ lessonId: "l_cup", reason: "mistake" });
  });

  it("2. a mistake since the last briefing counts", () => {
    const ctx = {
      ...base,
      today: "2026-12-10",
      briefings: [briefing({ date: "2026-12-06", lessonId: "l_a" })],
      mistakes: [mistake({ date: "2026-12-07" })],
    };
    expect(pickLesson(worker, ctx)?.reason).toBe("mistake");
  });

  it("2. ignores unconfirmed, other workers' and already-briefed mistakes", () => {
    const ctx = {
      ...base,
      briefings: [briefing({ date: "2026-12-07", lessonId: "l_a" })],
      mistakes: [
        mistake({ confirmed: false }),
        mistake({ workerId: "w2" }),
        mistake({ date: "2026-12-06" }),
      ],
    };
    expect(pickLesson(worker, ctx)?.reason).not.toBe("mistake");
  });

  it("3. last briefing 'don't understand' repeats the same lesson", () => {
    const ctx = { ...base, briefings: [briefing({ date: "2026-12-07", lessonId: "l_bb", understood: false })] };
    expect(pickLesson(worker, ctx)).toEqual({ lessonId: "l_bb", reason: "dont_understand" });
  });

  it("3. only the most recent briefing counts", () => {
    const ctx = {
      ...base,
      briefings: [
        briefing({ date: "2026-12-06", lessonId: "l_bb", understood: false }),
        briefing({ date: "2026-12-07", lessonId: "l_a", understood: true }),
      ],
    };
    expect(pickLesson(worker, ctx)?.reason).not.toBe("dont_understand");
  });

  it("4. new worker gets the next starter lesson they haven't completed", () => {
    const newbie = { ...worker, startDate: "2026-12-05" };
    const ctx = { ...base, briefings: [briefing({ date: "2026-12-06", lessonId: "l_hyg", completedAt: "x", understood: true })] };
    expect(pickLesson(newbie, ctx)).toEqual({ lessonId: "l_cup", reason: "starter" });
  });

  it("4. starts at starterOrder 1 and stops after 7 days", () => {
    expect(pickLesson({ ...worker, startDate: "2026-12-08" }, base)).toEqual({ lessonId: "l_hyg", reason: "starter" });
    expect(pickLesson({ ...worker, startDate: "2026-12-01" }, base)?.reason).toBe("rotation");
  });

  it("5. rotation prefers never-seen lessons", () => {
    const ctx = { ...base, briefings: [briefing({ date: "2026-12-07", lessonId: "l_a" })] };
    const pick = pickLesson(worker, ctx);
    expect(pick?.reason).toBe("rotation");
    expect(pick?.lessonId).not.toBe("l_a");
  });

  it("5. rotation picks the lesson seen longest ago when all were seen", () => {
    const ctx: SchedulerContext = {
      ...base,
      lessons: [lesson("l_a"), lesson("l_bb")],
      briefings: [
        briefing({ date: "2026-12-05", lessonId: "l_bb" }),
        briefing({ date: "2026-12-07", lessonId: "l_a" }),
      ],
    };
    expect(pickLesson(worker, ctx)).toEqual({ lessonId: "l_bb", reason: "rotation" });
  });

  it("never picks drafts, and returns null with no published lessons", () => {
    const ctx = { ...base, lessons: [lesson("l_d", { status: "draft" })] };
    expect(pickLesson(worker, ctx)).toBeNull();
  });

  it("2. a confirmed wrong_dish mistake yesterday picks the look-alike dishes lesson", () => {
    const ctx: SchedulerContext = {
      ...base,
      lessons: starterLessons,
      mistakes: [mistake({ mistakeTypeId: "wrong_dish" })],
      mistakeTypes,
    };
    expect(pickLesson(worker, ctx)).toEqual({ lessonId: "l_lookalike", reason: "mistake" });
  });

  it("2. wrong_customer and wrong_price still map to l_cup_clip", () => {
    for (const mistakeTypeId of ["wrong_customer", "wrong_price"]) {
      const ctx: SchedulerContext = { ...base, lessons: starterLessons, mistakes: [mistake({ mistakeTypeId })], mistakeTypes };
      expect(pickLesson(worker, ctx)?.lessonId).toBe("l_cup_clip");
    }
  });
});
