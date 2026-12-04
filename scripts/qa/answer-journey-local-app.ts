/**
 * Disposable core-journey harness: the reliability harness (real intake, upload
 * and task-brief routers, Firestore/Storage emulators, the normal Vite app, every
 * outbound request blocked) plus the routers the rest of the journey uses: the job
 * page, the deployment company's application, approval, library, job page, media and
 * answer, and the follow-up links. Accounts come from the local Auth emulator.
 *
 * Real: every Express router mounted here, the coverage queue (`tickCoverageReviews`),
 * the coverage review, the agent runtime and its spend admission, the video adapter
 * (including the ffmpeg audio strip on the actual uploaded bytes), the answer composer,
 * the lifecycle email enqueue, Firestore and Storage (emulators).
 *
 * Faked, and only at the edge:
 *  - THE VIDEO MODEL. Requests to the model host get a SCRIPTED, SYNTHETIC reply
 *    (`syntheticReading` below). No model watches the video; the numbers are invented
 *    test values for one carton pick-and-place. Nothing reaches the provider.
 *  - The bucket's signed read URL. Signing needs a service-account key, so the URL is
 *    shaped like a production one (https, storage host) without a real signature, and
 *    the harness serves that host's GET from the local Storage emulator. Its DNS answer
 *    is a fixed public address that is never connected to.
 *  - Scheduling: the production schedulers stay off; loopback-only `/api/reliability/*`
 *    routes run the same entry points on demand (`tickCoverageReviews`, `sweepAutomaticSends`,
 *    `sweepOutcomeQuestions`, `sweepWebsiteJobWindow`).
 *  - THE MAIL PROVIDER. `POST /api/reliability/deliver-outbox` runs one real outbox delivery
 *    pass (`deliverOutbox`) with the transport configured only for that pass; requests to the
 *    provider host are answered here and the payloads (to, Reply-To, subject) are returned.
 *    Nothing reaches the provider and no email is delivered.
 *  - THE MODEL PASS OVER FREE TEXT (`server/utils/freeTextScreening.ts`). A SCRIPTED, SYNTHETIC pass
 *    (`scriptedRedactor` below) points at the names the specs plant and at nothing else; no model
 *    reads the words. Everything around it is real: the deterministic passes before and after, the
 *    claim and the per-job cap, the stored result, and the other side reading nothing until it exists.
 *    `POST /api/reliability/redactor-fails?calls=n` makes the next n passes fail, as a provider that
 *    does not answer; `POST /api/reliability/redactor-delay?ms=n` makes each pass answer n ms late.
 *  - THE SUMMARY LINE'S PASS (`server/utils/jobSummaryLine.ts`). A SCRIPTED, SYNTHETIC picker
 *    (`scriptedSummaryPicker` below) copies phrases out of the sentence by position; no model reads it. The
 *    claim, the per-job cap, the code check and the stored result around it are real.
 *  - THE SUMMARY LINE'S CHECK (`server/utils/jobSummaryReview.ts`, owner 2026-12-01). A SCRIPTED, SYNTHETIC reviewer
 *    (`scriptedSummaryReview`, `scriptedSummaryReviewer.ts`) says by rule whether each chip the code check kept reads as
 *    a label (a weight, a time, a pronoun or a run into the next sentence does not); no model reads it. The hold against
 *    the job's cap, the deadline, the reading of its answer and the chips it drops are real.
 *  - THE JOB BRIEF'S PASS (`server/utils/jobBrief.ts`), OFF BY DEFAULT: with it off no brief is written (no model is
 *    configured), so every spec keeps today's quick questions. `POST /api/reliability/job-brief?on=1` turns on a
 *    SCRIPTED, SYNTHETIC pass (`scriptedJobBrief` below) that reads the description's words by rule: a kind and an
 *    object, two to four questions (at least one from the catalog and one of its own, with a follow-up), a title, and the
 *    words that state the heaviest item, the size, the rate, the hours and the pickup (`scriptedFactsRead`).
 *    No model reads the words; the claim, the per-job cap, the daily limit, the code checks and the stored brief around
 *    it are real. `?on=0` turns it off; `&delayMs=` (up to 10 s) makes each pass take that long.
 */
import http from 'node:http';
import https from 'node:https';
import dnsPromises from 'node:dns/promises';
import { syncBuiltinESMExports } from 'node:module';
import { appendFileSync } from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Express, Request, Response, NextFunction } from 'express';
import { scriptedSummaryReview } from './scriptedSummaryReviewer';

const MODEL_HOST = 'generativelanguage.googleapis.com';
const MAIL_PROVIDER_HOST = 'api.resend.com';
const SIGNED_READ_HOST = 'storage.googleapis.com';
/** A public address for the guard's DNS check; the harness never opens a connection to it. */
const SIGNED_READ_ADDRESS = '142.250.80.123';
const SYNTHETIC_SIGNATURE = 'harness-synthetic-unsigned';

/**
 * SYNTHETIC. A scripted video-model reading of one carton moved from a conveyor end
 * to a cart. Invented, plausible test values; not produced by looking at any video.
 */
const syntheticReading = {
  object: 'sealed cardboard carton',
  object_largest_side_m: 0.45,
  object_mass_kg_low: 8,
  object_mass_kg_high: 11,
  object_surface: 'matte',
  pick_to_place_m: 1.6,
  pick_height_m: 0.85,
  place_height_m: 0.75,
  front_clearance_m: 0.9,
  other_items_likely: [] as string[],
  cycle_seconds: 9,
  basis: 'Synthetic reading scripted by the local test harness; no model watched this video.',
};
const SYNTHETIC_TASK = 'Pick up the sealed carton from the end of the conveyor and place it on the cart.';

/**
 * SYNTHETIC. The names the specs plant in a site's or a company's words that no pattern can know (a person's first name,
 * a business written in lower case). The scripted pass points at each one found as whole words, case aside, and at
 * nothing else (a piece the text does not hold fails the pass closed).
 */
const PLANTED_NAMES = ['Maria', 'Joe', 'harbor fresh foods', 'harbor fresh', 'dave', 'costco', 'walmart', 'IBM', 'Dana Whitfield'];
/** Names a run adds for itself (`/api/reliability/planted-names`, stress test 2026-12-04, matrix part 6), as a model names
 * them: "Mark", "Will" and "Rose" with their capital, a list of first names, a company named like a city. Empty unless set. */
const extraPlantedNames: string[] = [];
async function scriptedRedactor(input: { text: string }): Promise<string[] | null> {
  if (harness.redactor.refuseNext > 0) { harness.redactor.refuseNext--; harness.redactor.refused++; return null; }
  harness.redactor.calls++;
  // A provider that answers slowly (`/api/reliability/redactor-delay`, stress test 2026-12-04, part E).
  if (harness.redactor.delayMs > 0) await new Promise(resolve => setTimeout(resolve, harness.redactor.delayMs));
  const { removalsOf } = await import('../../server/utils/freeTextScreening');
  return [...PLANTED_NAMES, ...extraPlantedNames].filter(name => removalsOf(input.text, [name]).unmatched.length === 0);
}

