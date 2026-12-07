import { afterEach, describe, expect, it, vi } from "vitest";
import { requireOwner, route, ok } from "./api";
import { redisKey } from "./store";
import { isLive } from "./whatsapp";
import { runAsDemo } from "./demo";

afterEach(() => vi.unstubAllEnvs());

const handler = route(async (req) => requireOwner(req) ?? ok({ key: redisKey("workers", {}), live: isLive() }));
const call = async (key: string) => {
  const res = await handler(new Request("http://x/api/workers", { headers: { "x-owner-token": key } }), {
    params: Promise.resolve({}),
  });
  return { status: res.status, body: await res.json() };
};

describe("demo sandbox", () => {
  it("keeps the demo key away from real data and WhatsApp", async () => {
    vi.stubEnv("OWNER_TOKEN", "real");
    vi.stubEnv("WA_TOKEN", "t");
    vi.stubEnv("WA_PHONE_NUMBER_ID", "1");
    expect((await call("demo")).body.data).toEqual({ key: "prod-demo:workers", live: false });
    expect((await call("real")).body.data).toEqual({ key: "prod:workers", live: true });
  });

  it("rejects the demo key outside the sandbox", () => {
    const req = new Request("http://x", { headers: { "x-owner-token": "demo" } });
    expect(requireOwner(req)?.status).toBe(401);
    expect(runAsDemo(() => requireOwner(req))).toBeNull();
  });

  it("falls back to 1234 when OWNER_TOKEN is unset", async () => {
    vi.stubEnv("OWNER_TOKEN", "");
    expect((await call("1234")).status).toBe(200);
  });
});
