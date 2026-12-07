// The demo account (for judges) is a sandbox: its own store namespace and no WhatsApp sends.
// The request's context carries that choice, so no business logic has to pass a flag around.
import { AsyncLocalStorage } from "node:async_hooks";

// Public on purpose: it only ever opens the sandbox.
export const DEMO_KEY = "demo";
export const DEMO_TOKEN_PREFIX = "demo_";

const context = new AsyncLocalStorage<true>();

export const isDemo = (): boolean => context.getStore() === true;
export const runAsDemo = <T>(fn: () => T): T => context.run(true, fn);

// Worker pages and audio send no owner header, so their URLs mark them as demo.
export function isDemoRequest(req: Request): boolean {
  if (req.headers.get("x-owner-token") === DEMO_KEY) return true;
  const { pathname, searchParams } = new URL(req.url);
  if (pathname.startsWith(`/api/b/${DEMO_TOKEN_PREFIX}`)) return true;
  const publicMedia = pathname === "/api/audio" || /^\/api\/lessons\/[^/]+\/video\/content$/.test(pathname);
  return publicMedia && searchParams.get("demo") === "1";
}