/**
 * SYNTHETIC. The summary line's pass (`server/utils/jobSummaryLine.ts`), scripted: it copies the first word (and "up"
 * after it) as the action, the words up to "from", "to", "onto", "into", "on" or "and" as the item, and the words after
 * "from" and after "to", "onto" or "into" as the places. No model reads the words; the code check around it is real.
 */
const STOP_WORDS = new Set(['from', 'to', 'onto', 'into', 'on', 'and', 'then', 'at', 'in']);
async function scriptedSummaryPicker(input: { text: string }) {
  harness.summaryLine.calls++;
  const words = input.text.replace(/[.,;:!?]+/g, ' ').split(/\s+/).filter(Boolean);
  const phrase = (start: number, max: number) => {
    const out: string[] = [];
    for (let at = start; at < words.length && out.length < max && !STOP_WORDS.has(words[at].toLowerCase()); at++)
      if (!(out.length === 0 && ['the', 'a', 'an', 'each'].includes(words[at].toLowerCase()))) out.push(words[at]);
    return out.length ? out.join(' ') : null;
  };
  const action = words[1]?.toLowerCase() === 'up' ? `${words[0]} up` : words[0] ?? null;
  const item = phrase(action?.endsWith(' up') ? 2 : 1, 6);
  const at = (names: string[]) => words.findIndex(word => names.includes(word.toLowerCase()));
  const from = at(['from']) >= 0 ? phrase(at(['from']) + 1, 5) : null;
  const toAt = words.findIndex((word, index) => ['to', 'onto', 'into'].includes(word.toLowerCase()) && index > Math.max(0, at(['from'])));
  return { action, item, from, to: toAt >= 0 ? phrase(toAt + 1, 5) : null };
}

/**
 * SYNTHETIC. The job brief's pass (`server/utils/jobBrief.ts`), scripted and deterministic: the kind from the description's
 * words ("pallet" palletizing, "wipe", "clean" or "mop" other, "carry" or "deliver" transport, "machine" machine tending,
 * else pick and place), the object as the first word after the first that is not an article, one catalog question for
 * the kind, one question of its own naming the object with a follow-up on its first choice, the hours a day, a title
 * of the description's own first words (up to a place or a time), and the drawing for the job's picture from the first
 * sentence's words (`scriptedDrawing`). Nothing here watches a video or reads a model.
 */
/**
 * SYNTHETIC. The brief's drawing for the job's picture (`client/src/lib/jobDrawings.ts`), by plain keywords on the
 * description's first sentence (its leading verb first, then the first match below), so runs show varied drawings;
 * "other" when none matches. The app's own check (`checkJobDrawing`) still decides what is kept.
 */
const SCRIPTED_DRAWINGS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(?:off|from|out of) (?:\w+ ){0,3}pallets?\b|\bde-?palleti[sz]|\bunstack/, 'depalletizing'],
  [/\bpallet|\bstack/, 'palletizing'],
  [/\bunload|\btrailer|\btruck/, 'unloading'],
  [/\bcnc\b|\bmachin|\blathe|\bpress\b/, 'machine_tending'],
  [/\bweld|\bsolder/, 'welding'],
  [/\bpaint|\bspray|\bcoat/, 'painting'],
  [/\bsand(?:s|ing)?\b|\bpolish|\bgrind|\bdeburr/, 'finishing'],
  [/\bassembl|\bscrew|\bfasten|\bbolt/, 'assembly'],
  [/\bsort|\binduct/, 'sorting'],
  [/\blabel/, 'labeling'],
  [/\bharvest|\bgreenhouse|\bcrops?\b|\bstrawberr/, 'harvesting'],
  [/\bfold|\btowel|\blaundr|\blinen/, 'laundry_folding'],
  [/\bdish|\bplates\b|\bcutlery/, 'dish_handling'],
  [/\blab\b|\bsamples?\b|\bvials?\b|\btubes?\b/, 'lab_samples'],
  [/\bscrub|\bmop|\bclean|\bwipe|\bvacuum|\bsweep/, 'cleaning'],
  [/\belevator|\b(?:each|every|between) floors?\b/, 'floor_delivery'],
  [/\bkit(?:s|ting)?\b/, 'kitting'],
  [/\bshel(?:f|ves)\b.*\b(?:stock|restock|fill)|\brestock/, 'shelf_stocking'],
  [/\bbins?\b/, 'bin_picking'],
  [/\bbox(?:es)?\b|\bpack|\bcases?\b/, 'case_packing'],
  [/\bbak|\bbuns?\b|\btrays? of\b|\bproduce\b|\bfood/, 'food_handling'],
  [/\binspect|\bcheck/, 'inspection'],
  [/\bmove|\bcarry|\bdeliver|\btotes?\b|\bcarts?\b/, 'transport'],
  [/\bpick|\bplace|\bput\b/, 'pick_and_place'],
];
function scriptedDrawing(sentence: string): string {
  const first = sentence.toLowerCase().replace(/\s+/g, ' ').split(/(?<=[.!?]) /)[0] ?? '';
  // The leading verb first ("Move full totes from kitting to shipping" is carrying, not kitting).
  const verb = first.split(' ')[0] ?? '';
  if (/^(?:move|carry|deliver|bring|take|haul)$/.test(verb)) return /\belevator|\b(?:each|every|between) floors?\b/.test(first) ? 'floor_delivery' : 'transport';
  if (/^(?:load|tend)$/.test(verb) && /\bcnc\b|\bmachin|\blathe|\bpress\b/.test(first)) return 'machine_tending';
  if (verb === 'pick' && !/\bbins?\b|\bharvest|\bstrawberr|\bcrops?\b/.test(first)) return 'pick_and_place';
  return SCRIPTED_DRAWINGS.find(([words]) => words.test(first))?.[1] ?? 'other';
}
const ARTICLES = new Set(['the', 'a', 'an', 'each', 'all', 'every', 'our', 'some']);
const TITLE_STOPS = new Set(['onto', 'into', 'in', 'on', 'at', 'after', 'before', 'every', 'each', 'when']);
/**
 * SYNTHETIC. What the description states, by rule (owner, 2026-12-02: the brief reads these from the description, in its
 * one call): the first words that look like each fact, copied from the description as they are. The code check around it
 * (`readDescriptionFacts`: the words in the description, the value parsed from them) is real, so words it cannot read a
 * value from ("about 400 cartons a shift") are left out there, as a model's would be.
 */
