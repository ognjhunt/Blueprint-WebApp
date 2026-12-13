import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import checker from "vite-plugin-checker";

const __dirname = import.meta.dirname;

function packageNameFromId(id: string) {
  const [, modulePath = ""] = id.split(/node_modules\//);
  const [scopeOrName = "", maybeName = ""] = modulePath.split("/");
  if (!scopeOrName) return null;
  return scopeOrName.startsWith("@") ? `${scopeOrName}/${maybeName}` : scopeOrName;
}

// The stylesheets that come with their pages (`client/src/components/site/jobListStyles.ts` and the sets after it), one
// stylesheet per set. Vite adds a page's own stylesheet before the ones of chunks that hold nothing but CSS, and Rollup
// folds a small chunk into one that other pages load: a set's files left to Rollup landed in a chunk of the admin
// helpers, ahead of the sets before it. Each set is a chunk of its own, and so is each page stylesheet that has to follow
// them, so every page adds them in import order (`client/tests/build-output.test.ts`).
const STYLE_CHUNKS: Record<string, string> = {
  "/components/site/marketplace-jobs.css": "styles-job-lists",
  "/components/site/company-profiles.css": "styles-job-lists",
  "/components/site/record-blocks.css": "styles-job-lists",
  "/components/site/text-alerts.css": "styles-job",
  "/components/site/described-job.css": "styles-job",
  "/components/site/public-job.css": "styles-job",
  "/components/site/job-page.css": "styles-job",
  "/components/site/summary-line.css": "styles-job",
  "/components/site/robot-preference.css": "styles-job",
  "/components/workspace/company-workspace.css": "styles-workspace",
  "/components/workspace/workspace.css": "styles-app-shell",
  "/components/workspace/company-home.css": "styles-company-home",
  "/components/workspace/offer-form.css": "styles-offer-form",
};

// Every `import()` in the build goes through Vite's preload helper, which appends a link for each file the imported
// chunk needs. On the site's job page it appended ~33 links in one loop while the entry module ran, one long task at
// boot (the numbers are in `client/src/app/preloadInSlices.ts`). Its id is resolved here to that file, the same helper
// appending the links in short slices. The file renders Vite's helper for this config only, so a build with another
// base, a `renderBuiltUrl` or no module preload polyfill stops here.
const VITE_PRELOAD_HELPER_ID = "\0vite/preload-helper.js";

function preloadInSlices(): Plugin {
  const helperFile = path.resolve(__dirname, "client", "src", "app", "preloadInSlices.ts");
  return {
    name: "blueprint:preload-in-slices",
    apply: "build",
    enforce: "pre",
    configResolved(config) {
      const { modulePreload } = config.build;
      if (config.base !== "/" || config.experimental.renderBuiltUrl || !modulePreload || !modulePreload.polyfill) {
        throw new Error(
          'client/src/app/preloadInSlices.ts renders Vite\'s preload helper for base "/", no renderBuiltUrl and the module preload polyfill on: update it to match the new build config.',
        );
      }
    },
    resolveId(id) {
      if (id === VITE_PRELOAD_HELPER_ID) return helperFile;
    },
  };
}

export default defineConfig({
  plugins: [
    preloadInSlices(),
    react(),
    ...(process.env.BLUEPRINT_E2E === "1"
      ? []
      : [checker({ typescript: true, overlay: false })]),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "client", "src"),
    },
  },
  root: path.resolve(__dirname, "client"),
  build: {
    outDir: path.resolve(__dirname, "dist/public"),
    emptyOutDir: true,
    // scripts/prerender.tsx reads it to preload each prerendered page's own
    // chunks from its HTML, then removes it from the served directory.
    manifest: true,
    rollupOptions: {
      output: {
        // Icons shared by a few screens otherwise become chunks of a few
        // hundred bytes each; side-effect-free chunks this small are merged
        // into a chunk that imports them instead.
        experimentalMinChunkSize: 2_000,
        manualChunks(id) {
          const styleChunk = Object.entries(STYLE_CHUNKS).find(([file]) => id.endsWith(file));
          if (styleChunk) return styleChunk[1];
          if (!id.includes("node_modules")) return;
          const packageName = packageNameFromId(id);
          if (!packageName) return;
          if (packageName === "@googlemaps/js-api-loader") {
            return "vendor-google-maps";
          }
          if (["openai", "@anthropic-ai/sdk"].includes(packageName)) {
            return "vendor-ai";
          }
          if (
            packageName === "firebase" ||
            packageName === "firebase-admin" ||
            packageName.startsWith("@firebase/")
          ) {
            // Firestore alone pushes a single firebase chunk past the 500 kB
            // warning line; keep the SDK split by feature so each route only
            // pays for what it actually imports.
            if (id.includes("firestore")) return "vendor-firebase-firestore";
            if (id.includes("auth")) return "vendor-firebase-auth";
            if (id.includes("storage")) return "vendor-firebase-storage";
            return "vendor-firebase";
          }
          // Radix is left to Rollup: one combined chunk put every dialog,
          // select and tab primitive on the first load of every page, when
          // the shell only needs the toaster.
          if (
            packageName === "react" ||
            packageName === "react-dom" ||
            packageName === "scheduler" ||
            packageName === "wouter"
          ) {
            return "vendor-react";
          }
          // React Query, which only the signed-in workspace, Settings and the staff consoles use (`queryRoute` in
          // `client/src/app/routes.tsx`). In `vendor-react` it was on every page's first load: on a phone's cold visit
          // to the site's job page, about 10 kB compressed of it never ran.
          //
          // Rollup merges a small chunk into a bigger one without seeing what the small one imports from a chunk named
          // here: the workspace hooks alone, merged into a chunk the job page loads, brought this one with them. The
          // app's one client (`client/src/lib/queryClient.ts`), which creates the client as it loads, is left to Rollup
          // so that it sees that, and the workspace hooks import it: a chunk holding them cannot be merged into one a
          // page loads without the client. `client/tests/build-output.test.ts` checks that no other page loads this.
          if (packageName.startsWith("@tanstack/")) return "vendor-react-query";
          // lucide-react is left to Rollup too: as one chunk it put every icon
          // any screen uses (admin consoles included) on every page's first load.
          // Tiny helpers the app shell uses on every page. Left unassigned,
          // Rollup folds each into a manual chunk that also imports it, and
          // every marketing page then downloads that whole library, for
          // example Firebase Auth to get `tslib`'s `__assign`.
          if (["clsx", "tailwind-merge", "class-variance-authority", "tslib"].includes(packageName)) {
            return "vendor-ui-utils";
          }
        },
      },
    },
  },
});
