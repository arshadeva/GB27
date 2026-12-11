import * as esbuild from 'esbuild';
import { cpSync, mkdirSync } from 'node:fs';

const outdirs = ['dist', '../android/app/src/main/assets/www'];
const watch = process.argv.includes('--watch');

for (const d of outdirs) mkdirSync(d, { recursive: true });

function copyStatic() {
  for (const d of outdirs) {
    cpSync('index.html', `${d}/index.html`);
    cpSync('style.css', `${d}/style.css`);
  }
}

const ctxs = [];
for (const d of outdirs) {
  const opts = {
    entryPoints: ['src/main.js'],
    bundle: true,
    format: 'iife',
    target: ['chrome80'],
    minify: !watch,
    sourcemap: false,
    outfile: `${d}/app.js`,
    logLevel: 'info',
  };
  if (watch) { const c = await esbuild.context(opts); await c.watch(); ctxs.push(c); }
  else await esbuild.build(opts);
}
copyStatic();
