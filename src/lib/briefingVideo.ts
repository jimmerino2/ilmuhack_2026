import { ApiError, notFound } from "./api";
import { createPerfectCorpVideo, getPerfectCorpVideo, perfectCorpVideoEnabled } from "./ai/perfectCorpVideo";
import { requireLesson } from "./lessons";
import { getStallFile } from "./stall";
import * as store from "./store";
import type { Briefing, BriefingVideoTask } from "@/types";

function getBriefingOrThrow(briefing: Briefing | undefined): Briefing {
  if (!briefing) throw notFound("Briefing");
  return briefing;
}

function publicTask(briefing: Briefing, videoUrl?: string, mock = false) {
  return {
    briefingId: briefing.id,
    date: briefing.date,
    lessonId: briefing.lessonId,
    taskId: briefing.video?.taskId ?? null,
    taskStatus: briefing.video?.status ?? "mock",
    videoUrl: videoUrl ?? null,
    mock,
  };
}

export async function createBriefingVideo(briefingId: string, force = false) {
  const briefing = getBriefingOrThrow(await store.getById("briefings", briefingId));
  if (briefing.video && !force) return pollBriefingVideo(briefingId);

  const [lesson, stall] = await Promise.all([
    requireLesson(briefing.lessonId),
    getStallFile(),
  ]);
  if (lesson.status !== "published") {
    throw new ApiError("CONFLICT", "The briefing lesson must be published before generating its video", 409);
  }
  if (!perfectCorpVideoEnabled()) {
    if (briefing.video) throw new ApiError("AI_ERROR", "PERFECTCORP_API_KEY is required to replace this video task", 503);
    return publicTask(briefing, undefined, true);
  }
  const taskId = await createPerfectCorpVideo(lesson, stall);
  const video: BriefingVideoTask = {
    provider: "perfectcorp",
    taskId,
    status: "running",
    requestedAt: new Date().toISOString(),
  };
  const saved = await store.update("briefings", briefing.id, { video });
  if (!saved) throw notFound("Briefing");
  return publicTask(saved);
}

export async function pollBriefingVideo(briefingId: string) {
  const briefing = getBriefingOrThrow(await store.getById("briefings", briefingId));
  if (!briefing.video) throw notFound("Video task");
  if (!perfectCorpVideoEnabled()) {
    throw new ApiError("AI_ERROR", "PERFECTCORP_API_KEY is required to check this video task", 503);
  }

  const result = await getPerfectCorpVideo(briefing.video.taskId);
  const video: BriefingVideoTask = { ...briefing.video, status: result.status };
  const saved = await store.update("briefings", briefing.id, { video });
  if (!saved) throw notFound("Briefing");
  return publicTask(saved, result.videoUrl);
}
