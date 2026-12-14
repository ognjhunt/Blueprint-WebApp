/**
 * The static HTML of the public job pages (owner, 2026-12-08), so a crawler that runs no JavaScript reads the content. The
 * Vite app's `index.html` is served with the page's title, description, canonical, Open Graph tags and structured data in the
 * head and a plain rendering of the content inside `#root`, which React replaces when it starts (`injectPublicPage`).
 * Every word from a job passes `escapeHtml`; structured data is JSON with `<` written as `\u003c`.
 *
 * Structured data is schema.org `Demand` with `itemOffered` a `Service`, and a `BreadcrumbList`: never `JobPosting`, which
 * is for hiring people, and these are requests for a robot deployment.
 */
import { BRAND } from "../../client/src/data/brand";
import { jobDescriptionParts } from "../../client/src/lib/jobDescriptionParts";
import { OPEN_JOBS_DATA_ID, jobListSnippet, openJobsCountLine, postedAgoInLine, robotsInLine } from "../../client/src/lib/publicJobs";
import { postedAgo, queryPublicJobs, type PublicJob, type PublicJobIndex, type PublicJobsPage, type PublicJobsQuery } from "./publicJobPages";

export const PUBLIC_BASE_URL = BRAND.origin;
export const APPLY_TO_SEE_LABEL = "Get access to see the full job";
export const JOB_GONE_HEADING = "This job is no longer open";
export const JOB_GONE_LINE = "The site that posted it has filled it, closed it or taken it down.";
export const OPEN_JOBS_LINK_LABEL = "See open jobs";
/** One plain line under every page: what is and is not shown (the site agreed to this when it posted). */
export const PUBLIC_PAGE_PRIVACY_LINE = "The site's name, address and contact details are not shown. They go only to a company the site chooses to meet.";
/** More jobs offered under a job page. */
const MORE_JOBS = 4;

export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** JSON that is safe inside a script element. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export const jobPath = (job: Pick<PublicJob, "slug">) => `/jobs/${job.slug}`;
export const applyPath = (slug: string) => `/jobs?next=${encodeURIComponent(`/jobs/${slug}`)}#partner-application`;

/** The query of a /jobs list address, only the parts that filter or page. */
export function jobsListHref(query: { robot?: string | null; state?: string | null; page?: number }): string {
  const params = new URLSearchParams();
  if (query.robot) params.set("robot", query.robot);
  if (query.state) params.set("state", query.state);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  const text = params.toString();
  return `/jobs${text ? `?${text}` : ""}`;
}

const paragraphs = (summary: string) => summary.split(/\n{2,}|\n/).map(part => part.trim()).filter(Boolean);

/** A short description for search results: the summary's first words, with the robot kind and state. */
export function jobDescription(job: PublicJob): string {
  const lead = `${job.robotLabel} job in ${job.stateName}. `;
  const room = 158 - lead.length;
  const flat = job.summary.replace(/\s+/g, " ").trim();
  const text = flat.length <= room ? flat : `${flat.slice(0, room).replace(/\s+\S*$/, "").replace(/[\s.,;:!?-]+$/, "")}…`;
  return `${lead}${text}`;
}

export function jobPageTitle(job: PublicJob): string {
  return `${job.title} | ${job.stateName} | ${BRAND.name}`;
}

/** The site's labelled answers under its words, as a list: the label is never part of the words above it. */
function jobDetailsHtml(details: ReadonlyArray<{ label: string; answer: string }>): string {
  return details.length ? `<dl>${details.map(({ label, answer }) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(answer)}</dd>`).join("")}</dl>` : "";
}

function jobFactsHtml(job: PublicJob): string {
  const rows: Array<[string, string]> = [["Kind of robot", job.robotLabel], ["State", job.stateName], ...job.facts.map(fact => [fact.label, fact.value] as [string, string])];
  return `<dl>${rows.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`).join("")}</dl>`;
}

