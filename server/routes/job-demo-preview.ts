import { Router } from "express";
import { currentDemos } from "../../client/src/data/jobDemos";

// A visitor's browser never contacts the publisher just by viewing a result.
// Fixed publisher preview URLs only. No redirects, user URLs, cookies or job text.
const router = Router();
const byteLimit = 600 * 1024;
type Preview = { body: Buffer; type: string };
const previews = new Map<string, { until: number; result: Promise<Preview | null> }>();

async function download(url: string): Promise<Preview | null> {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(4000) });
  if (!response.body) return null;
  const reader = response.body.getReader();
  try {
    if (!response.ok || Number(response.headers.get("content-length")) > byteLimit) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > byteLimit) return null;
      chunks.push(value);
    }
    // The publisher's file suffix and Content-Type can differ from its bytes.
    const body = Buffer.concat(chunks);
    if (body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return { body, type: "image/jpeg" };
    if (body.toString("hex", 0, 8) === "89504e470d0a1a0a") return { body, type: "image/png" };
    if (body.toString("latin1", 4, 12) === "ftypavif") return { body, type: "image/avif" };
    return null;
  } finally {
    await reader.cancel();
  }
}

router.get("/:id", async (req, res) => {
  const url = currentDemos().find(d => d.id === req.params.id)?.thumbnail;
  if (!url) return res.sendStatus(404);
  const now = Date.now();
  let entry = previews.get(url);
  if (!entry || entry.until <= now) {
    entry = { until: now + 3_600_000, result: download(url).catch(() => null) };
    previews.set(url, entry);
  }
  const image = await entry.result;
  if (!image) {
    entry.until = Math.min(entry.until, now + 60_000);
    return res.sendStatus(502);
  }

  res.set({ "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=3600" })
    .type(image.type).send(image.body);
});
export default router;
