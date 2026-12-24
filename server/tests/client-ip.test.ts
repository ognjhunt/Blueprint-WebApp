// @vitest-environment node
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import express, { type Request } from "express";
import rateLimit from "express-rate-limit";
import { afterEach, describe, expect, it } from "vitest";
import {
  clientIp,
  clientIpHash,
  clientIpRateLimitKey,
  describeClientIpResolution,
  pinClientIp,
  resolveClientIpConfig,
  trustProxySetting,
  type ClientIpConfig,
} from "../utils/clientIp";
import { isCloudflareAddress } from "../utils/cloudflareNetworks";

/** A request run through Express's real req.ip getter with a synthetic socket. */
function request(
  hops: number,
  remoteAddress: string | undefined,
  headers: Record<string, string> = {},
): Request {
  const app = express();
  app.set("trust proxy", trustProxySetting({ trustProxyHops: hops, trustCfConnectingIp: false }));
  return Object.assign(Object.create(express.request), {
    app,
    socket: { remoteAddress },
    headers,
  }) as Request;
}

const cfg = (trustProxyHops: number, trustCfConnectingIp = false): ClientIpConfig => ({
  trustProxyHops,
  trustCfConnectingIp,
});

describe("resolveClientIpConfig", () => {
  it("defaults to one trusted hop in production and none elsewhere", () => {
    expect(resolveClientIpConfig({ NODE_ENV: "production" })).toEqual(cfg(1));
    expect(resolveClientIpConfig({ NODE_ENV: "development" })).toEqual(cfg(0));
    expect(resolveClientIpConfig({})).toEqual(cfg(0));
  });

  it("takes an explicit hop count from BLUEPRINT_TRUST_PROXY_HOPS", () => {
    expect(resolveClientIpConfig({ NODE_ENV: "production", BLUEPRINT_TRUST_PROXY_HOPS: "2" })).toEqual(cfg(2));
    expect(resolveClientIpConfig({ NODE_ENV: "production", BLUEPRINT_TRUST_PROXY_HOPS: "0" })).toEqual(cfg(0));
  });

  it.each(["abc", "-1", "1.5", "true", "9"])("keeps the default and reports an unusable value %s", (value) => {
    expect(resolveClientIpConfig({ NODE_ENV: "production", BLUEPRINT_TRUST_PROXY_HOPS: value })).toEqual({
      ...cfg(1),
      invalidHopsValue: value,
    });
  });

  it("honours CF-Connecting-IP only when explicitly set to 1", () => {
    expect(resolveClientIpConfig({ NODE_ENV: "production", BLUEPRINT_TRUST_CF_CONNECTING_IP: "1" }).trustCfConnectingIp).toBe(true);
    expect(resolveClientIpConfig({ NODE_ENV: "production", BLUEPRINT_TRUST_CF_CONNECTING_IP: "true" }).trustCfConnectingIp).toBe(false);
  });

  it("maps zero hops to Express's 'trust nothing'", () => {
    expect(trustProxySetting(cfg(0))).toBe(false);
    expect(trustProxySetting(cfg(2))).toBe(2);
  });
});

describe("clientIp", () => {
  it("takes the address the single trusted proxy saw, not a forged farther entry", () => {
    const req = request(1, "10.1.2.3", { "x-forwarded-for": "203.0.113.99, 198.51.100.7" });
    expect(clientIp(req, cfg(1))).toBe("198.51.100.7");
  });

  it("walks two hops when Cloudflare sits in front of Render", () => {
    // visitor -> Cloudflare edge (172.70.x) -> Render proxy -> app
    const req = request(2, "10.1.2.3", { "x-forwarded-for": "198.51.100.7, 172.70.1.1" });
    expect(clientIp(req, cfg(2))).toBe("198.51.100.7");
    // With only one hop trusted, the same chain resolves to the Cloudflare edge:
    // the failure the hop setting exists to prevent.
    expect(clientIp(request(1, "10.1.2.3", { "x-forwarded-for": "198.51.100.7, 172.70.1.1" }), cfg(1))).toBe("172.70.1.1");
  });

  it("ignores X-Forwarded-For entirely when no proxy is trusted", () => {
    const req = request(0, "198.51.100.7", { "x-forwarded-for": "203.0.113.99" });
    expect(clientIp(req, cfg(0))).toBe("198.51.100.7");
  });

  it("reads CF-Connecting-IP only when opted in, behind a trusted proxy, and only if it is an address", () => {
    const headers = { "x-forwarded-for": "172.70.1.1", "cf-connecting-ip": "198.51.100.7" };
    expect(clientIp(request(1, "10.1.2.3", headers), cfg(1, true))).toBe("198.51.100.7");
    expect(clientIp(request(1, "10.1.2.3", headers), cfg(1, false))).toBe("198.51.100.7");
    expect(clientIp(request(0, "198.51.100.9", headers), cfg(0, true))).toBe("198.51.100.9");
    const forged = { "x-forwarded-for": "172.70.1.1", "cf-connecting-ip": "not-an-ip, 1.2.3.4" };
    expect(clientIp(request(1, "10.1.2.3", forged), cfg(1, true))).toBe("172.70.1.1");
  });

  it("treats IPv4-mapped and plain IPv4 as the same visitor", () => {
    expect(clientIp(request(0, "::ffff:198.51.100.7"), cfg(0))).toBe("198.51.100.7");
  });

  it("never returns undefined", () => {
    expect(clientIp(request(0, undefined), cfg(0))).toBe("unknown");
  });
});

