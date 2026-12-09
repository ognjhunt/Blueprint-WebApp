import { build } from '../../node_modules/esbuild/lib/main.js';
await build({ entryPoints: ['export.js'], bundle: true, format: 'esm', outfile: 'bundle.js', logLevel: 'info', nodePaths: ['../../node_modules'] });
