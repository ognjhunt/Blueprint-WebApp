/**
 * A company's public page slug: opaque, generated once for this purpose, never the company's id or its email's hash.
 *
 * A file of its own, importing nothing, so `/post` can check a slug without loading `companyProfiles.ts`, which loads
 * `contactRedaction.ts` and its lookbehind patterns (Safari before 16.4 throws on them;
 * `client/tests/noLookbehindOnFirstLoad.guard.test.ts`).
 */
export const COMPANY_SLUG = /^c-[a-f0-9]{20}$/;
