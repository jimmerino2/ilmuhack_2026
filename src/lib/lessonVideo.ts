// Briefing video for a lesson: start a job, advance it on each status poll, keep the MP4 in the store.
// The client polls GET /api/lessons/:id/video; there is no background worker (Vercel has none).
import * as store from "./store";
import { ApiError } from "./api";
import { isDemo } from "./demo";
import { requireLesson } from "./lessons";
import { downloadVideo, getVideoJob, jobError, startVideo, stepsHash, videoPrompt, videoSeconds } from "./ai/video";
import type { Lesson, LessonVideo } from "@/types";

export const videoBlob = (jobId: string) => `video-${jobId.replace(/[^A-Za-z0-9_-]/g, "")}.mp4`;

export interface VideoStatus {
  video: LessonVideo | null;
  matchesSteps: boolean; // made from the lesson's current step texts
  url: string | null; // the MP4, once stored
}

const contentPath = (lessonId: string, jobId: string) =>
  `/api/lessons/${encodeURIComponent(lessonId)}/video/content?v=${encodeURIComponent(jobId)}${isDemo() ? "&demo=1" : ""}`;

function statusOf(lesson: Lesson, video: LessonVideo | undefined): VideoStatus {
  return {
    video: video ?? null,
    matchesSteps: !!video && video.stepsHash === stepsHash(lesson.steps),
    url: video?.status === "completed" ? contentPath(lesson.id, video.jobId) : null,
  };
}

// The video path to send a worker, or null. Only a finished video made from the lesson's current
// steps: a stale one could show an old order or a removed step.
export function sendableVideoPath(lesson: Pick<Lesson, "id" | "steps" | "video">): string | null {
  const v = lesson.video;
  if (!v || v.status !== "completed" || v.stepsHash !== stepsHash(lesson.steps)) return null;
  return contentPath(lesson.id, v.jobId);
}

// Only the job this record still points at may be written, so a stale poll can't overwrite a newer job.
const saveVideo = (lessonId: string, video: LessonVideo, jobId: string) =>
  store.update("lessons", lessonId, { video: { ...video, $if: { jobId } } as LessonVideo }, { mergeKeys: ["video"] });

export async function startLessonVideo(id: string): Promise<VideoStatus> {
  const lesson = await requireLesson(id);
  // Workers only ever see published steps; a draft may still hold unanswered questions.
  if (lesson.status !== "published") throw new ApiError("VALIDATION", "Publish the lesson before making its video.", 400);
  if (!lesson.steps.length) throw new ApiError("VALIDATION", "The lesson has no steps.", 400);
  const busy = lesson.video && (lesson.video.status === "queued" || lesson.video.status === "in_progress");
  if (busy) return refreshLessonVideo(id); // one paid job at a time

  const seconds = videoSeconds(lesson.steps.length);
  const job = await startVideo(videoPrompt(lesson.title, lesson.steps), seconds);
  const video: LessonVideo = {
    jobId: job.id,
    status: job.status,
    progress: job.progress ?? 0,
    seconds,
    stepsHash: stepsHash(lesson.steps),
    createdAt: new Date().toISOString(),
  };
  const saved = await store.update("lessons", id, { video });
  const old = lesson.video;
  if (old?.status === "completed") await store.removeBlob(videoBlob(old.jobId)).catch(() => undefined);
  return statusOf(saved ?? lesson, video);
}

// Polls the gateway while the job runs; on completion downloads the MP4 into the store once.
export async function refreshLessonVideo(id: string): Promise<VideoStatus> {
  const lesson = await requireLesson(id);
  const v = lesson.video;
  if (!v || v.status === "completed" || v.status === "failed") return statusOf(lesson, v);

  const job = await getVideoJob(v.jobId);
  let next: LessonVideo = { ...v, status: job.status, progress: job.progress ?? v.progress };
  if (job.status === "completed") {
    await store.putBlob(videoBlob(v.jobId), await downloadVideo(v.jobId));
    next = { ...next, progress: 100, completedAt: new Date().toISOString() };
  } else if (job.status === "failed") {
    next = { ...next, error: jobError(job) };
  }
  const saved = await saveVideo(id, next, v.jobId);
  return statusOf(saved ?? lesson, saved?.video ?? next);
}

export async function lessonVideoFile(id: string, jobId?: string): Promise<Buffer> {
  const lesson = await requireLesson(id);
  const v = lesson.video;
  const wanted = jobId ?? v?.jobId;
  // Only the lesson's current video is served, so old job ids can't be probed.
  if (!v || v.status !== "completed" || wanted !== v.jobId) throw new ApiError("NOT_FOUND", "Video not found", 404);
  const mp4 = await store.getBlob(videoBlob(v.jobId));
  if (!mp4) throw new ApiError("NOT_FOUND", "Video not found", 404);
  return mp4;
}
