import { describe, expect, it, vi } from "vitest";
import { sendRetryingOnce503 } from "@/lib/retryOnce503";

const reply = (status: number) => new Response("{}", { status });

describe("sendRetryingOnce503", () => {
  it("sends again after a 503 and returns the second answer", async () => {
    const send = vi.fn().mockResolvedValueOnce(reply(503)).mockResolvedValueOnce(reply(200));
    expect((await sendRetryingOnce503(send, 1)).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(2);
  });
  it("returns a second 503, but tries only twice", async () => {
    const send = vi.fn(async () => reply(503));
    expect((await sendRetryingOnce503(send, 1)).status).toBe(503);
    expect(send).toHaveBeenCalledTimes(2);
  });
  it("does not send again for any other answer", async () => {
    for (const status of [200, 400, 403, 409]) {
      const send = vi.fn(async () => reply(status));
      expect((await sendRetryingOnce503(send, 1)).status).toBe(status);
      expect(send).toHaveBeenCalledTimes(1);
    }
  });
});
