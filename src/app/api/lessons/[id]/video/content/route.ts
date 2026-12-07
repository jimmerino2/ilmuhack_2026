import { z } from "zod";
import { parseQuery, route } from "@/lib/api";
import { lessonVideoFile } from "@/lib/lessonVideo";

export const maxDuration = 30;

const query = z.object({
  v: z.string().optional(), // job id: a new video gets a new URL, so the long cache is safe
  demo: z.string().optional(),
});

// Public like /api/audio: it is opened in an <iframe>/<video>, which can't send the owner header.
// Answers Range requests: iPhone Safari won't play an MP4 without 206 responses.
export const GET = route(async (req, ctx) => {
  const { v } = parseQuery(req, query);
  const { id } = await ctx.params;
  const mp4 = await lessonVideoFile(id, v);
  const headers: Record<string, string> = {
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": v ? "public, max-age=31536000, immutable" : "no-store",
  };
  const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    const size = mp4.length;
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(end, size - 1);
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const part = mp4.subarray(start, end + 1);
    return new Response(new Uint8Array(part), {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(part.length) },
    });
  }
  return new Response(new Uint8Array(mp4), { headers: { ...headers, "Content-Length": String(mp4.length) } });
});
