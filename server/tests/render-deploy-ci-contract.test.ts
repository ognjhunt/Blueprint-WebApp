// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

describe("deploy verification survives a probe that gets no answer", () => {
  const workflow = () => fs.readFileSync(path.join(process.cwd(), ".github/workflows/deploy.yml"), "utf-8");
  const probeFunction = () => {
    const lines = workflow().split("\n"), start = lines.findIndex(line => line.trim() === "probe() {");
    const indent = lines[start].indexOf("probe");
    const end = lines.findIndex((line, index) => index > start && line === `${" ".repeat(indent)}}`);
    return lines.slice(start, end + 1).map(line => line.slice(indent)).join("\n");
  };
  // A fake curl that times out (exit 28) `failures` times, then answers `status`.
  const run = (script: string, failures: number, status: string) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-probe-"));
    fs.writeFileSync(path.join(dir, "curl"), `#!/bin/bash\nn=$(cat "${dir}/count" 2>/dev/null || echo 0); echo $((n+1)) > "${dir}/count"\n`
      + `if [ "$n" -lt ${failures} ]; then exit 28; fi\nprintf '${status}'\n`, { mode: 0o755 });
    const out = execFileSync("bash", ["-c", `set -euo pipefail\n${script}`], { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, PROBE_RETRY_SECONDS: "0", BASE_URL: "http://deploy.invalid" } });
    return { out, calls: Number(fs.readFileSync(path.join(dir, "count"), "utf-8")) };
  };
  const probe = (url: string) => `${probeFunction()}\nprintf '%s' "$(probe "$BASE_URL${url}" /dev/null)"`;

  it("retries a timed-out health probe instead of ending the step and rolling back", () => {
    expect(run(probe("/health"), 2, "200")).toEqual({ out: "200", calls: 3 });
  });

  it("keeps any HTTP answer as the verdict, without retrying it", () => {
    expect(run(probe("/health/ready"), 0, "503")).toEqual({ out: "503", calls: 1 });
  });

  it("reports a probe that never answers as 0, which the gate refuses", () => {
    expect(run(probe("/health"), 99, "200")).toEqual({ out: "0", calls: 6 });
  });

  it("keeps polling /version.json after a timed-out request", () => {
    const poll = workflow().split("\n")
      .find(line => line.includes('deployed_sha=$({ curl -sf --max-time 20 "${BASE_URL}/version.json" || true; }'))!.trim();
    expect(run(`${poll}\nprintf 'continued:%s' "$deployed_sha"`, 1, "")).toEqual({ out: "continued:", calls: 1 });
  });
});