const SCRIPTED_FACTS: ReadonlyArray<[string, RegExp]> = [
  ['weight', /\b(?:(?:each|up to|about)\s+)*\d+(?:\.\d+)?\s?(?:lbs?|pounds?|kg)\b/i],
  ['size', /\b\d+(?:\.\d+)?\s?(?:x|×)\s?\d+(?:\.\d+)?(?:\s?(?:x|×)\s?\d+(?:\.\d+)?)?\s?(?:in|cm|mm|ft)\b/i],
  ['rate', /\b(?:(?:about|around)\s+)?\d[\d,]*\s+(?:[a-z]+\s+){0,2}?(?:an?|per)\s+(?:hour|minute|shift|day)\b/i],
  ['hours', /\b(?:one|two|three|1|2|3)\s+shifts?\b|\b24\/7\b|\baround the clock\b/i],
  ['pickup', /\bfrom (?:the )?(?:[a-z]+ ){0,3}?(?:conveyor|cart)\b(?: \d+)?/i],
];
function scriptedFactsRead(sentence: string) {
  return SCRIPTED_FACTS.flatMap(([fact, pattern]) => {
    const found = pattern.exec(sentence);
    return found ? [{ fact, quote: found[0] }] : [];
  });
}
function scriptedJobBrief(input: { sentence: string; reading: { kind: string | null; object: string | null } }) {
  harness.jobBrief.calls++;
  const text = input.sentence.toLowerCase();
  const words = text.replace(/[^a-z\s-]+/g, ' ').split(/\s+/).filter(Boolean);
  const kind = input.reading.kind ?? (/pallet/.test(text) ? 'palletizing' : /\b(wipe|clean|mop|scrub)/.test(text) ? 'other'
    : /\b(carry|deliver)/.test(text) ? 'transport' : /machine/.test(text) ? 'machine_tending' : 'pick_and_place');
  const object = input.reading.object ?? words.slice(1).find(word => !ARTICLES.has(word) && word.length > 2) ?? null;
  const thing = object ?? 'items';
  const own = kind === 'palletizing'
    ? { id: 'facing_one_way', label: 'Which way they face', evidence: 'ask_site', question: `Do the ${thing} have to face one way on the pallet?`,
      choices: ['Yes, labels out', 'No, any way'], why: 'Facing one way needs a robot that can find the label.',
      follow_up: { id: 'label_sides', label: 'Sides with a label', when: ['Yes, labels out'], question: 'How many sides carry a label?',
        choices: ['One side', 'Two sides', 'All sides'], why: 'More labelled sides give the robot more ways to place it.' } }
    : { id: 'surface_kind', label: 'What the surface is', evidence: 'ask_site', question: `What are the ${thing} made of?`,
      choices: ['Wood', 'Metal', 'Plastic or laminate', 'Glass'], why: 'Glass needs a gentler wipe than wood or metal.',
      follow_up: { id: 'wood_finish', label: 'How the wood is finished', when: ['Wood'], question: 'Is the wood sealed or bare?',
        choices: ['Sealed or varnished', 'Bare wood'], why: 'Bare wood cannot take much water.' } };
  const catalog = kind === 'palletizing' ? 'maxLoadedWeightKg' : kind === 'other' ? 'variation' : kind === 'transport' ? 'route'
    : kind === 'machine_tending' ? 'machineAccess' : 'weight';
  const rows = [
    { id: 'catalog_first', label: kind === 'palletizing' ? 'Heaviest carton' : 'How the work varies', evidence: 'site_answer', answer_key: catalog },
    own,
    { id: 'hours_a_day', label: 'Hours a day', evidence: 'site_answer', answer_key: 'hours' },
  ];
  // The title: the description's first words, up to the first word that starts a place or a time, at most seven.
  const head = input.sentence.replace(/[.!?].*$/s, '').split(/\s+/).filter(Boolean);
  const stop = head.findIndex((word, index) => index > 0 && TITLE_STOPS.has(word.toLowerCase()));
  const title = head.slice(0, Math.min(stop > 0 ? stop : head.length, 7)).join(' ');
  return { rows, kind, object, title: title ? title[0].toUpperCase() + title.slice(1) : null, drawing: scriptedDrawing(input.sentence),
    factsRead: scriptedFactsRead(input.sentence), costUsd: 0.0004 };
}

const harness = {
  videoModel: { generateCalls: 0, uploads: [] as Array<{ bytes: number; contentType: string | null }>, deletes: 0,
    /** How many of the next generation calls the scripted provider refuses as an account with no credit left (HTTP 429). */
    refuseNext: 0, refused: 0 },
  signedReads: 0,
  /** The scripted model pass over free text: passes run, and how many of the next ones fail (`scriptedRedactor`). */
  redactor: { calls: 0, refuseNext: 0, refused: 0, delayMs: 0 },
  /**
   * The mail provider's next `calls` answers, off unless a run turns them on (`/api/reliability/mail-fails`, stress test
   * 2026-12-03): an HTTP `status` refusal (422 permanent, 429 transient, 500 unknown), or no answer at all (`status` 0, a
   * timeout). Nothing is recorded as handed over for a refused or unanswered send.
   */
  mailFails: { status: 0, calls: 0, failed: 0 },
  /** The scripted summary-line pass: passes run (`scriptedSummaryPicker`). */
  summaryLine: { calls: 0 },
  /** The scripted summary-line check: reviews run, and chips it said were no label (`scriptedSummaryReview`). */
  summaryReview: { calls: 0, rejected: 0 },
  /** The scripted job brief pass, off unless a run turns it on (`/api/reliability/job-brief`): passes run, and its delay. */
  jobBrief: { on: false, calls: 0, delayMs: 0 },
  /** Set only while a deliver-outbox pass runs: what the outbox handed the mail provider, numbered, with the row's
   * provider idempotency key (so a caller can tell a repeat of one row from a second email). */
  mailPayloads: null as null | Array<{ to: string[]; replyTo: string | null; subject: string; seq: number; idempotencyKey: string | null;
    html?: string; text?: string; headers?: Record<string, string> }>,
  /** Delivery passes running now: passes may overlap (lane G, 2026-11-29); the provider stays answered until the last ends. */
  activeDeliveries: 0,
  mailSeq: 0,
  savedMailEnv: { key: undefined as string | undefined, from: undefined as string | undefined },
  /** Off (null) unless a run turns it on (`/api/reliability/direct-mail`): what a route sent straight to the mail provider
   * (not through the outbox, e.g. the filming link), answered here as the provider would; nothing leaves. */
  directMail: null as null | Array<{ to: string[]; subject: string; seq: number }>,
  savedDirectMailEnv: { key: undefined as string | undefined, from: undefined as string | undefined },
};

function json(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), { status: 200, ...init, headers: { 'content-type': 'application/json', ...(init.headers || {}) } });
}