describe("isCloudflareAddress", () => {
  it("knows Cloudflare's published ranges, v4, v6 and mapped", () => {
    for (const ip of ["172.70.1.1", "104.16.0.1", "162.159.255.255", "131.0.72.1", "::ffff:141.101.64.5",
      "2606:4700:10::1", "2a06:98c0:3600::103"]) expect(isCloudflareAddress(ip), ip).toBe(true);
    for (const ip of ["198.51.100.7", "172.63.255.255", "104.32.0.1", "10.0.0.1", "2001:4860::1", "unknown", ""])
      expect(isCloudflareAddress(ip), ip).toBe(false);
  });
});

describe("clientIp behind Cloudflare and Render's proxy", () => {
  // Render appends the peer it saw, a Cloudflare address, after whatever the visitor sent.
  const chain = (cf: string, peer = "172.70.34.10", forwarded = cf) =>
    request(1, "10.1.2.3", { "x-forwarded-for": `${forwarded}, ${peer}`, "cf-connecting-ip": cf });

  it("reads the visitor from CF-Connecting-IP when the trusted peer is Cloudflare", () => {
    expect(clientIp(chain("198.51.100.7"), cfg(1))).toBe("198.51.100.7");
    expect(clientIp(chain("2001:4860:1234::9", "2606:4700::1"), cfg(1))).toBe("2001:4860:1234::9");
    expect(clientIp(chain("198.51.100.7", "172.70.34.10", "203.0.113.99, 198.51.100.7"), cfg(1))).toBe("198.51.100.7");
  });

  it("ignores a header that did not come through Cloudflare, or is not one address", () => {
    const forged = { "x-forwarded-for": "203.0.113.99, 198.51.100.7", "cf-connecting-ip": "203.0.113.99" };
    expect(clientIp(request(1, "10.1.2.3", forged), cfg(1))).toBe("198.51.100.7");
    expect(clientIp(chain("203.0.113.1, 203.0.113.2"), cfg(1))).toBe("172.70.34.10");
    expect(clientIp(chain("nonsense"), cfg(1))).toBe("172.70.34.10");
  });

  it("trusts nothing with no trusted hop, even from a Cloudflare socket", () => {
    expect(clientIp(request(0, "172.70.34.10", { "cf-connecting-ip": "203.0.113.99" }), cfg(0))).toBe("172.70.34.10");
  });

  it("gives the same answer again once pinned, also for a visitor who is on a Cloudflare address", () => {
    for (const visitor of ["198.51.100.7", "104.28.1.9"]) {
      const req = chain(visitor);
      pinClientIp(cfg(1))(req, {}, () => {});
      expect([req.ip, clientIp(req, cfg(1)), clientIp(req, cfg(0))]).toEqual([visitor, visitor, visitor]);
    }
  });
});

