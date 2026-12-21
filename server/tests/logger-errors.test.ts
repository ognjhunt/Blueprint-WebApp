// @vitest-environment node
/** An error logged under `error` or `err` keeps its cause, without the contact details or links its words quote. */
import pino from "pino";
import { describe, expect, it } from "vitest";

import { loggerOptions } from "../logger";

function written(fields: object) {
  const lines: string[] = [];
  pino({ ...loggerOptions, level: "debug" }, { write: (line: string) => { lines.push(line); } }).warn(fields, "x");
  return JSON.parse(lines[0]);
}

describe("errors in the log", () => {
  it.each(["error", "err"])("writes an Error's message, code, stack and cause under `%s`", (key) => {
    const error = Object.assign(new Error("boom", { cause: new Error("no index") }), { code: 9 });
    const line = written({ [key]: error })[key];
    expect(line).toMatchObject({ type: "Error", code: 9 });
    expect(line.message).toContain("boom");
    expect(line.message).toContain("no index");
    expect(line.stack).toContain("logger-errors.test");
  });

  it("writes a string or a plain object under `error` as it was", () => {
    expect(written({ error: "text" }).error).toBe("text");
    expect(written({ error: { name: "E", message: "m" } }).error).toEqual({ name: "E", message: "m" });
  });

  it("keeps request headers and bodies redacted", () => {
    const error = Object.assign(new Error("failed"), { body: "12 Elm Street",
      config: { headers: { Authorization: "Bearer k", authorization: "Bearer k" } } });
    for (const key of ["error", "err"]) {
      const line = written({ [key]: error })[key];
      expect(line.config.headers).toEqual({ Authorization: "[REDACTED]", authorization: "[REDACTED]" });
      expect(line.body).toBe("[REDACTED]");
    }
  });

  it("takes emails and private links out of everything an error carries", () => {
    const error = Object.assign(new Error("could not mail a@example.com https://fullshift.com/claim/private-token"),
      { recipient: "b@example.com", response: { url: "https://x.test/send?key=private-key" } });
    const line = JSON.stringify(written({ error }));
    expect(line).toContain("could not mail");
    expect(line).not.toMatch(/a@example|b@example|private-token|private-key/);
  });

  it("does not quote a body that would not parse", () => {
    let error: unknown;
    try { JSON.parse("12 Elm Street"); } catch (caught) { error = Object.assign(caught as Error, { body: "12 Elm Street" }); }
    expect(JSON.stringify(written({ error }))).not.toContain("Elm");
  });

  it("still writes a line, and never throws, for an error that cannot be read", () => {
    const error = Object.defineProperty(new Error("could not mail a@example.com"), "socket", {
      enumerable: true, get() { throw new Error("closed"); } });
    expect(written({ error }).error).toEqual({ type: "Error", message: "could not mail [redacted-email]" });
  });

  it("stops copying an error that carries a very large object", () => {
    const wide = (depth: number): unknown => depth ? Array.from({ length: 12 }, () => wide(depth - 1)) : "leaf";
    const line = JSON.stringify(written({ error: Object.assign(new Error("big"), { response: wide(4) }) }));
    expect(line).toContain("big");
    expect(line.length).toBeLessThan(60_000);
  });
});
