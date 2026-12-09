import { build } from 'esbuild';
await build({ entryPoints: ['src/main.js'], bundle: true, format: 'esm', outdir: 'dist/js', minify: true, sourcemap: false, target: 'es2020', logLevel: 'info' });
