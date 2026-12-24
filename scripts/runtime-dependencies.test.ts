// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The runtime stack is Firebase, Firestore, Render, Redis, Resend, Notion and
 * Paperclip. This list is every package.json `dependencies` name (not
 * devDependencies), sorted, so a new runtime package is a visible decision.
 */
const RUNTIME_DEPENDENCIES = [
  "@anthropic-ai/sdk",
  "@google-cloud/kms",
  "@googlemaps/js-api-loader",
  // Files read on our own server for a visit's rough place and kind of network (owner, 2026-12-24); no address leaves it.
  "@ip-location-db/dbip-city-mmdb",
  "@ip-location-db/iptoasn-asn-mmdb",
  "@radix-ui/react-checkbox",
  "@radix-ui/react-select",
  "@radix-ui/react-slot",
  "@radix-ui/react-switch",
  "@radix-ui/react-toast",
  "@tanstack/react-query",
  "class-variance-authority",
  "clsx",
  "express",
  "express-rate-limit",
  "ffmpeg-static",
  "firebase",
  "firebase-admin",
  "gaxios",
  "google-auth-library",
  // Names declared bots in the visit report (owner, 2026-12-24); a list of patterns, not a service.
  "isbot",
  "lucide-react",
  "multer",
  "node-fetch",
  "openai",
  "pino",
  "pngjs",
  "qrcode",
  "rate-limit-redis",
  "react",
  "react-dom",
  "react-helmet-async",
  "redis",
  "resend",
  "tailwind-merge",
  // three.js draws the job's simulation in the company job page's 3D view (owner, 2026-12-16); a library, not a service.
  "three",
  "tldts",
  "validator",
  "wouter",
  "zod",
];

const OWNER_OK =
  "A new primary service (datastore, auth, hosting, payments, email or SMS provider, queue, model provider) needs the owner's OK first.";

describe("runtime dependencies", () => {
  it("match the list in this test", () => {
    const pkg = JSON.parse(readFileSync(path.resolve(__dirname, "../package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
    };
    const actual = Object.keys(pkg.dependencies ?? {}).sort();
    const added = actual.filter(name => !RUNTIME_DEPENDENCIES.includes(name));
    const removed = RUNTIME_DEPENDENCIES.filter(name => !actual.includes(name));
    const messages = [
      ...added.map(name =>
        `package.json adds runtime dependency \`${name}\`. ${OWNER_OK} Otherwise add it to RUNTIME_DEPENDENCIES in scripts/runtime-dependencies.test.ts in the same change.`),
      ...removed.map(name =>
        `package.json no longer has runtime dependency \`${name}\`. Remove it from RUNTIME_DEPENDENCIES in scripts/runtime-dependencies.test.ts in the same change.`),
    ];
    expect(messages).toEqual([]);
    expect(RUNTIME_DEPENDENCIES, "Keep RUNTIME_DEPENDENCIES in scripts/runtime-dependencies.test.ts sorted.").toEqual(
      [...RUNTIME_DEPENDENCIES].sort(),
    );
  });
});