function moreJobs(index: PublicJobIndex, job: PublicJob): PublicJob[] {
  // Newest first, the same state before the others.
  const others = index.open.filter(other => other.slug !== job.slug);
  return [...others.filter(other => other.stateCode && other.stateCode === job.stateCode), ...others.filter(other => !other.stateCode || other.stateCode !== job.stateCode)]
    .slice(0, MORE_JOBS);
}

export function moreJobsHtml(index: PublicJobIndex, job: PublicJob): string {
  const more = moreJobs(index, job);
  if (!more.length) return "";
  return `<section aria-labelledby="pj-more"><h2 id="pj-more">More open jobs</h2><ul>${more.map(other =>
    `<li><a href="${escapeHtml(jobPath(other))}">${escapeHtml(other.title)}</a> (${escapeHtml(other.stateName)})</li>`).join("")}</ul>`
    + `<p><a href="/jobs">${OPEN_JOBS_LINK_LABEL}</a></p></section>`;
}

/** The first paint's page box, in Bench's look (owner, 2026-12-11): the app's page width between its gutters, its padding under
 *  the header, its type and ink; the values after each token are Bench's own, for a document without the app's styles. */
const PAGE_STYLE = "width:min(calc(100% - 2 * var(--site-gutter,clamp(22px,5.6vw,92px))),var(--site-page,1160px));margin:0 auto;padding:52px 0 100px;"
  + "font-family:var(--site-font,'Schibsted Grotesk','Helvetica Neue',sans-serif);font-size:16px;color:var(--site-ink,#181A19);line-height:1.5";
/** The open jobs list without scripts, after the page: the same box with Bench's list padding. */
const LIST_STYLE = PAGE_STYLE.replace("padding:52px 0 100px", "padding:36px 0 40px");

/** The job page's content, as plain HTML for the first paint and for crawlers. */
export function jobPageBodyHtml(job: PublicJob, index: PublicJobIndex, nowMs = Date.now()): string {
  const words = jobDescriptionParts(job.summary);
  return `<main data-public-job-page="${escapeHtml(job.slug)}" style="${PAGE_STYLE}">`
    + `<nav aria-label="Breadcrumb"><a href="/">${escapeHtml(BRAND.name)}</a> / <a href="/jobs">Jobs</a> / <span>${escapeHtml(job.title)}</span></nav>`
    + `<article><h1>${escapeHtml(job.title)}</h1>`
    + `<p>${escapeHtml(robotsInLine(job.robotLabel))}, ${escapeHtml(job.stateName)}, <time datetime="${escapeHtml(job.postedOn)}">${escapeHtml(postedAgoInLine(postedAgo(job.postedAtIso, nowMs)))}</time></p>`
    + `<h2>The job</h2>${paragraphs(words.words).map(part => `<p>${escapeHtml(part)}</p>`).join("")}${jobDetailsHtml(words.details)}`
    + `<h2>Details</h2>${jobFactsHtml(job)}`
    + `<p><a href="${escapeHtml(applyPath(job.slug))}" data-apply>${APPLY_TO_SEE_LABEL}</a></p>`
    + `<p>${escapeHtml(PUBLIC_PAGE_PRIVACY_LINE)}</p></article>`
    + moreJobsHtml(index, job)
    + `</main>`;
}

