/**
 * The name people see, the logo's symbol, and where the site lives.
 *
 * The product was called Blueprint until 2026-12-14 (owner), and its name may change again. To change the name or the
 * symbol, run one command: `node scripts/brand/set-brand.mjs --name <NewName>` and/or `--mark <symbol id>` (the ids
 * are in scripts/brand/symbols.json, e.g. `stub`, `hard-hat`). It updates this file, renames the product in the copy,
 * redraws the logo and every image, and ends by listing what it leaves for a person (legal pages, text messages, the
 * sender name on the host, the address). Do not change `name`, `mark` or the dated image paths here by hand.
 *
 * The company behind it is separate: `COMPANY` in `./company` is the legal entity, its postal address and its mailboxes,
 * and it does not change with the brand. Terms, privacy pages and every statement a person agreed to keep the words they
 * were approved with (see `client/tests/legalPages.pinned.test.ts` and `client/tests/recordedStatements.guard.test.ts`).
 */
export const BRAND = {
  name: "Fullshift",
  /** Names the product had before. A page that is frozen under an old name still passes it in its title. */
  previousNames: ["Mechlist", "Blueprint"],
  /**
   * The logo's symbol: an id in scripts/brand/symbols.json (the twelve of the owner's identity sheet, seven variations
   * of the Stub, three from the Fullshift symbol sheet, and Twin). `twin`, the worker bee with a robot's head, was chosen
   * on 2026-12-14; the others the owner has liked that day stay on hand as options: `worker-bee`, `first-pick`,
   * `day-night`, `stub-eyes-antenna`, `stub` and `hard-hat`. Change it with set-brand.mjs; `scripts/brand/drawing.mjs`
   * draws it into `brandDrawing.ts`.
   */
  mark: "twin",
  /**
   * Canonical URLs, the sitemap and links in emails use this origin. Keep both addresses working during a move.
   * See `docs/runbooks/move-the-site-address.md` for the DNS, sign-in and deployment steps.
   */
  origin: "https://fullshift.us",
  /**
   * Every host the site answers on. The API allows these as origins with credentials and the storage bucket's
   * `cors.json` lists them, so a host joins only once the owner holds its domain (the runbook's step 1).
   */
  hosts: ["tryblueprint.io", "www.tryblueprint.io", "fullshift.us", "www.fullshift.us"],
  /** Former website hosts. A new host can serve the site before it becomes canonical. */
  redirectHosts: ["tryblueprint.io", "www.tryblueprint.io"],
  /** The link-preview image, under a dated name so a preview service fetches the new one (set-brand.mjs dates it). */
  shareImagePath: "/brand/og-card-2026-12-21.png",
  /** The logo as mail clients fetch it, under dated names for the same reason. */
  emailMarkPath: "/brand/email-mark-2026-12-14f.png",
  emailWordmarkPath: "/brand/email-wordmark-2026-12-14f.png",
  /**
   * The identity's colours, for what cannot read the site's CSS tokens (emails, pages the server writes as a string).
   * The site itself reads the `--site-*` tokens in `client/src/index.css`.
   */
  colors: { ink: "#181A19", paper: "#F8F6EE", accent: "#FF572E", mid: "#FDC6AA", deep: "#B5310B" },
} as const;

/**
 * The product's names, current and earlier, as a regular-expression alternation (the current name, then each earlier
 * one, escaped), for code that must recognise our own name in what people write. Code reads this, never a literal name.
 */
export const OUR_NAMES_PATTERN = [BRAND.name, ...BRAND.previousNames].map(name => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");

/** `BRAND.origin` without the scheme, for a line that shows the address to a person. */
export const BRAND_HOST = new URL(BRAND.origin).host;
