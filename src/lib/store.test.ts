import { describe, expect, it } from "vitest";
import { redisConfig } from "./store";

describe("redisConfig", () => {
  it("prefers the UPSTASH_* pair", () => {
    expect(
      redisConfig({
        UPSTASH_REDIS_REST_URL: "https://a", UPSTASH_REDIS_REST_TOKEN: "ta",
        KV_REST_API_URL: "https://b", KV_REST_API_TOKEN: "tb",
      }),
    ).toEqual({ url: "https://a", token: "ta" });
  });
  it("falls back to the KV_* pair from Vercel's integration", () => {
    expect(redisConfig({ KV_REST_API_URL: "https://b", KV_REST_API_TOKEN: "tb" })).toEqual({ url: "https://b", token: "tb" });
  });
  it("never mixes a URL from one pair with a token from the other", () => {
    expect(redisConfig({ UPSTASH_REDIS_REST_URL: "https://a", KV_REST_API_URL: "https://b", KV_REST_API_TOKEN: "tb" }))
      .toEqual({ url: "https://b", token: "tb" });
  });
  it("treats blank values as unset", () => {
    expect(() => redisConfig({ UPSTASH_REDIS_REST_URL: " ", UPSTASH_REDIS_REST_TOKEN: "" })).toThrow(/KV_REST_API_URL/);
  });
  it("fails with a message naming both pairs when nothing is set", () => {
    expect(() => redisConfig({})).toThrow(/UPSTASH_REDIS_REST_URL.*KV_REST_API_URL/);
  });
});
