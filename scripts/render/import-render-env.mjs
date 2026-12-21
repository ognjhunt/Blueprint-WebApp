import fs from "node:fs";
import path from "node:path";

const renderApiKey = (process.env.RENDER_API_KEY || "").trim();
const renderServiceId = (process.env.RENDER_SERVICE_ID || "").trim();

function usage() {
  console.error(
    [
      "Usage:",
      "  RENDER_API_KEY=... RENDER_SERVICE_ID=... node scripts/render/import-render-env.mjs [env-file] [--dry-run] [--allow-empty KEY]",
      "",
      "A blank value would wipe the live setting, so a file with one is refused and nothing is sent. Fill the line in, put # in",
      "front of it, or name it with --allow-empty KEY to empty it on purpose.",
      "",
      "Examples:",
      "  RENDER_API_KEY=... RENDER_SERVICE_ID=srv_xxx node scripts/render/import-render-env.mjs render.required.env.example --dry-run",
      "  RENDER_API_KEY=... RENDER_SERVICE_ID=srv_xxx node scripts/render/import-render-env.mjs render.required.env",
    ].join("\n"),
  );
}

function parseArgs(argv) {
  let envFile = "render.required.env.example";
  let dryRun = false;
  const allowEmpty = new Set();

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--allow-empty") {
      index += 1;
      if (!argv[index] || argv[index].startsWith("-")) throw new Error("--allow-empty needs the name of one setting.");
      allowEmpty.add(argv[index]);
    } else if (!arg.startsWith("-")) {
      envFile = arg;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return {
    envFile: path.resolve(process.cwd(), envFile),
    dryRun,
    allowEmpty,
  };
}

function stripWrappingQuotes(value) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseEnvFile(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const lines = raw.split(/\r?\n/);
  const envEntries = [];

  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) {
      throw new Error(`Invalid env line ${index + 1}: ${line}`);
    }

    const key = line.slice(0, eqIndex).trim();
    const value = stripWrappingQuotes(line.slice(eqIndex + 1));

    if (!key) {
      throw new Error(`Missing env key on line ${index + 1}`);
    }

    envEntries.push({ key, value });
  }

  return envEntries;
}

function redactValue(value) {
  if (!value) {
    return "<EMPTY>";
  }
  if (value.length <= 8) {
    return "*".repeat(value.length);
  }
  return `${value.slice(0, 2)}***${value.slice(-2)}`;
}

async function upsertEnvVar({ key, value, dryRun }) {
  const endpoint = `https://api.render.com/v1/services/${renderServiceId}/env-vars/${encodeURIComponent(key)}`;

  if (dryRun) {
    console.log(`[dry-run] ${key}=${redactValue(value)}`);
    return;
  }

  const response = await fetch(endpoint, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${renderApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ value }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Render API rejected ${key} with ${response.status}: ${body}`);
  }

  console.log(`updated ${key}`);
}

async function main() {
  const { envFile, dryRun, allowEmpty } = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(envFile)) {
    throw new Error(`Env file not found: ${envFile}`);
  }

  if (!dryRun) {
    if (!renderApiKey || !renderServiceId) {
      usage();
      throw new Error("RENDER_API_KEY and RENDER_SERVICE_ID are required unless --dry-run is used.");
    }
  }

  const envEntries = parseEnvFile(envFile);
  // Checked for the whole file before the first request, so a refusal has changed nothing.
  const emptyKeys = envEntries
    .filter((entry) => entry.value.length === 0 && !allowEmpty.has(entry.key))
    .map((entry) => entry.key);
  if (emptyKeys.length > 0) {
    throw new Error(
      [
        `${path.basename(envFile)} has blank values, which would wipe the live settings: ${emptyKeys.join(", ")}`,
        "Nothing was sent. Fill each one in, put # in front of the line to leave the live value alone,",
        "or name it with --allow-empty KEY to empty it on purpose.",
      ].join("\n"),
    );
  }

  console.log(`Loaded ${envEntries.length} env vars from ${envFile}`);

  for (const entry of envEntries) {
    await upsertEnvVar({ ...entry, dryRun });
  }

  if (dryRun) {
    console.log("Dry run complete.");
  } else {
    console.log("Render environment import complete.");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
