#!/usr/bin/env node
/**
 * Build de Jiggle Studio
 * ----------------------
 * Une src/index.html + src/styles/*.css + src/js/*.js (en orden alfabético) en UN solo archivo
 * autocontenido: dist/index.html. No hay dependencias ni bundler: el resultado se puede abrir
 * con doble clic o alojar en cualquier servidor estático.
 *
 *   node scripts/build.mjs            → genera dist/index.html
 *   node scripts/build.mjs --check    → solo valida la sintaxis (no escribe nada)
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(ROOT, p), 'utf8');

export function build({ check = false } = {}) {
  const { version } = JSON.parse(read('package.json'));
  const jsFiles = readdirSync(join(ROOT, 'src/js')).filter(f => f.endsWith('.js')).sort();
  const cssFiles = readdirSync(join(ROOT, 'src/styles')).filter(f => f.endsWith('.css')).sort();
  if (!jsFiles.length) throw new Error('No hay archivos en src/js');

  // 1) sintaxis del conjunto (los módulos comparten el ámbito global, así que se validan juntos)
  const script = jsFiles.map(f => `/* ===== ${f} ===== */\n${read('src/js/' + f).trimEnd()}\n`).join('\n');
  try { new vm.Script(script, { filename: 'bundle.js' }); }
  catch (e) { throw new Error('Error de sintaxis en el script combinado: ' + e.message); }
  if (script.includes('</script')) throw new Error('El JS contiene "</script", rompería el HTML incrustado.');

  // 2) composición
  const css = cssFiles.map(f => read('src/styles/' + f).trimEnd()).join('\n');
  let html = read('src/index.html')
    .replace('<!-- @inject:css -->', () => `<style>\n${css}\n</style>`)
    .replace('<!-- @inject:js -->', () => `<script>\n${script.replace(/__APP_VERSION__/g, version)}</script>`)
    .replace(/__APP_VERSION__/g, version);
  if (html.includes('@inject:')) throw new Error('Quedaron marcadores sin sustituir.');

  if (!check) {
    mkdirSync(join(ROOT, 'dist'), { recursive: true });
    writeFileSync(join(ROOT, 'dist/index.html'), html);
  }
  return { version, bytes: Buffer.byteLength(html), js: jsFiles.length, css: cssFiles.length, html };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  try {
    const r = build({ check });
    console.log(`${check ? 'Sintaxis OK' : 'Build OK'} · v${r.version} · ${r.js} módulos JS + ${r.css} CSS · ${(r.bytes / 1024).toFixed(1)} KB`);
  } catch (e) { console.error('✖ ' + e.message); process.exit(1); }
}
