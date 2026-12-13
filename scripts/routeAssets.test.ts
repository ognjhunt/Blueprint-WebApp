// @vitest-environment node
import { describe, expect, it } from "vitest";

import { manifestKeyOf, routeAssets, type Manifest } from "./routeAssets";

// The shape Vite writes: a stylesheet set's chunk holds only CSS, so Vite drops it and lists its sheet in each
// importer's `css`, after that chunk's own (`client/src/components/site/jobListStyles.ts`).
const manifest: Manifest = {
  "index.html": { file: "assets/index-1.js", css: ["assets/index-1.css"] },
  "_vendor-react.js": { file: "assets/vendor-react-1.js" },
  "_AppShell.js": {
    file: "assets/AppShell-1.js",
    imports: ["_vendor-react.js", "index.html"],
    css: ["assets/styles-job-lists-1.css", "assets/styles-job-1.css", "assets/styles-workspace-1.css", "assets/styles-app-shell-1.css"],
  },
  "src/pages/Contact.tsx": {
    file: "assets/Contact-1.js",
    isDynamicEntry: true,
    imports: ["_vendor-react.js", "index.html"],
    css: ["assets/styles-job-lists-1.css", "assets/styles-job-1.css", "assets/styles-workspace-1.css"],
  },
  "src/pages/workspace/Overview.tsx": {
    file: "assets/Overview-1.js",
    isDynamicEntry: true,
    imports: ["index.html", "_AppShell.js"],
    css: ["assets/styles-job-lists-1.css", "assets/styles-job-1.css", "assets/styles-workspace-1.css", "assets/styles-company-home-1.css", "assets/styles-app-shell-1.css"],
  },
  "_Companies-1.js": { file: "assets/Companies-1.js", name: "Companies", isDynamicEntry: true, imports: ["index.html"], css: ["assets/styles-job-lists-1.css"] },
  "src/pages/Home.tsx": { file: "assets/Home-1.js", isDynamicEntry: true, imports: ["_vendor-react.js", "index.html"] },
};

describe("routeAssets", () => {
  it("lists a page's chunk, then what it imports, and its stylesheets in the order the client adds them", () => {
    expect(routeAssets(manifest, ["src/pages/Contact.tsx"])).toEqual({
      scripts: ["assets/Contact-1.js", "assets/vendor-react-1.js", "assets/index-1.js"],
      styles: ["assets/index-1.css", "assets/styles-job-lists-1.css", "assets/styles-job-1.css", "assets/styles-workspace-1.css"],
    });
  });

  // Vite's preload helper adds an imported chunk's stylesheets before the importer's own: the app shell's sheet comes
  // before the company home's, though the page's own list names it last.
  it("puts an imported chunk's stylesheets before the page's own", () => {
    expect(routeAssets(manifest, ["src/pages/workspace/Overview.tsx"]).styles).toEqual([
      "assets/index-1.css",
      "assets/styles-job-lists-1.css",
      "assets/styles-job-1.css",
      "assets/styles-workspace-1.css",
      "assets/styles-app-shell-1.css",
      "assets/styles-company-home-1.css",
    ]);
  });

  it("finds a page whose chunk Rollup keyed as a shared one", () => {
    expect(manifestKeyOf(manifest, "src/pages/Companies.tsx")).toBe("_Companies-1.js");
    expect(routeAssets(manifest, ["src/pages/Companies.tsx"]).styles).toEqual(["assets/index-1.css", "assets/styles-job-lists-1.css"]);
  });

  it("gives a page with no stylesheet of its own only the site's", () => {
    expect(routeAssets(manifest, ["src/pages/Home.tsx"]).styles).toEqual(["assets/index-1.css"]);
  });

  it("refuses a module the build has no chunk for", () => {
    expect(() => routeAssets(manifest, ["src/pages/Gone.tsx"])).toThrow(/no chunk for src\/pages\/Gone\.tsx/);
  });
});
