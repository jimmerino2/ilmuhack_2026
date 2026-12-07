import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { DEMO_KEY, isDemo, isDemoRequest, runAsDemo } from "./demo";
import { StoreConfigError, StoreConflictError } from "./store";
import type { ApiFailure, ApiSuccess, ErrorCode } from "@/types";

export function ok<T>(data: T, init?: ResponseInit): NextResponse<ApiSuccess<T>> {
  return NextResponse.json({ ok: true as const, data }, init);
}

export function fail(
  code: ErrorCode,
  message: string,
  status: number,
): NextResponse<ApiFailure> {
  return NextResponse.json({ ok: false as const, error: { code, message } }, { status });
}

// Thrown by lib code; `route()` turns it into fail().
export class ApiError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new ApiError("NOT_FOUND", `${what} not found`, 404);
export const validation = (msg: string) => new ApiError("VALIDATION", msg, 400);

// Constant-time compare. An unset secret never matches, so a missing env var
// can't leave an endpoint open.
export function secretMatches(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const unauthorized = () => fail("UNAUTHORIZED", "Unauthorized", 401);

// Guards return a Response to send back, or null when the request is allowed:
//   const denied = requireOwner(req); if (denied) return denied;
export const ownerKey = (): string => process.env.OWNER_TOKEN || "1234";

export function requireOwner(req: Request): Response | null {
  const given = req.headers.get("x-owner-token");
  // The demo key is only accepted inside the sandbox, so it can never reach real data.
  const allowed = given === DEMO_KEY ? isDemo() : secretMatches(given, ownerKey());
  return allowed ? null : unauthorized();
}

export function requireCron(req: Request): Response | null {
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
  return secretMatches(bearer, process.env.CRON_SECRET) ? null : unauthorized();
}

export function isOwner(req: Request): boolean {
  return requireOwner(req) === null;
}
export function isCron(req: Request): boolean {
  return requireCron(req) === null;
}

// For endpoints shared by the owner and the cron job (briefings/generate).
export function requireOwnerOrCron(req: Request): Response | null {
  return isOwner(req) || isCron(req) ? null : unauthorized();
}

// Parse a JSON body with zod. Empty bodies are treated as {} so optional-body POSTs work.
export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  const text = await req.text();
  let raw: unknown = {};
  if (text.trim()) {
    try {
      raw = JSON.parse(text);
    } catch {
      throw validation("Body is not valid JSON");
    }
  }
  return schema.parse(raw);
}

export function parseQuery<T>(req: Request, schema: ZodType<T>): T {
  const params = Object.fromEntries(new URL(req.url).searchParams);
  return schema.parse(params);
}

type Ctx = { params: Promise<Record<string, string>> };

// Wraps a handler so thrown ZodError / ApiError become the §1 error envelope.
export function route(
  handler: (req: Request, ctx: Ctx) => Promise<Response>,
): (req: Request, ctx: Ctx) => Promise<Response> {
  const guarded = async (req: Request, ctx: Ctx) => {
    try {
      return await handler(req, ctx);
    } catch (e) {
      // Next.js control-flow errors (e.g. "bail out of prerendering") carry a digest and must pass through.
      if (typeof e === "object" && e !== null && "digest" in e) throw e;
      if (e instanceof ApiError) return fail(e.code, e.message, e.status);
      if (e instanceof ZodError) {
        const msg = e.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
        return fail("VALIDATION", msg, 400);
      }
      if (e instanceof StoreConflictError) return fail("CONFLICT", e.message, 409);
      if (e instanceof StoreConfigError) {
        console.error("[store]", e.message);
        return fail("INTERNAL", e.message, 500);
      }
      console.error("[api] unhandled", e);
      return fail("INTERNAL", "Internal error", 500);
    }
  };
  return (req, ctx) => (isDemoRequest(req) ? runAsDemo(() => guarded(req, ctx)) : guarded(req, ctx));
}
