import { ok, requireOwner, route } from "@/lib/api";
import { refreshLessonVideo, startLessonVideo } from "@/lib/lessonVideo";

// Starting the job and downloading the finished MP4 can each take several seconds.
export const maxDuration = 60;

// Status. While the job runs, each call polls the video service once; the page polls every few seconds.
export const GET = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await refreshLessonVideo(id));
});

// Starts a new video from the published steps (replaces the old one when it finishes).
export const POST = route(async (req, ctx) => {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return ok(await startLessonVideo(id));
});