describe("every reader of the address behind Cloudflare and Render (real Express server)", () => {
  it("gives limiters, pinned req.ip and later clientIp calls the visitor", async () => {
    const config = cfg(1);
    const app = express();
    app.set("trust proxy", trustProxySetting(config));
    app.use(pinClientIp(config));
    app.use(rateLimit({ windowMs: 60_000, limit: 1, standardHeaders: false, legacyHeaders: false }));
    // What measurementVendors, the daily caps and the request log call, with the production default.
    app.get("/", (req, res) => res.json({ ip: req.ip, again: clientIp(req, cfg(1)), key: clientIpRateLimitKey(req) }));
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
      const get = (visitor: string) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
        { headers: { "x-forwarded-for": `${visitor}, 172.70.34.10`, "cf-connecting-ip": visitor } });
      const first = await get("198.51.100.7");
      expect(await first.json()).toEqual({ ip: "198.51.100.7", again: "198.51.100.7", key: "198.51.100.7" });
      // Two strangers behind one Cloudflare edge no longer share a quota.
      expect((await get("198.51.100.8")).status).toBe(200);
      expect((await get("198.51.100.7")).status).toBe(429);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe("clientIpRateLimitKey", () => {
  afterEach(() => {
    delete process.env.BLUEPRINT_TRUST_PROXY_HOPS;
  });

  it("keys IPv4 by address and groups IPv6 by its /56 allocation", () => {
    expect(clientIpRateLimitKey(request(0, "198.51.100.7"))).toBe("198.51.100.7");
    const a = clientIpRateLimitKey(request(0, "2001:4860:1234:5600::1"));
    const b = clientIpRateLimitKey(request(0, "2001:4860:1234:56ff::2"));
    expect(a).toBe(b);
    expect(a).toContain("/56");
  });

  it("is what every route counts by, so no limit is reset by moving to the next IPv6 address", () => {
    const routes = join(import.meta.dirname, "../routes");
    const bare = readdirSync(routes, { recursive: true, encoding: "utf8" }).filter(name => name.endsWith(".ts"))
      .filter(name => /\breq\.ip\b|\bclientIp\(req\)/.test(readFileSync(join(routes, name), "utf8").replace(/^\s*(?:\/\/|\*).*$/gm, "")));
    expect(bare).toEqual([]);
  });
});

describe("clientIpHash", () => {
  it("keeps an address in a record only under the server's own key", () => {
    const hash = clientIpHash(request(0, "198.51.100.7"));
    expect(hash).toMatch(/^[a-f0-9]{16}$/);
    expect(clientIpHash(request(0, "::ffff:198.51.100.7"))).toBe(hash);
    expect(clientIpHash(request(0, "198.51.100.8"))).not.toBe(hash);
    // Four billion addresses are quickly tried against a plain hash.
    expect(hash).not.toBe(createHash("sha256").update("198.51.100.7").digest("hex").slice(0, 16));
  });
});

describe("pinClientIp + a default-keyed limiter (real Express server)", () => {
  async function serve(config: ClientIpConfig) {
    const app = express();
    app.set("trust proxy", trustProxySetting(config));
    app.use(pinClientIp(config));
    // Default keyGenerator: reads req.ip, exactly like the route-level limiters.
    app.use(rateLimit({ windowMs: 60_000, limit: 1, standardHeaders: false, legacyHeaders: false }));
    app.get("/", (req, res) => res.json({ ip: req.ip }));
    const server = await new Promise<import("node:http").Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    return { base, close: () => new Promise((r) => server.close(r)) };
  }

  it("gives every limiter the CF-Connecting-IP visitor once opted in", async () => {
    const { base, close } = await serve(cfg(1, true));
    try {
      const first = await fetch(base, { headers: { "x-forwarded-for": "172.70.1.1", "cf-connecting-ip": "198.51.100.7" } });
      expect(await first.json()).toEqual({ ip: "198.51.100.7" });
      // Same visitor through a different Cloudflare edge: same bucket.
      const again = await fetch(base, { headers: { "x-forwarded-for": "172.70.9.9", "cf-connecting-ip": "198.51.100.7" } });
      expect(again.status).toBe(429);
      // A different visitor through the same edge: their own bucket.
      const other = await fetch(base, { headers: { "x-forwarded-for": "172.70.1.1", "cf-connecting-ip": "198.51.100.8" } });
      expect(other.status).toBe(200);
    } finally {
      await close();
    }
  });

  it("does not let a forged leftmost X-Forwarded-For entry mint a fresh quota", async () => {
    const { base, close } = await serve(cfg(1));
    try {
      expect((await fetch(base, { headers: { "x-forwarded-for": "203.0.113.1, 198.51.100.7" } })).status).toBe(200);
      expect((await fetch(base, { headers: { "x-forwarded-for": "203.0.113.2, 198.51.100.7" } })).status).toBe(429);
    } finally {
      await close();
    }
  });
});

describe("describeClientIpResolution", () => {
  it("says whether the visitor was found, without any address", () => {
    const req = request(1, "10.1.2.3", {
      "x-forwarded-for": "198.51.100.7, 172.70.1.1",
      "cf-connecting-ip": "198.51.100.7",
      "cf-ray": "abc-IAD",
    });
    const sample = describeClientIpResolution(req, cfg(1));
    expect(JSON.stringify(sample)).not.toMatch(/198\.51|172\.70/);
    expect(sample).toEqual({
      event: "client_ip_resolution_sample",
      trustProxyHops: 1,
      trustCfConnectingIp: false,
      resolvedIsCloudflare: false,
      forwardedForEntries: 2,
      resolvedIsLeftmostForwardedFor: true,
      cfRayPresent: true,
      cfConnectingIpPresent: true,
      cfConnectingIpMatchesResolved: true,
    });
  });
});
