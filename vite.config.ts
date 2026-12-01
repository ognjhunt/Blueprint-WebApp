import { defineConfig } from "vite";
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

export default defineConfig({
  plugins: [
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
          if (packageName.startsWith("@sentry/")) {
            return "vendor-sentry";
          }
          // Radix is left to Rollup: one combined chunk put every dialog,
          // select and tab primitive on the first load of every page, when
          // the shell only needs the toaster.
          if (
            packageName === "react" ||
            packageName === "react-dom" ||
            packageName === "scheduler" ||
            packageName === "wouter" ||
            packageName.startsWith("@tanstack/")
          ) {
            return "vendor-react";
          }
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