/** The scripted model endpoint: the Files API upload, the generation call and the delete. */
async function scriptedVideoModel(url: URL, init: RequestInit = {}): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  // The resumable upload URL is the only request the adapter sends without its key, as with the real API.
  const uploadSession = url.searchParams.get('upload_id') === 'harness-synthetic';
  if (!uploadSession && headers.get('x-goog-api-key') !== 'harness-synthetic-not-a-key') return json({ error: 'harness: unexpected key' }, { status: 401 });
  if (method === 'POST' && url.pathname === '/upload/v1beta/files' && !uploadSession) {
    return json({}, { headers: { 'x-goog-upload-url': `https://${MODEL_HOST}/upload/v1beta/files?upload_id=harness-synthetic` } });
  }
  if (method === 'POST' && url.pathname === '/upload/v1beta/files') {
    // Read the audio-free copy the adapter sends, so its bytes are really produced and counted.
    const bytes = init.body ? (await new Response(init.body as BodyInit).arrayBuffer()).byteLength : 0;
    harness.videoModel.uploads.push({ bytes, contentType: headers.get('content-type') });
    return json({ file: { name: 'files/harness-synthetic', uri: `https://${MODEL_HOST}/v1beta/files/harness-synthetic`,
      mimeType: headers.get('content-type') || 'video/mp4', state: 'ACTIVE' } });
  }
  if (method === 'DELETE' && url.pathname.startsWith('/v1beta/files/')) { harness.videoModel.deletes++; return json({}); }
  if (method === 'POST' && url.pathname.endsWith(':generateContent')) {
    if (harness.videoModel.refuseNext > 0) {
      harness.videoModel.refuseNext--;
      harness.videoModel.refused++;
      return json({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'harness: no credit left on this account' } }, { status: 429 });
    }
    harness.videoModel.generateCalls++;
    const request = JSON.parse(String(init.body || '{}'));
    const prompt: string = request.contents?.[0]?.parts?.find((part: { text?: string }) => typeof part.text === 'string')?.text ?? '';
    const viewIds = [...new Set([...prompt.matchAll(/"id":\s*"([^"]+)",\s*"label"/g)].map(match => match[1]))];
    const draftsTask = /proposed_task_statement: the site has not described its job/.test(prompt);
    const reading = {
      covers_scene: true,
      views: (viewIds.length ? viewIds : ['work-area']).map(id => ({ id, status: 'seen', timestamp_seconds: 1, note: 'Synthetic harness reading.' })),
      missing_views: [], supplement_would_finish: false, unreadable_reasons: [], confidence: 0.9,
      job_estimates: syntheticReading,
      proposed_task_statement: draftsTask ? SYNTHETIC_TASK : null,
    };
    return json({ candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: JSON.stringify(reading) }] } }],
      usageMetadata: { promptTokenCount: 2000, candidatesTokenCount: 400, totalTokenCount: 2400 }, modelVersion: 'harness-synthetic' });
  }
  return json({ error: 'harness: no scripted reply for this model request' }, { status: 404 });
}

function installEdgeFakes(bucketName: string) {
  // The model host is answered by the script; everything else keeps the base guard (loopback only).
  const guardedFetch = globalThis.fetch;
  globalThis.fetch = ((input: any, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === MODEL_HOST) return scriptedVideoModel(url, input instanceof Request ? { method: input.method, headers: input.headers, body: input.body, ...init } : init);
    if (url.hostname === MAIL_PROVIDER_HOST && (harness.mailPayloads || harness.directMail) && url.pathname === '/emails'
      && typeof init?.body === 'string') {
      if (harness.mailFails.calls > 0) {
        harness.mailFails.calls -= 1;
        harness.mailFails.failed += 1;
        if (harness.mailFails.status === 0) return Promise.reject(Object.assign(new Error('harness: the mail provider did not answer'), { name: 'TimeoutError' }));
        return Promise.resolve(json({ statusCode: harness.mailFails.status, name: harness.mailFails.status === 429 ? 'rate_limit_exceeded'
          : harness.mailFails.status === 422 ? 'validation_error' : 'internal_server_error', message: 'harness: refused' }, { status: harness.mailFails.status }));
      }
      const sent = JSON.parse(init.body) as { to: string | string[]; reply_to?: string | string[] | null; subject: string; html?: string;
        text?: string; headers?: Record<string, string> };
      const replyTo = Array.isArray(sent.reply_to) ? sent.reply_to[0] ?? null : sent.reply_to ?? null;
      const idempotencyKey = new Headers(init.headers).get('idempotency-key');
      const to = [sent.to].flat().map(address => String(address).toLowerCase());
      const seq = ++harness.mailSeq;
      // A row the outbox hands over carries its provider idempotency key; a route's own send (the filming link) does not.
      // The HTML and text parts and the headers as handed over (stress test 2026-12-04, parts E and G: each email rendered).
      if (harness.mailPayloads && (idempotencyKey || !harness.directMail)) harness.mailPayloads.push({ to, replyTo, subject: sent.subject, seq, idempotencyKey,
        html: sent.html, text: sent.text, headers: sent.headers });
      else harness.directMail?.push({ to, subject: sent.subject, seq });
      // Opt-in (QA_MAIL_LOG, a file under output/): one line per email handed over, kept across a stop and restart.
      if (process.env.QA_MAIL_LOG) appendFileSync(process.env.QA_MAIL_LOG, `${JSON.stringify({ at: new Date().toISOString(), pid: process.pid, seq,
        to, subject: sent.subject, idempotencyKey })}\n`);
      return Promise.resolve(json({ id: `harness-mail-${seq}` }));
    }
    return guardedFetch(input, init);
  }) as typeof fetch;

  // The signed read URL's host resolves to a fixed public address and its GET is served
  // by the Storage emulator. Any other host keeps the real lookup and the base guard.
  const realLookup = dnsPromises.lookup.bind(dnsPromises);
  (dnsPromises as any).lookup = (hostname: string, options?: any) => hostname === SIGNED_READ_HOST
    ? Promise.resolve(options?.all ? [{ address: SIGNED_READ_ADDRESS, family: 4 }] : { address: SIGNED_READ_ADDRESS, family: 4 })
    : realLookup(hostname, options);
  const guardedHttpsRequest = https.request;
  https.request = ((input: any, options?: any, callback?: any) => {
    const url = input instanceof URL ? input : typeof input === 'string' ? new URL(input) : null;
    if (url?.hostname !== SIGNED_READ_HOST) return (guardedHttpsRequest as any)(input, options, callback);
    if (url.searchParams.get('X-Goog-Signature') !== SYNTHETIC_SIGNATURE) throw new Error('harness: unsigned storage read refused');
    const [, bucket, ...object] = url.pathname.split('/');
    if (bucket !== bucketName) throw new Error('harness: storage read outside the demo bucket');
    const generation = url.searchParams.get('generation');
    harness.signedReads++;
    return http.request({ host: '127.0.0.1', port: Number(String(process.env.FIREBASE_STORAGE_EMULATOR_HOST).split(':')[1]), method: 'GET', agent: false,
      path: `/v0/b/${bucket}/o/${encodeURIComponent(decodeURIComponent(object.join('/')))}?alt=media${generation ? `&generation=${generation}` : ''}`,
      headers: { Authorization: 'Bearer owner', 'Accept-Encoding': 'identity' } }, typeof options === 'function' ? options : callback);
  }) as typeof https.request;
  // Named imports of builtins (`import { request } from "node:https"`) see the patched
  // functions only after this; it also extends the base outbound guard to them.
  syncBuiltinESMExports();
}

