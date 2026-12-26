// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

const { connect, createClient, environment } = vi.hoisted(() => {
  const connect = vi.fn(async () => undefined);
  const createClient = vi.fn(() => ({ connect, on: vi.fn(), sendCommand: vi.fn(async () => "OK"), isReady: true }));
  return { connect, createClient, environment: { REDIS_URL: "redis://test.invalid" } };
});
vi.mock("redis", () => ({ createClient }));
vi.mock("../config/env", () => ({ validateEnv: () => environment }));
vi.mock("../logger", () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.clearAllMocks();
  environment.REDIS_URL = "redis://test.invalid";
});

describe("shared HTTP rate limiter", () => {
  it("leaves the worker import idle and connects once for multiple HTTP consumers", async () => {
    vi.stubEnv("NODE_ENV", "production");
    // The worker reaches this module indirectly when it checks an older job agreement.
    await import("../utils/siteLinkEmailLimit");
    const redis = await import("../utils/rate-limit-redis");
    expect(createClient).not.toHaveBeenCalled();
    expect(redis.isRedisCommandReady()).toBe(false);
    expect(redis.createRateLimitRedisStore("rl:first:")).toBeDefined();
    expect(redis.createRateLimitRedisStore("rl:second:")).toBeDefined();
    expect(redis.getRateLimitRedisClient()).toBe(redis.getRateLimitRedisClient());
    expect(redis.isRedisCommandReady()).toBe(true);
    expect(createClient).toHaveBeenCalledOnce();
    expect(connect).toHaveBeenCalledOnce();
  });

  it("leaves the single-instance web fallback intact without a URL", async () => {
    vi.stubEnv("NODE_ENV", "production");
    environment.REDIS_URL = "";
    const redis = await import("../utils/rate-limit-redis");
    expect(redis.getRateLimitRedisClient()).toBeNull();
    expect(redis.createRateLimitRedisStore("rl:test:")).toBeUndefined();
    expect(connect).not.toHaveBeenCalled();
  });
});
