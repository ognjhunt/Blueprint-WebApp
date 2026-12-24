// @vitest-environment node
import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(), sets: 0, reads: 0, hang: false,
}));
vi.mock("../../client/src/lib/firebaseAdmin", () => ({ dbAdmin: { collection: (name: string) => ({
  doc: (id: string) => ({ set: async (row: Record<string, unknown>) => { store.sets++; store.docs.set(name + "/" + id, row); } }),
  where: (field: string, _op: string, value: number) => ({ limit: () => ({ get: async () => {
    store.reads++;
    if (store.hang) await new Promise(() => {});
    return { docs: [...store.docs].filter(([key, row]) => key.startsWith(name + "/") && (row[field] as number) >= value)
      .map(([key, row]) => ({ id: key.slice(name.length + 1), data: () => row })) };
  } }) }),
}) } }));
vi.mock("../utils/access-control", () => ({
  hasAnyRole: async (res: Response, roles: string[]) => roles.includes(res.locals.firebaseUser.role),
  resolveExecutionAccessContext: async (res: Response) => ({ isOps: res.locals.firebaseUser.role === "ops" }),
}));

const DAY = 86_400_000;
const start = Date.parse("2027-01-05T12:00:00Z");
let staff: typeof import("../utils/staffBrowser");
let roles: typeof import("../middleware/requireAdminRole");

const request = (ip: string, cookie?: string) => ({ ip, headers: {}, socket: {},
  get: (name: string) => name.toLowerCase() === "cookie" ? cookie : undefined }) as unknown as Request;
const response = (user: Record<string, unknown>) => ({ locals: { firebaseUser: user }, cookie: vi.fn(),
  status: vi.fn().mockReturnThis(), json: vi.fn() }) as unknown as Response & { cookie: ReturnType<typeof vi.fn> };
const ops = { uid: "u", role: "ops", email_verified: true };

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ now: start });
  vi.stubEnv("FULLSHIFT_ANALYTICS", "on");
  store.docs.clear(); store.sets = store.reads = 0; store.hang = false;
  staff = await import("../utils/staffBrowser");
  roles = await import("../middleware/requireAdminRole");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("the staff browser marker", () => {
  it.each(["requireAdminRole", "requireExecutionRole"] as const)("is set by a verified staff request through %s, with no identifier", async name => {
    const res = response(ops);
    const next = vi.fn();
    await roles[name](request("73.162.0.1"), res, next);
    expect(next).toHaveBeenCalledOnce();
    const [cookie, value, options] = res.cookie.mock.calls[0];
    expect(cookie).toBe("fs_staff_browser");
    expect(value).toMatch(/^\d{13}\.[a-f0-9]{40}$/);
    expect(options).toEqual({ path: "/", sameSite: "lax", secure: false, expires: new Date(start + 180 * DAY) });
    expect(staff.isStaffBrowser(request("8.8.8.8", "a=1; fs_staff_browser=" + value))).toBe(true);
    expect(staff.isStaffBrowser(request("8.8.8.8", "fs_staff_browser=" + value), start + 181 * DAY)).toBe(false);
    expect(staff.isStaffBrowser(request("8.8.8.8", "fs_staff_browser=" + value.replace(/.$/, c => c === "0" ? "1" : "0")))).toBe(false);
  });

  it("is renewed once it is 30 days old, and not before", async () => {
    const until = start + 180 * DAY;
    const marked = request("73.162.0.1", "fs_staff_browser=" + staff.staffBrowserCookie(until));
    for (const [days, renewed] of [[0, 0], [29, 0], [31, 1]] as const) {
      vi.setSystemTime(start + days * DAY);
      const res = response(ops);
      await roles.requireAdminRole(marked, res, () => {});
      expect(res.cookie).toHaveBeenCalledTimes(renewed);
    }
  });

  it("is not given to an unverified address, a local route proof or somebody who is not staff", async () => {
    for (const user of [{ ...ops, email_verified: false }, { ...ops, localRouteProof: true }, { ...ops, role: "member" }]) {
      const res = response(user);
      await roles.requireAdminRole(request("73.162.0.1"), res, () => {});
      await roles.requireExecutionRole(request("73.162.0.1"), res, () => {});
      expect(res.cookie).not.toHaveBeenCalled();
    }
    expect(store.sets).toBe(0);
  });

  it("never gets in the way of the staff request", async () => {
    const res = response(ops);
    res.cookie.mockImplementation(() => { throw new Error("headers sent"); });
    const next = vi.fn();
    await roles.requireAdminRole(request("73.162.0.1"), res, next);
    expect(next).toHaveBeenCalledOnce();
  });
});

describe("the staff network", () => {
  const signIn = (ip: string) => roles.requireAdminRole(request(ip), response(ops), () => {});

  it("remembers a keyed hash of the address for seven days, writing at most once an hour", async () => {
    await signIn("73.162.0.1");
    await signIn("73.162.0.1");
    expect(store.sets).toBe(1);
    expect([...store.docs.keys()][0]).toMatch(/^measurementStaffNetworks\/[a-f0-9]{40}$/);
    expect([...store.docs.values()][0]).toEqual({ until: start + 7 * DAY, expiresAt: new Date(start + 7 * DAY) });
    expect(JSON.stringify([...store.docs])).not.toContain("73.162");
    expect(await staff.isStaffNetwork(request("73.162.0.1"))).toBe(true);
    expect(await staff.isStaffNetwork(request("73.162.0.2"))).toBe(false);
    vi.setSystemTime(start + 61 * 60_000);
    await signIn("73.162.0.1");
    expect(store.sets).toBe(2);
    vi.setSystemTime(start + 8 * DAY);
    expect(await staff.isStaffNetwork(request("73.162.0.1"))).toBe(false);
  });

  it("matches an IPv6 network by its /64 and reads the list at most once a minute", async () => {
    await signIn("2600:1700:aaaa:bbbb::1");
    expect(await staff.isStaffNetwork(request("2600:1700:aaaa:bbbb:9:9:9:9"))).toBe(true);
    expect(await staff.isStaffNetwork(request("2600:1700:aaaa:bbbc::1"))).toBe(false);
    expect(store.reads).toBe(1);
    vi.setSystemTime(start + 61_000);
    await staff.isStaffNetwork(request("2600:1700:aaaa:bbbb::1"));
    expect(store.reads).toBe(2);
  });

  it("reads what another run of the server wrote", async () => {
    await signIn("73.162.0.1");
    vi.resetModules();
    const restarted = await import("../utils/staffBrowser");
    expect(await restarted.isStaffNetwork(request("73.162.0.1"))).toBe(true);
  });

  it("does not wait for a slow list, and remembers no proxy or private address", async () => {
    store.hang = true;
    const asked = staff.isStaffNetwork(request("73.162.0.1"));
    await vi.advanceTimersByTimeAsync(300);
    expect(await asked).toBe(false);
    for (const ip of ["172.70.1.1", "127.0.0.1", "10.0.0.1", "unknown"]) await signIn(ip);
    expect(store.sets).toBe(0);
  });
});
