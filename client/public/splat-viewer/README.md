# SuperSplat Viewer (vendored)

PlayCanvas's open-source, view-only Gaussian splat viewer, used to show a site its
3D preview without offering the file for download (owner decision 2026-10-29).

- Package: `@playcanvas/supersplat-viewer@1.37.0` (MIT; see `LICENSE.txt`)
- npm integrity: `sha512-8dy9mn9lFFL04PhWbwlHchzE/ky55FwuIVcz65Mf1+BN2UFMNGtGDV/BYPirI92ijJofUCUZS8eDT5OVGy/a1g==`
- Upstream `index.js` sha256: `818a439821fbd9a3e36c885318cba164452db023b6187c676cd5d8b6cd73b30b`
- Fullshift `index.js` sha256: `bc7ea8ceaf5c0fa9997558cb70951ec76657ca56c1ec9863f90903a447b9cb06`
- `index.css` is unchanged. In `index.js`, the information and XR dialogs use four
  event listeners in place of inline pointer and wheel handlers. Keep this change
  when updating the viewer so the production policy can block inline scripts.
- `settings.json`: the package's own `defaultSettings()`, checked with `validateSettings(…, { limits: true })`.
- `index.html` and `boot.js` are Fullshift's: the page has no inline script (the site CSP
  allows none), and `boot.js` loads content only from `/api/website-atlas-preview-views/`.
  The viewer itself never checks a response's status (a failed request reads as a bad PLY
  header and leaves a black scene), so `boot.js` shows the site a plain message instead.
- The page opens in the same tab as the job. `index.html` shows "Getting your 3D preview
  ready…" and a "Back to your jobs" link (the account's jobs list, `/app`) from its first frame.
  `boot.js` asks for the scene before it loads `index.js` (3.4 MB), so the server's first-view
  preparation (which the view ticket has already started) overlaps that download.
- `e2e/splat-viewer.spec.ts` loads this page under the production CSP.

To update, replace `index.js`/`index.css` from a release at least two weeks old and
re-record the integrity and sha256 above.