function loopbackOnly(req: Request, res: Response, next: NextFunction) {
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')) return res.status(403).json({ error: 'loopback only' });
  next();
}

/*
 * TEST TOOLING, OFF UNTIL ASKED (stress test 2026-12-04, part C, "over days"): a clock for one request. A loopback request
 * carrying `X-QA-At-Ms: <epoch ms>` is handled as if it arrived at that moment: inside it, and in everything it awaits,
 * `Date.now()` and `new Date()` read that time plus the real time elapsed since the request began. Every other request
 * reads the real clock. So a sweep route (`deliver-outbox`, `offer-notices`, `auto-send`, `job-windows`, ...) runs as
 * its scheduler would on that day, and a job page read or an email link opened with the header is answered as on that
 * day (a link past its expiry is refused). Nothing is patched until the first such request.
 *
 * Limits: the emulators keep the real clock (a server timestamp the emulator writes is real time), and a Firebase ID
 * token is checked against the moved clock, so a signed-in company's request must not carry the header past its token's
 * hour. The schedulers stay off (see the header), so nothing else runs at the moved time.
 */
const clockStore = new AsyncLocalStorage<{ offsetMs: number }>();
const RealDate = Date;
let clockInstalled = false;
function installClock() {
  if (clockInstalled) return;
  clockInstalled = true;
  const shifted = () => RealDate.now() + (clockStore.getStore()?.offsetMs ?? 0);
  // A function, not a class, so `Date()` called without `new` still answers a string, as the real one does.
  const HarnessDate = function HarnessDate(this: unknown, ...args: unknown[]) {
    if (!new.target) return new RealDate(shifted()).toString();
    return args.length === 0 ? new RealDate(shifted()) : new (RealDate as unknown as new (...a: unknown[]) => Date)(...args);
  } as unknown as DateConstructor & Record<string, unknown>;
  Object.defineProperties(HarnessDate, {
    prototype: { value: RealDate.prototype },
    now: { value: shifted },
    parse: { value: RealDate.parse },
    UTC: { value: RealDate.UTC },
    // A date made before the clock was installed, or by a module holding the real constructor, is still a Date.
    [Symbol.hasInstance]: { value: (value: unknown) => value instanceof RealDate },
  });
  globalThis.Date = HarnessDate;
}
function atRequestedTime(req: Request, res: Response, next: NextFunction) {
  const header = req.get('x-qa-at-ms');
  if (header === undefined) return next();
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')) return res.status(403).json({ error: 'loopback only' });
  const atMs = Number(header);
  if (!Number.isSafeInteger(atMs) || atMs <= 0) return res.status(400).json({ error: 'X-QA-At-Ms must be epoch milliseconds' });
  installClock();
  clockStore.run({ offsetMs: atMs - RealDate.now() }, next);
}

// Before every route, the intake's and the job page's included (the clock above does nothing without its header).
(globalThis as { __reliabilityHarnessFirst?: (app: Express) => void }).__reliabilityHarnessFirst = app => { app.use(atRequestedTime); };

