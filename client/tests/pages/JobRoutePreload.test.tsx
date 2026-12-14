/**
 * main.tsx starts the matched route's chunk at boot. `/jobs/:jobId` is drawn by JobRoute, which picks the page by the
 * address and is not itself lazy, so nothing was started for it: a company opening its job by full page load asked for
 * CompanyJob's chunk only when the page was first drawn, after the sign-in and the profile read (on a phone, requested
 * at 715-754 ms, in at 1005-1045 ms). The company's page now starts at boot. A `j-` address (a public job reference, or
 * a malformed one) starts nothing, as before: the server answers it with a page in its markup, and main.tsx holds such a
 * page's mount for a preload.
 */
import { Suspense } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { Route } from "wouter";
import { afterEach, describe, expect, it, vi } from "vitest";
import { matchAppRoute, preloadMatchedRoute } from "@/app/routes";

const pages = vi.hoisted(() => ({ companyJob: 0, publicJob: 0, lazyLoads: [] as unknown[] }));

// Each time React.lazy loads a page, what its loader returned: the preload's own promise when the two share it.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  const lazy = ((load: () => Promise<{ default: unknown }>) =>
    actual.lazy(() => {
      const loaded = load();
      pages.lazyLoads.push(loaded);
      return loaded as never;
    })) as typeof actual.lazy;
  return { ...actual, lazy, default: { ...actual, lazy } };
});
// Each page's module counts its loads.
vi.mock("@/pages/CompanyJob", () => {
  pages.companyJob += 1;
  return { default: () => "company job page" };
});
vi.mock("@/pages/PublicJob", () => {
  pages.publicJob += 1;
  return { default: () => "public job page" };
});

// A company's job: Fullshift's capture id (`capture-<uuid>`). A public job reference: `j-<32 hex>` (PUBLIC_JOB_SLUG).
// A malformed one, which JobRoute would give to CompanyJob but the server answers with its own "no such job" page.
const COMPANY_JOB_PATH = "/jobs/capture-6f0c2a1e-3b7d-4c55-9e21-8a4d0b6c1f99";
const PUBLIC_JOB_PATH = "/jobs/j-0123456789abcdef0123456789abcdef";
const MALFORMED_PUBLIC_JOB_PATH = "/jobs/j-short";

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("/jobs/:jobId preload at boot", () => {
  it.each([PUBLIC_JOB_PATH, MALFORMED_PUBLIC_JOB_PATH])("starts nothing for %s", async (pathname) => {
    const before = { ...pages, lazyLoads: pages.lazyLoads.length };

    expect(preloadMatchedRoute(pathname)).toBeNull();
    await nextTask();

    expect(pages.publicJob).toBe(before.publicJob);
    expect(pages.companyJob).toBe(before.companyJob);
    expect(pages.lazyLoads).toHaveLength(before.lazyLoads);
  });

  it("starts the company's job page once", async () => {
    expect(pages.companyJob).toBe(0);

    const preload = preloadMatchedRoute(COMPANY_JOB_PATH);
    expect(preload).toBeInstanceOf(Promise);
    expect(preloadMatchedRoute(COMPANY_JOB_PATH)).toBe(preload);
    await expect(preload).resolves.toHaveProperty("default");

    expect(pages.companyJob).toBe(1);
    expect(pages.publicJob).toBe(0);
  });

  it("draws the company's page from that same download", async () => {
    const preload = preloadMatchedRoute(COMPANY_JOB_PATH);
    await preload;
    const lazyLoadsBefore = pages.lazyLoads.length;

    window.history.replaceState(null, "", COMPANY_JOB_PATH);
    const JobRoute = matchAppRoute(COMPANY_JOB_PATH)!.component;
    render(
      <Suspense fallback="loading">
        <Route path="/jobs/:jobId" component={JobRoute} />
      </Suspense>,
    );

    expect(await screen.findByText("company job page")).toBeInTheDocument();
    // React.lazy loaded one page, and its loader gave back the preload's promise: nothing was asked for twice.
    expect(pages.lazyLoads.slice(lazyLoadsBefore)).toHaveLength(1);
    expect(pages.lazyLoads[lazyLoadsBefore]).toBe(preload);
    expect(pages.companyJob).toBe(1);
    expect(pages.publicJob).toBe(0);
  });
});
