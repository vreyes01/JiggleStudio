#!/usr/bin/env node
/** Servidor de desarrollo: reconstruye dist/index.html al cambiar src/ y lo sirve en http://localhost:5173 */
import { createServer } from 'node:http';
import { watch } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 5173;
let html = '', err = '';
const rebuild = () => { try { html = build({ check: false }).html; err = ''; console.log('✔ reconstruido', new Date().toLocaleTimeString()); } catch (e) { err = e.message; console.error('✖', err); } };
rebuild();
let t; watch(join(ROOT, 'src'), { recursive: true }, () => { clearTimeout(t); t = setTimeout(rebuild, 80); });
createServer((req, res) => {
  if (req.url.split('?')[0] !== '/') { res.writeHead(404).end('no encontrado'); return; }
  if (err) { res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end('Error de build:\n' + err); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(html);
}).listen(PORT, () => console.log(`Jiggle Studio en http://localhost:${PORT}`));