(globalThis as { __reliabilityHarnessExtension?: (app: Express) => Promise<void> }).__reliabilityHarnessExtension = async (app) => {
  const bucketName = process.env.FIREBASE_STORAGE_BUCKET!;
  if (!/^127\.0\.0\.1:[0-9]{1,5}$/.test(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '')) throw new Error('The local Auth emulator is required');
  if (!/^demo-blueprint-reliability(?:-a|-b)?\.appspot\.com$/.test(bucketName)) throw new Error('Demo bucket required');
  const [{ csrfProtection }, { default: verifyFirebaseToken }, { requireAdminRole }, { default: jobWorkflow }, { default: siteWorlds },
    { default: companyMedia }, { default: robotTeamAccess }, { default: adminRobotTeamAccess }, { default: jobOutcomes },
    { default: workspace }, { default: jobFacts }, queue, { default: admin }, { default: publicLiveJobs }] = await Promise.all([
    import('../../server/middleware/csrf'), import('../../server/middleware/verifyFirebaseToken'), import('../../server/middleware/requireAdminRole'),
    import('../../server/routes/job-workflow'), import('../../server/routes/site-worlds'), import('../../server/routes/company-media'),
    import('../../server/routes/robot-team-access'), import('../../server/routes/admin-robot-team-access'), import('../../server/routes/job-outcomes'),
    import('../../server/routes/workspace'), import('../../server/routes/job-facts'), import('../../server/utils/captureCoverageQueue'), import('firebase-admin'),
    import('../../server/routes/public-live-jobs'),
  ]);
  const { default: accountInvitations } = await import('../../server/routes/account-invitations');
  // The routes the emails and the public pages link to (2026-11-29 stress test): a site's "Your jobs" list, the public
  // companies list and pages, the claim link's read and the email preferences link, mounted as server/routes.ts mounts them.
  const [{ default: yourJobs }, { default: publicCompanies }, { default: siteClaim }, { default: emailPreferences }] = await Promise.all([
    import('../../server/routes/your-jobs'), import('../../server/routes/public-companies'), import('../../server/routes/site-claim'),
    import('../../server/routes/email-preferences')]);
  // The app the product's firebaseAdmin module initialized against the emulators.
  const firebaseApp = admin.apps[0];
  if (!firebaseApp) throw new Error('Emulator-backed Firestore and Storage are required');
  const dbAdmin = admin.firestore(firebaseApp), storageAdmin = admin.storage(firebaseApp);
  // Signing a read URL needs a service-account key; the harness issues an unsigned one
  // in the production shape, which only the fake above will serve.
  const File = storageAdmin.bucket(bucketName).file('harness-probe').constructor as { prototype: any };
  File.prototype.getSignedUrl = async function getSignedUrl(this: { name: string; bucket: { name: string } }, config?: { queryParams?: Record<string, string> }) {
    const generation = config?.queryParams?.generation;
    return [`https://${SIGNED_READ_HOST}/${this.bucket.name}/${this.name.split('/').map(encodeURIComponent).join('/')}?X-Goog-Signature=${SYNTHETIC_SIGNATURE}${generation ? `&generation=${encodeURIComponent(generation)}` : ''}`];
  };
  installEdgeFakes(bucketName);
  // The model pass over free text, scripted (see the header): the same module instance the routes import.
  const { useFreeTextRedactor } = await import('../../server/utils/freeTextScreening');
  useFreeTextRedactor(scriptedRedactor);
  // The summary line's pass, scripted (see `scriptedSummaryPicker`).
  const { useSummaryLinePicker } = await import('../../server/utils/jobSummaryLine');
  useSummaryLinePicker(scriptedSummaryPicker);
  // The summary line's check, scripted (see `scriptedSummaryReview`): the same module instance the pass imports.
  const { useSummaryLineReviewer } = await import('../../server/utils/jobSummaryReview');
  useSummaryLineReviewer(async ({ chips }) => {
    harness.summaryReview.calls++;
    const answer = scriptedSummaryReview(chips);
    harness.summaryReview.rejected += Object.values(answer.verdicts).filter(verdict => verdict?.sensible === false).length;
    return answer;
  });

  // The job brief's pass: off by default, so every spec keeps today's questions (see `scriptedJobBrief`).
  const { useJobBriefWriter } = await import('../../server/utils/jobBrief');
  app.post('/api/reliability/job-brief', loopbackOnly, (req, res) => {
    const on = req.query.on === '1';
    const delayMs = req.query.delayMs === undefined ? 0 : Number(req.query.delayMs);
    if (!Number.isSafeInteger(delayMs) || delayMs < 0 || delayMs > 10_000) return res.status(400).json({ error: 'delayMs 0..10000' });
    // `fail=1` (stress test 2026-12-03): the pass runs and its provider fails, after the delay, every time.
    const fail = on && req.query.fail === '1';
    harness.jobBrief.on = on;
    harness.jobBrief.delayMs = on ? delayMs : 0;
    useJobBriefWriter(on ? async input => {
      if (harness.jobBrief.delayMs) await new Promise(resolve => setTimeout(resolve, harness.jobBrief.delayMs));
      if (fail) throw new Error('harness: the job brief provider failed');
      return scriptedJobBrief(input);
    } : null);
    res.json(harness.jobBrief);
  });

  // The private job page's own reads (and the deployment-company step it can turn on).
  app.use('/api/job-workflow', csrfProtection, jobWorkflow);
  app.use('/api/job-facts', jobFacts);
  // The deployment company's side and the job's follow-ups, mounted as server/routes.ts mounts them. Accounts are
  // real Firebase ID tokens from the Auth emulator, verified by the product's own middleware.
  app.use('/api/workspace', csrfProtection, verifyFirebaseToken, workspace);
  app.use('/api/company-media', companyMedia);
  app.use('/api/job-outcomes', jobOutcomes);
  app.use('/api/robot-team-access', csrfProtection, robotTeamAccess);
  // The approval email's invitation: the account is made on the company's press (e2e/outreach-company-links.spec.ts).
  app.use('/api/account-invitations', csrfProtection, accountInvitations);
  app.use('/api/admin/robot-team-access', csrfProtection, verifyFirebaseToken, requireAdminRole, adminRobotTeamAccess);
  app.use('/api/site-worlds', siteWorlds);
  // The live jobs anyone may see on /jobs, read by the companies' page (owner, 2026-11-23).
  app.use('/api/public/live-jobs', publicLiveJobs);
  app.use('/api/your-jobs', yourJobs);
  app.use('/api/public/companies', publicCompanies);
  app.use('/api/site-claim', siteClaim);
  // A company application's status link and the owner's emailed Approve/Decline links (owner, 2026-12-02), mounted as
  // server/routes.ts mounts them: the signed token is the credential.
  const { default: companyApplication } = await import('../../server/routes/company-application');
  app.use('/api/company-application', companyApplication);
  // The unsubscribe page's form posts form-encoded, which the app's own parser reads in production (`server/index.ts`).
  const { default: express } = await import('express');
  app.use('/api/growth/email', express.urlencoded({ extended: false }), emailPreferences);

  // Runs the production entry point once and waits for its single pass to finish.
  // The queue walks pending reviews ten at a time from a stored cursor, so a job can need more
  // than one pass; with `requestId` this ticks until that job's review has left the queue.
  // The scripted provider refuses the next `calls` generation calls, as an account with no credit left does.
  app.post('/api/reliability/video-model-refuses', loopbackOnly, (req, res) => {
    const calls = Number(req.query.calls);
    if (!Number.isSafeInteger(calls) || calls < 0 || calls > 20) return res.status(400).json({ error: 'calls 0..20 required' });
    harness.videoModel.refuseNext = calls;
    res.json({ refuseNext: calls });
  });
  // The mail provider refuses (or leaves unanswered) the next `calls` sends: `status` 422, 429 or 500, or 0 for no answer.
  app.post('/api/reliability/mail-fails', loopbackOnly, (req, res) => {
    const calls = Number(req.query.calls);
    const status = Number(req.query.status ?? 500);
    if (!Number.isSafeInteger(calls) || calls < 0 || calls > 500 || ![0, 422, 429, 500].includes(status))
      return res.status(400).json({ error: 'calls 0..500 and status 0, 422, 429 or 500 required' });
    harness.mailFails = { status, calls, failed: 0 };
    res.json(harness.mailFails);
  });
  // Names the scripted pass points at for this run, besides its own (`extraPlantedNames`): `?names=a,b` sets them, none
  // clears them. Loopback only; harness code only.
  app.post('/api/reliability/planted-names', loopbackOnly, (req, res) => {
    const names = String(req.query.names ?? '').split(',').map(name => name.trim()).filter(Boolean);
    if (names.length > 20 || names.some(name => name.length > 60)) return res.status(400).json({ error: 'at most 20 names of 60 characters' });
    extraPlantedNames.splice(0, extraPlantedNames.length, ...names);
    res.json({ names: extraPlantedNames });
  });
  // The scripted pass over free text fails the next `calls` passes, as a provider that does not answer.
  app.post('/api/reliability/redactor-fails', loopbackOnly, (req, res) => {
    const calls = Number(req.query.calls);
    if (!Number.isSafeInteger(calls) || calls < 0 || calls > 50) return res.status(400).json({ error: 'calls 0..50 required' });
    harness.redactor.refuseNext = calls;
    res.json({ refuseNext: calls });
  });
  // The scripted pass over free text answers `ms` later (0 to 60 s), as a slow provider; 0 puts it back.
  app.post('/api/reliability/redactor-delay', loopbackOnly, (req, res) => {
    const ms = Number(req.query.ms);
    if (!Number.isSafeInteger(ms) || ms < 0 || ms > 60_000) return res.status(400).json({ error: 'ms 0..60000 required' });
    harness.redactor.delayMs = ms;
    res.json({ delayMs: ms });
  });
  // Stands in for the provider back-off passing (minutes to an hour) on this one job's reading: nothing else changes.
  app.post('/api/reliability/provider-wait-elapsed', loopbackOnly, async (req, res) => {
    const requestId = String(req.query.requestId || '');
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(requestId)) return res.status(400).json({ error: 'requestId required' });
    const rows = await dbAdmin.collection('captureCoverageReviews').where('requestId', '==', requestId).get();
    const waiting = rows.docs.filter(row => row.data().state === 'waiting_provider');
    for (const row of waiting) await row.ref.set({ retry_after_ms: 0 }, { merge: true });
    res.json({ waiting: waiting.length, attempts: waiting.map(row => row.data().attempts), refused: harness.videoModel.refused });
  });
  app.post('/api/reliability/tick', loopbackOnly, async (req, res) => {
    const requestId = typeof req.query.requestId === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(req.query.requestId) ? req.query.requestId : null;
    const before = harness.videoModel.generateCalls;
    const deadline = Date.now() + 120_000;
    let passes = 0, pending = true;
    while (Date.now() < deadline && passes < 25) {
      queue.tickCoverageReviews(10);
      passes++;
      while (queue.isCoverageReviewActive() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
      pending = requestId ? (await dbAdmin.collection('inboundRequests').doc(requestId).get()).data()?.capture_coverage_pending === true : false;
      if (!pending) break;
    }
    res.json({ finished: !queue.isCoverageReviewActive() && !pending, passes, videoModelCalls: harness.videoModel.generateCalls - before });
  });
  // Stand in for Pipeline publication. The product stores and checks the synthetic clip reference as it does a real one.
  app.post('/api/reliability/publish-company-clip', loopbackOnly, async (req, res) => {
    const requestId = String(req.query.requestId || '');
    if (!/^[A-Za-z0-9_-]{1,120}$/.test(requestId)) return res.status(400).json({ error: 'requestId required' });
    const [{ recordWebsiteCompanyClip, websiteCompanyClipSchema }, { sharedCompanyClip }] = await Promise.all([
      import('../../server/utils/websiteCompanyClip'), import('../../server/tests/helpers/sharedJob')]);
    const captureId = `walkthrough-${requestId}`;
    const clip = websiteCompanyClipSchema.parse(sharedCompanyClip(captureId));
    res.json(await recordWebsiteCompanyClip(requestId, `site-${requestId}`, captureId, clip));
  });
  // Runs the job-window sweep's production entry point for one job at a given time, as its scheduler would.
  app.post('/api/reliability/job-window-sweep', loopbackOnly, async (req, res) => {
    const requestId = String(req.query.requestId || '');
    const atMs = Number(req.query.atMs);
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(requestId) || !Number.isFinite(atMs)) return res.status(400).json({ error: 'requestId and atMs required' });
    const { sweepWebsiteJobWindow } = await import('../../server/utils/websiteJobWindowSweep');
    res.json({ result: await sweepWebsiteJobWindow(requestId, atMs) });
  });
  // One pass of the job-window worker's sweep (`sweepWebsiteJobWindows`, every due job: the site's ask, then its window or
  // its no-grant clock), as its scheduler runs it; with `X-QA-At-Ms`, on that day (stress test 2026-12-04, part C).
  app.post('/api/reliability/job-windows', loopbackOnly, async (_req, res) => {
    const { sweepWebsiteJobWindows } = await import('../../server/utils/websiteJobWindowSweep');
    res.json(await sweepWebsiteJobWindows({ limit: 100 }));
  });
  // One pass of every timer the production schedulers run, in their order, as one tick of each (stress test 2026-12-04,
  // part C): the automatic-send worker's loop (`startAutomaticSendWorker`), the job-window worker, the outcome questions,
  // and the beta ops monitor's three reminders. Delivery is separate (`deliver-outbox`). With `X-QA-At-Ms`, on that day.
  app.post('/api/reliability/worker-pass', loopbackOnly, async (_req, res) => {
    const out: Record<string, unknown> = {};
    const run = async (name: string, step: () => Promise<unknown>) => {
      try { out[name] = await step(); } catch (error) { out[name] = { error: String(error).slice(0, 300) }; }
    };
    await run('automatic-send', async () => (await import('../../server/utils/jobAutoSend')).sweepAutomaticSends());
    await run('simulation-ready', async () => (await import('../../server/utils/simulationReadyNotice')).sweepSimulationReadyNotices());
    await run('simulation-not-built', async () => (await import('../../server/utils/simulationReadyNotice')).sweepSimulationNotBuiltNotices());
    await run('offer-notices', async () => (await import('../../server/utils/siteOfferNotice')).sweepSiteOfferNotices());
    await run('older-job-cards', async () => (await import('../../server/utils/olderJobCard')).sweepOlderJobCards());
    await run('older-job-agreement', async () => (await import('../../server/utils/olderJobAgreementEmail')).sweepOlderJobAgreementEmails());
    await run('video-added', async () => (await import('../../server/utils/videoAsks')).sweepVideoAddedNotices());
    await run('job-digests', async () => (await import('../../server/utils/jobDigest')).sweepJobDigests());
    await run('job-windows', async () => (await import('../../server/utils/websiteJobWindowSweep')).sweepWebsiteJobWindows({ limit: 100 }));
    await run('outcome-questions', async () => (await import('../../server/utils/jobOutcomes')).sweepOutcomeQuestions());
    await run('reply-reminders', async () => (await import('../../server/utils/siteReplyReminders')).remindUnansweredQuestions());
    await run('application-reminders', async () => (await import('../../server/utils/siteApplicationReminders')).remindWaitingApplications());
    await run('pilot-waits', async () => (await import('../../server/utils/pilotRequestWaits')).sweepPilotRequestWaits());
    res.json({ atIso: new Date().toISOString(), ...out });
  });
  // One pass of the automatic send (the worker's sweep), on demand, as it runs once every waiting job's next look has come.
  app.post('/api/reliability/auto-send', loopbackOnly, async (_req, res) => {
    const { sweepAutomaticSends, AUTO_SEND_CHECK_STEPS_MS } = await import('../../server/utils/jobAutoSend');
    res.json(await sweepAutomaticSends(100, { asOfMs: Date.now() + Math.max(...AUTO_SEND_CHECK_STEPS_MS) }));
  });
  // One pass of the company icon sweep (`sweepCompanyMarks`, run by the worker after each automatic send), on demand. Its
  // fetches go through the product's own SSRF guard; the harness's base guard below it lets only loopback through.
  app.post('/api/reliability/company-marks', loopbackOnly, async (_req, res) => {
    const { sweepCompanyMarks } = await import('../../server/utils/companyMark');
    res.json(await sweepCompanyMarks());
  });
  // One pass of the worker's "video added" sweep (`sweepVideoAddedNotices`, run by the automatic-send worker once a
  // minute), on demand: the clip stand-in above records the clip directly, so nothing else queues those emails here.
  app.post('/api/reliability/video-added-sweep', loopbackOnly, async (_req, res) => {
    const { sweepVideoAddedNotices } = await import('../../server/utils/videoAsks');
    res.json({ queued: await sweepVideoAddedNotices() });
  });
  // One pass of the offer-fits notice sweep (`sweepSiteOfferNotices`), which the worker runs beside the automatic send:
  // a company publishing or changing an offer after a job was sent is answered only by it (2026-11-29 stress test, lane E).
  app.post('/api/reliability/offer-notices', loopbackOnly, async (_req, res) => {
    const { sweepSiteOfferNotices } = await import('../../server/utils/siteOfferNotice');
    res.json(await sweepSiteOfferNotices());
  });
  // One pass of the outcome-question sweep at a given time (the worker runs it every 15 minutes at "now").
  app.post('/api/reliability/outcomes', loopbackOnly, async (req, res) => {
    const atMs = Number(req.query.atMs);
    if (!Number.isFinite(atMs)) return res.status(400).json({ error: 'atMs required' });
    const { sweepOutcomeQuestions } = await import('../../server/utils/jobOutcomes');
    res.json(await sweepOutcomeQuestions({ now: new Date(atMs) }));
  });
  // AUDIT ONLY (friction audit round 2, hand-offs, 2026-11-30; not in any default path): one pass of a timer the
  // production schedulers run, at a given time: `job-digests` (worker, `sweepJobDigests`), `reply-reminders`,
  // `application-reminders` and `pilot-waits` (beta ops monitor, steps 11, 14, 15). The job link reminder was retired
  // (owner, 2026-12-02).
  app.post('/api/reliability/audit-sweep', loopbackOnly, async (req, res) => {
    const atMs = Number(req.query.atMs);
    const name = String(req.query.name || '');
    if (!Number.isFinite(atMs)) return res.status(400).json({ error: 'atMs required' });
    if (name === 'job-digests') return res.json(await (await import('../../server/utils/jobDigest')).sweepJobDigests(() => new Date(atMs)));
    if (name === 'reply-reminders') return res.json({ queued: await (await import('../../server/utils/siteReplyReminders')).remindUnansweredQuestions(atMs) });
    if (name === 'application-reminders') return res.json({ queued: await (await import('../../server/utils/siteApplicationReminders')).remindWaitingApplications(atMs) });
    if (name === 'pilot-waits') return res.json(await (await import('../../server/utils/pilotRequestWaits')).sweepPilotRequestWaits(atMs));
    return res.status(400).json({ error: 'unknown sweep' });
  });
  // One real outbox delivery pass. The transport is configured only for this pass and the provider host is answered
  // by the harness (installEdgeFakes): the response lists what would have been handed to the provider.
  app.post('/api/reliability/deliver-outbox', loopbackOnly, async (_req, res) => {
    const { deliverOutbox } = await import('../../server/utils/captureOutbox');
    // Passes may overlap: the first to start configures the transport, the last to end puts it back. Each answers with
    // every payload handed over while it ran (an overlapping pass's too: `seq` tells them apart).
    if (harness.activeDeliveries++ === 0) {
      harness.savedMailEnv = { key: process.env.RESEND_API_KEY, from: process.env.RESEND_FROM_EMAIL };
      harness.mailPayloads = [];
      process.env.RESEND_API_KEY = 're_harness_not_a_key';
      process.env.RESEND_FROM_EMAIL = 'harness@example.invalid';
    }
    const start = harness.mailPayloads!.length;
    try {
      const summary = await deliverOutbox({ limit: 25 });
      res.json({ summary, sent: harness.mailPayloads!.slice(start) });
    } finally {
      if (--harness.activeDeliveries === 0) {
        harness.mailPayloads = null;
        const saved = harness.savedMailEnv;
        for (const [name, value] of [['RESEND_API_KEY', saved.key], ['RESEND_FROM_EMAIL', saved.from]] as const) {
          if (value === undefined) delete process.env[name]; else process.env[name] = value;
        }
      }
    }
  });
  // Opt-in, off by default (2026-11-30, the email caps): `POST ?on=1` configures the mail transport for a route's own
  // sends (the filming link calls the provider directly, not through the outbox) and answers them here; `?on=0` puts it
  // back. `GET` lists what was handed over while it was on. Nothing reaches the provider.
  app.post('/api/reliability/direct-mail', loopbackOnly, (req, res) => {
    const on = req.query.on === '1';
    if (on && !harness.directMail) {
      harness.savedDirectMailEnv = { key: process.env.RESEND_API_KEY, from: process.env.RESEND_FROM_EMAIL };
      process.env.RESEND_API_KEY = 're_harness_not_a_key';
      process.env.RESEND_FROM_EMAIL = 'harness@example.invalid';
      harness.directMail = [];
    } else if (!on && harness.directMail) {
      harness.directMail = null;
      const saved = harness.savedDirectMailEnv;
      for (const [name, value] of [['RESEND_API_KEY', saved.key], ['RESEND_FROM_EMAIL', saved.from]] as const) {
        if (value === undefined) delete process.env[name]; else process.env[name] = value;
      }
    }
    res.json({ on: Boolean(harness.directMail) });
  });
  app.get('/api/reliability/direct-mail', loopbackOnly, (_req, res) => res.json({ on: Boolean(harness.directMail), sent: harness.directMail ?? [] }));
  // What is recorded for one job: its billable events, its company sends and introductions (ids and times only),
  // and whether approved companies may see it (the product's own predicate).
  app.get('/api/reliability/job', loopbackOnly, async (req, res) => {
    const requestId = String(req.query.requestId || '');
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(requestId)) return res.status(400).json({ error: 'requestId required' });
    const [{ listJobBillableEvents }, { loadCompanyJobAccess }] = await Promise.all([
      import('../../server/utils/billableEvents'), import('../../server/utils/teamJobAccess')]);
    const job = dbAdmin.collection('inboundRequests').doc(requestId);
    const [billable, sends, introductions, { access }] = await Promise.all([listJobBillableEvents(requestId),
      job.collection('companySends').get(), job.collection('introductions').get(), loadCompanyJobAccess(requestId)]);
    res.json({ billable, sends: sends.docs.map(row => ({ id: row.id, ...row.data() })),
      introductions: introductions.docs.map(row => ({ id: row.id, introducedAtIso: row.data().introducedAtIso ?? null })),
      access: { listed: access.listed, reason: access.reason } });
  });
  // The outbox rows for one job: what would be sent. Nothing here delivers mail.
  app.get('/api/reliability/outbox', loopbackOnly, async (req, res) => {
    const requestId = String(req.query.requestId || '');
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(requestId)) return res.status(400).json({ error: 'requestId required' });
    const rows = await dbAdmin.collection('captureOutbox').where('requestId', '==', requestId).get();
    res.json({ rows: rows.docs.map(row => { const value = row.data(); return { idempotencyKey: value.idempotencyKey, kind: value.kind,
      status: value.status, subject: value.subject, body: value.body, to: String(value.to || '').toLowerCase() }; }) });
  });
  app.get('/api/reliability/health', (_req, res) => res.json({ layer: 'real-handlers/firebase-emulators/scripted-synthetic-video-model',
    project: process.env.GOOGLE_CLOUD_PROJECT, providerDispatchEnabled: false, videoModelMode: 'scripted-synthetic', schedulersEnabled: false,
    notificationDeliveryEnabled: false, ...harness }));
};

await import('./reliability-local-app');
