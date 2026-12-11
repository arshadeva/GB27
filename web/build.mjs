// Build: bundel JS (esbuild, dipecah per pembaca) + salin aset pdf.js ke dist/ dan ke assets APK.
import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, 'dist');
const apkAssets = path.join(root, '..', 'android', 'app', 'src', 'main', 'assets', 'www');
const nm = path.join(root, 'node_modules');

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(root, 'src', 'main.js')],
  bundle: true,
  splitting: true,
  format: 'esm',
  outdir: path.join(dist, 'js'),
  chunkNames: 'c-[hash]',
  minify: true,
  target: ['chrome69', 'es2019'],
  legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
  logLevel: 'warning',
});

const copy = (src, dst) => {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true });
};
copy(path.join(root, 'index.html'), path.join(dist, 'index.html'));
copy(path.join(root, 'style.css'), path.join(dist, 'style.css'));

// pdf.js (build "legacy" supaya jalan di WebView lama juga)
const pj = path.join(nm, 'pdfjs-dist');
const pout = path.join(dist, 'pdfjs');
copy(path.join(pj, 'legacy', 'build', 'pdf.min.mjs'), path.join(pout, 'pdf.min.mjs'));
copy(path.join(pj, 'legacy', 'build', 'pdf.worker.min.mjs'), path.join(pout, 'pdf.worker.min.mjs'));
const viewerSrc = fs.readFileSync(path.join(pj, 'legacy', 'web', 'pdf_viewer.mjs'), 'utf8');
const viewerMin = await esbuild.transform(viewerSrc, { minify: true, format: 'esm', target: 'es2019', legalComments: 'none' });
fs.writeFileSync(path.join(pout, 'pdf_viewer.mjs'), viewerMin.code);
const css = fs.readFileSync(path.join(pj, 'legacy', 'web', 'pdf_viewer.css'), 'utf8');
const cssMin = await esbuild.transform(css, { loader: 'css', minify: true });
fs.writeFileSync(path.join(pout, 'pdf_viewer.css'), cssMin.code);
copy(path.join(pj, 'legacy', 'web', 'images'), path.join(pout, 'images'));
copy(path.join(pj, 'cmaps'), path.join(pout, 'cmaps'));
copy(path.join(pj, 'standard_fonts'), path.join(pout, 'standard_fonts'));
fs.mkdirSync(path.join(pout, 'wasm'), { recursive: true });
for (const f of fs.readdirSync(path.join(pj, 'wasm'))) {
  if (/\.(wasm|js)$/.test(f) && !/quickjs/.test(f)) copy(path.join(pj, 'wasm', f), path.join(pout, 'wasm', f));
}
copy(path.join(pj, 'iccs'), path.join(pout, 'iccs'));

// salin ke assets APK
fs.rmSync(apkAssets, { recursive: true, force: true });
copy(dist, apkAssets);

let total = 0;
const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const s = fs.statSync(p); if (s.isDirectory()) walk(p); else total += s.size; } };
walk(dist);
console.log('Build selesai: ' + (total / 1048576).toFixed(2) + ' MB di dist/');
