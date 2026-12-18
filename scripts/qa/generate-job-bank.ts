// Opt in to generating a new synthetic candidate bank. Never overwrite the
// checked-in answer key. No customer text, reference figures or products
// from evaluation runs go to the writer.
import { closeSync, openSync, writeSync } from "node:fs";
import { z } from "zod";
import { getUsableOpenAiApiKey, OPENAI_API_BASE_URL } from "../../server/utils/openaiApiHost";
import { reviewThrottle } from "../../server/utils/jobAdvice";

const operations = {
  machine_tending: "Load stock into a machine and remove finished pieces while the machine processes them automatically.",
  cleaning: "Clean a surface or reusable object to remove residue.",
  transport: "Move loaded carts between places without loading or unloading.",
  unloading: "Unload loose items from a truck or trailer onto a dock.",
  sorting: "Inspect and sort by quality, condition or identity into distinct destinations.",
  packing_kitting: "Pack products in bags, trays or boxes or assemble kits, excluding pallets.",
  food_portioning: "Portion prepared food into individual servings.",
  palletizing: "Stack cases on pallets in a pattern without wrapping or transport.",
  laundry_folding: "Fold freshly washed textiles without washing them.",
  pick_and_place: "Pick up one object and place it aligned on a nearby open surface. No transformation, sorting or packaging.",
};
const sizes = {
  short: "One sentence under 65 characters. Only state the task.",
  normal: "About 60 words with an exception or bottleneck.",
  detailed: "About 250 words with operational context, a human handoff and an exclusion.",
  long: "About 1100 words in paragraphs. Include incidents, workflow, handoffs, material variations, equipment, exclusions and physical constraints. Avoid filler.",
};
const story = z.strictObject({ words: z.string(), unit: z.string(), rewrite: z.string() });
const [flag, suite, output, ...extra] = process.argv.slice(2);
const key = getUsableOpenAiApiKey();
if (flag !== "--live" || !key || !["reserve","development"].includes(suite) || !output || extra.length)
  throw Error("Requires --live reserve|development <new-staging-file> and a configured key");
const reserve = suite === "reserve";
const count = reserve ? 10 : 50;
console.error("Generating", count * Object.keys(operations).length, "synthetic narratives with paraphrases for review.");
const file = openSync(output, "wx", 0o600);
const seen = new Set<string>();
try {
  for (let index = 0; index < count; index++) {
    const length = index < count * .2 ? "short" : index < count * .6 ? "normal" : index < count * .9 ? "detailed" : "long";
    for (const [kind, operation] of Object.entries(operations)) {
      const res = await fetch(OPENAI_API_BASE_URL + "/responses", {
        method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(80000), redirect: "error",
        body: JSON.stringify({ model: "gpt-6-luna", reasoning: { effort: "low" }, store: false,
          max_output_tokens: length === "long" ? 2800 : 1000,
          input: "Write as the owner of a US business describing a real physical job in plain language. Invent a distinctive industry and product. " +
            operation + " " + sizes[length] + " No names, dates, locations, numbers, schedules, staffing, financial details, solutions or objectives. " +
            "These are supplied separately. Start with the work. unit is one lowercase plural noun for the output. " +
            "rewrite is a different natural description in under ninety words, preserving the action, unit and key constraint.",
          text: { format: { type: "json_schema", name: "story", strict: true, schema: z.toJSONSchema(story) } } }),
      });
      if (!res.ok) throw Error(res.status === 429 ? reviewThrottle((await res.json())?.error) : "HTTP " + res.status);
      const response = await res.json();
      const entry = story.parse(JSON.parse(response.output.find((x: { type: string }) => x.type === "message").content[0].text));
      if (seen.has(entry.words) || entry.words === entry.rewrite || /[$@]/.test(entry.words + entry.rewrite))
        console.error("Check duplicate or unsuitable row", kind, index);
      seen.add(entry.words);
      writeSync(file, JSON.stringify({ ...entry, kind, length, i: index + (reserve ? 50 : 0) }) + "\n");
    }
  }
} finally { closeSync(file); }
