import { describe, expect, it } from "vitest";
import { sendableVideoPath } from "./lessonVideo";
import { stepsHash } from "./ai/video";
import type { LessonVideo } from "@/types";

const steps = [{ stepNo: 1, text: "Wear your gloves during prep.", translations: {} }];
const video = (over: Partial<LessonVideo> = {}): LessonVideo => ({
  jobId: "job-1", status: "completed", seconds: 6, stepsHash: stepsHash(steps), createdAt: "2026-12-08T00:00:00Z", ...over,
});

describe("sendableVideoPath", () => {
  it("returns the content path for a finished video that matches the steps", () => {
    expect(sendableVideoPath({ id: "l_veg_prep", steps, video: video() })).toBe("/api/lessons/l_veg_prep/video/content?v=job-1");
  });
  it("skips missing, unfinished and stale videos", () => {
    expect(sendableVideoPath({ id: "l", steps })).toBeNull();
    expect(sendableVideoPath({ id: "l", steps, video: video({ status: "in_progress" }) })).toBeNull();
    expect(sendableVideoPath({ id: "l", steps, video: video({ stepsHash: "old" }) })).toBeNull();
  });
});