describe("deploy verification waits for both services together", () => {
  const DEPLOY_REF = "a".repeat(40);
  const waitFunction = () => {
    const lines = fs.readFileSync(path.join(process.cwd(), ".github/workflows/deploy.yml"), "utf-8").split("\n");
    const start = lines.findIndex(line => line.trim() === "wait_for_deploys() {");
    if (start < 0) throw new Error("wait_for_deploys() { not found in deploy.yml");
    const indent = lines[start].indexOf("wait_for_deploys");
    const end = lines.findIndex((line, index) => index > start && line === `${" ".repeat(indent)}}`);
    return lines.slice(start, end + 1).map(line => line.slice(indent)).join("\n");
  };
  // A fake curl that reads the Render deploy URL, writes the next status from that service's
  // script to the -o file (the last status repeats) and prints 200. With failFirst, each
  // service's first call gets no answer (exit 28).
  const runWait = (opts: { web: string[]; worker: string[]; workerCommit?: string; failFirst?: boolean; attempts?: number }) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-wait-"));
    fs.writeFileSync(path.join(dir, "web.statuses"), `${opts.web.join("\n")}\n`);
    fs.writeFileSync(path.join(dir, "worker.statuses"), `${opts.worker.join("\n")}\n`);
    fs.writeFileSync(path.join(dir, "web.commit"), DEPLOY_REF);
    fs.writeFileSync(path.join(dir, "worker.commit"), opts.workerCommit ?? DEPLOY_REF);
    fs.writeFileSync(path.join(dir, "curl"), `#!/bin/bash
out=""; url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) out="$2"; shift 2 ;;
    http*) url="$1"; shift ;;
    *) shift ;;
  esac
done
case "$url" in
  */services/srv-web/deploys/dep-web) svc=web ;;
  */services/srv-worker/deploys/dep-worker) svc=worker ;;
  *) echo "unexpected url $url" >&2; exit 2 ;;
esac
n=$(cat "${dir}/$svc.count" 2>/dev/null || echo 0); echo $((n+1)) > "${dir}/$svc.count"
if [ "${opts.failFirst ? 1 : 0}" = 1 ] && [ "$n" -eq 0 ]; then exit 28; fi
mapfile -t statuses < "${dir}/$svc.statuses"
i=$n; if [ "$i" -ge "\${#statuses[@]}" ]; then i=$(( \${#statuses[@]} - 1 )); fi
printf '{"status":"%s","commit":{"id":"%s"}}' "\${statuses[$i]}" "$(cat "${dir}/$svc.commit")" > "$out"
printf 200
`, { mode: 0o755 });
    const script = `set -euo pipefail\nmkdir -p /tmp/deploy-evidence\n${waitFunction()}\nwait_for_deploys\n`
      + `printf 'web=%s@%s worker=%s@%s\\n' "$web_deploy_status" "$web_deploy_commit" "$worker_deploy_status" "$worker_deploy_commit"`;
    const result = spawnSync("bash", ["-c", script], { encoding: "utf-8", env: { ...process.env, PATH: `${dir}:${process.env.PATH}`,
      DEPLOY_POLL_SECONDS: "0", ...(opts.attempts ? { DEPLOY_POLL_ATTEMPTS: String(opts.attempts) } : {}), DEPLOY_REF,
      RENDER_API_KEY: "x", RENDER_SERVICE_ID: "srv-web", RENDER_WORKER_SERVICE_ID: "srv-worker",
      RENDER_WEB_DEPLOY_ID: "dep-web", RENDER_WORKER_DEPLOY_ID: "dep-worker" } });
    const calls = (svc: string) => Number(fs.readFileSync(path.join(dir, `${svc}.count`), "utf-8"));
    return { status: result.status, output: `${result.stdout}${result.stderr}`, web: calls("web"), worker: calls("worker") };
  };

  it("goes on once both are live at the requested commit, reading both on every pass", () => {
    const result = runWait({ web: ["build_in_progress", "live"], worker: ["build_in_progress", "update_in_progress", "live"] });
    expect(result.status).toBe(0);
    expect(result.output).toContain(`web=live@${DEPLOY_REF} worker=live@${DEPLOY_REF}`);
    expect(result.web).toBe(3);
    expect(result.worker).toBe(3);
  });

  it("ends the step on the first pass when the worker fails while the web is still building", () => {
    const result = runWait({ web: ["build_in_progress"], worker: ["build_failed"] });
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("Render worker deploy dep-worker ended with status build_failed");
    expect(result.web).toBe(1);
    expect(result.worker).toBe(1);
  });

  it("refuses a service that is live at another commit", () => {
    const result = runWait({ web: ["live"], worker: ["live"], workerCommit: "b".repeat(40) });
    expect(result.status).not.toBe(0);
    expect(result.output).toContain(`expected ${DEPLOY_REF}`);
  });

  it("gives up when a service never becomes live within the passes allowed", () => {
    const result = runWait({ web: ["build_in_progress"], worker: ["live"], attempts: 3 });
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("did not become live after 20 minutes");
    expect(result.web).toBe(3);
  });

  it("keeps waiting after a request to Render that gets no answer", () => {
    const result = runWait({ web: ["live"], worker: ["live"], failFirst: true });
    expect(result.status).toBe(0);
    expect(result.web).toBe(2);
    expect(result.worker).toBe(2);
  });
});
