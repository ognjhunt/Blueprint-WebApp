import { build } from '../../node_modules/esbuild/lib/main.js';
await build({ entryPoints: ['humanoid.js'], bundle: true, format: 'esm', outfile: '../webroot/pathtrace/export/humanoid_bundle.js', logLevel: 'error', nodePaths: ['../../node_modules'] });
