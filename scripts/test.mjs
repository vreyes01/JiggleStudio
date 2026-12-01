#!/usr/bin/env node
/** Ejecuta las pruebas de una carpeta (unit | e2e) con el runner nativo de Node, en cualquier SO y versión ≥ 18. */
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const kind = process.argv[2] || 'unit';
const dir = join(ROOT, 'tests', kind);
const files = readdirSync(dir).filter(f => f.endsWith('.test.mjs')).map(f => join(dir, f));
if (!files.length) { console.error('Sin pruebas en ' + dir); process.exit(1); }
const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files], { stdio: 'inherit', cwd: ROOT });
process.exit(r.status ?? 1);