export function breadcrumbLd(items: Array<{ name: string; path: string }>) {
  return { "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: items.map((item, at) => ({ "@type": "ListItem", position: at + 1, name: item.name, item: `${PUBLIC_BASE_URL}${item.path}` })) };
}

/** schema.org `Demand` for a request for a robot deployment, with the service wanted and the state it is wanted in. */
export function jobLd(job: PublicJob) {
  const area = job.stateCode ? { "@type": "State", name: job.stateName, containedInPlace: { "@type": "Country", name: "United States" } }
    : { "@type": "Country", name: "United States" };
  return [
    { "@context": "https://schema.org", "@type": "Demand", name: job.title, description: job.summary.replace(/\s+/g, " ").slice(0, 500),
      url: `${PUBLIC_BASE_URL}${jobPath(job)}`, availabilityStarts: job.postedOn, areaServed: area,
      itemOffered: { "@type": "Service", name: job.title, serviceType: job.jobKind, areaServed: area,
        description: `${job.robotLabel}. ${job.summary.replace(/\s+/g, " ").slice(0, 300)}` } },
    breadcrumbLd([{ name: BRAND.name, path: "/" }, { name: "Jobs", path: "/jobs" }, { name: job.title, path: jobPath(job) }]),
  ];
}

export interface PublicPage {
  status: 200 | 404 | 410;
  title: string;
  description: string;
  canonical: string | null;
  noindex: boolean;
  jsonLd: unknown[];
  bodyHtml: string;
  /** Replaces the page's `#root` content (a job page) or is added after it (the list on /jobs, whose root React hydrates). */
  placement: "root" | "after_root";
}

export function jobPage(job: PublicJob, index: PublicJobIndex, nowMs = Date.now()): PublicPage {
  return { status: 200, title: jobPageTitle(job), description: jobDescription(job), canonical: `${PUBLIC_BASE_URL}${jobPath(job)}`,
    noindex: false, jsonLd: jobLd(job), bodyHtml: jobPageBodyHtml(job, index, nowMs), placement: "root" };
}

export function gonePage(): PublicPage {
  return { status: 410, title: `${JOB_GONE_HEADING} | ${BRAND.name}`, description: `${JOB_GONE_HEADING}. ${JOB_GONE_LINE}`, canonical: null, noindex: true, jsonLd: [],
    placement: "root",
    bodyHtml: `<main data-public-job-gone style="${PAGE_STYLE}">`
      + `<h1>${JOB_GONE_HEADING}</h1><p>${JOB_GONE_LINE}</p><p><a href="/jobs">${OPEN_JOBS_LINK_LABEL}</a></p></main>` };
}

export function notFoundJobPage(): PublicPage {
  return { status: 404, title: `Job not found | ${BRAND.name}`, description: "This job page does not exist.", canonical: null, noindex: true, jsonLd: [],
    placement: "root",
    bodyHtml: `<main data-public-job-missing style="${PAGE_STYLE}">`
      + `<h1>We could not find that job</h1><p><a href="/jobs">${OPEN_JOBS_LINK_LABEL}</a></p></main>` };
}

function listItemHtml(job: PublicJob, nowMs: number): string {
  // The site's own words only (never its labelled details run into them); with no words, the details' answers on one line.
  const flat = jobListSnippet(job.summary);
  const text = flat.length > 220 ? `${flat.slice(0, 220).replace(/\s+\S*$/, "")}…` : flat;
  return `<li><h3><a href="${escapeHtml(jobPath(job))}">${escapeHtml(job.title)}</a></h3>`
    + `<p>${escapeHtml(robotsInLine(job.robotLabel))}, ${escapeHtml(job.stateName)}, ${escapeHtml(postedAgoInLine(postedAgo(job.postedAtIso, nowMs)))}</p>${text ? `<p>${escapeHtml(text)}</p>` : ""}</li>`;
}

/** The open-jobs list for `/jobs`: filters, the page of jobs, and links to the other pages; added after `#root`. */
export function jobsListSectionHtml(page: PublicJobsPage, nowMs = Date.now(), moreForApprovedCompanies = 0): string {
  const filters = [
    ...(page.robotOptions.length ? [`<p>Kind of robot: ${["<a href=\"" + escapeHtml(jobsListHref({ state: page.state })) + "\">Any</a>",
      ...page.robotOptions.map(option => `<a href="${escapeHtml(jobsListHref({ robot: option.value, state: page.state }))}">${escapeHtml(option.label)} (${option.count})</a>`)].join(" · ")}</p>`] : []),
    ...(page.stateOptions.length ? [`<p>State: ${["<a href=\"" + escapeHtml(jobsListHref({ robot: page.robot })) + "\">Any</a>",
      ...page.stateOptions.map(option => `<a href="${escapeHtml(jobsListHref({ robot: page.robot, state: option.code }))}">${escapeHtml(option.name)} (${option.count})</a>`)].join(" · ")}</p>`] : []),
  ].join("");
  const nav = page.pages > 1 ? `<nav aria-label="Pages">${page.page > 1 ? `<a rel="prev" href="${escapeHtml(jobsListHref({ robot: page.robot, state: page.state, page: page.page - 1 }))}">Newer jobs</a> ` : ""}`
    + `Page ${page.page} of ${page.pages}`
    + `${page.page < page.pages ? ` <a rel="next" href="${escapeHtml(jobsListHref({ robot: page.robot, state: page.state, page: page.page + 1 }))}">Older jobs</a>` : ""}</nav>` : "";
  return `<section id="open-jobs-static" data-open-jobs-static aria-labelledby="open-jobs-heading" style="${LIST_STYLE}">`
    + `<h2 id="open-jobs-heading">Open jobs</h2>`
    // The count line first, as the page shows it; the jobs shown only to approved companies are a total of all jobs, so a filtered list leaves them out.
    + `<p data-open-jobs-count>${escapeHtml(openJobsCountLine(page.total, page.robot || page.state || page.kind ? 0 : moreForApprovedCompanies))}</p>${filters}`
    + (page.jobs.length ? `<ul>${page.jobs.map(job => listItemHtml(job, nowMs)).join("")}</ul>` : page.robot || page.state || page.kind ? `<p>No open jobs match right now.</p>` : "")
    + `${nav}</section>`;
}

export function jobsListLd(page: PublicJobsPage) {
  return [breadcrumbLd([{ name: BRAND.name, path: "/" }, { name: "Jobs", path: "/jobs" }]),
    { "@context": "https://schema.org", "@type": "ItemList", itemListElement: page.jobs.map((job, at) => ({ "@type": "ListItem", position: at + 1,
      url: `${PUBLIC_BASE_URL}${jobPath(job)}`, name: job.title })) }];
}

export function jobsListPage(index: PublicJobIndex, query: PublicJobsQuery, nowMs = Date.now(), moreForApprovedCompanies = 0): PublicPage & { data: PublicJobsPage } {
  const data = queryPublicJobs(index, query);
  return { status: 200, title: "", description: "", canonical: null, noindex: false, jsonLd: jobsListLd(data), placement: "after_root",
    bodyHtml: jobsListSectionHtml(data, nowMs, moreForApprovedCompanies), data };
}

/** One job as the React page reads it: the public fields, how long ago it was posted and a few more open jobs. */
export function jobPageJson(job: PublicJob, index: PublicJobIndex, nowMs = Date.now()) {
  const pick = (item: PublicJob) => ({ slug: item.slug, title: item.title, robot: item.robotLabel, state: item.stateName });
  return { job: { slug: job.slug, title: job.title, robot: job.robotLabel, robotKinds: job.robotKinds, state: job.stateName, stateCode: job.stateCode,
    summary: job.summary, facts: job.facts, postedOn: job.postedOn, postedAgo: postedAgo(job.postedAtIso, nowMs) }, more: moreJobs(index, job).map(pick) };
}

/** The public projection as `/jobs.json` serves it: the fields a page shows, one page of the filtered list. */
export function jobsJson(page: PublicJobsPage, nowMs = Date.now(), moreForApprovedCompanies = 0) {
  return { generatedAt: new Date(nowMs).toISOString(), note: "Open jobs listed publicly by their sites. No site name, address or contact details are included.",
    total: page.total, page: page.page, pages: page.pages,
    // Jobs listed to approved companies that have no public page: a total only, whatever the filters (never negative).
    moreForApprovedCompanies: Math.max(0, Math.floor(moreForApprovedCompanies) || 0),
    filters: { kinds: page.kindOptions, robots: page.robotOptions, states: page.stateOptions },
    jobs: page.jobs.map(job => ({ url: `${PUBLIC_BASE_URL}${jobPath(job)}`, slug: job.slug, title: job.title, kind: job.jobKind, kindKey: job.jobKindKey, robot: job.robotLabel, robotKinds: job.robotKinds,
      state: job.stateName, stateCode: job.stateCode, summary: job.summary, facts: job.facts, postedOn: job.postedOn, postedAgo: postedAgo(job.postedAtIso, nowMs) })) };
}

/**
 * The list `/jobs.json` would answer for a /jobs address, written into that page so the browser's first read of it needs no
 * round trip (`PublicJobsList`). The JSON is `/jobs.json`'s own, which does not say what it was filtered by, so the element
 * carries the robot and state as the list applied them, and the browser uses it only for that same query. It leaves out
 * `generatedAt`, which the browser never reads: the time would change the page on every request, so a browser asking again
 * could no longer be answered "not modified".
 */
export function jobsListDataScript(page: PublicJobsPage, nowMs = Date.now(), moreForApprovedCompanies = 0): string {
  const { generatedAt: _generatedAt, ...list } = jobsJson(page, nowMs, moreForApprovedCompanies);
  return `<script type="application/json" id="${OPEN_JOBS_DATA_ID}" data-robot="${escapeHtml(page.robot ?? "")}" data-state="${escapeHtml(page.state ?? "")}">`
    + `${jsonForScript(list)}</script>`;
}

/* ---------------------------------------------------------------------------------------------- shell injection */

const META_TO_REPLACE = [/<title>[\s\S]*?<\/title>\s*/gi, /<meta\s+name="description"[\s\S]*?\/>\s*/gi, /<meta\s+name="robots"[\s\S]*?\/>\s*/gi,
  /<meta\s+property="og:[a-z:_]+"[\s\S]*?\/>\s*/gi, /<meta\s+name="twitter:[a-z:_]+"[\s\S]*?\/>\s*/gi, /<link\s+rel="canonical"[^>]*>\s*/gi];

/** The page's head tags: title, description, robots, canonical, Open Graph, Twitter and structured data. */
export function headTagsFor(page: PublicPage): string {
  const title = escapeHtml(page.title), description = escapeHtml(page.description);
  return [`<title>${title}</title>`, `<meta name="description" content="${description}" />`,
    `<meta name="robots" content="${page.noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large, max-snippet:-1"}" />`,
    ...(page.canonical ? [`<link rel="canonical" href="${escapeHtml(page.canonical)}" />`, `<meta property="og:url" content="${escapeHtml(page.canonical)}" />`] : []),
    `<meta property="og:type" content="website" />`, `<meta property="og:site_name" content="${escapeHtml(BRAND.name)}" />`,
    `<meta property="og:title" content="${title}" />`, `<meta property="og:description" content="${description}" />`,
    `<meta property="og:image" content="${PUBLIC_BASE_URL}${BRAND.shareImagePath}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`, `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`, `<meta name="twitter:image" content="${PUBLIC_BASE_URL}${BRAND.shareImagePath}" />`,
    ...page.jsonLd.map(item => `<script type="application/ld+json">${jsonForScript(item)}</script>`)].join("\n    ");
}

/**
 * The app's HTML with this page in it. A job page replaces `#root`'s content (React replaces it again on start, with the same
 * words, so nothing is hydrated). The list on /jobs is added after the root, where the prerendered page's own markup, which React
 * hydrates, stays as it was; the page hides it for browsers that run scripts (the React list shows the same jobs).
 */
export function injectPublicPage(shell: string, page: PublicPage): string {
  let html = shell;
  if (page.title) { for (const pattern of META_TO_REPLACE) html = html.replace(pattern, ""); }
  else {
    // The list keeps the page's own title and description (the Find jobs hero); only structured data is added.
  }
  const head = page.title ? headTagsFor(page) : page.jsonLd.map(item => `<script type="application/ld+json">${jsonForScript(item)}</script>`).join("\n    ");
  html = html.includes("</head>") ? html.replace("</head>", () => `    ${head}\n  </head>`) : `${head}${html}`;
  if (page.placement === "root") {
    const empty = /<div id="root"([^>]*)><\/div>/;
    html = empty.test(html) ? html.replace(empty, (_m, attrs) => `<div id="root"${attrs}>${page.bodyHtml}</div>`) : html;
  } else {
    const hide = `<style>#open-jobs-static{display:none}</style><noscript><style>#open-jobs-static{display:block}</style></noscript>`;
    html = html.replace(/<\/body>/, () => `${hide}${page.bodyHtml}\n  </body>`);
  }
  return html;
}
