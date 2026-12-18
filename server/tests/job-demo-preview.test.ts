// @vitest-environment node
import express from "express";
import { expect, it, vi } from "vitest";
import { once } from "node:events";
import router from "../routes/job-demo-preview";
import { jobDemos } from "../../client/src/data/jobDemos";

it("only requests fixed public posters, shares cached images and bounds failed downloads", async () => {
  const original = globalThis.fetch;
  const app = express().use(router);
  const server = app.listen(0, "127.0.0.1");
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-18"));
  const get = vi.fn().mockResolvedValueOnce(new Response(new Uint8Array([255, 216, 255, 225])))
    .mockResolvedValueOnce(new Response("<html>Unavailable</html>"))
    .mockResolvedValueOnce(new Response(new Uint8Array(620000).fill(255)))
    .mockRejectedValueOnce(new Error("offline"));
  vi.stubGlobal("fetch", get);
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("Expected test HTTP server");
    const load = (path: string) => original("http://127.0.0.1:" + address.port + "/" + path);
    expect((await load("not-in-catalog")).status).toBe(404);
    expect(get).not.toHaveBeenCalled();
    const poster = await load("dyna-shirts?url=https://example.test");
    expect(poster.headers.get("content-type")).toBe("image/jpeg");
    expect(poster.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await load("dyna-one")).status).toBe(200);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(jobDemos.find(d => d.id === "dyna-shirts")!.thumbnail,
      { redirect: "error", signal: expect.any(AbortSignal) });
    for (const id of ["isaac", "isaac", "cassie", "curry"]) expect((await load(id)).status).toBe(502);
    expect(get).toHaveBeenCalledTimes(4);
    clock.mockReturnValue(Date.parse("2027-12-18"));
    expect((await load("dyna-shirts")).status).toBe(404);
  } finally {
    clock.mockRestore();
    vi.unstubAllGlobals();
    server.close();
    server.closeAllConnections();
  }
});
